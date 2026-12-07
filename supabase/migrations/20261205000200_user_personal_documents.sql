-- BandTime Migration: Personal Travel & Identity Documents + Immutable Share Audit Log
-- Supports Passport, Personal ID (front/back), and Musician License in User Profile.
-- Access control:
--   - Member (owner): full CRUD + export/share
--   - Band Owner/Admin of any band the member actively belongs to: read-only + export/share
--   - Regular bandmates: NO access
--   - Every share/export is logged in `document_share_logs` (immutable audit trail).

BEGIN;

-- Helper: true iff auth.uid() is an active owner/admin of at least one band where p_target_user_id is an active member.
CREATE OR REPLACE FUNCTION public.is_admin_of_user_band(p_target_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.band_members admin_bm
    JOIN public.band_members member_bm
      ON member_bm.band_id = admin_bm.band_id
    WHERE admin_bm.user_id = auth.uid()
      AND admin_bm.status = 'active'
      AND admin_bm.role IN ('owner', 'admin')
      AND member_bm.user_id = p_target_user_id
      AND member_bm.status = 'active'
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin_of_user_band(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin_of_user_band(uuid) TO authenticated;

-- =========================================================================
-- 1. user_personal_documents
-- =========================================================================

CREATE TABLE IF NOT EXISTS public.user_personal_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  document_type text NOT NULL CHECK (document_type IN ('passport', 'personal_id', 'musician_license')),
  full_name text,
  document_number text,
  personal_id_number text,
  address text,
  issued_by text,
  issued_date date,
  valid_thru_date date,
  photo_front_path text,
  photo_back_path text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, document_type)
);

CREATE INDEX IF NOT EXISTS idx_user_personal_documents_user
  ON public.user_personal_documents (user_id);

DROP TRIGGER IF EXISTS trg_user_personal_documents_updated_at ON public.user_personal_documents;
CREATE TRIGGER trg_user_personal_documents_updated_at
  BEFORE UPDATE ON public.user_personal_documents
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.user_personal_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_personal_documents FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_personal_documents_select_self_or_admin ON public.user_personal_documents;
CREATE POLICY user_personal_documents_select_self_or_admin
  ON public.user_personal_documents FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR (SELECT public.is_admin_of_user_band(user_id))
  );

DROP POLICY IF EXISTS user_personal_documents_insert_self ON public.user_personal_documents;
CREATE POLICY user_personal_documents_insert_self
  ON public.user_personal_documents FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS user_personal_documents_update_self ON public.user_personal_documents;
CREATE POLICY user_personal_documents_update_self
  ON public.user_personal_documents FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS user_personal_documents_delete_self ON public.user_personal_documents;
CREATE POLICY user_personal_documents_delete_self
  ON public.user_personal_documents FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_personal_documents TO authenticated;

-- =========================================================================
-- 2. document_share_logs (immutable backend share/export audit log)
-- =========================================================================

CREATE TABLE IF NOT EXISTS public.document_share_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  shared_by_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  band_id uuid REFERENCES public.bands(id) ON DELETE SET NULL,
  document_types text[] NOT NULL CHECK (cardinality(document_types) > 0),
  export_format text NOT NULL DEFAULT 'pdf',
  recipient_note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_document_share_logs_owner
  ON public.document_share_logs (document_owner_id, created_at DESC);

ALTER TABLE public.document_share_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_share_logs FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS document_share_logs_select_self_or_admin ON public.document_share_logs;
CREATE POLICY document_share_logs_select_self_or_admin
  ON public.document_share_logs FOR SELECT TO authenticated
  USING (
    document_owner_id = (SELECT auth.uid())
    OR (SELECT public.is_admin_of_user_band(document_owner_id))
  );

DROP POLICY IF EXISTS document_share_logs_insert_self_or_admin ON public.document_share_logs;
CREATE POLICY document_share_logs_insert_self_or_admin
  ON public.document_share_logs FOR INSERT TO authenticated
  WITH CHECK (
    shared_by_user_id = (SELECT auth.uid())
    AND (
      document_owner_id = (SELECT auth.uid())
      OR (SELECT public.is_admin_of_user_band(document_owner_id))
    )
  );

GRANT SELECT, INSERT ON public.document_share_logs TO authenticated;

COMMIT;
