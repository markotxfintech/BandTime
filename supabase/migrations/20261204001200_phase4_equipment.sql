-- BandTime Phase 4 — Migration 0012: Phase 4 Enums, Equipment Inventory, Private Details, Multi-Band Sharing & Event Gear

-- =========================================================================
-- 1. Phase 4 Enums
-- =========================================================================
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

-- =========================================================================
-- 2. Equipment Inventory (Personal or Band-Owned; stored once per item per AC-15)
-- =========================================================================
CREATE TABLE public.equipment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ownership_type public.equipment_ownership_type NOT NULL,
  owner_user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  owner_band_id uuid REFERENCES public.bands(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 160),
  category public.equipment_category NOT NULL DEFAULT 'instruments',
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
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- Owned by exactly one user OR exactly one band
  CHECK (
    (ownership_type = 'personal' AND owner_user_id IS NOT NULL AND owner_band_id IS NULL)
    OR (ownership_type = 'band' AND owner_band_id IS NOT NULL AND owner_user_id IS NULL)
  ),
  -- Serialized physical items must have quantity = 1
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

-- =========================================================================
-- 3. Segregated Private / Financial Equipment Details
-- =========================================================================
CREATE TABLE public.equipment_private_details (
  equipment_id uuid PRIMARY KEY REFERENCES public.equipment(id) ON DELETE CASCADE,
  serial_number text CHECK (serial_number IS NULL OR char_length(trim(serial_number)) <= 120),
  purchase_date date,
  purchase_price numeric(12, 2) CHECK (purchase_price IS NULL OR purchase_price >= 0),
  estimated_value numeric(12, 2) CHECK (estimated_value IS NULL OR estimated_value >= 0),
  currency char(3) CHECK (currency IS NULL OR currency ~ '^[A-Z]{3}$'),
  invoice_attachment_id uuid REFERENCES public.attachments(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- Currency required whenever any monetary value exists
  CHECK (
    (purchase_price IS NULL AND estimated_value IS NULL)
    OR currency IS NOT NULL
  )
);

CREATE TRIGGER trg_equipment_private_details_updated_at
  BEFORE UPDATE ON public.equipment_private_details
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- =========================================================================
-- 4. Multi-Band Sharing Access Records for Personal Equipment (AC-15, AC-16)
-- =========================================================================
CREATE TABLE public.equipment_band_access (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  equipment_id uuid NOT NULL REFERENCES public.equipment(id) ON DELETE CASCADE,
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  granted_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  share_serial_number boolean NOT NULL DEFAULT false,
  share_financials boolean NOT NULL DEFAULT false,
  share_invoices boolean NOT NULL DEFAULT false,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uq_equipment_band_access_active
  ON public.equipment_band_access (equipment_id, band_id)
  WHERE revoked_at IS NULL;

CREATE INDEX idx_equipment_band_access_band
  ON public.equipment_band_access (band_id, equipment_id)
  WHERE revoked_at IS NULL;

CREATE TRIGGER trg_equipment_band_access_updated_at
  BEFORE UPDATE ON public.equipment_band_access
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- =========================================================================
-- 5. Event Packing Checklist & Equipment Allocation
-- =========================================================================
CREATE TABLE public.event_equipment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL,
  event_id uuid NOT NULL,
  equipment_id uuid REFERENCES public.equipment(id) ON DELETE SET NULL,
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

-- =========================================================================
-- 6. Equipment Integrity Triggers (Serial Flag, Max 5 Photos, Sharing & Revocation)
-- =========================================================================

-- 6.1 Keep equipment.has_serial_number synced and enforce quantity = 1 for serialized gear
CREATE OR REPLACE FUNCTION public.sync_equipment_serial_flag()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_qty integer;
  v_has_serial boolean := (NEW.serial_number IS NOT NULL AND trim(NEW.serial_number) <> '');
BEGIN
  SELECT quantity INTO v_qty FROM public.equipment WHERE id = NEW.equipment_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Equipment item not found' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_has_serial AND v_qty > 1 THEN
    RAISE EXCEPTION 'Serialized equipment must have quantity = 1'
      USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.equipment
  SET has_serial_number = v_has_serial
  WHERE id = NEW.equipment_id
    AND has_serial_number IS DISTINCT FROM v_has_serial;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sync_equipment_serial_flag
  BEFORE INSERT OR UPDATE ON public.equipment_private_details
  FOR EACH ROW EXECUTE FUNCTION public.sync_equipment_serial_flag();

-- 6.2 Enforce hard max 5 photo attachments per equipment item & auto-set cover photo_path
CREATE OR REPLACE FUNCTION public.limit_equipment_photos()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_photo_count integer;
BEGIN
  IF NEW.entity_type IN ('equipment_shared', 'equipment_private')
     AND NEW.mime_type LIKE 'image/%' THEN
    SELECT count(*)::int INTO v_photo_count
    FROM public.attachments
    WHERE entity_id = NEW.entity_id
      AND entity_type IN ('equipment_shared', 'equipment_private')
      AND mime_type LIKE 'image/%';

    IF v_photo_count >= 5 THEN
      RAISE EXCEPTION 'Equipment items can have at most 5 photo attachments'
        USING ERRCODE = 'check_violation';
    END IF;

    UPDATE public.equipment
    SET photo_path = NEW.storage_path
    WHERE id = NEW.entity_id AND photo_path IS NULL;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_limit_equipment_photos
  BEFORE INSERT ON public.attachments
  FOR EACH ROW EXECUTE FUNCTION public.limit_equipment_photos();

-- 6.3 Validate personal equipment sharing grant (AC-15)
CREATE OR REPLACE FUNCTION public.validate_equipment_band_access()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_eq public.equipment;
BEGIN
  SELECT * INTO v_eq FROM public.equipment WHERE id = NEW.equipment_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Equipment not found' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_eq.ownership_type <> 'personal' OR v_eq.owner_user_id IS DISTINCT FROM NEW.granted_by THEN
    RAISE EXCEPTION 'Only the owner of personal equipment can share it with a band'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.band_members bm
    WHERE bm.band_id = NEW.band_id AND bm.user_id = NEW.granted_by AND bm.status = 'active'
  ) THEN
    RAISE EXCEPTION 'You must be an active member of a band to share equipment with it'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_validate_equipment_band_access
  BEFORE INSERT ON public.equipment_band_access
  FOR EACH ROW EXECUTE FUNCTION public.validate_equipment_band_access();

-- 6.4 Revoking band access flags future event assignments while keeping past snapshots (AC-16)
CREATE OR REPLACE FUNCTION public.handle_equipment_access_revoked()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_admin_uid uuid;
  v_eq_name text;
BEGIN
  IF OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL THEN
    -- Flag future event assignments; past events keep their non-private snapshots intact
    UPDATE public.event_equipment ee
    SET revoked_at = now()
    FROM public.events e
    WHERE ee.event_id = e.id
      AND ee.band_id = NEW.band_id
      AND ee.equipment_id = NEW.equipment_id
      AND ee.revoked_at IS NULL
      AND e.start_at > now();

    SELECT name INTO v_eq_name FROM public.equipment WHERE id = NEW.equipment_id;

    INSERT INTO public.audit_logs (band_id, actor_id, action, entity_type, entity_id, metadata)
    VALUES (
      NEW.band_id,
      COALESCE(auth.uid(), NEW.granted_by),
      'equipment.access_revoked',
      'equipment',
      NEW.equipment_id,
      jsonb_build_object('equipment_name', COALESCE(v_eq_name, 'Equipment'))
    );

    -- Notify Band Admins cleanly (zero private financial/owner details exposed)
    FOR v_admin_uid IN
      SELECT bm.user_id
      FROM public.band_members bm
      WHERE bm.band_id = NEW.band_id
        AND bm.status = 'active'
        AND bm.role IN ('owner', 'admin')
        AND bm.user_id IS DISTINCT FROM NEW.granted_by
    LOOP
      PERFORM public._enqueue_notification(
        v_admin_uid,
        NEW.band_id,
        'normal'::public.notification_priority,
        'equipment_assign',
        'Shared gear removed',
        COALESCE(v_eq_name, 'An equipment item') || ' is no longer shared with this band.',
        'equipment',
        NEW.equipment_id,
        '/equipment',
        'eq_revoke:' || NEW.id::text || ':' || v_admin_uid::text
      );
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_equipment_access_revoked
  AFTER UPDATE ON public.equipment_band_access
  FOR EACH ROW EXECUTE FUNCTION public.handle_equipment_access_revoked();

-- 6.5 Validate event_equipment assignment & snapshot non-private fields
CREATE OR REPLACE FUNCTION public.validate_event_equipment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_eq public.equipment;
BEGIN
  IF NEW.equipment_id IS NULL OR NEW.revoked_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_eq FROM public.equipment WHERE id = NEW.equipment_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Equipment not found' USING ERRCODE = 'no_data_found';
  END IF;

  -- Must be owned by this band OR actively shared with this band
  IF NOT (
    (v_eq.ownership_type = 'band' AND v_eq.owner_band_id = NEW.band_id)
    OR (
      v_eq.ownership_type = 'personal'
      AND EXISTS (
        SELECT 1 FROM public.equipment_band_access eba
        WHERE eba.equipment_id = NEW.equipment_id
          AND eba.band_id = NEW.band_id
          AND eba.revoked_at IS NULL
      )
    )
  ) THEN
    RAISE EXCEPTION 'Equipment is not owned by or actively shared with this band'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NEW.quantity_assigned > v_eq.quantity THEN
    RAISE EXCEPTION 'Assigned quantity exceeds available equipment quantity'
      USING ERRCODE = 'check_violation';
  END IF;

  NEW.equipment_name_snapshot := COALESCE(NULLIF(trim(NEW.equipment_name_snapshot), ''), v_eq.name);
  NEW.category_snapshot := COALESCE(NEW.category_snapshot, v_eq.category);

  IF NEW.is_packed AND (TG_OP = 'INSERT' OR NOT OLD.is_packed) THEN
    NEW.packed_at := now();
    NEW.packed_by := COALESCE(NEW.packed_by, auth.uid());
  ELSIF NOT NEW.is_packed THEN
    NEW.packed_at := NULL;
    NEW.packed_by := NULL;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_validate_event_equipment
  BEFORE INSERT OR UPDATE ON public.event_equipment
  FOR EACH ROW EXECUTE FUNCTION public.validate_event_equipment();

-- 6.6 Upgrade membership revocation trigger with Phase 4 equipment sharing auto-revocation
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

    -- Deactivate open poll participations for revoked member
    UPDATE public.poll_participants pp
    SET is_active = false, is_required = false
    FROM public.polls p
    WHERE pp.poll_id = p.id
      AND pp.band_id = NEW.band_id
      AND pp.user_id = NEW.user_id
      AND pp.is_active = true
      AND p.status IN ('draft', 'open');

    -- Auto-revoke personal equipment sharing with the left/removed band (AC-16, AC-20)
    UPDATE public.equipment_band_access eba
    SET revoked_at = now()
    FROM public.equipment eq
    WHERE eba.equipment_id = eq.id
      AND eq.owner_user_id = NEW.user_id
      AND eba.band_id = NEW.band_id
      AND eba.revoked_at IS NULL;

    -- Recalculate user conflicts immediately
    PERFORM public._recalculate_user_conflicts_internal(NEW.user_id);
  END IF;
  RETURN NEW;
END;
$$;
