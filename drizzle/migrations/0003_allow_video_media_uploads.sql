DROP POLICY "admin media insert" ON storage.objects;
CREATE POLICY "admin media insert" ON storage.objects FOR INSERT
WITH CHECK (bucket_id = 'app-media' AND has_role(auth.uid(), 'admin'::app_role) AND lower(name) ~ '\.(png|jpg|jpeg|webp|mp4|webm)$');