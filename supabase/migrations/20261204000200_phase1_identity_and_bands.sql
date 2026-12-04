-- BandTime Phase 1 — Migration 0002: Identity, Privacy, Bands, Members, Invitations & Audit

-- 1. Non-sensitive shared user identity (1:1 with auth.users)
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  first_name text NOT NULL CHECK (char_length(trim(first_name)) BETWEEN 1 AND 80),
  last_name text NOT NULL CHECK (char_length(trim(last_name)) BETWEEN 1 AND 80),
  nickname text CHECK (nickname IS NULL OR char_length(trim(nickname)) <= 60),
  avatar_path text,
  instruments text[] NOT NULL DEFAULT '{}',
  profile_completed boolean NOT NULL DEFAULT false,
  is_deleted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. Segregated private contact PII (direct SELECT restricted to self; bandmates read via privacy RPC)
CREATE TABLE public.user_private_contacts (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  email text NOT NULL CHECK (char_length(trim(email)) BETWEEN 3 AND 254),
  phone text CHECK (phone IS NULL OR char_length(trim(phone)) <= 40),
  address text CHECK (address IS NULL OR char_length(trim(address)) <= 300),
  city text CHECK (city IS NULL OR char_length(trim(city)) <= 100),
  country text CHECK (country IS NULL OR char_length(trim(country)) <= 100),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_user_private_contacts_updated_at
  BEFORE UPDATE ON public.user_private_contacts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. User display & scheduling preferences
CREATE TABLE public.user_preferences (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  time_zone text NOT NULL DEFAULT 'UTC',
  time_format public.time_format_pref NOT NULL DEFAULT '24h',
  date_format text NOT NULL DEFAULT 'YYYY-MM-DD',
  weight_unit public.weight_unit_pref NOT NULL DEFAULT 'kg',
  default_currency char(3) NOT NULL DEFAULT 'EUR' CHECK (default_currency ~ '^[A-Z]{3}$'),
  theme public.theme_pref NOT NULL DEFAULT 'dark',
  locale text NOT NULL DEFAULT 'en',
  travel_buffer_minutes integer NOT NULL DEFAULT 0 CHECK (travel_buffer_minutes BETWEEN 0 AND 480),
  active_band_id uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_user_preferences_updated_at
  BEFORE UPDATE ON public.user_preferences
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. Per-field privacy controls & cross-band conflict opt-in (default OFF per AC-26)
CREATE TABLE public.user_privacy_settings (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  email_visibility public.privacy_visibility NOT NULL DEFAULT 'band_admins',
  phone_visibility public.privacy_visibility NOT NULL DEFAULT 'band_admins',
  address_visibility public.privacy_visibility NOT NULL DEFAULT 'private',
  city_country_visibility public.privacy_visibility NOT NULL DEFAULT 'band_members',
  share_cross_band_conflict_indicator boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_user_privacy_settings_updated_at
  BEFORE UPDATE ON public.user_privacy_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. Band workspaces
CREATE TABLE public.bands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
  color_hex char(7) NOT NULL CHECK (color_hex ~ '^#[0-9A-Fa-f]{6}$'),
  default_time_zone text NOT NULL DEFAULT 'UTC',
  logo_path text,
  genres text[] NOT NULL DEFAULT '{}',
  description text CHECK (description IS NULL OR char_length(description) <= 2000),
  home_city text CHECK (home_city IS NULL OR char_length(home_city) <= 100),
  home_country text CHECK (home_country IS NULL OR char_length(home_country) <= 100),
  default_rehearsal_location text CHECK (
    default_rehearsal_location IS NULL OR char_length(default_rehearsal_location) <= 250
  ),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_preferences
  ADD CONSTRAINT fk_user_preferences_active_band
  FOREIGN KEY (active_band_id) REFERENCES public.bands(id) ON DELETE SET NULL;

CREATE TRIGGER trg_bands_updated_at
  BEFORE UPDATE ON public.bands
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 6. Band memberships (per-band RBAC, historical rows preserved on leave/removal)
CREATE TABLE public.band_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  role public.band_role NOT NULL DEFAULT 'member',
  musical_roles text[] NOT NULL DEFAULT '{}',
  status public.membership_status NOT NULL DEFAULT 'active',
  joined_at timestamptz NOT NULL DEFAULT now(),
  left_at timestamptz,
  removed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (band_id, id),
  CHECK (
    (status = 'active' AND user_id IS NOT NULL AND left_at IS NULL)
    OR (status <> 'active')
  )
);

-- Exactly one active membership per (band, user) (AC-02)
CREATE UNIQUE INDEX uq_band_members_active_user
  ON public.band_members (band_id, user_id)
  WHERE status = 'active';

-- Exactly one active Owner per band (§2, §11, AC-21)
CREATE UNIQUE INDEX uq_band_members_single_owner
  ON public.band_members (band_id)
  WHERE role = 'owner' AND status = 'active';

-- Covering index for RLS helpers
CREATE INDEX idx_band_members_active_lookup
  ON public.band_members (user_id, band_id, role)
  WHERE status = 'active';

CREATE INDEX idx_band_members_band_status
  ON public.band_members (band_id, status);

CREATE TRIGGER trg_band_members_updated_at
  BEFORE UPDATE ON public.band_members
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 7. Band-specific member instruments
CREATE TABLE public.band_member_instruments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL,
  band_member_id uuid NOT NULL,
  instrument_name text NOT NULL CHECK (char_length(trim(instrument_name)) BETWEEN 1 AND 80),
  is_primary boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (band_id, band_member_id) REFERENCES public.band_members(band_id, id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX uq_band_member_instruments_name
  ON public.band_member_instruments (band_member_id, lower(trim(instrument_name)));

CREATE INDEX idx_band_member_instruments_band
  ON public.band_member_instruments (band_id, band_member_id);

-- 8. Revocable, expiring band invitations (email-bound or generic link)
CREATE TABLE public.band_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  invitation_type public.invitation_type NOT NULL,
  invited_email text,
  token_hash text NOT NULL UNIQUE,
  status public.invitation_status NOT NULL DEFAULT 'pending',
  max_uses integer CHECK (max_uses IS NULL OR max_uses >= 1),
  use_count integer NOT NULL DEFAULT 0 CHECK (use_count >= 0),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
  invited_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  accepted_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  accepted_at timestamptz,
  revoked_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (invitation_type = 'email' AND invited_email IS NOT NULL AND max_uses = 1)
    OR (invitation_type = 'link' AND invited_email IS NULL)
  ),
  CHECK (max_uses IS NULL OR use_count <= max_uses)
);

CREATE UNIQUE INDEX uq_band_invitations_pending_email
  ON public.band_invitations (band_id, lower(invited_email))
  WHERE invitation_type = 'email' AND status = 'pending';

CREATE INDEX idx_band_invitations_band_status
  ON public.band_invitations (band_id, status, expires_at);

CREATE INDEX idx_band_invitations_email_pending
  ON public.band_invitations (lower(invited_email))
  WHERE status = 'pending' AND invited_email IS NOT NULL;

CREATE TRIGGER trg_band_invitations_updated_at
  BEFORE UPDATE ON public.band_invitations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 9. Append-only audit trail
CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid REFERENCES public.bands(id) ON DELETE SET NULL,
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_logs_band_created
  ON public.audit_logs (band_id, created_at DESC)
  WHERE band_id IS NOT NULL;

CREATE INDEX idx_audit_logs_actor_created
  ON public.audit_logs (actor_id, created_at DESC);

-- =========================================================================
-- Phase 1 Integrity Triggers
-- =========================================================================

-- Auto-provision profile, private contacts, preferences & privacy settings on auth.users insert
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_first text;
  v_last text;
  v_tz text;
  v_completed boolean;
BEGIN
  v_first := NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'first_name', '')), '');
  v_last  := NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'last_name', '')), '');
  v_tz    := COALESCE(NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'time_zone', '')), ''), 'UTC');
  v_completed := (v_first IS NOT NULL AND v_last IS NOT NULL);

  INSERT INTO public.profiles (id, first_name, last_name, profile_completed)
  VALUES (
    NEW.id,
    COALESCE(v_first, 'Musician'),
    COALESCE(v_last, 'Member'),
    v_completed
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_private_contacts (user_id, email)
  VALUES (NEW.id, COALESCE(NEW.email, NEW.id::text || '@unknown.bandtime.local'))
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.user_preferences (user_id, time_zone)
  VALUES (NEW.id, v_tz)
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.user_privacy_settings (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_auth_user_created ON auth.users;
CREATE TRIGGER trg_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- Guard direct role/status escalation on band_members and prevent orphaned Owner (AC-21)
CREATE OR REPLACE FUNCTION public.guard_band_member_mutations()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_trusted boolean := COALESCE(current_setting('bandtime.trusted_membership_rpc', true) = 'true', false);
  v_allow_owner_tx boolean := COALESCE(current_setting('bandtime.allow_owner_transition', true) = 'true', false);
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.role = 'owner' AND OLD.status = 'active' AND NOT v_allow_owner_tx THEN
      RAISE EXCEPTION 'Cannot remove active band Owner without transferring ownership or deleting band (AC-21)'
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    -- Prevent direct client tampering with role, status, band_id, user_id, removed_by
    IF NOT v_trusted AND (
      NEW.role IS DISTINCT FROM OLD.role
      OR NEW.status IS DISTINCT FROM OLD.status
      OR NEW.band_id IS DISTINCT FROM OLD.band_id
      OR NEW.user_id IS DISTINCT FROM OLD.user_id
      OR NEW.removed_by IS DISTINCT FROM OLD.removed_by
      OR NEW.left_at IS DISTINCT FROM OLD.left_at
    ) THEN
      RAISE EXCEPTION 'Membership role and status changes must use authorized BandTime RPCs'
        USING ERRCODE = 'insufficient_privilege';
    END IF;

    -- Prevent leaving an active band without an active Owner
    IF OLD.role = 'owner' AND OLD.status = 'active'
       AND (NEW.role <> 'owner' OR NEW.status <> 'active')
       AND NOT v_allow_owner_tx THEN
      RAISE EXCEPTION 'Band Owner must transfer ownership or delete band before leaving (AC-21)'
        USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_guard_band_member_mutations
  BEFORE UPDATE OR DELETE ON public.band_members
  FOR EACH ROW EXECUTE FUNCTION public.guard_band_member_mutations();

-- Clear active_band_id immediately when membership ceases to be active (AC-20)
CREATE OR REPLACE FUNCTION public.handle_band_member_revoked()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF OLD.status = 'active' AND NEW.status <> 'active' THEN
    UPDATE public.user_preferences
    SET active_band_id = NULL
    WHERE user_id = NEW.user_id
      AND active_band_id = NEW.band_id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_band_member_status_revoked
  AFTER UPDATE ON public.band_members
  FOR EACH ROW EXECUTE FUNCTION public.handle_band_member_revoked();
