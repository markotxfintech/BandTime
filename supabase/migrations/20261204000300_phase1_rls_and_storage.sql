-- BandTime Phase 1 — Migration 0003: RLS Helper Functions, Table RLS Policies & Private Storage

-- =========================================================================
-- 1. SECURITY DEFINER STABLE RLS Helpers (Zero RLS recursion, planner-cached)
-- =========================================================================

CREATE OR REPLACE FUNCTION public.is_band_member(p_band_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.band_members bm
    JOIN public.bands b ON b.id = bm.band_id
    WHERE bm.band_id = p_band_id
      AND bm.user_id = auth.uid()
      AND bm.status = 'active'
      AND b.deleted_at IS NULL
  );
$$;

CREATE OR REPLACE FUNCTION public.is_band_admin(p_band_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.band_members bm
    JOIN public.bands b ON b.id = bm.band_id
    WHERE bm.band_id = p_band_id
      AND bm.user_id = auth.uid()
      AND bm.status = 'active'
      AND bm.role IN ('owner', 'admin')
      AND b.deleted_at IS NULL
  );
$$;

CREATE OR REPLACE FUNCTION public.is_band_owner(p_band_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.band_members bm
    JOIN public.bands b ON b.id = bm.band_id
    WHERE bm.band_id = p_band_id
      AND bm.user_id = auth.uid()
      AND bm.status = 'active'
      AND bm.role = 'owner'
      AND b.deleted_at IS NULL
  );
$$;

CREATE OR REPLACE FUNCTION public.shares_active_band_with(p_other_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p_other_user_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.band_members bm1
      JOIN public.band_members bm2 ON bm1.band_id = bm2.band_id
      JOIN public.bands b ON b.id = bm1.band_id
      WHERE bm1.user_id = auth.uid()
        AND bm1.status = 'active'
        AND bm2.user_id = p_other_user_id
        AND bm2.status = 'active'
        AND b.deleted_at IS NULL
    );
$$;

REVOKE ALL ON FUNCTION public.is_band_member(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_band_admin(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_band_owner(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.shares_active_band_with(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.is_band_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_band_admin(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_band_owner(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.shares_active_band_with(uuid) TO authenticated;

-- =========================================================================
-- 2. Default-Deny Privileges & Force RLS on All Phase 1 Tables
-- =========================================================================

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles FORCE ROW LEVEL SECURITY;

ALTER TABLE public.user_private_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_private_contacts FORCE ROW LEVEL SECURITY;

ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_preferences FORCE ROW LEVEL SECURITY;

ALTER TABLE public.user_privacy_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_privacy_settings FORCE ROW LEVEL SECURITY;

ALTER TABLE public.bands ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bands FORCE ROW LEVEL SECURITY;

ALTER TABLE public.band_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.band_members FORCE ROW LEVEL SECURITY;

ALTER TABLE public.band_member_instruments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.band_member_instruments FORCE ROW LEVEL SECURITY;

ALTER TABLE public.band_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.band_invitations FORCE ROW LEVEL SECURITY;

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs FORCE ROW LEVEL SECURITY;

-- =========================================================================
-- 3. Table Policies (Authenticated Only)
-- =========================================================================

-- profiles: self or active bandmate can SELECT; self can UPDATE
CREATE POLICY profiles_select_self_or_bandmate
  ON public.profiles FOR SELECT TO authenticated
  USING ((SELECT public.shares_active_band_with(id)));

CREATE POLICY profiles_update_self
  ON public.profiles FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()));

-- user_private_contacts: strictly SELF ONLY (bandmates use privacy-enforcing RPC!)
CREATE POLICY user_private_contacts_select_self
  ON public.user_private_contacts FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY user_private_contacts_update_self
  ON public.user_private_contacts FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

-- user_preferences: strictly self
CREATE POLICY user_preferences_select_self
  ON public.user_preferences FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY user_preferences_update_self
  ON public.user_preferences FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

-- user_privacy_settings: strictly self
CREATE POLICY user_privacy_settings_select_self
  ON public.user_privacy_settings FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY user_privacy_settings_update_self
  ON public.user_privacy_settings FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

-- bands: active members SELECT; admins UPDATE; INSERT/DELETE via RPCs
CREATE POLICY bands_select_member
  ON public.bands FOR SELECT TO authenticated
  USING (deleted_at IS NULL AND (SELECT public.is_band_member(id)));

CREATE POLICY bands_update_admin
  ON public.bands FOR UPDATE TO authenticated
  USING (deleted_at IS NULL AND (SELECT public.is_band_admin(id)))
  WITH CHECK (deleted_at IS NULL AND (SELECT public.is_band_admin(id)));

-- band_members: active band members SELECT band roster, or user SELECT own history; own musical_roles UPDATE
CREATE POLICY band_members_select_member_or_self
  ON public.band_members FOR SELECT TO authenticated
  USING (
    (SELECT public.is_band_member(band_id))
    OR user_id = (SELECT auth.uid())
  );

CREATE POLICY band_members_update_own_musical_roles
  ON public.band_members FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()) AND status = 'active')
  WITH CHECK (user_id = (SELECT auth.uid()) AND status = 'active');

-- band_member_instruments: active band members SELECT; self or Admin manage
CREATE POLICY band_member_instruments_select_member
  ON public.band_member_instruments FOR SELECT TO authenticated
  USING ((SELECT public.is_band_member(band_id)));

CREATE POLICY band_member_instruments_insert_self_or_admin
  ON public.band_member_instruments FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT public.is_band_admin(band_id))
    OR EXISTS (
      SELECT 1 FROM public.band_members bm
      WHERE bm.id = band_member_id
        AND bm.band_id = band_member_instruments.band_id
        AND bm.user_id = (SELECT auth.uid())
        AND bm.status = 'active'
    )
  );

CREATE POLICY band_member_instruments_update_self_or_admin
  ON public.band_member_instruments FOR UPDATE TO authenticated
  USING (
    (SELECT public.is_band_admin(band_id))
    OR EXISTS (
      SELECT 1 FROM public.band_members bm
      WHERE bm.id = band_member_id
        AND bm.band_id = band_member_instruments.band_id
        AND bm.user_id = (SELECT auth.uid())
        AND bm.status = 'active'
    )
  );

CREATE POLICY band_member_instruments_delete_self_or_admin
  ON public.band_member_instruments FOR DELETE TO authenticated
  USING (
    (SELECT public.is_band_admin(band_id))
    OR EXISTS (
      SELECT 1 FROM public.band_members bm
      WHERE bm.id = band_member_id
        AND bm.band_id = band_member_instruments.band_id
        AND bm.user_id = (SELECT auth.uid())
        AND bm.status = 'active'
    )
  );

-- band_invitations: Band Admins SELECT/UPDATE; invitees accept/decline via token-checked RPCs
CREATE POLICY band_invitations_select_admin
  ON public.band_invitations FOR SELECT TO authenticated
  USING ((SELECT public.is_band_admin(band_id)));

CREATE POLICY band_invitations_update_admin
  ON public.band_invitations FOR UPDATE TO authenticated
  USING ((SELECT public.is_band_admin(band_id)))
  WITH CHECK ((SELECT public.is_band_admin(band_id)));

-- audit_logs: Band Admins SELECT their own band logs; INSERT via SECURITY DEFINER only; immutable
CREATE POLICY audit_logs_select_band_admin
  ON public.audit_logs FOR SELECT TO authenticated
  USING (band_id IS NOT NULL AND (SELECT public.is_band_admin(band_id)));

-- =========================================================================
-- 4. Private Storage Buckets & storage.objects RLS Policies
-- =========================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('avatars', 'avatars', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('band-assets', 'band-assets', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- avatars/{user_id}/{filename}
CREATE POLICY storage_avatars_select
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    AND (SELECT public.shares_active_band_with(((storage.foldername(name))[1])::uuid))
  );

CREATE POLICY storage_avatars_write_self
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

CREATE POLICY storage_avatars_update_self
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

CREATE POLICY storage_avatars_delete_self
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

-- band-assets/{band_id}/{asset_type}/{filename}
CREATE POLICY storage_band_assets_select_member
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'band-assets'
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    AND (SELECT public.is_band_member(((storage.foldername(name))[1])::uuid))
  );

CREATE POLICY storage_band_assets_write_admin
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'band-assets'
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    AND (SELECT public.is_band_admin(((storage.foldername(name))[1])::uuid))
  );

CREATE POLICY storage_band_assets_update_admin
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'band-assets'
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    AND (SELECT public.is_band_admin(((storage.foldername(name))[1])::uuid))
  );

CREATE POLICY storage_band_assets_delete_admin
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'band-assets'
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    AND (SELECT public.is_band_admin(((storage.foldername(name))[1])::uuid))
  );
