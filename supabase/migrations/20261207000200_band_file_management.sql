-- BandTime File Management — Migration 20261207000200
-- Adds band-scoped file library (Document, Photo, Audio, Video), admin/owner member-upload permission,
-- approval queue for member uploads, private Storage bucket `band-files`, and `event_files` attachments.

DO $$ BEGIN
  CREATE TYPE public.band_file_category AS ENUM ('document', 'photo', 'audio', 'video');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.band_file_approval_status AS ENUM ('approved', 'pending', 'rejected');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- Band-level setting controlled by Owner/Admin: allow regular members to submit files
ALTER TABLE public.bands
  ADD COLUMN IF NOT EXISTS allow_member_file_uploads boolean NOT NULL DEFAULT false;

-- Band File Library
CREATE TABLE IF NOT EXISTS public.band_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 180),
  file_category public.band_file_category NOT NULL,
  file_extension text NOT NULL CHECK (char_length(trim(file_extension)) BETWEEN 1 AND 12),
  mime_type text NOT NULL CHECK (char_length(trim(mime_type)) BETWEEN 1 AND 160),
  file_size_bytes bigint CHECK (file_size_bytes IS NULL OR file_size_bytes >= 0),
  storage_path text NOT NULL CHECK (char_length(trim(storage_path)) BETWEEN 1 AND 500),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  approval_status public.band_file_approval_status NOT NULL DEFAULT 'approved',
  uploaded_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (band_id, id)
);

CREATE INDEX IF NOT EXISTS idx_band_files_band_cat_created
  ON public.band_files (band_id, file_category, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS uq_band_files_band_lower_name_active
  ON public.band_files (band_id, lower(trim(name)))
  WHERE approval_status <> 'rejected';

DROP TRIGGER IF EXISTS trg_band_files_updated_at ON public.band_files;
CREATE TRIGGER trg_band_files_updated_at
  BEFORE UPDATE ON public.band_files
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Event <-> File Attachments (same-band integrity via composite FKs)
CREATE TABLE IF NOT EXISTS public.event_files (
  band_id uuid NOT NULL,
  event_id uuid NOT NULL,
  file_id uuid NOT NULL,
  attached_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  attached_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, file_id),
  FOREIGN KEY (band_id, event_id) REFERENCES public.events(band_id, id) ON DELETE CASCADE,
  FOREIGN KEY (band_id, file_id) REFERENCES public.band_files(band_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_event_files_file
  ON public.event_files (file_id);

-- Helper: can the current user upload files to this band?
CREATE OR REPLACE FUNCTION public.can_upload_band_file(p_band_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    public.is_band_admin(p_band_id)
    OR (
      public.is_band_member(p_band_id)
      AND EXISTS (
        SELECT 1
        FROM public.bands b
        WHERE b.id = p_band_id
          AND b.deleted_at IS NULL
          AND b.allow_member_file_uploads = true
      )
    );
$$;

REVOKE ALL ON FUNCTION public.can_upload_band_file(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_upload_band_file(uuid) TO authenticated;

-- RLS & Table Grants
ALTER TABLE public.band_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.band_files FORCE ROW LEVEL SECURITY;

ALTER TABLE public.event_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_files FORCE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.band_files TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.event_files TO authenticated;
REVOKE ALL ON public.band_files FROM anon;
REVOKE ALL ON public.event_files FROM anon;

-- band_files policies
CREATE POLICY band_files_select_member
  ON public.band_files FOR SELECT TO authenticated
  USING (
    (SELECT public.is_band_admin(band_id))
    OR (
      (SELECT public.is_band_member(band_id))
      AND (approval_status = 'approved' OR uploaded_by = (SELECT auth.uid()))
    )
  );

CREATE POLICY band_files_insert_allowed
  ON public.band_files FOR INSERT TO authenticated
  WITH CHECK (
    (
      (SELECT public.is_band_admin(band_id))
      AND uploaded_by = (SELECT auth.uid())
    )
    OR (
      (SELECT public.can_upload_band_file(band_id))
      AND approval_status = 'pending'
      AND uploaded_by = (SELECT auth.uid())
    )
  );

CREATE POLICY band_files_update_admin
  ON public.band_files FOR UPDATE TO authenticated
  USING ((SELECT public.is_band_admin(band_id)))
  WITH CHECK ((SELECT public.is_band_admin(band_id)));

CREATE POLICY band_files_delete_admin_or_own_pending
  ON public.band_files FOR DELETE TO authenticated
  USING (
    (SELECT public.is_band_admin(band_id))
    OR (
      (SELECT public.is_band_member(band_id))
      AND uploaded_by = (SELECT auth.uid())
      AND approval_status = 'pending'
    )
  );

-- event_files policies
CREATE POLICY event_files_select_member
  ON public.event_files FOR SELECT TO authenticated
  USING ((SELECT public.is_band_member(band_id)));

CREATE POLICY event_files_manage_admin
  ON public.event_files FOR ALL TO authenticated
  USING ((SELECT public.is_band_admin(band_id)))
  WITH CHECK ((SELECT public.is_band_admin(band_id)));

-- Private Storage Bucket: band-files (50 MB limit; PDF, DOCX, JPEG, PNG, HEIC, MP3, WAV, FLAC, MPEG, MP4, MOV)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'band-files',
  'band-files',
  false,
  52428800,
  ARRAY[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/jpeg',
    'image/png',
    'image/heic',
    'image/heif',
    'audio/mpeg',
    'audio/mp3',
    'audio/wav',
    'audio/x-wav',
    'audio/flac',
    'audio/x-flac',
    'video/mpeg',
    'video/mp4',
    'video/quicktime',
    'application/octet-stream'
  ]
)
ON CONFLICT (id) DO UPDATE
SET file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Storage RLS policies for band-files bucket (object path: <band_id>/<file_uuid>/<filename>)
DROP POLICY IF EXISTS band_files_storage_select ON storage.objects;
CREATE POLICY band_files_storage_select
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'band-files'
    AND (SELECT public.is_band_member(((storage.foldername(name))[1])::uuid))
  );

DROP POLICY IF EXISTS band_files_storage_insert ON storage.objects;
CREATE POLICY band_files_storage_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'band-files'
    AND (SELECT public.can_upload_band_file(((storage.foldername(name))[1])::uuid))
  );

DROP POLICY IF EXISTS band_files_storage_update ON storage.objects;
CREATE POLICY band_files_storage_update
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'band-files'
    AND (SELECT public.is_band_admin(((storage.foldername(name))[1])::uuid))
  )
  WITH CHECK (
    bucket_id = 'band-files'
    AND (SELECT public.is_band_admin(((storage.foldername(name))[1])::uuid))
  );

DROP POLICY IF EXISTS band_files_storage_delete ON storage.objects;
CREATE POLICY band_files_storage_delete
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'band-files'
    AND (
      (SELECT public.is_band_admin(((storage.foldername(name))[1])::uuid))
      OR owner = (SELECT auth.uid())
    )
  );
