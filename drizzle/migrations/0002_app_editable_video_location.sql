ALTER TABLE public.apps ADD COLUMN IF NOT EXISTS video_path text;
ALTER TABLE public.apps ADD COLUMN IF NOT EXISTS location text NOT NULL DEFAULT '';
CREATE OR REPLACE FUNCTION public.is_public_media(_name text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.apps a WHERE a.status = 'approved' AND a.current_release_id IS NOT NULL AND (a.icon_path = _name OR _name = ANY(a.screenshot_paths) OR a.video_path = _name))
$$;