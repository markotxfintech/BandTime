-- BandTime Migration: Band Member Tiers (Permanent / Reserve) + Admin Archive & Edit RPC
-- Supports temporary replacements / reserves and archiving (inactive) members via swipe or Edit modal.

BEGIN;

ALTER TABLE public.band_members
  ADD COLUMN IF NOT EXISTS member_tier text NOT NULL DEFAULT 'permanent'
  CHECK (member_tier IN ('permanent', 'reserve'));

-- Upgrade get_band_member_directory to include member_tier
DROP FUNCTION IF EXISTS public.get_band_member_directory(uuid);

CREATE FUNCTION public.get_band_member_directory(p_band_id uuid)
RETURNS TABLE (
  member_id uuid,
  user_id uuid,
  role public.band_role,
  status public.membership_status,
  member_tier text,
  musical_roles text[],
  joined_at timestamptz,
  first_name text,
  last_name text,
  nickname text,
  avatar_path text,
  profile_instruments text[],
  band_instruments text[],
  email text,
  phone text,
  address text,
  city text,
  country text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_caller_is_admin boolean;
BEGIN
  IF v_uid IS NULL OR NOT public.is_band_member(p_band_id) THEN
    RAISE EXCEPTION 'Unauthorized band access' USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_caller_is_admin := public.is_band_admin(p_band_id);

  RETURN QUERY
  SELECT
    bm.id AS member_id,
    bm.user_id,
    bm.role,
    bm.status,
    bm.member_tier,
    bm.musical_roles,
    bm.joined_at,
    p.first_name,
    p.last_name,
    p.nickname,
    p.avatar_path,
    p.instruments AS profile_instruments,
    COALESCE(
      (SELECT array_agg(bmi.instrument_name ORDER BY bmi.is_primary DESC, bmi.instrument_name ASC)
       FROM public.band_member_instruments bmi
       WHERE bmi.band_member_id = bm.id),
      '{}'::text[]
    ) AS band_instruments,
    CASE
      WHEN bm.user_id = v_uid THEN c.email
      WHEN ps.email_visibility = 'band_members' THEN c.email
      WHEN ps.email_visibility = 'band_admins' AND v_caller_is_admin THEN c.email
      ELSE NULL
    END AS email,
    CASE
      WHEN bm.user_id = v_uid THEN c.phone
      WHEN ps.phone_visibility = 'band_members' THEN c.phone
      WHEN ps.phone_visibility = 'band_admins' AND v_caller_is_admin THEN c.phone
      ELSE NULL
    END AS phone,
    CASE
      WHEN bm.user_id = v_uid THEN c.address
      WHEN ps.address_visibility = 'band_members' THEN c.address
      WHEN ps.address_visibility = 'band_admins' AND v_caller_is_admin THEN c.address
      ELSE NULL
    END AS address,
    CASE
      WHEN bm.user_id = v_uid THEN c.city
      WHEN ps.city_country_visibility = 'band_members' THEN c.city
      WHEN ps.city_country_visibility = 'band_admins' AND v_caller_is_admin THEN c.city
      ELSE NULL
    END AS city,
    CASE
      WHEN bm.user_id = v_uid THEN c.country
      WHEN ps.city_country_visibility = 'band_members' THEN c.country
      WHEN ps.city_country_visibility = 'band_admins' AND v_caller_is_admin THEN c.country
      ELSE NULL
    END AS country
  FROM public.band_members bm
  JOIN public.profiles p ON p.id = bm.user_id
  LEFT JOIN public.user_private_contacts c ON c.user_id = bm.user_id
  LEFT JOIN public.user_privacy_settings ps ON ps.user_id = bm.user_id
  WHERE bm.band_id = p_band_id
    AND (bm.status = 'active' OR (v_caller_is_admin AND bm.status = 'inactive'))
  ORDER BY
    CASE bm.status WHEN 'active' THEN 0 ELSE 1 END,
    CASE bm.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END,
    CASE bm.member_tier WHEN 'permanent' THEN 0 ELSE 1 END,
    p.first_name ASC,
    p.last_name ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_band_member_directory(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_band_member_directory(uuid) TO authenticated;

-- Admin/Owner RPC to edit a member's tier (permanent/reserve), status (active/inactive),
-- musical roles, and band instruments.
CREATE OR REPLACE FUNCTION public.update_band_member_admin(
  p_band_id uuid,
  p_target_user_id uuid,
  p_member_tier text DEFAULT NULL,
  p_status public.membership_status DEFAULT NULL,
  p_musical_roles text[] DEFAULT NULL,
  p_band_instruments text[] DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_caller_role public.band_role;
  v_target public.band_members%ROWTYPE;
  v_instr text;
  v_idx integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT role INTO v_caller_role
  FROM public.band_members
  WHERE band_id = p_band_id AND user_id = v_uid AND status = 'active';

  IF v_caller_role IS NULL OR v_caller_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'Only band owners and admins can edit members' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_target
  FROM public.band_members
  WHERE band_id = p_band_id AND user_id = p_target_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Band member not found' USING ERRCODE = 'no_data_found';
  END IF;

  -- Admins cannot modify the Owner or another Admin (except themselves)
  IF v_caller_role = 'admin' AND v_target.role IN ('owner', 'admin') AND v_target.user_id <> v_uid THEN
    RAISE EXCEPTION 'Only the band owner can edit admins or the owner' USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Cannot archive/deactivate the band Owner
  IF p_status IS NOT NULL AND p_status <> 'active' AND v_target.role = 'owner' THEN
    RAISE EXCEPTION 'The band owner cannot be archived or set inactive' USING ERRCODE = 'check_violation';
  END IF;

  IF p_member_tier IS NOT NULL AND p_member_tier NOT IN ('permanent', 'reserve') THEN
    RAISE EXCEPTION 'Invalid member tier' USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.band_members
  SET
    member_tier = COALESCE(p_member_tier, member_tier),
    status = COALESCE(p_status, status),
    musical_roles = COALESCE(p_musical_roles, musical_roles)
  WHERE id = v_target.id;

  IF p_band_instruments IS NOT NULL THEN
    DELETE FROM public.band_member_instruments WHERE band_member_id = v_target.id;
    FOREACH v_instr IN ARRAY p_band_instruments LOOP
      IF trim(v_instr) <> '' THEN
        v_idx := v_idx + 1;
        INSERT INTO public.band_member_instruments (band_member_id, instrument_name, is_primary)
        VALUES (v_target.id, trim(v_instr), v_idx = 1)
        ON CONFLICT DO NOTHING;
      END IF;
    END LOOP;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.update_band_member_admin(uuid, uuid, text, public.membership_status, text[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_band_member_admin(uuid, uuid, text, public.membership_status, text[], text[]) TO authenticated;

COMMIT;
