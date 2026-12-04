# BandTime — Complete PostgreSQL Database Schema (`DATABASE_SCHEMA.md`)

> **Version:** 1.0 (Pre-Implementation Review)  
> **Target Engine:** PostgreSQL 15/16 (Supabase)  
> **Scope:** Complete DDL specification for **Phases 1–4** (enums, tables, constraints, composite cross-band FKs, indexes, triggers, RLS helper functions, RLS policies, storage policies, and transactional RPC signatures).  
> **Phased Migration Note:** Tables are grouped by delivery phase (1 → 4). Cross-phase columns/FKs (such as `poll_options.song_suggestion_id` added in Phase 4) are explicitly annotated so migrations execute cleanly in order.

---

## 1. Extensions & Conventions

```sql
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;
```

**Global Conventions:**
- **Primary Keys:** `uuid DEFAULT gen_random_uuid()`.
- **Timestamps:** `timestamptz NOT NULL DEFAULT now()` (always stored in UTC).
- **Time Zones:** `text` storing valid IANA time zone names (e.g., `Europe/Belgrade`, `America/New_York`).
- **Monetary Values:** `numeric(12, 2)` paired with ISO-4217 `char(3)` currency (`CHECK (currency ~ '^[A-Z]{3}$')`).
- **Cross-Band Integrity:** Every band-scoped parent table defines `UNIQUE (band_id, id)` so child/join tables enforce composite foreign keys `(band_id, parent_id)` — making cross-band references structurally impossible at the SQL layer (AC-13).
- **RLS Default-Deny:** Every table in `public` executes `ALTER TABLE ... ENABLE ROW LEVEL SECURITY;` and `ALTER TABLE ... FORCE ROW LEVEL SECURITY;` (table owners / `SECURITY DEFINER` RPCs bypass only when explicitly intended; clients using `authenticated`/`anon` roles are strictly bounded).

---

## 2. Enum Types (Phases 1–4)

```sql
-- Phase 1: Identity, Privacy & Membership
CREATE TYPE public.band_role AS ENUM ('owner', 'admin', 'member');
CREATE TYPE public.membership_status AS ENUM ('active', 'inactive', 'left', 'removed');
CREATE TYPE public.invitation_type AS ENUM ('email', 'link');
CREATE TYPE public.invitation_status AS ENUM ('pending', 'accepted', 'declined', 'expired', 'revoked');
CREATE TYPE public.privacy_visibility AS ENUM ('private', 'band_admins', 'band_members');
CREATE TYPE public.time_format_pref AS ENUM ('12h', '24h');
CREATE TYPE public.weight_unit_pref AS ENUM ('kg', 'lb');
CREATE TYPE public.theme_pref AS ENUM ('system', 'light', 'dark');

-- Phase 2: Events, Polls & Conflicts
CREATE TYPE public.event_type AS ENUM (
  'rehearsal', 'concert_gig', 'soundcheck', 'meeting', 'recording_session', 'travel', 'other'
);
CREATE TYPE public.event_status AS ENUM ('draft', 'tentative', 'confirmed', 'completed', 'cancelled');
CREATE TYPE public.rsvp_status AS ENUM ('going', 'maybe', 'not_going', 'no_response');
CREATE TYPE public.proposal_status AS ENUM ('pending', 'approved', 'converted_to_poll', 'declined');
CREATE TYPE public.reminder_status AS ENUM ('scheduled', 'processing', 'sent', 'cancelled');
CREATE TYPE public.personal_event_category AS ENUM ('work', 'travel', 'holiday', 'personal', 'other');

CREATE TYPE public.poll_type AS ENUM (
  'date_time', 'location', 'event_option', 'general', 'song_selection'
);
CREATE TYPE public.poll_voting_mode AS ENUM ('availability', 'single_choice', 'multi_choice');
CREATE TYPE public.poll_status AS ENUM ('draft', 'open', 'closed', 'resolved', 'cancelled');
CREATE TYPE public.poll_results_visibility AS ENUM ('live', 'after_vote', 'after_close');
CREATE TYPE public.availability_vote AS ENUM ('preferred', 'available', 'maybe', 'unavailable');

CREATE TYPE public.conflict_kind AS ENUM ('overlap', 'travel_buffer');
CREATE TYPE public.conflict_severity AS ENUM ('high', 'medium', 'low');
CREATE TYPE public.schedule_item_type AS ENUM ('event', 'personal_event', 'poll_option');

-- Phase 3: Communication & Notifications
CREATE TYPE public.conversation_type AS ENUM ('general', 'announcements', 'event_discussion', 'system');
CREATE TYPE public.notification_priority AS ENUM ('high', 'normal');
CREATE TYPE public.delivery_channel AS ENUM ('push', 'email');
CREATE TYPE public.delivery_status AS ENUM ('pending', 'sending', 'sent', 'failed', 'skipped');
CREATE TYPE public.device_platform AS ENUM ('ios', 'android');
CREATE TYPE public.attachment_entity_type AS ENUM (
  'event', 'song', 'message', 'equipment_shared', 'equipment_private'
);

-- Phase 4: Equipment & Repertoire
CREATE TYPE public.equipment_category AS ENUM (
  'instruments', 'amplifiers', 'audio_equipment', 'effects', 'accessories', 'lighting', 'other'
);
CREATE TYPE public.equipment_ownership_type AS ENUM ('personal', 'band');
CREATE TYPE public.equipment_condition AS ENUM ('new', 'excellent', 'good', 'fair', 'needs_repair');
CREATE TYPE public.song_rehearsal_status AS ENUM ('new', 'in_practice', 'ready', 'archived');
CREATE TYPE public.song_suggestion_status AS ENUM ('pending', 'accepted', 'in_poll', 'declined');
CREATE TYPE public.setlist_type AS ENUM ('rehearsal', 'concert', 'other');
CREATE TYPE public.setlist_item_type AS ENUM ('song', 'break');
CREATE TYPE public.setlist_section AS ENUM ('main', 'encore');
CREATE TYPE public.studio_source AS ENUM ('osm', 'overture', 'community');
CREATE TYPE public.studio_status AS ENUM ('active', 'pending_review', 'archived');
```

---

## 3. Shared Utility Triggers & RLS Helper Functions

```sql
-- Standard updated_at trigger
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- RLS Helper: Is caller an active member of p_band_id?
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
    WHERE bm.band_id = p_band_id
      AND bm.user_id = auth.uid()
      AND bm.status = 'active'
  );
$$;

-- RLS Helper: Is caller an active Owner or Admin of p_band_id?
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
    WHERE bm.band_id = p_band_id
      AND bm.user_id = auth.uid()
      AND bm.status = 'active'
      AND bm.role IN ('owner', 'admin')
  );
$$;

-- RLS Helper: Is caller the active Owner of p_band_id?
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
    WHERE bm.band_id = p_band_id
      AND bm.user_id = auth.uid()
      AND bm.status = 'active'
      AND bm.role = 'owner'
  );
$$;

-- RLS Helper: Do caller and p_other_user_id share at least one active band?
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
      JOIN public.band_members bm2
        ON bm1.band_id = bm2.band_id
      WHERE bm1.user_id = auth.uid()
        AND bm1.status = 'active'
        AND bm2.user_id = p_other_user_id
        AND bm2.status = 'active'
    );
$$;
```

---

## 4. Phase 1 Schema — Identity, Profiles, Bands, Members, Invitations & Audit

### 4.1 `profiles` (Non-Sensitive Shared Identity)
```sql
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  first_name text NOT NULL CHECK (char_length(trim(first_name)) BETWEEN 1 AND 80),
  last_name text NOT NULL CHECK (char_length(trim(last_name)) BETWEEN 1 AND 80),
  nickname text CHECK (nickname IS NULL OR char_length(trim(nickname)) <= 60),
  avatar_path text,
  instruments text[] NOT NULL DEFAULT '{}',
  is_deleted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
```

### 4.2 `user_private_contacts` (Segregated PII — Direct Access Self-Only)
```sql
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
```

### 4.3 `user_preferences` & `user_privacy_settings`
```sql
CREATE TABLE public.user_preferences (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  time_zone text NOT NULL DEFAULT 'UTC',
  time_format public.time_format_pref NOT NULL DEFAULT '24h',
  date_format text NOT NULL DEFAULT 'YYYY-MM-DD',
  weight_unit public.weight_unit_pref NOT NULL DEFAULT 'kg',
  default_currency char(3) NOT NULL DEFAULT 'EUR' CHECK (default_currency ~ '^[A-Z]{3}$'),
  theme public.theme_pref NOT NULL DEFAULT 'system',
  locale text NOT NULL DEFAULT 'en',
  travel_buffer_minutes integer NOT NULL DEFAULT 0 CHECK (travel_buffer_minutes BETWEEN 0 AND 480),
  active_band_id uuid, -- FK added after bands table creation (ON DELETE SET NULL)
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_user_preferences_updated_at
  BEFORE UPDATE ON public.user_preferences
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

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
```

### 4.4 `bands`, `band_members`, `band_member_instruments`
```sql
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
  created_by uuid NOT NULL REFERENCES public.profiles(id),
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

CREATE TABLE public.band_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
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
    (status = 'active' AND left_at IS NULL)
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

-- Covering index for RLS helper functions
CREATE INDEX idx_band_members_active_lookup
  ON public.band_members (user_id, band_id, role)
  WHERE status = 'active';

CREATE INDEX idx_band_members_band_status
  ON public.band_members (band_id, status);

CREATE TRIGGER trg_band_members_updated_at
  BEFORE UPDATE ON public.band_members
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.band_member_instruments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL,
  band_member_id uuid NOT NULL,
  instrument_name text NOT NULL CHECK (char_length(trim(instrument_name)) BETWEEN 1 AND 80),
  is_primary boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (band_id, band_member_id) REFERENCES public.band_members(band_id, id) ON DELETE CASCADE,
  UNIQUE (band_member_id, lower(trim(instrument_name)))
);

CREATE INDEX idx_band_member_instruments_band
  ON public.band_member_instruments (band_id, band_member_id);
```

### 4.5 `band_invitations` & `audit_logs`
```sql
CREATE TABLE public.band_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  invitation_type public.invitation_type NOT NULL,
  invited_email text,
  token_hash text NOT NULL UNIQUE, -- SHA-256 hex digest of random 256-bit token
  status public.invitation_status NOT NULL DEFAULT 'pending',
  max_uses integer CHECK (max_uses IS NULL OR max_uses >= 1),
  use_count integer NOT NULL DEFAULT 0 CHECK (use_count >= 0),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
  invited_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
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

-- Prevent duplicate pending email invites to the same email in the same band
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
```

### 4.6 Phase 1 Integrity Triggers
- **`trg_auth_user_created` (`AFTER INSERT ON auth.users`):** Provisions default `profiles`, `user_private_contacts`, `user_preferences`, and `user_privacy_settings` rows atomically from `raw_user_meta_data`.
- **`trg_prevent_orphan_band_owner` (`BEFORE UPDATE OR DELETE ON public.band_members`):** Rejects changing `role` away from `'owner'` or changing `status` away from `'active'` (or deleting the row) on an active Owner unless the transaction sets a local session flag `SET LOCAL bandtime.allow_owner_transition = 'true'` (set exclusively inside `transfer_band_ownership()` and `delete_band()` RPCs) (AC-21).
- **`trg_band_member_status_revoked` (`AFTER UPDATE ON public.band_members`):** When `OLD.status = 'active'` and `NEW.status <> 'active'`:
  1. Clears `user_preferences.active_band_id` if it pointed to `NEW.band_id`.
  2. Revokes future active `equipment_band_access` rows owned by `NEW.user_id` for `NEW.band_id` (Phase 4 hook).
  3. Marks open `poll_participants` inactive for `(NEW.band_id, NEW.user_id)` and flags Admins if `is_required` was true (Phase 2 hook).
  4. Recalculates `user_conflicts` for `NEW.user_id` (Phase 2 hook).
  5. Broadcasts `membership_revoked` to private Realtime channel `user:{user_id}`.

---

## 5. Phase 2 Schema — Events, Proposals, Polls, Personal Calendar & Conflicts

### 5.1 `events`, `event_participants`, `event_proposals`, `event_reminders`
```sql
CREATE TABLE public.events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 160),
  event_type public.event_type NOT NULL,
  status public.event_status NOT NULL DEFAULT 'draft',
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  time_zone text NOT NULL,
  location_name text CHECK (location_name IS NULL OR char_length(location_name) <= 200),
  location_address text CHECK (location_address IS NULL OR char_length(location_address) <= 300),
  location_map_url text CHECK (location_map_url IS NULL OR location_map_url ~ '^https?://'),
  description text CHECK (description IS NULL OR char_length(description) <= 4000),
  source_poll_id uuid, -- FK added after polls table creation
  event_version integer NOT NULL DEFAULT 1 CHECK (event_version >= 1),
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  confirmed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  confirmed_at timestamptz,
  cancelled_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (band_id, id),
  CHECK (end_at > start_at)
);

-- Guarantees at most one event per resolved poll (AC-10, AC-22)
CREATE UNIQUE INDEX uq_events_source_poll
  ON public.events (source_poll_id)
  WHERE source_poll_id IS NOT NULL;

CREATE INDEX idx_events_band_time
  ON public.events (band_id, start_at, end_at)
  WHERE status <> 'cancelled';

CREATE INDEX idx_events_status_end
  ON public.events (status, end_at)
  WHERE status = 'confirmed';

CREATE TRIGGER trg_events_updated_at
  BEFORE UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.event_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL,
  event_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  is_required boolean NOT NULL DEFAULT false,
  rsvp_status public.rsvp_status NOT NULL DEFAULT 'no_response',
  rsvp_note text CHECK (rsvp_note IS NULL OR char_length(rsvp_note) <= 500),
  rsvp_updated_at timestamptz,
  rsvp_reset_at timestamptz,
  invited_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (band_id, event_id) REFERENCES public.events(band_id, id) ON DELETE CASCADE,
  UNIQUE (event_id, user_id)
);

CREATE INDEX idx_event_participants_user
  ON public.event_participants (user_id, event_id, rsvp_status);

CREATE INDEX idx_event_participants_band_event
  ON public.event_participants (band_id, event_id, rsvp_status);

CREATE TRIGGER trg_event_participants_updated_at
  BEFORE UPDATE ON public.event_participants
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.event_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  proposed_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 160),
  event_type public.event_type NOT NULL DEFAULT 'rehearsal',
  proposed_start_at timestamptz NOT NULL,
  proposed_end_at timestamptz NOT NULL,
  time_zone text NOT NULL,
  location_name text CHECK (location_name IS NULL OR char_length(location_name) <= 200),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 2000),
  status public.proposal_status NOT NULL DEFAULT 'pending',
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  resulting_event_id uuid,
  resulting_poll_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (proposed_end_at > proposed_start_at),
  FOREIGN KEY (band_id, resulting_event_id) REFERENCES public.events(band_id, id) ON DELETE SET NULL
);

CREATE INDEX idx_event_proposals_band_status
  ON public.event_proposals (band_id, status, created_at DESC);

CREATE TRIGGER trg_event_proposals_updated_at
  BEFORE UPDATE ON public.event_proposals
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.event_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL,
  event_id uuid NOT NULL,
  offset_minutes integer NOT NULL CHECK (offset_minutes BETWEEN 5 AND 43200), -- 5 min to 30 days
  scheduled_for timestamptz NOT NULL,
  event_version integer NOT NULL CHECK (event_version >= 1),
  status public.reminder_status NOT NULL DEFAULT 'scheduled',
  idempotency_key text NOT NULL UNIQUE,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (band_id, event_id) REFERENCES public.events(band_id, id) ON DELETE CASCADE
);

CREATE INDEX idx_event_reminders_due
  ON public.event_reminders (scheduled_for)
  WHERE status = 'scheduled';

CREATE INDEX idx_event_reminders_event_status
  ON public.event_reminders (event_id, status);
```

### 5.2 `polls`, `poll_options`, `poll_participants`, `poll_votes`
```sql
CREATE TABLE public.polls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 160),
  description text CHECK (description IS NULL OR char_length(description) <= 2000),
  poll_type public.poll_type NOT NULL,
  voting_mode public.poll_voting_mode NOT NULL,
  status public.poll_status NOT NULL DEFAULT 'draft',
  target_all_members boolean NOT NULL DEFAULT true,
  min_attendance integer CHECK (min_attendance IS NULL OR min_attendance >= 1),
  allow_vote_changes boolean NOT NULL DEFAULT true,
  results_visibility public.poll_results_visibility NOT NULL DEFAULT 'live',
  deadline_at timestamptz,
  linked_event_id uuid,
  resolved_option_id uuid, -- FK added after poll_options creation
  resolved_event_id uuid,
  resolved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolved_at timestamptz,
  resolution_idempotency_key text UNIQUE,
  opened_at timestamptz,
  closed_at timestamptz,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (band_id, id),
  FOREIGN KEY (band_id, linked_event_id) REFERENCES public.events(band_id, id) ON DELETE SET NULL,
  FOREIGN KEY (band_id, resolved_event_id) REFERENCES public.events(band_id, id) ON DELETE SET NULL,
  CHECK (
    (poll_type IN ('date_time', 'event_option') AND voting_mode = 'availability')
    OR (poll_type IN ('general', 'song_selection') AND voting_mode IN ('single_choice', 'multi_choice'))
    OR (poll_type = 'location')
  )
);

ALTER TABLE public.events
  ADD CONSTRAINT fk_events_source_poll
  FOREIGN KEY (band_id, source_poll_id) REFERENCES public.polls(band_id, id) ON DELETE SET NULL;

ALTER TABLE public.event_proposals
  ADD CONSTRAINT fk_event_proposals_poll
  FOREIGN KEY (band_id, resulting_poll_id) REFERENCES public.polls(band_id, id) ON DELETE SET NULL;

CREATE INDEX idx_polls_band_status
  ON public.polls (band_id, status, deadline_at);

CREATE INDEX idx_polls_open_deadline
  ON public.polls (deadline_at)
  WHERE status = 'open' AND deadline_at IS NOT NULL;

CREATE TRIGGER trg_polls_updated_at
  BEFORE UPDATE ON public.polls
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.poll_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL,
  poll_id uuid NOT NULL,
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  label text NOT NULL CHECK (char_length(trim(label)) BETWEEN 1 AND 200),
  start_at timestamptz,
  end_at timestamptz,
  time_zone text,
  location_name text CHECK (location_name IS NULL OR char_length(location_name) <= 200),
  location_address text CHECK (location_address IS NULL OR char_length(location_address) <= 300),
  location_map_url text CHECK (location_map_url IS NULL OR location_map_url ~ '^https?://'),
  song_suggestion_id uuid, -- Composite FK to song_suggestions(band_id, id) added in Phase 4
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (band_id, poll_id) REFERENCES public.polls(band_id, id) ON DELETE CASCADE,
  UNIQUE (band_id, poll_id, id),
  CHECK (
    (start_at IS NULL AND end_at IS NULL)
    OR (start_at IS NOT NULL AND end_at IS NOT NULL AND end_at > start_at)
  )
);

ALTER TABLE public.polls
  ADD CONSTRAINT fk_polls_resolved_option
  FOREIGN KEY (band_id, id, resolved_option_id)
  REFERENCES public.poll_options(band_id, poll_id, id) ON DELETE SET NULL;

CREATE INDEX idx_poll_options_poll_order
  ON public.poll_options (poll_id, sort_order, id);

CREATE INDEX idx_poll_options_time
  ON public.poll_options (start_at, end_at)
  WHERE start_at IS NOT NULL;

CREATE TRIGGER trg_poll_options_updated_at
  BEFORE UPDATE ON public.poll_options
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.poll_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL,
  poll_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  is_required boolean NOT NULL DEFAULT false,
  was_required boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (band_id, poll_id) REFERENCES public.polls(band_id, id) ON DELETE CASCADE,
  UNIQUE (poll_id, user_id),
  UNIQUE (band_id, poll_id, id)
);

CREATE INDEX idx_poll_participants_user_active
  ON public.poll_participants (user_id, poll_id)
  WHERE is_active = true;

CREATE TABLE public.poll_votes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL,
  poll_id uuid NOT NULL,
  option_id uuid NOT NULL,
  participant_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  availability public.availability_vote,
  weight smallint NOT NULL CHECK (weight BETWEEN 0 AND 3),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (band_id, poll_id, option_id) REFERENCES public.poll_options(band_id, poll_id, id) ON DELETE CASCADE,
  FOREIGN KEY (band_id, poll_id, participant_id) REFERENCES public.poll_participants(band_id, poll_id, id) ON DELETE CASCADE,
  -- One vote per participant per option (§6, §11, AC-06)
  UNIQUE (option_id, participant_id),
  CHECK (
    (availability = 'preferred' AND weight = 3)
    OR (availability = 'available' AND weight = 2)
    OR (availability = 'maybe' AND weight = 1)
    OR (availability = 'unavailable' AND weight = 0)
    OR (availability IS NULL AND weight = 1) -- single_choice / multi_choice selection
  )
);

CREATE INDEX idx_poll_votes_poll_option
  ON public.poll_votes (poll_id, option_id);

CREATE INDEX idx_poll_votes_poll_user
  ON public.poll_votes (poll_id, user_id);

CREATE TRIGGER trg_poll_votes_updated_at
  BEFORE UPDATE ON public.poll_votes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
```

### 5.3 `personal_events` & `user_conflicts`
```sql
CREATE TABLE public.personal_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 160),
  category public.personal_event_category NOT NULL DEFAULT 'personal',
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  time_zone text NOT NULL,
  is_busy boolean NOT NULL DEFAULT true,
  notes text CHECK (notes IS NULL OR char_length(notes) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_at > start_at)
);

CREATE INDEX idx_personal_events_user_time
  ON public.personal_events (user_id, start_at, end_at);

CREATE TRIGGER trg_personal_events_updated_at
  BEFORE UPDATE ON public.personal_events
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.user_conflicts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  conflict_kind public.conflict_kind NOT NULL,
  severity public.conflict_severity NOT NULL,
  item_a_type public.schedule_item_type NOT NULL,
  item_a_id uuid NOT NULL,
  item_b_type public.schedule_item_type NOT NULL,
  item_b_id uuid NOT NULL,
  overlap_start_at timestamptz,
  overlap_end_at timestamptz,
  gap_minutes integer CHECK (gap_minutes IS NULL OR gap_minutes >= 0),
  fingerprint text NOT NULL,
  notified_severity public.conflict_severity,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- Canonical ordering prevents duplicate (A,B) and (B,A) rows
  CHECK (
    (item_a_type::text < item_b_type::text)
    OR (item_a_type = item_b_type AND item_a_id < item_b_id)
  ),
  UNIQUE (user_id, item_a_type, item_a_id, item_b_type, item_b_id)
);

CREATE INDEX idx_user_conflicts_user_severity
  ON public.user_conflicts (user_id, severity, updated_at DESC);

CREATE TRIGGER trg_user_conflicts_updated_at
  BEFORE UPDATE ON public.user_conflicts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
```

### 5.4 Phase 2 Integrity Triggers
- **`trg_validate_event_participant_member` (`BEFORE INSERT ON event_participants`):** Verifies `user_id` is an active member of `NEW.band_id` (prevents cross-band member injection).
- **`trg_event_material_change_and_cancel` (`BEFORE/AFTER UPDATE ON events`):**
  - Rejects editing `start_at`, `end_at`, or `status` once `OLD.status IN ('completed', 'cancelled')`.
  - When `OLD.status = 'confirmed'` and `NEW.status = 'confirmed'` and any of `(start_at, end_at, time_zone, location_name, location_address)` changes: increments `event_version`, resets `event_participants.rsvp_status = 'no_response'` & `rsvp_reset_at = now()`, reschedules `event_reminders` if `start_at` changed, recalculates conflicts for all invitees, writes `audit_logs`, and enqueues high-priority notifications (AC-14).
  - When `NEW.status = 'cancelled'` (from `tentative`/`confirmed`): cancels all `scheduled` `event_reminders`, recalculates conflicts for all invitees, writes `audit_logs`, and enqueues high-priority notifications (AC-19).
- **`trg_validate_poll_vote` (`BEFORE INSERT OR UPDATE ON poll_votes`):**
  - Verifies `poll_participants.user_id = NEW.user_id` and `is_active = true`.
  - Verifies `polls.status = 'open'` and `(polls.deadline_at IS NULL OR now() < polls.deadline_at)` (AC-23).
  - On `UPDATE`, rejects if `polls.allow_vote_changes = false`.
  - For `voting_mode = 'availability'`, requires `NEW.availability IS NOT NULL`; for `single_choice`/`multi_choice`, requires `NEW.availability IS NULL AND NEW.weight = 1`.
  - For `voting_mode = 'single_choice'`, deletes or rejects any other vote by the same `participant_id` on the same `poll_id` (enforced inside `submit_poll_vote()` RPC + trigger check).
- **`trg_prevent_publish_poll_without_two_options` (`BEFORE UPDATE ON polls`):** Rejects transitioning `draft → open` if `poll_options` count `< 2`, or if a scheduling poll has options missing `start_at`/`end_at`.

---

## 6. Phase 3 Schema — Messaging, Notifications, Device Tokens & Attachments

```sql
CREATE TABLE public.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  conversation_type public.conversation_type NOT NULL,
  event_id uuid,
  title text CHECK (title IS NULL OR char_length(title) <= 160),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (band_id, id),
  FOREIGN KEY (band_id, event_id) REFERENCES public.events(band_id, id) ON DELETE CASCADE,
  CHECK (
    (conversation_type = 'event_discussion' AND event_id IS NOT NULL)
    OR (conversation_type <> 'event_discussion' AND event_id IS NULL)
  )
);

-- Exactly one General, Announcements, and System channel per band
CREATE UNIQUE INDEX uq_conversations_band_singleton
  ON public.conversations (band_id, conversation_type)
  WHERE conversation_type IN ('general', 'announcements', 'system');

-- At most one Event Discussion channel per event
CREATE UNIQUE INDEX uq_conversations_event
  ON public.conversations (event_id)
  WHERE event_id IS NOT NULL;

CREATE TABLE public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL,
  conversation_id uuid NOT NULL,
  sender_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  body text CHECK (body IS NULL OR char_length(body) <= 5000),
  reply_to_message_id uuid,
  is_pinned boolean NOT NULL DEFAULT false,
  pinned_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  pinned_at timestamptz,
  system_entity_type text,
  system_entity_id uuid,
  edited_at timestamptz,
  deleted_at timestamptz,
  deleted_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (band_id, conversation_id, id),
  FOREIGN KEY (band_id, conversation_id) REFERENCES public.conversations(band_id, id) ON DELETE CASCADE,
  FOREIGN KEY (band_id, conversation_id, reply_to_message_id)
    REFERENCES public.messages(band_id, conversation_id, id) ON DELETE SET NULL
);

CREATE INDEX idx_messages_conversation_created
  ON public.messages (conversation_id, created_at DESC, id);

CREATE INDEX idx_messages_pinned
  ON public.messages (conversation_id, pinned_at DESC)
  WHERE is_pinned = true AND deleted_at IS NULL;

CREATE TABLE public.message_reactions (
  message_id uuid NOT NULL,
  band_id uuid NOT NULL,
  conversation_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  emoji text NOT NULL CHECK (char_length(trim(emoji)) BETWEEN 1 AND 16),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id, emoji),
  FOREIGN KEY (band_id, conversation_id, message_id)
    REFERENCES public.messages(band_id, conversation_id, id) ON DELETE CASCADE
);

CREATE INDEX idx_message_reactions_message
  ON public.message_reactions (message_id);

-- High-water mark read state per user per conversation (scales O(users x channels))
CREATE TABLE public.message_reads (
  conversation_id uuid NOT NULL,
  band_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  last_read_message_id uuid,
  last_read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, user_id),
  FOREIGN KEY (band_id, conversation_id) REFERENCES public.conversations(band_id, id) ON DELETE CASCADE,
  FOREIGN KEY (band_id, conversation_id, last_read_message_id)
    REFERENCES public.messages(band_id, conversation_id, id) ON DELETE SET NULL
);

CREATE INDEX idx_message_reads_user
  ON public.message_reads (user_id, band_id);

CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  band_id uuid REFERENCES public.bands(id) ON DELETE CASCADE,
  priority public.notification_priority NOT NULL DEFAULT 'normal',
  category text NOT NULL, -- invitation, event_confirm, event_change, event_cancel, reminder, conflict, announcement, poll_open, poll_deadline, poll_resolved, rsvp_change, message, setlist_update, equipment_assign
  title text NOT NULL CHECK (char_length(title) <= 160),
  body text NOT NULL CHECK (char_length(body) <= 500),
  entity_type text,
  entity_id uuid,
  deep_link text,
  dedup_key text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uq_notifications_dedup_key
  ON public.notifications (dedup_key)
  WHERE dedup_key IS NOT NULL;

CREATE INDEX idx_notifications_user_unread
  ON public.notifications (user_id, created_at DESC)
  WHERE read_at IS NULL;

CREATE INDEX idx_notifications_user_all
  ON public.notifications (user_id, created_at DESC);

CREATE TABLE public.notification_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id uuid NOT NULL REFERENCES public.notifications(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  channel public.delivery_channel NOT NULL,
  status public.delivery_status NOT NULL DEFAULT 'pending',
  expo_ticket_id text,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_retry_at timestamptz NOT NULL DEFAULT now(),
  error_message text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (notification_id, channel)
);

CREATE INDEX idx_notification_deliveries_queue
  ON public.notification_deliveries (next_retry_at)
  WHERE status IN ('pending', 'failed') AND attempts < 5;

CREATE TABLE public.notification_preferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  band_id uuid REFERENCES public.bands(id) ON DELETE CASCADE, -- NULL = global default
  push_enabled boolean NOT NULL DEFAULT true,
  chat_muted boolean NOT NULL DEFAULT false,
  critical_alerts_enabled boolean NOT NULL DEFAULT true,
  poll_notifications_enabled boolean NOT NULL DEFAULT true,
  event_notifications_enabled boolean NOT NULL DEFAULT true,
  setlist_notifications_enabled boolean NOT NULL DEFAULT true,
  equipment_notifications_enabled boolean NOT NULL DEFAULT true,
  default_reminder_offsets integer[] NOT NULL DEFAULT '{1440, 120}',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uq_notification_prefs_global
  ON public.notification_preferences (user_id)
  WHERE band_id IS NULL;

CREATE UNIQUE INDEX uq_notification_prefs_band
  ON public.notification_preferences (user_id, band_id)
  WHERE band_id IS NOT NULL;

CREATE TRIGGER trg_notification_preferences_updated_at
  BEFORE UPDATE ON public.notification_preferences
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.device_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  expo_push_token text NOT NULL CHECK (char_length(trim(expo_push_token)) BETWEEN 10 AND 255),
  platform public.device_platform NOT NULL,
  device_name text CHECK (device_name IS NULL OR char_length(device_name) <= 120),
  is_active boolean NOT NULL DEFAULT true,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, expo_push_token)
);

CREATE INDEX idx_device_tokens_active_user
  ON public.device_tokens (user_id)
  WHERE is_active = true;

CREATE TABLE public.attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid REFERENCES public.bands(id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  entity_type public.attachment_entity_type NOT NULL,
  entity_id uuid NOT NULL,
  storage_bucket text NOT NULL,
  storage_path text NOT NULL UNIQUE,
  file_name text NOT NULL CHECK (char_length(trim(file_name)) BETWEEN 1 AND 255),
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 10485760), -- 10 MB limit
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_attachments_entity
  ON public.attachments (entity_type, entity_id);
```

### 6.1 Phase 3 Triggers & Helpers
- **`trg_band_create_default_channels` (`AFTER INSERT ON bands`):** Auto-creates `general`, `announcements`, and `system` conversations for every new band.
- **`public.can_access_conversation(p_conversation_id uuid)`:**
  - Checks active membership in `conversations.band_id`.
  - If `conversation_type = 'event_discussion'`, additionally requires `public.is_band_admin(band_id)` OR `EXISTS (SELECT 1 FROM event_participants WHERE event_id = c.event_id AND user_id = auth.uid())`.

---

## 7. Phase 4 Schema — Equipment, Sharing, Songs & Setlists

### 7.1 `equipment`, `equipment_private_details`, `equipment_band_access`, `event_equipment`
```sql
CREATE TABLE public.equipment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ownership_type public.equipment_ownership_type NOT NULL,
  owner_user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  owner_band_id uuid REFERENCES public.bands(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 160),
  category public.equipment_category NOT NULL,
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity >= 1),
  has_serial_number boolean NOT NULL DEFAULT false,
  brand text CHECK (brand IS NULL OR char_length(brand) <= 100),
  model text CHECK (model IS NULL OR char_length(model) <= 100),
  color text CHECK (color IS NULL OR char_length(color) <= 80),
  weight_kg numeric(8, 3) CHECK (weight_kg IS NULL OR weight_kg >= 0),
  length_cm numeric(8, 2) CHECK (length_cm IS NULL OR length_cm >= 0),
  width_cm numeric(8, 2) CHECK (width_cm IS NULL OR width_cm >= 0),
  height_cm numeric(8, 2) CHECK (height_cm IS NULL OR height_cm >= 0),
  condition public.equipment_condition,
  storage_location text CHECK (storage_location IS NULL OR char_length(storage_location) <= 200),
  photo_path text,
  notes text CHECK (notes IS NULL OR char_length(notes) <= 2000),
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- Owned by exactly one user OR exactly one band (§11)
  CHECK (
    (ownership_type = 'personal' AND owner_user_id IS NOT NULL AND owner_band_id IS NULL)
    OR (ownership_type = 'band' AND owner_band_id IS NOT NULL AND owner_user_id IS NULL)
  ),
  -- Serialized physical items must have quantity = 1 (§8)
  CHECK (NOT has_serial_number OR quantity = 1)
);

CREATE INDEX idx_equipment_owner_user
  ON public.equipment (owner_user_id)
  WHERE owner_user_id IS NOT NULL;

CREATE INDEX idx_equipment_owner_band
  ON public.equipment (owner_band_id)
  WHERE owner_band_id IS NOT NULL;

CREATE TRIGGER trg_equipment_updated_at
  BEFORE UPDATE ON public.equipment
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Segregated private/financial details (strict RLS: owner or band admin only)
CREATE TABLE public.equipment_private_details (
  equipment_id uuid PRIMARY KEY REFERENCES public.equipment(id) ON DELETE CASCADE,
  serial_number text CHECK (serial_number IS NULL OR char_length(trim(serial_number)) <= 120),
  purchase_date date,
  purchase_price numeric(12, 2) CHECK (purchase_price IS NULL OR purchase_price >= 0),
  estimated_value numeric(12, 2) CHECK (estimated_value IS NULL OR estimated_value >= 0),
  currency char(3) CHECK (currency IS NULL OR currency ~ '^[A-Z]{3}$'),
  invoice_attachment_id uuid REFERENCES public.attachments(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- Currency required whenever any monetary value exists (§8)
  CHECK (
    (purchase_price IS NULL AND estimated_value IS NULL)
    OR currency IS NOT NULL
  )
);

CREATE TRIGGER trg_equipment_private_details_updated_at
  BEFORE UPDATE ON public.equipment_private_details
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.equipment_band_access (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  equipment_id uuid NOT NULL REFERENCES public.equipment(id) ON DELETE CASCADE,
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  granted_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  share_serial_number boolean NOT NULL DEFAULT false,
  share_financials boolean NOT NULL DEFAULT false,
  share_invoices boolean NOT NULL DEFAULT false,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- One active sharing record per (personal equipment, band) (AC-15)
CREATE UNIQUE INDEX uq_equipment_band_access_active
  ON public.equipment_band_access (equipment_id, band_id)
  WHERE revoked_at IS NULL;

CREATE INDEX idx_equipment_band_access_band
  ON public.equipment_band_access (band_id, equipment_id)
  WHERE revoked_at IS NULL;

CREATE TRIGGER trg_equipment_band_access_updated_at
  BEFORE UPDATE ON public.equipment_band_access
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.event_equipment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL,
  event_id uuid NOT NULL,
  equipment_id uuid REFERENCES public.equipment(id) ON DELETE SET NULL,
  -- Non-private historical snapshot preserved if sharing is revoked or item deleted (§8, AC-16)
  equipment_name_snapshot text NOT NULL,
  category_snapshot public.equipment_category NOT NULL,
  quantity_assigned integer NOT NULL DEFAULT 1 CHECK (quantity_assigned >= 1),
  responsible_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  is_packed boolean NOT NULL DEFAULT false,
  packed_at timestamptz,
  packed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes text CHECK (notes IS NULL OR char_length(notes) <= 500),
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (band_id, event_id) REFERENCES public.events(band_id, id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX uq_event_equipment_active
  ON public.event_equipment (event_id, equipment_id)
  WHERE equipment_id IS NOT NULL AND revoked_at IS NULL;

CREATE INDEX idx_event_equipment_equipment
  ON public.event_equipment (equipment_id)
  WHERE equipment_id IS NOT NULL AND revoked_at IS NULL;

CREATE TRIGGER trg_event_equipment_updated_at
  BEFORE UPDATE ON public.event_equipment
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
```

### 7.2 `songs`, `song_suggestions`, `setlists`, `setlist_items`, `event_setlists`
```sql
CREATE TABLE public.songs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 160),
  rehearsal_status public.song_rehearsal_status NOT NULL DEFAULT 'new',
  artist text CHECK (artist IS NULL OR char_length(artist) <= 140),
  version_arrangement text CHECK (version_arrangement IS NULL OR char_length(version_arrangement) <= 140),
  duration_seconds integer CHECK (duration_seconds IS NULL OR duration_seconds > 0),
  musical_key text CHECK (musical_key IS NULL OR char_length(musical_key) <= 20),
  tempo_bpm integer CHECK (tempo_bpm IS NULL OR tempo_bpm BETWEEN 20 AND 350),
  time_signature text CHECK (time_signature IS NULL OR char_length(time_signature) <= 16),
  tuning text CHECK (tuning IS NULL OR char_length(tuning) <= 40),
  lead_vocal text CHECK (lead_vocal IS NULL OR char_length(lead_vocal) <= 100),
  lyrics_notes text,
  chord_sheet text,
  reference_links jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (band_id, id)
);

CREATE INDEX idx_songs_band_status
  ON public.songs (band_id, rehearsal_status, lower(title));

CREATE TRIGGER trg_songs_updated_at
  BEFORE UPDATE ON public.songs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.song_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  suggested_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 160),
  artist text CHECK (artist IS NULL OR char_length(artist) <= 140),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 2000),
  reference_links jsonb NOT NULL DEFAULT '[]'::jsonb,
  status public.song_suggestion_status NOT NULL DEFAULT 'pending',
  created_song_id uuid,
  poll_id uuid,
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (band_id, id),
  FOREIGN KEY (band_id, created_song_id) REFERENCES public.songs(band_id, id) ON DELETE SET NULL,
  FOREIGN KEY (band_id, poll_id) REFERENCES public.polls(band_id, id) ON DELETE SET NULL
);

-- Cross-phase FK added in Phase 4 migration
ALTER TABLE public.poll_options
  ADD CONSTRAINT fk_poll_options_song_suggestion
  FOREIGN KEY (band_id, song_suggestion_id)
  REFERENCES public.song_suggestions(band_id, id) ON DELETE SET NULL;

CREATE INDEX idx_song_suggestions_band_status
  ON public.song_suggestions (band_id, status, created_at DESC);

CREATE TRIGGER trg_song_suggestions_updated_at
  BEFORE UPDATE ON public.song_suggestions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.setlists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 160),
  description text CHECK (description IS NULL OR char_length(description) <= 2000),
  setlist_type public.setlist_type NOT NULL DEFAULT 'concert',
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (band_id, id)
);

CREATE INDEX idx_setlists_band
  ON public.setlists (band_id, updated_at DESC);

CREATE TRIGGER trg_setlists_updated_at
  BEFORE UPDATE ON public.setlists
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.setlist_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL,
  setlist_id uuid NOT NULL,
  position integer NOT NULL CHECK (position >= 0),
  item_type public.setlist_item_type NOT NULL DEFAULT 'song',
  section public.setlist_section NOT NULL DEFAULT 'main',
  song_id uuid,
  is_medley boolean NOT NULL DEFAULT false,
  medley_group_id uuid,
  medley_name text CHECK (medley_name IS NULL OR char_length(medley_name) <= 120),
  transition_note text CHECK (transition_note IS NULL OR char_length(transition_note) <= 120),
  label text CHECK (label IS NULL OR char_length(label) <= 160),
  duration_seconds integer CHECK (duration_seconds IS NULL OR duration_seconds > 0),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (band_id, setlist_id) REFERENCES public.setlists(band_id, id) ON DELETE CASCADE,
  FOREIGN KEY (band_id, song_id) REFERENCES public.songs(band_id, id) ON DELETE RESTRICT,
  CONSTRAINT uq_setlist_items_position UNIQUE (setlist_id, position) DEFERRABLE INITIALLY DEFERRED,
  CHECK (
    (item_type = 'song' AND song_id IS NOT NULL)
    OR (item_type = 'break' AND song_id IS NULL AND label IS NOT NULL AND is_medley = false)
  ),
  CHECK (NOT is_medley OR medley_group_id IS NOT NULL)
);

CREATE INDEX idx_setlist_items_setlist_pos
  ON public.setlist_items (setlist_id, position);

CREATE TABLE public.event_setlists (
  band_id uuid NOT NULL,
  event_id uuid NOT NULL,
  setlist_id uuid NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  linked_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  linked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, setlist_id),
  FOREIGN KEY (band_id, event_id) REFERENCES public.events(band_id, id) ON DELETE CASCADE,
  FOREIGN KEY (band_id, setlist_id) REFERENCES public.setlists(band_id, id) ON DELETE CASCADE
);

CREATE INDEX idx_event_setlists_setlist
  ON public.event_setlists (setlist_id);

-- Coalesces rapid setlist edits for 3 min before notifying upcoming-event members (AC-17)
CREATE TABLE public.setlist_notification_debounce (
  setlist_id uuid PRIMARY KEY REFERENCES public.setlists(id) ON DELETE CASCADE,
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  last_edited_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  notify_after timestamptz NOT NULL
);

-- Shared global Rehearsal Studios directory (OpenStreetMap/Overture quarterly sync + community additions)
CREATE TABLE public.rehearsal_studios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source public.studio_source NOT NULL DEFAULT 'community',
  external_id text, -- OSM node/way ID or Overture GERS ID for idempotent quarterly upsert
  status public.studio_status NOT NULL DEFAULT 'active',
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 160),
  country_region text NOT NULL CHECK (char_length(trim(country_region)) BETWEEN 1 AND 100),
  city text NOT NULL CHECK (char_length(trim(city)) BETWEEN 1 AND 100),
  neighborhood text CHECK (neighborhood IS NULL OR char_length(trim(neighborhood)) <= 120),
  address text CHECK (address IS NULL OR char_length(address) <= 300),
  latitude double precision CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
  longitude double precision CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180),
  map_url text CHECK (map_url IS NULL OR map_url ~ '^https?://'),
  phone text CHECK (phone IS NULL OR char_length(phone) <= 60),
  website_url text CHECK (website_url IS NULL OR website_url ~ '^https?://'),
  opening_hours text CHECK (opening_hours IS NULL OR char_length(opening_hours) <= 200),
  hourly_rate numeric(10, 2) CHECK (hourly_rate IS NULL OR hourly_rate >= 0),
  currency char(3) CHECK (currency IS NULL OR currency ~ '^[A-Z]{3}$'),
  room_count integer CHECK (room_count IS NULL OR room_count >= 1),
  backline_notes text CHECK (backline_notes IS NULL OR char_length(backline_notes) <= 1000),
  parking_notes text CHECK (parking_notes IS NULL OR char_length(parking_notes) <= 300),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  last_synced_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (hourly_rate IS NULL OR currency IS NOT NULL)
);

CREATE UNIQUE INDEX uq_rehearsal_studios_external
  ON public.rehearsal_studios (source, external_id)
  WHERE external_id IS NOT NULL;

CREATE INDEX idx_rehearsal_studios_location
  ON public.rehearsal_studios (lower(country_region), lower(city), lower(COALESCE(neighborhood, '')))
  WHERE status = 'active';

CREATE TRIGGER trg_rehearsal_studios_updated_at
  BEFORE UPDATE ON public.rehearsal_studios
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
```

### 7.3 Phase 4 Integrity Triggers
- **`trg_sync_equipment_serial_flag` (`BEFORE INSERT OR UPDATE ON equipment_private_details`):** Updates `equipment.has_serial_number = (NEW.serial_number IS NOT NULL)`; fails if `equipment.quantity > 1` and `NEW.serial_number IS NOT NULL`.
- **`trg_limit_equipment_photos` (`BEFORE INSERT ON attachments`):** Enforces a hard server-side maximum of **5 photo attachments** (`mime_type LIKE 'image/%'`) per `equipment` item (`entity_type IN ('equipment_shared', 'equipment_private')`); automatically sets `equipment.photo_path` to the first uploaded photo if none is set yet.
- **`trg_validate_equipment_band_access` (`BEFORE INSERT ON equipment_band_access`):** Verifies the equipment is `ownership_type = 'personal'`, `owner_user_id = NEW.granted_by`, and `granted_by` is an active member of `NEW.band_id`.
- **`trg_equipment_access_revoked` (`AFTER UPDATE ON equipment_band_access`):** When `OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL`, marks `event_equipment.revoked_at = now()` for future (`start_at > now()`) band events referencing that item, writes `audit_logs`, and notifies event Admins without leaking private owner details (AC-16).
- **`trg_validate_event_equipment` (`BEFORE INSERT OR UPDATE ON event_equipment`):** Verifies `equipment_id` is either owned by `NEW.band_id` OR has an active `equipment_band_access` record for `NEW.band_id`; validates `quantity_assigned <= equipment.quantity`; snapshots `equipment_name_snapshot` and `category_snapshot`.
- **`trg_setlist_changed_enqueue_debounce` (`AFTER INSERT OR UPDATE OR DELETE ON setlist_items`):** Upserts `setlist_notification_debounce (setlist_id, notify_after = now() + interval '3 minutes')` whenever linked to any upcoming (`start_at > now()`) `tentative`/`confirmed` event (AC-17).

---

## 8. Row-Level Security (RLS) Policy Matrix (Phases 1–4)

Every table below enables `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`. Policies target role `authenticated` (`anon` has zero access to all application tables).

| Table | `SELECT` | `INSERT` | `UPDATE` | `DELETE` |
|---|---|---|---|---|
| **`profiles`** | `id = auth.uid() OR shares_active_band_with(id)` | Trigger only | `id = auth.uid()` | Auth cascade only |
| **`user_private_contacts`** | `user_id = auth.uid()` *(bandmates use privacy-enforcing RPC)* | Trigger only | `user_id = auth.uid()` | Auth cascade only |
| **`user_preferences`** | `user_id = auth.uid()` | Trigger only | `user_id = auth.uid()` | Auth cascade only |
| **`user_privacy_settings`** | `user_id = auth.uid()` | Trigger only | `user_id = auth.uid()` | Auth cascade only |
| **`bands`** | `deleted_at IS NULL AND is_band_member(id)` | Via `create_band()` RPC | `is_band_admin(id) AND deleted_at IS NULL` | Via `delete_band()` RPC (`is_band_owner`) |
| **`band_members`** | `is_band_member(band_id) OR user_id = auth.uid()` | Via `create_band()` / `accept_invitation()` RPC | Own `musical_roles` OR via Admin/Owner RPCs (`update_member_role`, `remove_band_member`, `leave_band`, `transfer_band_ownership`) | Denied (preserve history via status) |
| **`band_member_instruments`** | `is_band_member(band_id)` | Own active `band_member` OR `is_band_admin(band_id)` | Own active `band_member` OR `is_band_admin(band_id)` | Own active `band_member` OR `is_band_admin(band_id)` |
| **`band_invitations`** | `is_band_admin(band_id)` *(invitees preview/accept via token-checked RPC)* | `is_band_admin(band_id)` | `is_band_admin(band_id)` (revoke/resend) | Denied (audit history preserved) |
| **`audit_logs`** | `band_id IS NOT NULL AND is_band_admin(band_id)` | `SECURITY DEFINER` triggers/RPCs only | Denied (immutable) | Denied (immutable) |
| **`events`** | `is_band_member(band_id) AND (status <> 'draft' OR is_band_admin(band_id))` | `is_band_admin(band_id)` | `is_band_admin(band_id)` | `is_band_admin(band_id) AND status = 'draft'` *(published events are cancelled, not deleted)* |
| **`event_participants`** | `is_band_member(band_id)` (if event visible) | `is_band_admin(band_id)` | `is_band_admin(band_id)` OR (`user_id = auth.uid()` updating only `rsvp_status` via RPC) | `is_band_admin(band_id)` |
| **`event_proposals`** | `is_band_admin(band_id) OR (is_band_member(band_id) AND proposed_by = auth.uid())` | `is_band_member(band_id) AND proposed_by = auth.uid()` | `is_band_admin(band_id)` OR (`proposed_by = auth.uid() AND status = 'pending'`) | `proposed_by = auth.uid() AND status = 'pending'` |
| **`event_reminders`** | `is_band_member(band_id)` | `is_band_admin(band_id)` / triggers | `is_band_admin(band_id)` / cron | `is_band_admin(band_id)` |
| **`personal_events`** | `user_id = auth.uid()` | `user_id = auth.uid()` | `user_id = auth.uid()` | `user_id = auth.uid()` |
| **`user_conflicts`** | `user_id = auth.uid()` | Conflict engine RPC/triggers only | Conflict engine RPC/triggers only | Conflict engine RPC/triggers only |
| **`polls`** | `is_band_member(band_id) AND (status <> 'draft' OR is_band_admin(band_id))` | `is_band_admin(band_id)` | `is_band_admin(band_id)` | `is_band_admin(band_id) AND status = 'draft'` |
| **`poll_options`** | Poll is visible to caller | `is_band_admin(band_id)` | `is_band_admin(band_id)` | `is_band_admin(band_id) AND poll.status = 'draft'` |
| **`poll_participants`** | Poll is visible to caller | `is_band_admin(band_id)` | `is_band_admin(band_id)` | `is_band_admin(band_id) AND poll.status = 'draft'` |
| **`poll_votes`** | `user_id = auth.uid()` OR (`is_band_member(band_id)` AND server-side `can_view_poll_results(poll_id, auth.uid())` is true) | Via `submit_poll_vote()` or strict RLS (`user_id = auth.uid() AND poll open & before deadline`) | `user_id = auth.uid() AND allow_vote_changes AND poll open & before deadline` | `user_id = auth.uid() AND allow_vote_changes AND poll open & before deadline` |
| **`conversations`** | `can_access_conversation(id)` | Triggers / `is_band_admin(band_id)` | `is_band_admin(band_id)` | Cascade only |
| **`messages`** | `can_access_conversation(conversation_id)` | `can_access_conversation(conversation_id) AND sender_id = auth.uid()` AND (`type <> 'system'`) AND (`type <> 'announcements' OR is_band_admin(band_id)`) | `sender_id = auth.uid()` (body/soft-delete) OR `is_band_admin(band_id)` (pin/moderate) | Denied (soft-delete only) |
| **`message_reactions`** | `can_access_conversation(conversation_id)` | `can_access_conversation(conversation_id) AND user_id = auth.uid()` | Denied | `user_id = auth.uid()` |
| **`message_reads`** | `user_id = auth.uid()` | `user_id = auth.uid() AND can_access_conversation(conversation_id)` | `user_id = auth.uid()` | `user_id = auth.uid()` |
| **`notifications`** | `user_id = auth.uid()` | Triggers / RPCs only | `user_id = auth.uid()` (`read_at` only) | `user_id = auth.uid()` |
| **`notification_deliveries`** | Denied to clients (`service_role` only) | `service_role` / triggers | `service_role` | `service_role` |
| **`notification_preferences`** | `user_id = auth.uid()` | `user_id = auth.uid()` | `user_id = auth.uid()` | `user_id = auth.uid()` |
| **`device_tokens`** | `user_id = auth.uid()` | `user_id = auth.uid()` | `user_id = auth.uid()` | `user_id = auth.uid()` |
| **`attachments`** | Owner OR active member with access to parent entity (private equipment files = owner / permitted only) | Owner with write access to parent entity | Denied | Owner OR `is_band_admin(band_id)` |
| **`equipment`** | `owner_user_id = auth.uid()` OR (`ownership_type = 'band' AND is_band_member(owner_band_id)`) OR active `equipment_band_access` for a band caller belongs to | (`personal` & `owner_user_id = auth.uid()`) OR (`band` & `is_band_admin(owner_band_id)`) | Same as INSERT | Same as INSERT |
| **`equipment_private_details`** | Personal owner OR Band Admin/Owner for band-owned gear *(shared permitted fields exposed via RPC)* | Personal owner OR Band Admin/Owner | Same as INSERT | Cascade |
| **`equipment_band_access`** | Equipment owner OR `is_band_member(band_id)` (only active rows for bandmates) | Equipment owner (`owner_user_id = auth.uid() AND is_band_member(band_id)`) | Equipment owner (revoke / update sharing flags) | Equipment owner |
| **`event_equipment`** | `is_band_member(band_id)` | `is_band_admin(band_id)` | `is_band_admin(band_id)` OR (`responsible_user_id = auth.uid()` updating `is_packed`/`notes`) | `is_band_admin(band_id)` |
| **`songs`** | `is_band_member(band_id)` | `is_band_admin(band_id)` | `is_band_admin(band_id)` | `is_band_admin(band_id)` |
| **`song_suggestions`** | `is_band_member(band_id)` | `is_band_member(band_id) AND suggested_by = auth.uid()` | `is_band_admin(band_id)` OR (`suggested_by = auth.uid() AND status = 'pending'`) | `suggested_by = auth.uid() AND status = 'pending'` |
| **`setlists`** | `is_band_member(band_id)` | `is_band_admin(band_id)` | `is_band_admin(band_id)` | `is_band_admin(band_id)` |
| **`setlist_items`** | `is_band_member(band_id)` | `is_band_admin(band_id)` | `is_band_admin(band_id)` | `is_band_admin(band_id)` |
| **`event_setlists`** | `is_band_member(band_id)` | `is_band_admin(band_id)` | `is_band_admin(band_id)` | `is_band_admin(band_id)` |
| **`rehearsal_studios`** | `status = 'active'` (all authenticated users across all bands) | `source = 'community' AND created_by = auth.uid()` | `created_by = auth.uid()` (community creator) OR `service_role` (quarterly sync) | `service_role` moderation only |

---

## 9. Authoritative Server-Side RPC Catalog (`SECURITY DEFINER`)

Complex multi-table or privacy-filtered operations execute via typed PostgreSQL RPCs (never ad-hoc multi-request client mutations):

### Phase 1 RPCs
1. `create_band(p_name, p_color_hex, p_default_time_zone, ...)` → inserts `bands`, inserts creator as `owner` in `band_members`, sets `active_band_id`, logs `audit_logs` (AC-01).
2. `get_band_member_directory(p_band_id)` → returns band members joined with `profiles` and privacy-filtered fields from `user_private_contacts` based on `user_privacy_settings` and caller's role in `p_band_id`.
3. `create_band_invitation(p_band_id, p_type, p_email, p_max_uses, p_expires_in_days)` → verifies `is_band_admin`, generates cryptographically random token, stores SHA-256 `token_hash`, returns raw token once for email/link delivery.
4. `accept_band_invitation(p_raw_token)` → hashes token, locks invitation row, validates `status = 'pending'`, `expires_at > now()`, `use_count < max_uses`, email match + `email_confirmed_at IS NOT NULL` for email invites; inserts `band_members` idempotently (AC-02), updates invite state, logs `audit_logs`.
5. `update_member_role(p_band_id, p_target_user_id, p_new_role)` → Owner-only; promotes `member → admin` or demotes `admin → member`; logs `audit_logs`.
6. `transfer_band_ownership(p_band_id, p_new_owner_user_id, p_former_owner_role)` → Owner-only; sets `LOCAL bandtime.allow_owner_transition = 'true'`, atomically demotes current Owner and promotes target active member, logs `audit_logs` (AC-21).
7. `remove_band_member(p_band_id, p_target_user_id)` → Enforces: Member denied (AC-04); Admin can remove `member` only (never `owner` or `admin`); Owner can remove `admin` or `member`; sets `status = 'removed'`, `left_at = now()`, triggers immediate revocation & cleanup.
8. `leave_band(p_band_id)` → Rejects if caller is active Owner (AC-21); sets `status = 'left'`, `left_at = now()`, preserves other memberships (AC-20).
9. `delete_band(p_band_id)` → Owner-only; soft-deletes band (`deleted_at = now()`), cancels pending reminders & open polls, revokes band access, logs `audit_logs`.

### Phase 2 RPCs
10. `confirm_event(p_event_id)` → Admin-only; marks event `confirmed`, populates/validates `event_participants`, creates default reminders (24h, 2h), recalculates conflicts, emits high-priority notifications.
11. `set_event_rsvp(p_event_id, p_rsvp_status, p_rsvp_note DEFAULT NULL)` → Participant-only; updates own RSVP and optional reason/explanation (`rsvp_note`, cleared if switching away from `not_going` unless provided, and cleared on material-change RSVP resets), recalculates own `user_conflicts`, notifies event Admins of attendance change.
12. `publish_poll(p_poll_id, p_participant_ids, p_required_user_ids)` → Admin-only; validates ≥2 options, snapshots `poll_participants`, sets `status = 'open'`, `opened_at = now()`, notifies participants (AC-05), recalculates proposed conflicts.
13. `submit_poll_vote(p_poll_id, p_option_id, p_availability)` → Participant-only; validates open & before deadline (AC-23), enforces `single_choice` exclusivity and `allow_vote_changes`, upserts `poll_votes` (AC-06, AC-07), recalculates caller's conflicts.
14. `get_poll_recommendations(p_poll_id)` → Enforces `results_visibility`, computes `available_count`, `maybe_count`, `pending_count`, `score`, `is_eligible`, `known_permitted_conflict_count` (opt-in only, AC-26), `is_preliminary` (AC-09), `is_tied`, `has_eligible_option`, and `unmet_requirements` (AC-08).
15. `resolve_poll(p_poll_id, p_option_id, p_idempotency_key, p_override_ineligible)` → Admin-only; locks poll `FOR UPDATE`, handles idempotent replay (AC-22), creates/updates linked event once (`status = 'confirmed'`, AC-10), schedules reminders, recalculates conflicts, notifies participants.
16. `recalculate_user_conflicts(p_user_id)` → Recomputes all active `overlap` and `travel_buffer` conflicts across all active bands + personal events + open scheduling polls (AC-11, AC-12, AC-25), diffs against `user_conflicts`, removes resolved conflicts (AC-19), and inserts deduplicated high-priority notifications for newly created/escalated conflicts.
17. `get_unified_calendar(p_start_at, p_end_at, p_band_id, p_include_proposed)` → Returns caller's authorized band events, private personal events, optional open poll slots, and active conflicts in one query.

### Phase 3 & Phase 4 RPCs
18. `mark_conversation_read(p_conversation_id, p_last_read_message_id)` → Upserts `message_reads` high-water mark.
19. `get_band_equipment_inventory(p_band_id)` → Returns band-owned equipment + actively shared personal equipment, masking `serial_number`, `purchase_price`, `estimated_value`, `currency`, and `invoice_attachment_id` strictly per `equipment_band_access` flags and caller's band role, plus currency-grouped totals and missing-value/weight counts.
20. `assign_event_equipment(p_event_id, p_equipment_id, p_quantity, p_responsible_user_id)` → Admin-only; validates ownership/sharing, inserts `event_equipment`, checks overlapping physical allocation across bands, returns privacy-safe warning if over-allocated (full details to owner, generic warning to other band's Admin), notifies responsible person.
21. `reorder_setlist_items(p_setlist_id, p_ordered_item_ids uuid[])` → Admin-only; updates `position` atomically using deferred unique constraint (`SET CONSTRAINTS uq_setlist_items_position DEFERRED`) and triggers debounced setlist notification (AC-17).
22. `duplicate_setlist(p_source_setlist_id, p_new_name)` → Admin-only; clones `setlists` + `setlist_items` in one transaction.
23. `search_rehearsal_studios(p_country_region, p_city, p_neighborhood, p_query)` → Returns active studios from the shared `rehearsal_studios` directory (OpenStreetMap/Overture quarterly-synced rows + community-added studios) ordered by neighborhood match and name.
