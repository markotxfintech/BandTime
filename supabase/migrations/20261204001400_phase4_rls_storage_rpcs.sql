-- BandTime Phase 4 — Migration 0014: Phase 4 RLS, Private Equipment Storage & Authoritative RPCs
-- Covers: AC-13 (Phase 4), AC-15, AC-16, AC-17, currency/weight summaries, allocation conflict privacy & rehearsal studios

-- =========================================================================
-- 1. Equipment Visibility Helper (Zero RLS recursion)
-- =========================================================================
CREATE OR REPLACE FUNCTION public.has_active_equipment_band_access(p_equipment_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.equipment_band_access eba
    WHERE eba.equipment_id = p_equipment_id
      AND eba.revoked_at IS NULL
      AND public.is_band_member(eba.band_id)
  );
$$;

CREATE OR REPLACE FUNCTION public.can_view_equipment(p_equipment_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.equipment eq
    WHERE eq.id = p_equipment_id
      AND (
        eq.owner_user_id = auth.uid()
        OR (eq.ownership_type = 'band' AND public.is_band_member(eq.owner_band_id))
        OR (eq.ownership_type = 'personal' AND public.has_active_equipment_band_access(eq.id))
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.can_manage_equipment(p_equipment_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.equipment eq
    WHERE eq.id = p_equipment_id
      AND (
        (eq.ownership_type = 'personal' AND eq.owner_user_id = auth.uid())
        OR (eq.ownership_type = 'band' AND public.is_band_admin(eq.owner_band_id))
      )
  );
$$;

REVOKE ALL ON FUNCTION public.has_active_equipment_band_access(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_view_equipment(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_manage_equipment(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_active_equipment_band_access(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_view_equipment(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_manage_equipment(uuid) TO authenticated;

-- =========================================================================
-- 2. Default-Deny & Force RLS on All Phase 4 Tables
-- =========================================================================
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;

ALTER TABLE public.equipment ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.equipment FORCE ROW LEVEL SECURITY;

ALTER TABLE public.equipment_private_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.equipment_private_details FORCE ROW LEVEL SECURITY;

ALTER TABLE public.equipment_band_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.equipment_band_access FORCE ROW LEVEL SECURITY;

ALTER TABLE public.event_equipment ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_equipment FORCE ROW LEVEL SECURITY;

ALTER TABLE public.songs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.songs FORCE ROW LEVEL SECURITY;

ALTER TABLE public.song_suggestions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.song_suggestions FORCE ROW LEVEL SECURITY;

ALTER TABLE public.setlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.setlists FORCE ROW LEVEL SECURITY;

ALTER TABLE public.setlist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.setlist_items FORCE ROW LEVEL SECURITY;

ALTER TABLE public.event_setlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_setlists FORCE ROW LEVEL SECURITY;

ALTER TABLE public.setlist_notification_debounce ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.setlist_notification_debounce FORCE ROW LEVEL SECURITY;

ALTER TABLE public.rehearsal_studios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rehearsal_studios FORCE ROW LEVEL SECURITY;

-- =========================================================================
-- 3. Phase 4 RLS Policies
-- =========================================================================

-- equipment (evaluate direct ownership columns inline so INSERT ... RETURNING works cleanly under MVCC)
CREATE POLICY equipment_select_authorized
  ON public.equipment FOR SELECT TO authenticated
  USING (
    owner_user_id = (SELECT auth.uid())
    OR (ownership_type = 'band' AND (SELECT public.is_band_member(owner_band_id)))
    OR (ownership_type = 'personal' AND (SELECT public.has_active_equipment_band_access(id)))
  );

CREATE POLICY equipment_insert_owner_or_admin
  ON public.equipment FOR INSERT TO authenticated
  WITH CHECK (
    (ownership_type = 'personal' AND owner_user_id = (SELECT auth.uid()))
    OR (ownership_type = 'band' AND (SELECT public.is_band_admin(owner_band_id)))
  );

CREATE POLICY equipment_update_owner_or_admin
  ON public.equipment FOR UPDATE TO authenticated
  USING ((SELECT public.can_manage_equipment(id)))
  WITH CHECK ((SELECT public.can_manage_equipment(id)));

CREATE POLICY equipment_delete_owner_or_admin
  ON public.equipment FOR DELETE TO authenticated
  USING ((SELECT public.can_manage_equipment(id)));

-- equipment_private_details (STRICTLY owner or Band Admin for band-owned gear; shared fields via RPC)
CREATE POLICY equipment_private_details_all_manager
  ON public.equipment_private_details FOR ALL TO authenticated
  USING ((SELECT public.can_manage_equipment(equipment_id)))
  WITH CHECK ((SELECT public.can_manage_equipment(equipment_id)));

-- equipment_band_access
CREATE POLICY equipment_band_access_select_owner_or_band
  ON public.equipment_band_access FOR SELECT TO authenticated
  USING (
    (SELECT public.can_manage_equipment(equipment_id))
    OR (revoked_at IS NULL AND (SELECT public.is_band_member(band_id)))
  );

CREATE POLICY equipment_band_access_manage_owner
  ON public.equipment_band_access FOR ALL TO authenticated
  USING ((SELECT public.can_manage_equipment(equipment_id)))
  WITH CHECK (
    (SELECT public.can_manage_equipment(equipment_id))
    AND granted_by = (SELECT auth.uid())
    AND (SELECT public.is_band_member(band_id))
  );

-- event_equipment
CREATE POLICY event_equipment_select_member
  ON public.event_equipment FOR SELECT TO authenticated
  USING ((SELECT public.is_band_member(band_id)));

CREATE POLICY event_equipment_insert_admin
  ON public.event_equipment FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_band_admin(band_id)));

CREATE POLICY event_equipment_update_admin_or_responsible
  ON public.event_equipment FOR UPDATE TO authenticated
  USING (
    (SELECT public.is_band_admin(band_id))
    OR (responsible_user_id = (SELECT auth.uid()) AND (SELECT public.is_band_member(band_id)))
  )
  WITH CHECK (
    (SELECT public.is_band_admin(band_id))
    OR (responsible_user_id = (SELECT auth.uid()) AND (SELECT public.is_band_member(band_id)))
  );

CREATE POLICY event_equipment_delete_admin
  ON public.event_equipment FOR DELETE TO authenticated
  USING ((SELECT public.is_band_admin(band_id)));

-- songs
CREATE POLICY songs_select_member
  ON public.songs FOR SELECT TO authenticated
  USING ((SELECT public.is_band_member(band_id)));

CREATE POLICY songs_manage_admin
  ON public.songs FOR ALL TO authenticated
  USING ((SELECT public.is_band_admin(band_id)))
  WITH CHECK ((SELECT public.is_band_admin(band_id)));

-- song_suggestions
CREATE POLICY song_suggestions_select_member
  ON public.song_suggestions FOR SELECT TO authenticated
  USING ((SELECT public.is_band_member(band_id)));

CREATE POLICY song_suggestions_insert_member
  ON public.song_suggestions FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_band_member(band_id)) AND suggested_by = (SELECT auth.uid()));

CREATE POLICY song_suggestions_update_admin_or_pending_author
  ON public.song_suggestions FOR UPDATE TO authenticated
  USING (
    (SELECT public.is_band_admin(band_id))
    OR (suggested_by = (SELECT auth.uid()) AND status = 'pending')
  )
  WITH CHECK (
    (SELECT public.is_band_admin(band_id))
    OR (suggested_by = (SELECT auth.uid()) AND status = 'pending')
  );

CREATE POLICY song_suggestions_delete_pending_author
  ON public.song_suggestions FOR DELETE TO authenticated
  USING (suggested_by = (SELECT auth.uid()) AND status = 'pending');

-- setlists, setlist_items, event_setlists
CREATE POLICY setlists_select_member
  ON public.setlists FOR SELECT TO authenticated
  USING ((SELECT public.is_band_member(band_id)));

CREATE POLICY setlists_manage_admin
  ON public.setlists FOR ALL TO authenticated
  USING ((SELECT public.is_band_admin(band_id)))
  WITH CHECK ((SELECT public.is_band_admin(band_id)));

CREATE POLICY setlist_items_select_member
  ON public.setlist_items FOR SELECT TO authenticated
  USING ((SELECT public.is_band_member(band_id)));

CREATE POLICY setlist_items_manage_admin
  ON public.setlist_items FOR ALL TO authenticated
  USING ((SELECT public.is_band_admin(band_id)))
  WITH CHECK ((SELECT public.is_band_admin(band_id)));

CREATE POLICY event_setlists_select_member
  ON public.event_setlists FOR SELECT TO authenticated
  USING ((SELECT public.is_band_member(band_id)));

CREATE POLICY event_setlists_manage_admin
  ON public.event_setlists FOR ALL TO authenticated
  USING ((SELECT public.is_band_admin(band_id)))
  WITH CHECK ((SELECT public.is_band_admin(band_id)));

-- setlist_notification_debounce: intentionally ZERO client policies (triggers & service_role only)

-- rehearsal_studios (Shared across all bands; any authenticated musician can contribute unlisted studios)
CREATE POLICY rehearsal_studios_select_active
  ON public.rehearsal_studios FOR SELECT TO authenticated
  USING (status = 'active');

CREATE POLICY rehearsal_studios_insert_community
  ON public.rehearsal_studios FOR INSERT TO authenticated
  WITH CHECK (
    source = 'community'::public.studio_source
    AND status = 'active'::public.studio_status
    AND created_by = (SELECT auth.uid())
  );

CREATE POLICY rehearsal_studios_update_creator
  ON public.rehearsal_studios FOR UPDATE TO authenticated
  USING (source = 'community' AND created_by = (SELECT auth.uid()))
  WITH CHECK (source = 'community' AND created_by = (SELECT auth.uid()));

-- =========================================================================
-- 4. Private Storage Bucket: equipment-files
-- =========================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'equipment-files',
  'equipment-files',
  false,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Band gear: band/{band_id}/{equipment_id}/{shared|private}/{file}
-- Personal gear: personal/{user_id}/{equipment_id}/{shared|private}/{file}
CREATE POLICY storage_equipment_files_select
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'equipment-files'
    AND (
      (
        (storage.foldername(name))[1] = 'band'
        AND (storage.foldername(name))[2] ~ '^[0-9a-fA-F-]{36}$'
        AND (
          ((storage.foldername(name))[4] = 'shared' AND (SELECT public.is_band_member(((storage.foldername(name))[2])::uuid)))
          OR ((storage.foldername(name))[4] = 'private' AND (SELECT public.is_band_admin(((storage.foldername(name))[2])::uuid)))
        )
      )
      OR (
        (storage.foldername(name))[1] = 'personal'
        AND (storage.foldername(name))[2] ~ '^[0-9a-fA-F-]{36}$'
        AND (storage.foldername(name))[3] ~ '^[0-9a-fA-F-]{36}$'
        AND (
          (storage.foldername(name))[2] = (SELECT auth.uid())::text
          OR (
            (storage.foldername(name))[4] = 'shared'
            AND (SELECT public.can_view_equipment(((storage.foldername(name))[3])::uuid))
          )
          OR (
            (storage.foldername(name))[4] = 'private'
            AND EXISTS (
              SELECT 1 FROM public.equipment_band_access eba
              WHERE eba.equipment_id = ((storage.foldername(name))[3])::uuid
                AND eba.revoked_at IS NULL
                AND eba.share_invoices = true
                AND (SELECT public.is_band_member(eba.band_id))
            )
          )
        )
      )
    )
  );

CREATE POLICY storage_equipment_files_write
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'equipment-files'
    AND (
      (
        (storage.foldername(name))[1] = 'personal'
        AND (storage.foldername(name))[2] = (SELECT auth.uid())::text
      )
      OR (
        (storage.foldername(name))[1] = 'band'
        AND (storage.foldername(name))[2] ~ '^[0-9a-fA-F-]{36}$'
        AND (SELECT public.is_band_admin(((storage.foldername(name))[2])::uuid))
      )
    )
  );

CREATE POLICY storage_equipment_files_delete
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'equipment-files'
    AND (
      (
        (storage.foldername(name))[1] = 'personal'
        AND (storage.foldername(name))[2] = (SELECT auth.uid())::text
      )
      OR (
        (storage.foldername(name))[1] = 'band'
        AND (storage.foldername(name))[2] ~ '^[0-9a-fA-F-]{36}$'
        AND (SELECT public.is_band_admin(((storage.foldername(name))[2])::uuid))
      )
    )
  );

-- =========================================================================
-- 5. Authoritative Phase 4 RPCs
-- =========================================================================

-- 5.1 get_band_equipment_inventory (enforces per-field sharing & privacy masking; AC-15, AC-16)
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

  -- Actively shared personal equipment (AC-15, AC-16)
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
    CASE WHEN eq.owner_user_id = v_uid OR eba.share_serial_number THEN epd.serial_number ELSE NULL END AS serial_number,
    CASE WHEN eq.owner_user_id = v_uid OR eba.share_financials THEN epd.purchase_price ELSE NULL END AS purchase_price,
    CASE WHEN eq.owner_user_id = v_uid OR eba.share_financials THEN epd.estimated_value ELSE NULL END AS estimated_value,
    CASE WHEN eq.owner_user_id = v_uid OR eba.share_financials THEN epd.currency ELSE NULL END AS currency,
    CASE WHEN eq.owner_user_id = v_uid OR eba.share_invoices THEN epd.invoice_attachment_id ELSE NULL END AS invoice_attachment_id
  FROM public.equipment_band_access eba
  JOIN public.equipment eq ON eq.id = eba.equipment_id
  LEFT JOIN public.profiles p ON p.id = eq.owner_user_id
  LEFT JOIN public.equipment_private_details epd ON epd.equipment_id = eq.id
  WHERE eba.band_id = p_band_id
    AND eba.revoked_at IS NULL
  ORDER BY category ASC, name ASC;
END;
$$;

-- 5.2 get_band_equipment_valuation_summary (currency-grouped totals & missing counts)
CREATE OR REPLACE FUNCTION public.get_band_equipment_valuation_summary(p_band_id uuid)
RETURNS TABLE (
  currency char(3),
  total_estimated_value numeric(14, 2),
  total_purchase_price numeric(14, 2),
  valued_item_count integer,
  missing_value_count integer,
  total_weight_kg numeric(12, 3),
  missing_weight_count integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_band_member(p_band_id) THEN
    RAISE EXCEPTION 'Unauthorized band access' USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN QUERY
  WITH inv AS (
    SELECT * FROM public.get_band_equipment_inventory(p_band_id)
  ),
  weight_totals AS (
    SELECT
      COALESCE(SUM(COALESCE(inv.weight_kg, 0) * inv.quantity), 0)::numeric(12, 3) AS total_w,
      count(*) FILTER (WHERE inv.weight_kg IS NULL)::int AS miss_w,
      count(*) FILTER (WHERE inv.estimated_value IS NULL AND inv.purchase_price IS NULL)::int AS miss_v
    FROM inv
  ),
  by_currency AS (
    SELECT
      inv.currency AS curr,
      COALESCE(SUM(COALESCE(inv.estimated_value, inv.purchase_price, 0) * inv.quantity), 0)::numeric(14, 2) AS sum_est,
      COALESCE(SUM(COALESCE(inv.purchase_price, 0) * inv.quantity), 0)::numeric(14, 2) AS sum_purch,
      count(*)::int AS cnt
    FROM inv
    WHERE inv.currency IS NOT NULL
    GROUP BY inv.currency
  )
  SELECT
    bc.curr AS currency,
    bc.sum_est AS total_estimated_value,
    bc.sum_purch AS total_purchase_price,
    bc.cnt AS valued_item_count,
    wt.miss_v AS missing_value_count,
    wt.total_w AS total_weight_kg,
    wt.miss_w AS missing_weight_count
  FROM weight_totals wt
  LEFT JOIN by_currency bc ON true
  ORDER BY bc.curr ASC NULLS LAST;
END;
$$;

-- 5.3 assign_event_equipment (Admin-only + privacy-safe cross-band physical overlap warning)
CREATE OR REPLACE FUNCTION public.assign_event_equipment(
  p_event_id uuid,
  p_equipment_id uuid,
  p_quantity integer DEFAULT 1,
  p_responsible_user_id uuid DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS TABLE (
  assignment_id uuid,
  has_allocation_conflict boolean,
  conflict_warning text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_ev public.events;
  v_eq public.equipment;
  v_assign_id uuid;
  v_other_allocated integer := 0;
  v_conflict boolean := false;
  v_warning text := NULL;
BEGIN
  SELECT * INTO v_ev FROM public.events WHERE id = p_event_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_uid IS NULL OR NOT public.is_band_admin(v_ev.band_id) THEN
    RAISE EXCEPTION 'Only Band Owner or Admin can assign event equipment'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_eq FROM public.equipment WHERE id = p_equipment_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Equipment not found' USING ERRCODE = 'no_data_found';
  END IF;

  INSERT INTO public.event_equipment (
    band_id, event_id, equipment_id, equipment_name_snapshot, category_snapshot,
    quantity_assigned, responsible_user_id, notes
  )
  VALUES (
    v_ev.band_id, v_ev.id, v_eq.id, v_eq.name, v_eq.category,
    p_quantity, COALESCE(p_responsible_user_id, v_eq.owner_user_id), p_notes
  )
  ON CONFLICT (event_id, equipment_id) WHERE equipment_id IS NOT NULL AND revoked_at IS NULL
  DO UPDATE SET
    quantity_assigned = EXCLUDED.quantity_assigned,
    responsible_user_id = EXCLUDED.responsible_user_id,
    notes = EXCLUDED.notes
  RETURNING id INTO v_assign_id;

  -- Check overlapping physical allocations across ALL bands (without exposing other band names!)
  SELECT COALESCE(SUM(ee.quantity_assigned), 0)::int INTO v_other_allocated
  FROM public.event_equipment ee
  JOIN public.events e2 ON e2.id = ee.event_id
  WHERE ee.equipment_id = p_equipment_id
    AND ee.revoked_at IS NULL
    AND ee.event_id <> p_event_id
    AND e2.status IN ('tentative', 'confirmed')
    AND e2.start_at < v_ev.end_at
    AND e2.end_at > v_ev.start_at;

  IF (v_other_allocated + p_quantity) > v_eq.quantity THEN
    v_conflict := true;
    -- Privacy-safe generic warning to requesting Admin (never reveals other band name or event!)
    v_warning := v_eq.name || ' is already allocated to another overlapping event during this time.';

    -- Notify personal owner directly if this is shared personal gear
    IF v_eq.ownership_type = 'personal' AND v_eq.owner_user_id IS NOT NULL THEN
      PERFORM public._enqueue_notification(
        v_eq.owner_user_id,
        NULL,
        'high'::public.notification_priority,
        'equipment_assign',
        'Equipment double-booked',
        v_eq.name || ' is assigned to overlapping events across your schedule.',
        'event',
        v_ev.id,
        '/event/' || v_ev.id::text,
        'eq_conflict:' || p_equipment_id::text || ':' || v_ev.id::text
      );
    END IF;
  END IF;

  RETURN QUERY SELECT v_assign_id, v_conflict, v_warning;
END;
$$;

-- 5.4 reorder_setlist_items (Admin-only; atomic deferred unique swap + triggers AC-17 debounce)
CREATE OR REPLACE FUNCTION public.reorder_setlist_items(
  p_setlist_id uuid,
  p_ordered_item_ids uuid[]
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_band_id uuid;
  v_idx integer;
  v_item_id uuid;
BEGIN
  SELECT band_id INTO v_band_id FROM public.setlists WHERE id = p_setlist_id;
  IF v_band_id IS NULL THEN
    RAISE EXCEPTION 'Setlist not found' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_uid IS NULL OR NOT public.is_band_admin(v_band_id) THEN
    RAISE EXCEPTION 'Only Band Owner or Admin can reorder setlists'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SET CONSTRAINTS public.uq_setlist_items_position DEFERRED;

  FOR v_idx IN 1..COALESCE(array_length(p_ordered_item_ids, 1), 0) LOOP
    v_item_id := p_ordered_item_ids[v_idx];
    UPDATE public.setlist_items
    SET position = v_idx - 1
    WHERE id = v_item_id AND setlist_id = p_setlist_id;
  END LOOP;

  UPDATE public.setlists SET updated_by = v_uid WHERE id = p_setlist_id;
END;
$$;

-- 5.5 duplicate_setlist (Admin-only; clones setlist + items + remaps medley groups atomically)
CREATE OR REPLACE FUNCTION public.duplicate_setlist(
  p_source_setlist_id uuid,
  p_new_name text
)
RETURNS public.setlists
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_src public.setlists;
  v_new public.setlists;
BEGIN
  SELECT * INTO v_src FROM public.setlists WHERE id = p_source_setlist_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Source setlist not found' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_uid IS NULL OR NOT public.is_band_admin(v_src.band_id) THEN
    RAISE EXCEPTION 'Only Band Owner or Admin can duplicate setlists'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  INSERT INTO public.setlists (band_id, name, description, setlist_type, created_by, updated_by)
  VALUES (v_src.band_id, trim(p_new_name), v_src.description, v_src.setlist_type, v_uid, v_uid)
  RETURNING * INTO v_new;

  WITH distinct_groups AS (
    SELECT medley_group_id AS old_gid
    FROM public.setlist_items
    WHERE setlist_id = p_source_setlist_id AND medley_group_id IS NOT NULL
    GROUP BY medley_group_id
  ),
  group_map AS (
    SELECT old_gid, gen_random_uuid() AS new_gid
    FROM distinct_groups
  )
  INSERT INTO public.setlist_items (
    band_id, setlist_id, position, item_type, section, song_id,
    is_medley, medley_group_id, medley_name, transition_note, label, duration_seconds, notes
  )
  SELECT
    si.band_id, v_new.id, si.position, si.item_type, si.section, si.song_id,
    si.is_medley, gm.new_gid, si.medley_name, si.transition_note, si.label, si.duration_seconds, si.notes
  FROM public.setlist_items si
  LEFT JOIN group_map gm ON gm.old_gid = si.medley_group_id
  WHERE si.setlist_id = p_source_setlist_id
  ORDER BY si.position ASC;

  RETURN v_new;
END;
$$;

-- 5.6 search_rehearsal_studios (Cascading Region -> Town -> Part of town across OSM/Overture + Community)
CREATE OR REPLACE FUNCTION public.search_rehearsal_studios(
  p_country_region text DEFAULT NULL,
  p_city text DEFAULT NULL,
  p_neighborhood text DEFAULT NULL,
  p_query text DEFAULT NULL
)
RETURNS SETOF public.rehearsal_studios
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_region text := NULLIF(lower(trim(COALESCE(p_country_region, ''))), '');
  v_city text := NULLIF(lower(trim(COALESCE(p_city, ''))), '');
  v_area text := NULLIF(lower(trim(COALESCE(p_neighborhood, ''))), '');
  v_q text := NULLIF(lower(trim(COALESCE(p_query, ''))), '');
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN QUERY
  SELECT rs.*
  FROM public.rehearsal_studios rs
  WHERE rs.status = 'active'
    AND (v_region IS NULL OR lower(rs.country_region) = v_region)
    AND (v_city IS NULL OR lower(rs.city) = v_city)
    AND (v_area IS NULL OR lower(COALESCE(rs.neighborhood, '')) = v_area)
    AND (
      v_q IS NULL
      OR lower(rs.name) LIKE '%' || v_q || '%'
      OR lower(COALESCE(rs.neighborhood, '')) LIKE '%' || v_q || '%'
      OR lower(COALESCE(rs.address, '')) LIKE '%' || v_q || '%'
      OR lower(COALESCE(rs.backline_notes, '')) LIKE '%' || v_q || '%'
    )
  ORDER BY
    CASE WHEN v_area IS NOT NULL AND lower(COALESCE(rs.neighborhood, '')) = v_area THEN 0 ELSE 1 END,
    rs.name ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_band_equipment_inventory(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_band_equipment_valuation_summary(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.assign_event_equipment(uuid, uuid, integer, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.reorder_setlist_items(uuid, uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.duplicate_setlist(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.search_rehearsal_studios(text, text, text, text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.get_band_equipment_inventory(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_band_equipment_valuation_summary(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.assign_event_equipment(uuid, uuid, integer, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reorder_setlist_items(uuid, uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.duplicate_setlist(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.search_rehearsal_studios(text, text, text, text) TO authenticated;
