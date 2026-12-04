-- BandTime Phase 2 — Migration 0005: Phase 2 Enums, Events, Participants, Proposals & Reminders

-- =========================================================================
-- 1. Phase 2 Enums
-- =========================================================================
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

-- =========================================================================
-- 2. Events
-- =========================================================================
CREATE TABLE public.events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 160),
  event_type public.event_type NOT NULL DEFAULT 'rehearsal',
  status public.event_status NOT NULL DEFAULT 'draft',
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  time_zone text NOT NULL DEFAULT 'UTC',
  location_name text CHECK (location_name IS NULL OR char_length(location_name) <= 200),
  location_address text CHECK (location_address IS NULL OR char_length(location_address) <= 300),
  location_map_url text CHECK (location_map_url IS NULL OR location_map_url ~ '^https?://'),
  description text CHECK (description IS NULL OR char_length(description) <= 4000),
  source_poll_id uuid, -- Composite FK to polls(band_id, id) added in Migration 0006
  event_version integer NOT NULL DEFAULT 1 CHECK (event_version >= 1),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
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

-- =========================================================================
-- 3. Event Participants (with optional rsvp_note for Not going reasons)
-- =========================================================================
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

-- Prevent injecting non-members into event_participants (cross-band protection)
CREATE OR REPLACE FUNCTION public.validate_event_participant_member()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.band_members bm
    WHERE bm.band_id = NEW.band_id
      AND bm.user_id = NEW.user_id
      AND bm.status = 'active'
  ) THEN
    RAISE EXCEPTION 'Event participant must be an active member of this band'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_validate_event_participant_member
  BEFORE INSERT ON public.event_participants
  FOR EACH ROW EXECUTE FUNCTION public.validate_event_participant_member();

-- =========================================================================
-- 4. Event Proposals (member-proposed dates awaiting Admin review)
-- =========================================================================
CREATE TABLE public.event_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  proposed_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 160),
  event_type public.event_type NOT NULL DEFAULT 'rehearsal',
  proposed_start_at timestamptz NOT NULL,
  proposed_end_at timestamptz NOT NULL,
  time_zone text NOT NULL DEFAULT 'UTC',
  location_name text CHECK (location_name IS NULL OR char_length(location_name) <= 200),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 2000),
  status public.proposal_status NOT NULL DEFAULT 'pending',
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  resulting_event_id uuid,
  resulting_poll_id uuid, -- Composite FK to polls(band_id, id) added in Migration 0006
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

-- =========================================================================
-- 5. Event Reminders (versioned & idempotent; cancelled on event cancel/reschedule)
-- =========================================================================
CREATE TABLE public.event_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL,
  event_id uuid NOT NULL,
  offset_minutes integer NOT NULL CHECK (offset_minutes BETWEEN 5 AND 43200),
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
