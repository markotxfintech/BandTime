-- BandTime — Migration 20261206000100: Event Itinerary, Transport & Logistics Roster
-- Extends existing public.events and public.event_participants without breaking existing data.
-- Adds event_vehicles, event_drivers, event_vehicle_drivers, event_itinerary_activities,
-- and event_activity_participants with cross-event composite FKs and BandTime RLS.

-- =========================================================================
-- 1. Enums for Itinerary & Transport
-- =========================================================================
DO $$ BEGIN
  CREATE TYPE public.itinerary_activity_type AS ENUM (
    'assembly',
    'departure',
    'travel',
    'accommodation',
    'soundcheck',
    'meal',
    'concert',
    'return_departure',
    'arrival',
    'other'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.itinerary_time_type AS ENUM ('fixed', 'window');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.itinerary_participation_scope AS ENUM ('all', 'selected');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.event_vehicle_type AS ENUM (
    'car',
    'van',
    'minibus',
    'bus',
    'truck',
    'other'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.travel_arrangement_mode AS ENUM (
    'vehicle',
    'own',
    'other',
    'unassigned'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- =========================================================================
-- 2. Extend public.events with departure/destination cities & trip notes
-- =========================================================================
ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS departure_city text
    CHECK (departure_city IS NULL OR char_length(departure_city) <= 120),
  ADD COLUMN IF NOT EXISTS destination_city text
    CHECK (destination_city IS NULL OR char_length(destination_city) <= 120),
  ADD COLUMN IF NOT EXISTS logistics_notes text
    CHECK (logistics_notes IS NULL OR char_length(logistics_notes) <= 4000);

-- =========================================================================
-- 3. Event Vehicles (created before event_participants FKs)
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.event_vehicles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL,
  event_id uuid NOT NULL,
  vehicle_type public.event_vehicle_type NOT NULL DEFAULT 'van',
  registration text NOT NULL CHECK (char_length(trim(registration)) BETWEEN 1 AND 60),
  make_model text CHECK (make_model IS NULL OR char_length(make_model) <= 120),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (band_id, event_id, id),
  FOREIGN KEY (band_id, event_id) REFERENCES public.events(band_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_event_vehicles_event
  ON public.event_vehicles (event_id, created_at);

DROP TRIGGER IF EXISTS trg_event_vehicles_updated_at ON public.event_vehicles;
CREATE TRIGGER trg_event_vehicles_updated_at
  BEFORE UPDATE ON public.event_vehicles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- =========================================================================
-- 4. Extend public.event_participants for guests/crew + directional travel
-- =========================================================================
ALTER TABLE public.event_participants
  ALTER COLUMN user_id DROP NOT NULL;

ALTER TABLE public.event_participants
  ADD COLUMN IF NOT EXISTS guest_full_name text
    CHECK (guest_full_name IS NULL OR char_length(trim(guest_full_name)) BETWEEN 1 AND 160),
  ADD COLUMN IF NOT EXISTS event_role text
    CHECK (event_role IS NULL OR char_length(event_role) <= 120),
  ADD COLUMN IF NOT EXISTS event_phone text
    CHECK (event_phone IS NULL OR char_length(event_phone) <= 60),
  ADD COLUMN IF NOT EXISTS outbound_mode public.travel_arrangement_mode NOT NULL DEFAULT 'unassigned',
  ADD COLUMN IF NOT EXISTS outbound_vehicle_id uuid,
  ADD COLUMN IF NOT EXISTS outbound_notes text
    CHECK (outbound_notes IS NULL OR char_length(outbound_notes) <= 500),
  ADD COLUMN IF NOT EXISTS return_mode public.travel_arrangement_mode NOT NULL DEFAULT 'unassigned',
  ADD COLUMN IF NOT EXISTS return_vehicle_id uuid,
  ADD COLUMN IF NOT EXISTS return_notes text
    CHECK (return_notes IS NULL OR char_length(return_notes) <= 500);

-- Composite unique key for cross-event FK integrity from drivers & activity links
DO $$ BEGIN
  ALTER TABLE public.event_participants
    ADD CONSTRAINT uq_event_participants_band_event_id UNIQUE (band_id, event_id, id);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Require either an existing user_id or a non-empty guest_full_name
DO $$ BEGIN
  ALTER TABLE public.event_participants
    ADD CONSTRAINT chk_event_participant_identity
    CHECK (user_id IS NOT NULL OR (guest_full_name IS NOT NULL AND char_length(trim(guest_full_name)) >= 1));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Enforce travel mode <-> vehicle consistency per direction
DO $$ BEGIN
  ALTER TABLE public.event_participants
    ADD CONSTRAINT chk_event_participant_outbound_vehicle
    CHECK (
      (outbound_mode = 'vehicle' AND outbound_vehicle_id IS NOT NULL)
      OR (outbound_mode <> 'vehicle' AND outbound_vehicle_id IS NULL)
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE public.event_participants
    ADD CONSTRAINT chk_event_participant_return_vehicle
    CHECK (
      (return_mode = 'vehicle' AND return_vehicle_id IS NOT NULL)
      OR (return_mode <> 'vehicle' AND return_vehicle_id IS NULL)
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Composite FKs guaranteeing participants can only reference vehicles in the SAME band & event
DO $$ BEGIN
  ALTER TABLE public.event_participants
    ADD CONSTRAINT fk_event_participants_outbound_vehicle
    FOREIGN KEY (band_id, event_id, outbound_vehicle_id)
    REFERENCES public.event_vehicles(band_id, event_id, id);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE public.event_participants
    ADD CONSTRAINT fk_event_participants_return_vehicle
    FOREIGN KEY (band_id, event_id, return_vehicle_id)
    REFERENCES public.event_vehicles(band_id, event_id, id);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Update member validation trigger so event-only guests (user_id IS NULL) are allowed
-- while non-null user_id still enforces active band membership (cross-band protection).
CREATE OR REPLACE FUNCTION public.validate_event_participant_member()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.user_id IS NOT NULL THEN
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
  END IF;
  RETURN NEW;
END;
$$;

-- Deleting a vehicle resets only affected directional assignments to 'unassigned'
-- while preserving the other direction and keeping all participants.
CREATE OR REPLACE FUNCTION public.reset_assignments_on_vehicle_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.event_participants
     SET outbound_mode = 'unassigned',
         outbound_vehicle_id = NULL
   WHERE event_id = OLD.event_id
     AND outbound_vehicle_id = OLD.id;

  UPDATE public.event_participants
     SET return_mode = 'unassigned',
         return_vehicle_id = NULL
   WHERE event_id = OLD.event_id
     AND return_vehicle_id = OLD.id;

  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_reset_assignments_on_vehicle_delete ON public.event_vehicles;
CREATE TRIGGER trg_reset_assignments_on_vehicle_delete
  BEFORE DELETE ON public.event_vehicles
  FOR EACH ROW EXECUTE FUNCTION public.reset_assignments_on_vehicle_delete();

-- =========================================================================
-- 5. Event Drivers & Vehicle-Driver M:N Assignments
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.event_drivers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL,
  event_id uuid NOT NULL,
  full_name text NOT NULL CHECK (char_length(trim(full_name)) BETWEEN 1 AND 160),
  phone text NOT NULL CHECK (char_length(trim(phone)) BETWEEN 1 AND 60),
  participant_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (band_id, event_id, id),
  FOREIGN KEY (band_id, event_id) REFERENCES public.events(band_id, id) ON DELETE CASCADE,
  FOREIGN KEY (band_id, event_id, participant_id)
    REFERENCES public.event_participants(band_id, event_id, id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_event_drivers_event
  ON public.event_drivers (event_id, created_at);

DROP TRIGGER IF EXISTS trg_event_drivers_updated_at ON public.event_drivers;
CREATE TRIGGER trg_event_drivers_updated_at
  BEFORE UPDATE ON public.event_drivers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.event_vehicle_drivers (
  band_id uuid NOT NULL,
  event_id uuid NOT NULL,
  vehicle_id uuid NOT NULL,
  driver_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (vehicle_id, driver_id),
  FOREIGN KEY (band_id, event_id, vehicle_id)
    REFERENCES public.event_vehicles(band_id, event_id, id) ON DELETE CASCADE,
  FOREIGN KEY (band_id, event_id, driver_id)
    REFERENCES public.event_drivers(band_id, event_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_event_vehicle_drivers_event
  ON public.event_vehicle_drivers (event_id, vehicle_id);

-- =========================================================================
-- 6. Event Itinerary Activities & Scoped Activity Participants
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.event_itinerary_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL,
  event_id uuid NOT NULL,
  activity_type public.itinerary_activity_type NOT NULL DEFAULT 'other',
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 160),
  location_name text CHECK (location_name IS NULL OR char_length(location_name) <= 200),
  address text CHECK (address IS NULL OR char_length(address) <= 300),
  google_maps_url text CHECK (google_maps_url IS NULL OR google_maps_url ~ '^https://'),
  activity_date date NOT NULL,
  time_type public.itinerary_time_type NOT NULL DEFAULT 'fixed',
  fixed_time text CHECK (fixed_time IS NULL OR fixed_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  window_from text CHECK (window_from IS NULL OR window_from ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  window_to text CHECK (window_to IS NULL OR window_to ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  end_date date,
  notes text CHECK (notes IS NULL OR char_length(notes) <= 2000),
  participation_scope public.itinerary_participation_scope NOT NULL DEFAULT 'all',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (band_id, event_id, id),
  FOREIGN KEY (band_id, event_id) REFERENCES public.events(band_id, id) ON DELETE CASCADE,
  -- Enforce inactive time fields are never stored
  CHECK (
    (time_type = 'fixed' AND fixed_time IS NOT NULL AND window_from IS NULL AND window_to IS NULL AND end_date IS NULL)
    OR
    (time_type = 'window' AND fixed_time IS NULL AND window_from IS NOT NULL AND window_to IS NOT NULL AND end_date IS NOT NULL
      AND (end_date > activity_date OR (end_date = activity_date AND window_to > window_from)))
  )
);

CREATE INDEX IF NOT EXISTS idx_event_itinerary_activities_order
  ON public.event_itinerary_activities (event_id, activity_date, COALESCE(fixed_time, window_from), created_at);

DROP TRIGGER IF EXISTS trg_event_itinerary_activities_updated_at ON public.event_itinerary_activities;
CREATE TRIGGER trg_event_itinerary_activities_updated_at
  BEFORE UPDATE ON public.event_itinerary_activities
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.event_activity_participants (
  band_id uuid NOT NULL,
  event_id uuid NOT NULL,
  activity_id uuid NOT NULL,
  participant_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (activity_id, participant_id),
  FOREIGN KEY (band_id, event_id, activity_id)
    REFERENCES public.event_itinerary_activities(band_id, event_id, id) ON DELETE CASCADE,
  FOREIGN KEY (band_id, event_id, participant_id)
    REFERENCES public.event_participants(band_id, event_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_event_activity_participants_event
  ON public.event_activity_participants (event_id, activity_id);

-- =========================================================================
-- 7. Row Level Security (reusing existing BandTime helpers)
-- =========================================================================
ALTER TABLE public.event_vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_vehicles FORCE ROW LEVEL SECURITY;

ALTER TABLE public.event_drivers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_drivers FORCE ROW LEVEL SECURITY;

ALTER TABLE public.event_vehicle_drivers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_vehicle_drivers FORCE ROW LEVEL SECURITY;

ALTER TABLE public.event_itinerary_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_itinerary_activities FORCE ROW LEVEL SECURITY;

ALTER TABLE public.event_activity_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_activity_participants FORCE ROW LEVEL SECURITY;

-- event_vehicles
CREATE POLICY event_vehicles_select_member
  ON public.event_vehicles FOR SELECT TO authenticated
  USING ((SELECT public.is_band_member(band_id)) AND (SELECT public.is_event_visible(event_id)));

CREATE POLICY event_vehicles_manage_admin
  ON public.event_vehicles FOR ALL TO authenticated
  USING ((SELECT public.is_band_admin(band_id)))
  WITH CHECK ((SELECT public.is_band_admin(band_id)));

-- event_drivers
CREATE POLICY event_drivers_select_member
  ON public.event_drivers FOR SELECT TO authenticated
  USING ((SELECT public.is_band_member(band_id)) AND (SELECT public.is_event_visible(event_id)));

CREATE POLICY event_drivers_manage_admin
  ON public.event_drivers FOR ALL TO authenticated
  USING ((SELECT public.is_band_admin(band_id)))
  WITH CHECK ((SELECT public.is_band_admin(band_id)));

-- event_vehicle_drivers
CREATE POLICY event_vehicle_drivers_select_member
  ON public.event_vehicle_drivers FOR SELECT TO authenticated
  USING ((SELECT public.is_band_member(band_id)) AND (SELECT public.is_event_visible(event_id)));

CREATE POLICY event_vehicle_drivers_manage_admin
  ON public.event_vehicle_drivers FOR ALL TO authenticated
  USING ((SELECT public.is_band_admin(band_id)))
  WITH CHECK ((SELECT public.is_band_admin(band_id)));

-- event_itinerary_activities
CREATE POLICY event_itinerary_activities_select_member
  ON public.event_itinerary_activities FOR SELECT TO authenticated
  USING ((SELECT public.is_band_member(band_id)) AND (SELECT public.is_event_visible(event_id)));

CREATE POLICY event_itinerary_activities_manage_admin
  ON public.event_itinerary_activities FOR ALL TO authenticated
  USING ((SELECT public.is_band_admin(band_id)))
  WITH CHECK ((SELECT public.is_band_admin(band_id)));

-- event_activity_participants
CREATE POLICY event_activity_participants_select_member
  ON public.event_activity_participants FOR SELECT TO authenticated
  USING ((SELECT public.is_band_member(band_id)) AND (SELECT public.is_event_visible(event_id)));

CREATE POLICY event_activity_participants_manage_admin
  ON public.event_activity_participants FOR ALL TO authenticated
  USING ((SELECT public.is_band_admin(band_id)))
  WITH CHECK ((SELECT public.is_band_admin(band_id)));

-- =========================================================================
-- 8. RPC: Import selected band members into an event without duplicating or overwriting
-- =========================================================================
CREATE OR REPLACE FUNCTION public.import_band_members_to_event(
  p_event_id uuid,
  p_user_ids uuid[]
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_band_id uuid;
  v_inserted integer := 0;
BEGIN
  SELECT band_id INTO v_band_id FROM public.events WHERE id = p_event_id;
  IF v_band_id IS NULL THEN
    RAISE EXCEPTION 'Event not found' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_uid IS NULL OR NOT public.is_band_admin(v_band_id) THEN
    RAISE EXCEPTION 'Only Band Owner or Admin can manage event participants'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  INSERT INTO public.event_participants (band_id, event_id, user_id, invited_by)
  SELECT v_band_id, p_event_id, bm.user_id, v_uid
    FROM public.band_members bm
   WHERE bm.band_id = v_band_id
     AND bm.status = 'active'
     AND bm.user_id = ANY(COALESCE(p_user_ids, '{}'))
  ON CONFLICT (event_id, user_id) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.import_band_members_to_event(uuid, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.import_band_members_to_event(uuid, uuid[]) TO authenticated;
