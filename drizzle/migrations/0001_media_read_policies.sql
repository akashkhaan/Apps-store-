CREATE OR REPLACE FUNCTION public.is_public_media(_name text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.apps a WHERE a.status = 'approved' AND a.current_release_id IS NOT NULL AND (a.icon_path = _name OR _name = ANY(a.screenshot_paths)))
$$;
CREATE POLICY "public reads approved media" ON storage.objects FOR SELECT TO anon, authenticated USING (bucket_id = 'app-media' AND public.is_public_media(name));
CREATE POLICY "admin reads media" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'app-media' AND public.has_role(auth.uid(),'admin'));