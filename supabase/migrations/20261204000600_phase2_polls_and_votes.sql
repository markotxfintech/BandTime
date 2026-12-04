-- BandTime Phase 2 — Migration 0006: Structured Polls, Options, Participants & Votes

-- =========================================================================
-- 1. Polls
-- =========================================================================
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
  resolved_option_id uuid, -- Composite FK added after poll_options creation
  resolved_event_id uuid,
  resolved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolved_at timestamptz,
  resolution_idempotency_key text UNIQUE,
  opened_at timestamptz,
  closed_at timestamptz,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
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

-- =========================================================================
-- 2. Poll Options
-- =========================================================================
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

-- =========================================================================
-- 3. Poll Participants
-- =========================================================================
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

-- =========================================================================
-- 4. Poll Votes
-- =========================================================================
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
  -- One vote per participant per option (AC-06)
  UNIQUE (option_id, participant_id),
  CHECK (
    (availability = 'preferred' AND weight = 3)
    OR (availability = 'available' AND weight = 2)
    OR (availability = 'maybe' AND weight = 1)
    OR (availability = 'unavailable' AND weight = 0)
    OR (availability IS NULL AND weight = 1)
  )
);

CREATE INDEX idx_poll_votes_poll_option
  ON public.poll_votes (poll_id, option_id);

CREATE INDEX idx_poll_votes_poll_user
  ON public.poll_votes (poll_id, user_id);

CREATE TRIGGER trg_poll_votes_updated_at
  BEFORE UPDATE ON public.poll_votes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- =========================================================================
-- 5. Poll Integrity Triggers
-- =========================================================================

-- Reject publishing a poll with <2 options or scheduling options missing timestamps
CREATE OR REPLACE FUNCTION public.prevent_publish_poll_without_two_options()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_option_count integer;
  v_missing_time_count integer;
BEGIN
  IF OLD.status = 'draft' AND NEW.status = 'open' THEN
    SELECT count(*)::int,
           count(*) FILTER (WHERE start_at IS NULL OR end_at IS NULL)::int
    INTO v_option_count, v_missing_time_count
    FROM public.poll_options
    WHERE poll_id = NEW.id;

    IF v_option_count < 2 THEN
      RAISE EXCEPTION 'A poll must have at least 2 options before publishing'
        USING ERRCODE = 'check_violation';
    END IF;

    IF NEW.poll_type IN ('date_time', 'event_option') AND v_missing_time_count > 0 THEN
      RAISE EXCEPTION 'Scheduling poll options must specify start_at and end_at'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_prevent_publish_poll_without_two_options
  BEFORE UPDATE ON public.polls
  FOR EACH ROW EXECUTE FUNCTION public.prevent_publish_poll_without_two_options();

-- Validate poll vote eligibility, open status, deadline, vote-change rules, and mode consistency (AC-23)
CREATE OR REPLACE FUNCTION public.validate_poll_vote()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_poll public.polls;
  v_participant public.poll_participants;
BEGIN
  SELECT * INTO v_poll FROM public.polls WHERE id = NEW.poll_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Poll not found' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_poll.status <> 'open' THEN
    RAISE EXCEPTION 'Cannot vote on a poll that is not open (AC-23)'
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_poll.deadline_at IS NOT NULL AND now() >= v_poll.deadline_at THEN
    RAISE EXCEPTION 'Voting deadline has passed (AC-23)'
      USING ERRCODE = 'check_violation';
  END IF;

  IF TG_OP = 'UPDATE' AND NOT v_poll.allow_vote_changes THEN
    RAISE EXCEPTION 'This poll does not allow changing votes after submission'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_participant
  FROM public.poll_participants
  WHERE id = NEW.participant_id
    AND poll_id = NEW.poll_id
    AND band_id = NEW.band_id;

  IF NOT FOUND OR v_participant.user_id <> NEW.user_id OR NOT v_participant.is_active THEN
    RAISE EXCEPTION 'Caller is not an active participant in this poll'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_poll.voting_mode = 'availability' THEN
    IF NEW.availability IS NULL THEN
      RAISE EXCEPTION 'Availability polls require an availability response'
        USING ERRCODE = 'check_violation';
    END IF;
  ELSE
    IF NEW.availability IS NOT NULL OR NEW.weight <> 1 THEN
      RAISE EXCEPTION 'Choice polls must store availability = NULL and weight = 1'
        USING ERRCODE = 'check_violation';
    END IF;

    IF v_poll.voting_mode = 'single_choice' AND EXISTS (
      SELECT 1 FROM public.poll_votes pv
      WHERE pv.poll_id = NEW.poll_id
        AND pv.participant_id = NEW.participant_id
        AND pv.option_id <> NEW.option_id
    ) THEN
      RAISE EXCEPTION 'Single-choice polls allow only one selected option per participant'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_validate_poll_vote
  BEFORE INSERT OR UPDATE ON public.poll_votes
  FOR EACH ROW EXECUTE FUNCTION public.validate_poll_vote();
