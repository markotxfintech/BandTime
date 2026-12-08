-- Fix update_band_member_admin: include required NOT NULL band_id when inserting into band_member_instruments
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

  IF v_caller_role = 'admin' AND v_target.role IN ('owner', 'admin') AND v_target.user_id <> v_uid THEN
    RAISE EXCEPTION 'Only the band owner can edit admins or the owner' USING ERRCODE = 'insufficient_privilege';
  END IF;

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
        INSERT INTO public.band_member_instruments (band_id, band_member_id, instrument_name, is_primary)
        VALUES (p_band_id, v_target.id, trim(v_instr), v_idx = 1)
        ON CONFLICT DO NOTHING;
      END IF;
    END LOOP;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.update_band_member_admin(uuid, uuid, text, public.membership_status, text[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_band_member_admin(uuid, uuid, text, public.membership_status, text[], text[]) TO authenticated;
