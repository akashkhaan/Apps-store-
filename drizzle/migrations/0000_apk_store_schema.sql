CREATE TYPE public.app_role AS ENUM ('admin','user');
CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  role public.app_role NOT NULL,
  UNIQUE(user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;
CREATE POLICY "own roles readable" ON public.user_roles FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE TABLE public.apps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  package_name text NOT NULL UNIQUE CHECK (package_name ~ '^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$'),
  developer text CHECK (developer IS NULL OR char_length(developer) <= 80),
  category text NOT NULL CHECK (char_length(category) BETWEEN 1 AND 40),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 5000),
  icon_path text,
  screenshot_paths text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  current_release_id uuid,
  download_count bigint NOT NULL DEFAULT 0,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.apps TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.apps TO authenticated;
GRANT ALL ON public.apps TO service_role;
ALTER TABLE public.apps ENABLE ROW LEVEL SECURITY;
CREATE POLICY "public reads approved apps" ON public.apps FOR SELECT TO anon, authenticated USING (status = 'approved' AND current_release_id IS NOT NULL);
CREATE POLICY "admin reads all apps" ON public.apps FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY "admin inserts apps" ON public.apps FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'admin') AND status = 'pending' AND download_count = 0);
CREATE POLICY "admin updates apps" ON public.apps FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "admin deletes apps" ON public.apps FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'admin'));

CREATE TABLE public.releases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id uuid NOT NULL REFERENCES public.apps(id) ON DELETE CASCADE,
  version_name text NOT NULL CHECK (char_length(version_name) BETWEEN 1 AND 40),
  version_code integer NOT NULL CHECK (version_code > 0),
  apk_path text NOT NULL UNIQUE,
  size_bytes bigint NOT NULL CHECK (size_bytes > 0),
  sha256 text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','revoked')),
  uploaded_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz,
  UNIQUE (app_id, version_code)
);
GRANT SELECT ON public.releases TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.releases TO authenticated;
GRANT ALL ON public.releases TO service_role;
ALTER TABLE public.releases ENABLE ROW LEVEL SECURITY;
CREATE POLICY "public reads live releases" ON public.releases FOR SELECT TO anon, authenticated USING (
  status = 'approved' AND EXISTS (SELECT 1 FROM public.apps a WHERE a.id = app_id AND a.status = 'approved' AND a.current_release_id = releases.id));
CREATE POLICY "admin reads releases" ON public.releases FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY "admin inserts releases" ON public.releases FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'admin') AND status = 'pending' AND uploaded_by = auth.uid());
CREATE POLICY "admin updates releases" ON public.releases FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "admin deletes releases" ON public.releases FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'admin'));

ALTER TABLE public.apps ADD CONSTRAINT apps_current_release_fk FOREIGN KEY (current_release_id) REFERENCES public.releases(id) ON DELETE SET NULL;

CREATE TABLE public.app_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id uuid REFERENCES public.apps(id) ON DELETE SET NULL,
  release_id uuid REFERENCES public.releases(id) ON DELETE SET NULL,
  action text NOT NULL,
  actor uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.app_events TO authenticated;
GRANT ALL ON public.app_events TO service_role;
ALTER TABLE public.app_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin reads events" ON public.app_events FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY "admin writes events" ON public.app_events FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'admin') AND actor = auth.uid());

CREATE TABLE public.download_events (
  release_id uuid NOT NULL REFERENCES public.releases(id) ON DELETE CASCADE,
  client_hash text NOT NULL,
  day date NOT NULL DEFAULT current_date,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (release_id, client_hash, day)
);
GRANT ALL ON public.download_events TO service_role;
ALTER TABLE public.download_events ENABLE ROW LEVEL SECURITY;

-- Counts one download per client per release per day; only callable by server (service_role).
CREATE OR REPLACE FUNCTION public.record_download(_release_id uuid, _client_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _app uuid; _n int;
BEGIN
  INSERT INTO public.download_events(release_id, client_hash) VALUES (_release_id, _client_hash) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS _n = ROW_COUNT;
  IF _n = 1 THEN
    SELECT app_id INTO _app FROM public.releases WHERE id = _release_id;
    UPDATE public.apps SET download_count = download_count + 1 WHERE id = _app;
  END IF;
  RETURN _n = 1;
END $$;
REVOKE EXECUTE ON FUNCTION public.record_download(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_download(uuid, text) TO service_role;

-- Admins cannot change download_count directly
CREATE OR REPLACE FUNCTION public.protect_app_fields() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user <> 'service_role' AND current_user <> 'postgres' THEN
    NEW.download_count := OLD.download_count;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER apps_protect BEFORE UPDATE ON public.apps FOR EACH ROW EXECUTE FUNCTION public.protect_app_fields();

CREATE INDEX releases_app_idx ON public.releases(app_id);
CREATE INDEX apps_status_idx ON public.apps(status);

-- Storage: APKs private, admin only
CREATE POLICY "admin apk insert" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'apks' AND public.has_role(auth.uid(),'admin') AND lower(name) LIKE '%.apk');
CREATE POLICY "admin apk read" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'apks' AND public.has_role(auth.uid(),'admin'));
CREATE POLICY "admin apk delete" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'apks' AND public.has_role(auth.uid(),'admin'));
CREATE POLICY "admin media insert" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'app-media' AND public.has_role(auth.uid(),'admin') AND lower(name) ~ '\.(png|jpg|jpeg|webp)$');
CREATE POLICY "admin media delete" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'app-media' AND public.has_role(auth.uid(),'admin'));