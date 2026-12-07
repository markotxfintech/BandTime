-- BandTime Migration: Admin ATA Carnet Equipment Visibility + Equipment Groups (Rig Combos)
-- 1. Allows Band Owners/Admins to read value, serial number & financial fields on all equipment
--    shared with their band (for ATA Carnet preparation), while keeping edit/delete strictly
--    restricted to the equipment owner/creator (or band admin for band-owned gear).
-- 2. Adds `equipment_groups` and `equipment_group_items` so musicians can bundle multiple gear
--    items into reusable gig/rig combos and assign them to a band and/or specific event.

BEGIN;

-- =========================================================================
-- 1. ATA Carnet: Band Admin read access to equipment_private_details
-- =========================================================================

DROP POLICY IF EXISTS equipment_private_details_select_band_admin ON public.equipment_private_details;

CREATE POLICY equipment_private_details_select_band_admin
  ON public.equipment_private_details FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.equipment_band_access eba
      WHERE eba.equipment_id = equipment_private_details.equipment_id
        AND eba.revoked_at IS NULL
        AND (SELECT public.is_band_admin(eba.band_id))
    )
  );

-- Upgrade get_band_equipment_inventory so Band Admins always receive serial_number,
-- purchase_price, estimated_value, currency & invoice_attachment_id for ATA Carnet prep.
CREATE OR REPLACE FUNCTION public.get_band_equipment_inventory(p_band_id uuid)
RETURNS TABLE (
  equipment_id uuid,
  ownership_type public.equipment_ownership_type,
  owner_user_id uuid,
  owner_display_name text,
  name text,
  category public.equipment_category,
  quantity integer,
  has_serial_number boolean,
  brand text,
  model text,
  color text,
  weight_kg numeric(8, 3),
  condition public.equipment_condition,
  storage_location text,
  photo_path text,
  notes text,
  serial_number text,
  purchase_price numeric(12, 2),
  estimated_value numeric(12, 2),
  currency char(3),
  invoice_attachment_id uuid
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_admin boolean;
BEGIN
  IF v_uid IS NULL OR NOT public.is_band_member(p_band_id) THEN
    RAISE EXCEPTION 'Unauthorized band access' USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_is_admin := public.is_band_admin(p_band_id);

  RETURN QUERY
  -- Band-owned equipment
  SELECT
    eq.id AS equipment_id,
    eq.ownership_type,
    eq.owner_user_id,
    'Band gear'::text AS owner_display_name,
    eq.name,
    eq.category,
    eq.quantity,
    eq.has_serial_number,
    eq.brand,
    eq.model,
    eq.color,
    eq.weight_kg,
    eq.condition,
    eq.storage_location,
    eq.photo_path,
    eq.notes,
    CASE WHEN v_is_admin THEN epd.serial_number ELSE NULL END AS serial_number,
    CASE WHEN v_is_admin THEN epd.purchase_price ELSE NULL END AS purchase_price,
    CASE WHEN v_is_admin THEN epd.estimated_value ELSE NULL END AS estimated_value,
    CASE WHEN v_is_admin THEN epd.currency ELSE NULL END AS currency,
    CASE WHEN v_is_admin THEN epd.invoice_attachment_id ELSE NULL END AS invoice_attachment_id
  FROM public.equipment eq
  LEFT JOIN public.equipment_private_details epd ON epd.equipment_id = eq.id
  WHERE eq.ownership_type = 'band'
    AND eq.owner_band_id = p_band_id

  UNION ALL

  -- Actively shared personal equipment (owner OR band admin for ATA Carnet OR explicitly shared)
  SELECT
    eq.id AS equipment_id,
    eq.ownership_type,
    eq.owner_user_id,
    COALESCE(NULLIF(trim(p.first_name || ' ' || p.last_name), ''), 'Bandmate') AS owner_display_name,
    eq.name,
    eq.category,
    eq.quantity,
    eq.has_serial_number,
    eq.brand,
    eq.model,
    eq.color,
    eq.weight_kg,
    eq.condition,
    eq.storage_location,
    eq.photo_path,
    eq.notes,
    CASE WHEN v_is_admin OR eq.owner_user_id = v_uid OR eba.share_serial_number THEN epd.serial_number ELSE NULL END AS serial_number,
    CASE WHEN v_is_admin OR eq.owner_user_id = v_uid OR eba.share_financials THEN epd.purchase_price ELSE NULL END AS purchase_price,
    CASE WHEN v_is_admin OR eq.owner_user_id = v_uid OR eba.share_financials THEN epd.estimated_value ELSE NULL END AS estimated_value,
    CASE WHEN v_is_admin OR eq.owner_user_id = v_uid OR eba.share_financials THEN epd.currency ELSE NULL END AS currency,
    CASE WHEN v_is_admin OR eq.owner_user_id = v_uid OR eba.share_invoices THEN epd.invoice_attachment_id ELSE NULL END AS invoice_attachment_id
  FROM public.equipment_band_access eba
  JOIN public.equipment eq ON eq.id = eba.equipment_id
  LEFT JOIN public.profiles p ON p.id = eq.owner_user_id
  LEFT JOIN public.equipment_private_details epd ON epd.equipment_id = eq.id
  WHERE eba.band_id = p_band_id
    AND eba.revoked_at IS NULL
  ORDER BY category ASC, name ASC;
END;
$$;

-- =========================================================================
-- 2. Equipment Groups (Reusable Gig Combos / Rigs)
-- =========================================================================

CREATE TABLE IF NOT EXISTS public.equipment_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  band_id uuid REFERENCES public.bands(id) ON DELETE SET NULL,
  event_id uuid REFERENCES public.events(id) ON DELETE SET NULL,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_equipment_groups_owner
  ON public.equipment_groups (owner_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_equipment_groups_band
  ON public.equipment_groups (band_id)
  WHERE band_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_equipment_groups_event
  ON public.equipment_groups (event_id)
  WHERE event_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_equipment_groups_updated_at ON public.equipment_groups;
CREATE TRIGGER trg_equipment_groups_updated_at
  BEFORE UPDATE ON public.equipment_groups
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.equipment_group_items (
  group_id uuid NOT NULL REFERENCES public.equipment_groups(id) ON DELETE CASCADE,
  equipment_id uuid NOT NULL REFERENCES public.equipment(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, equipment_id)
);

CREATE INDEX IF NOT EXISTS idx_equipment_group_items_equipment
  ON public.equipment_group_items (equipment_id);

ALTER TABLE public.equipment_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.equipment_groups FORCE ROW LEVEL SECURITY;

ALTER TABLE public.equipment_group_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.equipment_group_items FORCE ROW LEVEL SECURITY;

-- Policies for equipment_groups
DROP POLICY IF EXISTS equipment_groups_select_owner_or_band ON public.equipment_groups;
CREATE POLICY equipment_groups_select_owner_or_band
  ON public.equipment_groups FOR SELECT TO authenticated
  USING (
    owner_user_id = (SELECT auth.uid())
    OR (band_id IS NOT NULL AND (SELECT public.is_band_member(band_id)))
  );

DROP POLICY IF EXISTS equipment_groups_insert_owner ON public.equipment_groups;
CREATE POLICY equipment_groups_insert_owner
  ON public.equipment_groups FOR INSERT TO authenticated
  WITH CHECK (
    owner_user_id = (SELECT auth.uid())
    AND (band_id IS NULL OR (SELECT public.is_band_member(band_id)))
  );

DROP POLICY IF EXISTS equipment_groups_update_owner ON public.equipment_groups;
CREATE POLICY equipment_groups_update_owner
  ON public.equipment_groups FOR UPDATE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()))
  WITH CHECK (
    owner_user_id = (SELECT auth.uid())
    AND (band_id IS NULL OR (SELECT public.is_band_member(band_id)))
  );

DROP POLICY IF EXISTS equipment_groups_delete_owner ON public.equipment_groups;
CREATE POLICY equipment_groups_delete_owner
  ON public.equipment_groups FOR DELETE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));

-- Policies for equipment_group_items
DROP POLICY IF EXISTS equipment_group_items_select_visible ON public.equipment_group_items;
CREATE POLICY equipment_group_items_select_visible
  ON public.equipment_group_items FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.equipment_groups g
      WHERE g.id = equipment_group_items.group_id
        AND (
          g.owner_user_id = (SELECT auth.uid())
          OR (g.band_id IS NOT NULL AND (SELECT public.is_band_member(g.band_id)))
        )
    )
  );

DROP POLICY IF EXISTS equipment_group_items_manage_owner ON public.equipment_group_items;
CREATE POLICY equipment_group_items_manage_owner
  ON public.equipment_group_items FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.equipment_groups g
      WHERE g.id = equipment_group_items.group_id
        AND g.owner_user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.equipment_groups g
      WHERE g.id = equipment_group_items.group_id
        AND g.owner_user_id = (SELECT auth.uid())
    )
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.equipment_groups TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.equipment_group_items TO authenticated;

COMMIT;
