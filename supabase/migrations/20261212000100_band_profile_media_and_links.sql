-- Band Profile Media & Links (Instagram, Website, Google Drive, Band Icon, up to 5 Photos)

ALTER TABLE public.bands
  ADD COLUMN IF NOT EXISTS instagram_url text,
  ADD COLUMN IF NOT EXISTS website_url text,
  ADD COLUMN IF NOT EXISTS google_drive_url text,
  ADD COLUMN IF NOT EXISTS avatar_url text,
  ADD COLUMN IF NOT EXISTS gallery_urls text[] NOT NULL DEFAULT '{}'::text[];

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'bands_gallery_urls_max_5'
  ) THEN
    ALTER TABLE public.bands
      ADD CONSTRAINT bands_gallery_urls_max_5 CHECK (cardinality(gallery_urls) <= 5);
  END IF;
END $$;

-- Storage bucket for Band Icons & Band Gallery Photos (public read, admin write)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'band-media',
  'band-media',
  true,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS band_media_select_public ON storage.objects;
CREATE POLICY band_media_select_public
  ON storage.objects FOR SELECT TO public
  USING (bucket_id = 'band-media');

DROP POLICY IF EXISTS band_media_insert_admin ON storage.objects;
CREATE POLICY band_media_insert_admin
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'band-media'
    AND (SELECT public.is_band_admin((storage.foldername(name))[1]::uuid))
  );

DROP POLICY IF EXISTS band_media_update_admin ON storage.objects;
CREATE POLICY band_media_update_admin
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'band-media'
    AND (SELECT public.is_band_admin((storage.foldername(name))[1]::uuid))
  );

DROP POLICY IF EXISTS band_media_delete_admin ON storage.objects;
CREATE POLICY band_media_delete_admin
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'band-media'
    AND (SELECT public.is_band_admin((storage.foldername(name))[1]::uuid))
  );
