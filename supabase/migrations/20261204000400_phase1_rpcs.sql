-- BandTime Phase 1 — Migration 0004: Authoritative SECURITY DEFINER RPCs
-- Covers: AC-01, AC-02, AC-04, AC-13, AC-20, AC-21 & column-level privacy enforcement

-- 1. create_band (AC-01: creator becomes Owner atomically)
CREATE OR REPLACE FUNCTION public.create_band(
  p_name text,
  p_color_hex char(7),
  p_default_time_zone text DEFAULT 'UTC',
  p_genres text[] DEFAULT '{}',
  p_description text DEFAULT NULL,
  p_home_city text DEFAULT NULL,
  p_home_country text DEFAULT NULL,
  p_default_rehearsal_location text DEFAULT NULL
)
RETURNS public.bands
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_band public.bands;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege';
  END IF;

  INSERT INTO public.bands (
    name, color_hex, default_time_zone, genres, description,
    home_city, home_country, default_rehearsal_location, created_by
  )
  VALUES (
    trim(p_name), upper(p_color_hex), COALESCE(NULLIF(trim(p_default_time_zone), ''), 'UTC'),
    COALESCE(p_genres, '{}'), p_description, p_home_city, p_home_country,
    p_default_rehearsal_location, v_uid
  )
  RETURNING * INTO v_band;

  INSERT INTO public.band_members (band_id, user_id, role, status)
  VALUES (v_band.id, v_uid, 'owner', 'active');

  UPDATE public.user_preferences
  SET active_band_id = v_band.id
  WHERE user_id = v_uid;

  INSERT INTO public.audit_logs (band_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (v_band.id, v_uid, 'band.created', 'band', v_band.id, jsonb_build_object('name', v_band.name));

  RETURN v_band;
END;
$$;

-- 2. get_band_member_directory (enforces column-level privacy server-side)
CREATE OR REPLACE FUNCTION public.get_band_member_directory(p_band_id uuid)
RETURNS TABLE (
  member_id uuid,
  user_id uuid,
  role public.band_role,
  status public.membership_status,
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
    CASE bm.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END,
    p.first_name ASC,
    p.last_name ASC;
END;
$$;

-- 3. create_band_invitation (Admin/Owner only; returns raw token once, stores SHA-256 hash)
CREATE OR REPLACE FUNCTION public.create_band_invitation(
  p_band_id uuid,
  p_type public.invitation_type,
  p_email text DEFAULT NULL,
  p_max_uses integer DEFAULT NULL,
  p_expires_in_days integer DEFAULT 7
)
RETURNS TABLE (
  invitation_id uuid,
  raw_token text,
  expires_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_raw_token text;
  v_hash text;
  v_expires timestamptz;
  v_inv_id uuid;
  v_norm_email text;
  v_max_uses integer;
BEGIN
  IF v_uid IS NULL OR NOT public.is_band_admin(p_band_id) THEN
    RAISE EXCEPTION 'Only Band Owner or Admin can create invitations' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_expires_in_days IS NULL OR p_expires_in_days NOT BETWEEN 1 AND 30 THEN
    RAISE EXCEPTION 'Invitation expiry must be between 1 and 30 days' USING ERRCODE = 'check_violation';
  END IF;

  IF p_type = 'email' THEN
    v_norm_email := lower(trim(COALESCE(p_email, '')));
    IF v_norm_email = '' OR position('@' IN v_norm_email) = 0 THEN
      RAISE EXCEPTION 'Valid email is required for email invitations' USING ERRCODE = 'check_violation';
    END IF;
    v_max_uses := 1;
  ELSE
    v_norm_email := NULL;
    v_max_uses := p_max_uses; -- NULL = multi-use until expiry/revocation
  END IF;

  v_raw_token := encode(extensions.gen_random_bytes(24), 'hex');
  v_hash := encode(extensions.digest(v_raw_token, 'sha256'), 'hex');
  v_expires := now() + make_interval(days => p_expires_in_days);

  INSERT INTO public.band_invitations (
    band_id, invitation_type, invited_email, token_hash,
    status, max_uses, expires_at, invited_by
  )
  VALUES (
    p_band_id, p_type, v_norm_email, v_hash,
    'pending', v_max_uses, v_expires, v_uid
  )
  RETURNING id INTO v_inv_id;

  INSERT INTO public.audit_logs (band_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    p_band_id, v_uid, 'invitation.created', 'band_invitation', v_inv_id,
    jsonb_build_object('type', p_type, 'expires_at', v_expires)
  );

  RETURN QUERY SELECT v_inv_id, v_raw_token, v_expires;
END;
$$;

-- 4. accept_band_invitation (AC-02: verified email match, expiry/revoke check, idempotent single membership)
CREATE OR REPLACE FUNCTION public.accept_band_invitation(p_raw_token text)
RETURNS TABLE (
  band_id uuid,
  member_id uuid,
  already_member boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_user_email text;
  v_email_confirmed_at timestamptz;
  v_hash text;
  v_inv public.band_invitations;
  v_existing_member_id uuid;
  v_new_member_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT lower(email), email_confirmed_at
  INTO v_user_email, v_email_confirmed_at
  FROM auth.users
  WHERE id = v_uid;

  v_hash := encode(extensions.digest(trim(COALESCE(p_raw_token, '')), 'sha256'), 'hex');

  SELECT * INTO v_inv
  FROM public.band_invitations
  WHERE token_hash = v_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation not found or invalid token' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_inv.status = 'revoked' THEN
    RAISE EXCEPTION 'Invitation has been revoked' USING ERRCODE = 'check_violation';
  END IF;

  IF v_inv.status = 'declined' THEN
    RAISE EXCEPTION 'Invitation has been declined' USING ERRCODE = 'check_violation';
  END IF;

  IF v_inv.expires_at <= now() THEN
    UPDATE public.band_invitations SET status = 'expired' WHERE id = v_inv.id AND status = 'pending';
    RAISE EXCEPTION 'Invitation has expired' USING ERRCODE = 'check_violation';
  END IF;

  IF v_inv.status <> 'pending' THEN
    -- Allow idempotent replay if caller already accepted and is already an active member
    SELECT id INTO v_existing_member_id
    FROM public.band_members
    WHERE band_members.band_id = v_inv.band_id
      AND band_members.user_id = v_uid
      AND band_members.status = 'active';
    IF v_existing_member_id IS NOT NULL THEN
      RETURN QUERY SELECT v_inv.band_id, v_existing_member_id, true;
      RETURN;
    END IF;
    RAISE EXCEPTION 'Invitation is no longer pending' USING ERRCODE = 'check_violation';
  END IF;

  IF v_inv.max_uses IS NOT NULL AND v_inv.use_count >= v_inv.max_uses THEN
    RAISE EXCEPTION 'Invitation has reached its maximum uses' USING ERRCODE = 'check_violation';
  END IF;

  IF v_inv.invitation_type = 'email' THEN
    IF v_email_confirmed_at IS NULL THEN
      RAISE EXCEPTION 'Verified email required to accept email-bound invitation' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF v_user_email IS DISTINCT FROM lower(v_inv.invited_email) THEN
      RAISE EXCEPTION 'Invitation email does not match signed-in account' USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;

  -- Check if already an active member (idempotent without duplication per AC-02)
  SELECT id INTO v_existing_member_id
  FROM public.band_members
  WHERE band_members.band_id = v_inv.band_id
    AND band_members.user_id = v_uid
    AND band_members.status = 'active';

  IF v_existing_member_id IS NOT NULL THEN
    RETURN QUERY SELECT v_inv.band_id, v_existing_member_id, true;
    RETURN;
  END IF;

  INSERT INTO public.band_members (band_id, user_id, role, status)
  VALUES (v_inv.band_id, v_uid, 'member', 'active')
  RETURNING id INTO v_new_member_id;

  UPDATE public.band_invitations
  SET
    use_count = use_count + 1,
    accepted_by = CASE WHEN invitation_type = 'email' THEN v_uid ELSE accepted_by END,
    accepted_at = CASE WHEN invitation_type = 'email' THEN now() ELSE accepted_at END,
    status = CASE
      WHEN invitation_type = 'email' OR (max_uses IS NOT NULL AND use_count + 1 >= max_uses)
        THEN 'accepted'::public.invitation_status
      ELSE 'pending'::public.invitation_status
    END
  WHERE id = v_inv.id;

  INSERT INTO public.audit_logs (band_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_inv.band_id, v_uid, 'invitation.accepted', 'band_member', v_new_member_id,
    jsonb_build_object('invitation_id', v_inv.id, 'type', v_inv.invitation_type)
  );

  RETURN QUERY SELECT v_inv.band_id, v_new_member_id, false;
END;
$$;

-- 5. revoke_band_invitation (Admin/Owner only)
CREATE OR REPLACE FUNCTION public.revoke_band_invitation(p_invitation_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_band_id uuid;
BEGIN
  SELECT band_id INTO v_band_id FROM public.band_invitations WHERE id = p_invitation_id FOR UPDATE;
  IF v_band_id IS NULL THEN
    RAISE EXCEPTION 'Invitation not found' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_uid IS NULL OR NOT public.is_band_admin(v_band_id) THEN
    RAISE EXCEPTION 'Only Band Owner or Admin can revoke invitations' USING ERRCODE = 'insufficient_privilege';
  END IF;

  UPDATE public.band_invitations
  SET status = 'revoked', revoked_by = v_uid, revoked_at = now()
  WHERE id = p_invitation_id AND status = 'pending';

  INSERT INTO public.audit_logs (band_id, actor_id, action, entity_type, entity_id)
  VALUES (v_band_id, v_uid, 'invitation.revoked', 'band_invitation', p_invitation_id);
END;
$$;

-- 6. update_member_role (Owner only: promote member->admin or demote admin->member)
CREATE OR REPLACE FUNCTION public.update_member_role(
  p_band_id uuid,
  p_target_user_id uuid,
  p_new_role public.band_role
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_target public.band_members;
BEGIN
  IF v_uid IS NULL OR NOT public.is_band_owner(p_band_id) THEN
    RAISE EXCEPTION 'Only Band Owner can assign or revoke Admin roles' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_new_role = 'owner' THEN
    RAISE EXCEPTION 'Use transfer_band_ownership to transfer Owner role' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_target
  FROM public.band_members
  WHERE band_id = p_band_id AND user_id = p_target_user_id AND status = 'active'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active band member not found' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_target.role = 'owner' THEN
    RAISE EXCEPTION 'Owner role cannot be changed here; use transfer_band_ownership' USING ERRCODE = 'check_violation';
  END IF;

  PERFORM set_config('bandtime.trusted_membership_rpc', 'true', true);

  UPDATE public.band_members
  SET role = p_new_role
  WHERE id = v_target.id;

  PERFORM set_config('bandtime.trusted_membership_rpc', 'false', true);

  INSERT INTO public.audit_logs (band_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    p_band_id, v_uid, 'member.role_updated', 'band_member', v_target.id,
    jsonb_build_object('target_user_id', p_target_user_id, 'old_role', v_target.role, 'new_role', p_new_role)
  );
END;
$$;

-- 7. transfer_band_ownership (Owner only; atomic single-owner swap per AC-21)
CREATE OR REPLACE FUNCTION public.transfer_band_ownership(
  p_band_id uuid,
  p_new_owner_user_id uuid,
  p_former_owner_role public.band_role DEFAULT 'admin'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_old_owner public.band_members;
  v_new_owner public.band_members;
BEGIN
  IF v_uid IS NULL OR NOT public.is_band_owner(p_band_id) THEN
    RAISE EXCEPTION 'Only Band Owner can transfer ownership' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_new_owner_user_id = v_uid THEN
    RAISE EXCEPTION 'Cannot transfer ownership to yourself' USING ERRCODE = 'check_violation';
  END IF;

  IF p_former_owner_role NOT IN ('admin', 'member') THEN
    RAISE EXCEPTION 'Former owner role must be admin or member' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_old_owner
  FROM public.band_members
  WHERE band_id = p_band_id AND user_id = v_uid AND role = 'owner' AND status = 'active'
  FOR UPDATE;

  SELECT * INTO v_new_owner
  FROM public.band_members
  WHERE band_id = p_band_id AND user_id = p_new_owner_user_id AND status = 'active'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target user must be an active member of this band' USING ERRCODE = 'no_data_found';
  END IF;

  PERFORM set_config('bandtime.trusted_membership_rpc', 'true', true);
  PERFORM set_config('bandtime.allow_owner_transition', 'true', true);

  -- Demote old owner first so partial unique index (single active owner) stays satisfied
  UPDATE public.band_members SET role = p_former_owner_role WHERE id = v_old_owner.id;
  UPDATE public.band_members SET role = 'owner' WHERE id = v_new_owner.id;

  PERFORM set_config('bandtime.trusted_membership_rpc', 'false', true);
  PERFORM set_config('bandtime.allow_owner_transition', 'false', true);

  INSERT INTO public.audit_logs (band_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    p_band_id, v_uid, 'band.ownership_transferred', 'band', p_band_id,
    jsonb_build_object('from_user_id', v_uid, 'to_user_id', p_new_owner_user_id, 'former_owner_role', p_former_owner_role)
  );
END;
$$;

-- 8. remove_band_member (AC-04: Member denied; Admin removes ordinary member only; Owner removes admin/member)
CREATE OR REPLACE FUNCTION public.remove_band_member(
  p_band_id uuid,
  p_target_user_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_caller_role public.band_role;
  v_target public.band_members;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT role INTO v_caller_role
  FROM public.band_members
  WHERE band_id = p_band_id AND user_id = v_uid AND status = 'active';

  IF v_caller_role IS NULL OR v_caller_role = 'member' THEN
    RAISE EXCEPTION 'Insufficient permissions to remove band members (AC-04)' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_target
  FROM public.band_members
  WHERE band_id = p_band_id AND user_id = p_target_user_id AND status = 'active'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active member not found' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_target.role = 'owner' THEN
    RAISE EXCEPTION 'Band Owner cannot be removed' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_caller_role = 'admin' AND v_target.role <> 'member' THEN
    RAISE EXCEPTION 'Admins can only remove ordinary members; only Owner can remove Admins' USING ERRCODE = 'insufficient_privilege';
  END IF;

  PERFORM set_config('bandtime.trusted_membership_rpc', 'true', true);

  UPDATE public.band_members
  SET status = 'removed', left_at = now(), removed_by = v_uid
  WHERE id = v_target.id;

  PERFORM set_config('bandtime.trusted_membership_rpc', 'false', true);

  INSERT INTO public.audit_logs (band_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    p_band_id, v_uid, 'member.removed', 'band_member', v_target.id,
    jsonb_build_object('target_user_id', p_target_user_id, 'target_role', v_target.role)
  );
END;
$$;

-- 9. leave_band (AC-20: revokes access while keeping other bands; AC-21: Owner blocked until transfer/delete)
CREATE OR REPLACE FUNCTION public.leave_band(p_band_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_member public.band_members;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_member
  FROM public.band_members
  WHERE band_id = p_band_id AND user_id = v_uid AND status = 'active'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'You are not an active member of this band' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_member.role = 'owner' THEN
    RAISE EXCEPTION 'Band Owner must transfer ownership or delete the band before leaving (AC-21)'
      USING ERRCODE = 'check_violation';
  END IF;

  PERFORM set_config('bandtime.trusted_membership_rpc', 'true', true);

  UPDATE public.band_members
  SET status = 'left', left_at = now()
  WHERE id = v_member.id;

  PERFORM set_config('bandtime.trusted_membership_rpc', 'false', true);

  INSERT INTO public.audit_logs (band_id, actor_id, action, entity_type, entity_id)
  VALUES (p_band_id, v_uid, 'member.left', 'band_member', v_member.id);
END;
$$;

-- 10. delete_band (Owner only: soft-deletes band, revokes pending invites & active memberships)
CREATE OR REPLACE FUNCTION public.delete_band(p_band_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT public.is_band_owner(p_band_id) THEN
    RAISE EXCEPTION 'Only Band Owner can delete a band' USING ERRCODE = 'insufficient_privilege';
  END IF;

  PERFORM set_config('bandtime.trusted_membership_rpc', 'true', true);
  PERFORM set_config('bandtime.allow_owner_transition', 'true', true);

  UPDATE public.bands
  SET deleted_at = now()
  WHERE id = p_band_id AND deleted_at IS NULL;

  UPDATE public.band_invitations
  SET status = 'revoked', revoked_by = v_uid, revoked_at = now()
  WHERE band_id = p_band_id AND status = 'pending';

  UPDATE public.band_members
  SET status = 'removed', left_at = now(), removed_by = v_uid
  WHERE band_id = p_band_id AND status = 'active';

  PERFORM set_config('bandtime.trusted_membership_rpc', 'false', true);
  PERFORM set_config('bandtime.allow_owner_transition', 'false', true);

  INSERT INTO public.audit_logs (band_id, actor_id, action, entity_type, entity_id)
  VALUES (p_band_id, v_uid, 'band.deleted', 'band', p_band_id);
END;
$$;

-- Restrict RPC execution strictly to authenticated users
REVOKE ALL ON FUNCTION public.create_band(text, char, text, text[], text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_band_member_directory(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_band_invitation(uuid, public.invitation_type, text, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.accept_band_invitation(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.revoke_band_invitation(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.update_member_role(uuid, uuid, public.band_role) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.transfer_band_ownership(uuid, uuid, public.band_role) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.remove_band_member(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.leave_band(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.delete_band(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.create_band(text, char, text, text[], text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_band_member_directory(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_band_invitation(uuid, public.invitation_type, text, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.accept_band_invitation(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_band_invitation(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_member_role(uuid, uuid, public.band_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.transfer_band_ownership(uuid, uuid, public.band_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_band_member(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.leave_band(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_band(uuid) TO authenticated;
