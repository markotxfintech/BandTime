-- BandTime Phase 4 — Migration 0013: Song Library, Suggestions, Setlists with Medleys, Debounced Alerts & Rehearsal Studios

-- =========================================================================
-- 1. Songs & Song Suggestions (Band-Scoped)
-- =========================================================================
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
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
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

-- Cross-phase FK from Phase 2 poll_options -> song_suggestions
ALTER TABLE public.poll_options
  ADD CONSTRAINT fk_poll_options_song_suggestion
  FOREIGN KEY (band_id, song_suggestion_id)
  REFERENCES public.song_suggestions(band_id, id) ON DELETE SET NULL;

CREATE INDEX idx_song_suggestions_band_status
  ON public.song_suggestions (band_id, status, created_at DESC);

CREATE TRIGGER trg_song_suggestions_updated_at
  BEFORE UPDATE ON public.song_suggestions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- =========================================================================
-- 2. Setlists, Setlist Items (with Medley Chaining), Event Links & Debounced Alerts
-- =========================================================================
CREATE TABLE public.setlists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 160),
  description text CHECK (description IS NULL OR char_length(description) <= 2000),
  setlist_type public.setlist_type NOT NULL DEFAULT 'concert',
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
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

CREATE OR REPLACE FUNCTION public.handle_setlist_changed_enqueue_debounce()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_setlist_id uuid := COALESCE(NEW.setlist_id, OLD.setlist_id);
  v_band_id uuid := COALESCE(NEW.band_id, OLD.band_id);
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.event_setlists es
    JOIN public.events e ON e.id = es.event_id
    WHERE es.setlist_id = v_setlist_id
      AND e.status IN ('tentative', 'confirmed')
      AND e.start_at > now()
  ) THEN
    INSERT INTO public.setlist_notification_debounce (setlist_id, band_id, last_edited_by, notify_after)
    VALUES (v_setlist_id, v_band_id, auth.uid(), now() + interval '3 minutes')
    ON CONFLICT (setlist_id)
    DO UPDATE SET
      last_edited_by = COALESCE(auth.uid(), public.setlist_notification_debounce.last_edited_by),
      notify_after = now() + interval '3 minutes';
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER trg_setlist_changed_enqueue_debounce
  AFTER INSERT OR UPDATE OR DELETE ON public.setlist_items
  FOR EACH ROW EXECUTE FUNCTION public.handle_setlist_changed_enqueue_debounce();

CREATE OR REPLACE FUNCTION public.flush_debounced_setlist_alerts()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row RECORD;
  v_ev RECORD;
  v_uid uuid;
  v_flushed integer := 0;
BEGIN
  FOR v_row IN
    SELECT d.*, s.name AS setlist_name, b.name AS band_name
    FROM public.setlist_notification_debounce d
    JOIN public.setlists s ON s.id = d.setlist_id
    JOIN public.bands b ON b.id = d.band_id AND b.deleted_at IS NULL
    WHERE d.notify_after <= now()
    FOR UPDATE OF d SKIP LOCKED
  LOOP
    FOR v_ev IN
      SELECT e.id AS event_id, e.title AS event_title
      FROM public.event_setlists es
      JOIN public.events e ON e.id = es.event_id
      WHERE es.setlist_id = v_row.setlist_id
        AND e.status IN ('tentative', 'confirmed')
        AND e.start_at > now()
    LOOP
      FOR v_uid IN
        SELECT ep.user_id
        FROM public.event_participants ep
        JOIN public.band_members bm
          ON bm.band_id = ep.band_id AND bm.user_id = ep.user_id AND bm.status = 'active'
        WHERE ep.event_id = v_ev.event_id
          AND ep.rsvp_status <> 'not_going'
          AND ep.user_id IS DISTINCT FROM v_row.last_edited_by
      LOOP
        PERFORM public._enqueue_notification(
          v_uid,
          v_row.band_id,
          'normal'::public.notification_priority,
          'setlist_update',
          v_row.band_name || ' • Setlist updated',
          v_row.setlist_name || ' was updated for ' || v_ev.event_title || '.',
          'setlist',
          v_row.setlist_id,
          '/setlist/' || v_row.setlist_id::text,
          'setlist:' || v_row.setlist_id::text || ':' || v_ev.event_id::text || ':' ||
            to_char(v_row.notify_after AT TIME ZONE 'UTC', 'YYYYMMDDHH24MI') || ':' || v_uid::text
        );
      END LOOP;
    END LOOP;

    DELETE FROM public.setlist_notification_debounce WHERE setlist_id = v_row.setlist_id;
    v_flushed := v_flushed + 1;
  END LOOP;

  RETURN v_flushed;
END;
$$;

REVOKE ALL ON FUNCTION public.flush_debounced_setlist_alerts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.flush_debounced_setlist_alerts() TO service_role;

-- =========================================================================
-- 3. Shared Global Rehearsal Studios Directory (OpenStreetMap/Overture + Community)
-- =========================================================================
CREATE TABLE public.rehearsal_studios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source public.studio_source NOT NULL DEFAULT 'community',
  external_id text,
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

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('flush-debounced-setlist-alerts', '* * * * *', 'SELECT public.flush_debounced_setlist_alerts();');
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Skipping Phase 4 pg_cron scheduling: %', SQLERRM;
END $$;
