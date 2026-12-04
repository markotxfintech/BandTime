-- BandTime Phase 2 — Migration 0008: RLS Policies, Conflict Engine, Triggers & Authoritative RPCs
-- Covers: AC-05, AC-06, AC-07, AC-08, AC-09, AC-10, AC-11, AC-12, AC-13 (Phase 2),
--         AC-14, AC-19, AC-22, AC-23, AC-25, AC-26

-- =========================================================================
-- 1. Phase 2 RLS Helper Functions
-- =========================================================================

CREATE OR REPLACE FUNCTION public.is_event_visible(p_event_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.events e
    WHERE e.id = p_event_id
      AND public.is_band_member(e.band_id)
      AND (e.status <> 'draft' OR public.is_band_admin(e.band_id))
  );
$$;

CREATE OR REPLACE FUNCTION public.is_poll_visible(p_poll_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.polls p
    WHERE p.id = p_poll_id
      AND public.is_band_member(p.band_id)
      AND (p.status <> 'draft' OR public.is_band_admin(p.band_id))
  );
$$;

CREATE OR REPLACE FUNCTION public.can_view_poll_results(p_poll_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_poll public.polls;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN false;
  END IF;

  SELECT * INTO v_poll FROM public.polls WHERE id = p_poll_id;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  -- Must be an active member of this band
  IF NOT EXISTS (
    SELECT 1
    FROM public.band_members bm
    JOIN public.bands b ON b.id = bm.band_id
    WHERE bm.band_id = v_poll.band_id
      AND bm.user_id = p_user_id
      AND bm.status = 'active'
      AND b.deleted_at IS NULL
  ) THEN
    RETURN false;
  END IF;

  IF v_poll.status = 'draft' THEN
    RETURN EXISTS (
      SELECT 1 FROM public.band_members bm
      WHERE bm.band_id = v_poll.band_id
        AND bm.user_id = p_user_id
        AND bm.status = 'active'
        AND bm.role IN ('owner', 'admin')
    );
  END IF;

  IF v_poll.results_visibility = 'live' THEN
    RETURN true;
  END IF;

  IF v_poll.status IN ('closed', 'resolved') THEN
    RETURN true;
  END IF;

  IF v_poll.results_visibility = 'after_vote' THEN
    RETURN EXISTS (
      SELECT 1
      FROM public.poll_votes pv
      WHERE pv.poll_id = p_poll_id
        AND pv.user_id = p_user_id
    );
  END IF;

  -- results_visibility = 'after_close' while still open/cancelled
  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION public.is_event_visible(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_poll_visible(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_view_poll_results(uuid, uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.is_event_visible(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_poll_visible(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_view_poll_results(uuid, uuid) TO authenticated;

-- =========================================================================
-- 2. Default-Deny & Force RLS on All Phase 2 Tables
-- =========================================================================

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;

ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events FORCE ROW LEVEL SECURITY;

ALTER TABLE public.event_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_participants FORCE ROW LEVEL SECURITY;

ALTER TABLE public.event_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_proposals FORCE ROW LEVEL SECURITY;

ALTER TABLE public.event_reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_reminders FORCE ROW LEVEL SECURITY;

ALTER TABLE public.polls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.polls FORCE ROW LEVEL SECURITY;

ALTER TABLE public.poll_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poll_options FORCE ROW LEVEL SECURITY;

ALTER TABLE public.poll_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poll_participants FORCE ROW LEVEL SECURITY;

ALTER TABLE public.poll_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poll_votes FORCE ROW LEVEL SECURITY;

ALTER TABLE public.personal_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.personal_events FORCE ROW LEVEL SECURITY;

ALTER TABLE public.user_conflicts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_conflicts FORCE ROW LEVEL SECURITY;

-- =========================================================================
-- 3. Phase 2 RLS Policies
-- =========================================================================

-- events
CREATE POLICY events_select_member
  ON public.events FOR SELECT TO authenticated
  USING (
    (SELECT public.is_band_member(band_id))
    AND (status <> 'draft' OR (SELECT public.is_band_admin(band_id)))
  );

CREATE POLICY events_insert_admin
  ON public.events FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_band_admin(band_id)));

CREATE POLICY events_update_admin
  ON public.events FOR UPDATE TO authenticated
  USING ((SELECT public.is_band_admin(band_id)))
  WITH CHECK ((SELECT public.is_band_admin(band_id)));

CREATE POLICY events_delete_draft_admin
  ON public.events FOR DELETE TO authenticated
  USING ((SELECT public.is_band_admin(band_id)) AND status = 'draft');

-- event_participants (own RSVP updates go through set_event_rsvp RPC)
CREATE POLICY event_participants_select_visible
  ON public.event_participants FOR SELECT TO authenticated
  USING (
    (SELECT public.is_band_member(band_id))
    AND (SELECT public.is_event_visible(event_id))
  );

CREATE POLICY event_participants_insert_admin
  ON public.event_participants FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_band_admin(band_id)));

CREATE POLICY event_participants_update_admin
  ON public.event_participants FOR UPDATE TO authenticated
  USING ((SELECT public.is_band_admin(band_id)))
  WITH CHECK ((SELECT public.is_band_admin(band_id)));

CREATE POLICY event_participants_delete_admin
  ON public.event_participants FOR DELETE TO authenticated
  USING ((SELECT public.is_band_admin(band_id)));

-- event_proposals
CREATE POLICY event_proposals_select_admin_or_self
  ON public.event_proposals FOR SELECT TO authenticated
  USING (
    (SELECT public.is_band_admin(band_id))
    OR ((SELECT public.is_band_member(band_id)) AND proposed_by = (SELECT auth.uid()))
  );

CREATE POLICY event_proposals_insert_member
  ON public.event_proposals FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT public.is_band_member(band_id))
    AND proposed_by = (SELECT auth.uid())
  );

CREATE POLICY event_proposals_update_admin_or_pending_self
  ON public.event_proposals FOR UPDATE TO authenticated
  USING (
    (SELECT public.is_band_admin(band_id))
    OR (proposed_by = (SELECT auth.uid()) AND status = 'pending')
  )
  WITH CHECK (
    (SELECT public.is_band_admin(band_id))
    OR (proposed_by = (SELECT auth.uid()) AND status = 'pending')
  );

CREATE POLICY event_proposals_delete_pending_self
  ON public.event_proposals FOR DELETE TO authenticated
  USING (proposed_by = (SELECT auth.uid()) AND status = 'pending');

-- event_reminders
CREATE POLICY event_reminders_select_member
  ON public.event_reminders FOR SELECT TO authenticated
  USING ((SELECT public.is_band_member(band_id)));

CREATE POLICY event_reminders_manage_admin
  ON public.event_reminders FOR ALL TO authenticated
  USING ((SELECT public.is_band_admin(band_id)))
  WITH CHECK ((SELECT public.is_band_admin(band_id)));

-- polls
CREATE POLICY polls_select_member
  ON public.polls FOR SELECT TO authenticated
  USING (
    (SELECT public.is_band_member(band_id))
    AND (status <> 'draft' OR (SELECT public.is_band_admin(band_id)))
  );

CREATE POLICY polls_insert_admin
  ON public.polls FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_band_admin(band_id)));

CREATE POLICY polls_update_admin
  ON public.polls FOR UPDATE TO authenticated
  USING ((SELECT public.is_band_admin(band_id)))
  WITH CHECK ((SELECT public.is_band_admin(band_id)));

CREATE POLICY polls_delete_draft_admin
  ON public.polls FOR DELETE TO authenticated
  USING ((SELECT public.is_band_admin(band_id)) AND status = 'draft');

-- poll_options
CREATE POLICY poll_options_select_visible
  ON public.poll_options FOR SELECT TO authenticated
  USING ((SELECT public.is_poll_visible(poll_id)));

CREATE POLICY poll_options_insert_admin
  ON public.poll_options FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_band_admin(band_id)));

CREATE POLICY poll_options_update_admin
  ON public.poll_options FOR UPDATE TO authenticated
  USING ((SELECT public.is_band_admin(band_id)))
  WITH CHECK ((SELECT public.is_band_admin(band_id)));

CREATE POLICY poll_options_delete_draft_admin
  ON public.poll_options FOR DELETE TO authenticated
  USING (
    (SELECT public.is_band_admin(band_id))
    AND EXISTS (SELECT 1 FROM public.polls p WHERE p.id = poll_id AND p.status = 'draft')
  );

-- poll_participants
CREATE POLICY poll_participants_select_visible
  ON public.poll_participants FOR SELECT TO authenticated
  USING ((SELECT public.is_poll_visible(poll_id)));

CREATE POLICY poll_participants_insert_admin
  ON public.poll_participants FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_band_admin(band_id)));

CREATE POLICY poll_participants_update_admin
  ON public.poll_participants FOR UPDATE TO authenticated
  USING ((SELECT public.is_band_admin(band_id)))
  WITH CHECK ((SELECT public.is_band_admin(band_id)));

CREATE POLICY poll_participants_delete_draft_admin
  ON public.poll_participants FOR DELETE TO authenticated
  USING (
    (SELECT public.is_band_admin(band_id))
    AND EXISTS (SELECT 1 FROM public.polls p WHERE p.id = poll_id AND p.status = 'draft')
  );

-- poll_votes (strictly enforces results_visibility even on direct PostgREST SELECT!)
CREATE POLICY poll_votes_select_visibility
  ON public.poll_votes FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR (
      (SELECT public.is_band_member(band_id))
      AND (SELECT public.can_view_poll_results(poll_id, (SELECT auth.uid())))
    )
  );

CREATE POLICY poll_votes_insert_self
  ON public.poll_votes FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND (SELECT public.is_band_member(band_id))
  );

CREATE POLICY poll_votes_update_self
  ON public.poll_votes FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY poll_votes_delete_self
  ON public.poll_votes FOR DELETE TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.polls p
      WHERE p.id = poll_id
        AND p.status = 'open'
        AND p.allow_vote_changes = true
        AND (p.deadline_at IS NULL OR now() < p.deadline_at)
    )
  );

-- personal_events (strictly private to owner)
CREATE POLICY personal_events_all_self
  ON public.personal_events FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

-- user_conflicts (strictly private read-only to owner; written by conflict engine only)
CREATE POLICY user_conflicts_select_self
  ON public.user_conflicts FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- =========================================================================
-- 4. Internal Reminder & Conflict Engine Helpers
-- =========================================================================

CREATE OR REPLACE FUNCTION public._schedule_default_event_reminders(p_event_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_event public.events;
  v_offset integer;
  v_when timestamptz;
BEGIN
  SELECT * INTO v_event FROM public.events WHERE id = p_event_id;
  IF NOT FOUND OR v_event.status <> 'confirmed' THEN
    RETURN;
  END IF;

  FOREACH v_offset IN ARRAY ARRAY[1440, 120] LOOP
    v_when := v_event.start_at - make_interval(mins => v_offset);
    IF v_when > now() THEN
      INSERT INTO public.event_reminders (
        band_id, event_id, offset_minutes, scheduled_for, event_version, status, idempotency_key
      )
      VALUES (
        v_event.band_id,
        v_event.id,
        v_offset,
        v_when,
        v_event.event_version,
        'scheduled'::public.reminder_status,
        v_event.id::text || ':v' || v_event.event_version::text || ':' || v_offset::text
      )
      ON CONFLICT (idempotency_key) DO NOTHING;
    END IF;
  END LOOP;
END;
$$;

-- Core Conflict Detection Engine (AC-11, AC-12, AC-19, AC-25)
CREATE OR REPLACE FUNCTION public._recalculate_user_conflicts_internal(p_user_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_buffer integer := 0;
  v_count integer := 0;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN 0;
  END IF;

  SELECT COALESCE(travel_buffer_minutes, 0)
  INTO v_buffer
  FROM public.user_preferences
  WHERE user_id = p_user_id;

  IF to_regclass('pg_temp._computed_conflicts') IS NULL THEN
    CREATE TEMP TABLE pg_temp._computed_conflicts (
      conflict_kind public.conflict_kind NOT NULL,
      severity public.conflict_severity NOT NULL,
      item_a_type public.schedule_item_type NOT NULL,
      item_a_id uuid NOT NULL,
      item_b_type public.schedule_item_type NOT NULL,
      item_b_id uuid NOT NULL,
      overlap_start_at timestamptz,
      overlap_end_at timestamptz,
      gap_minutes integer,
      fingerprint text NOT NULL
    ) ON COMMIT DROP;
  ELSE
    TRUNCATE pg_temp._computed_conflicts;
  END IF;

  WITH schedule_items AS (
    -- 1. Confirmed & Tentative band events where user is active member & RSVP != not_going
    SELECT
      'event'::public.schedule_item_type AS item_type,
      e.id AS item_id,
      NULL::uuid AS poll_id,
      CASE WHEN e.status = 'confirmed' THEN 'confirmed' ELSE 'proposed' END AS tier,
      e.start_at,
      e.end_at
    FROM public.events e
    JOIN public.bands b ON b.id = e.band_id AND b.deleted_at IS NULL
    JOIN public.band_members bm
      ON bm.band_id = e.band_id AND bm.user_id = p_user_id AND bm.status = 'active'
    JOIN public.event_participants ep
      ON ep.event_id = e.id AND ep.user_id = p_user_id AND ep.rsvp_status <> 'not_going'
    WHERE e.status IN ('confirmed', 'tentative')
      AND e.end_at > now()

    UNION ALL

    -- 2. Private personal busy events
    SELECT
      'personal_event'::public.schedule_item_type AS item_type,
      pe.id AS item_id,
      NULL::uuid AS poll_id,
      'private_busy' AS tier,
      pe.start_at,
      pe.end_at
    FROM public.personal_events pe
    WHERE pe.user_id = p_user_id
      AND pe.is_busy = true
      AND pe.end_at > now()

    UNION ALL

    -- 3. Open scheduling poll options (not past deadline, user active participant & did not vote unavailable)
    SELECT
      'poll_option'::public.schedule_item_type AS item_type,
      po.id AS item_id,
      p.id AS poll_id,
      'proposed' AS tier,
      po.start_at,
      po.end_at
    FROM public.poll_options po
    JOIN public.polls p ON p.id = po.poll_id
    JOIN public.bands b ON b.id = p.band_id AND b.deleted_at IS NULL
    JOIN public.band_members bm
      ON bm.band_id = p.band_id AND bm.user_id = p_user_id AND bm.status = 'active'
    JOIN public.poll_participants pp
      ON pp.poll_id = p.id AND pp.user_id = p_user_id AND pp.is_active = true
    LEFT JOIN public.poll_votes pv
      ON pv.option_id = po.id AND pv.participant_id = pp.id
    WHERE p.status = 'open'
      AND p.poll_type IN ('date_time', 'event_option')
      AND (p.deadline_at IS NULL OR p.deadline_at > now())
      AND po.start_at IS NOT NULL
      AND po.end_at IS NOT NULL
      AND po.end_at > now()
      AND (pv.availability IS NULL OR pv.availability <> 'unavailable')
  ),
  raw_pairs AS (
    SELECT
      a.item_type AS item_a_type,
      a.item_id AS item_a_id,
      a.tier AS tier_a,
      a.start_at AS start_a,
      a.end_at AS end_a,
      b.item_type AS item_b_type,
      b.item_id AS item_b_id,
      b.tier AS tier_b,
      b.start_at AS start_b,
      b.end_at AS end_b,
      (a.start_at < b.end_at AND a.end_at > b.start_at) AS is_overlap,
      FLOOR(EXTRACT(EPOCH FROM (GREATEST(a.start_at, b.start_at) - LEAST(a.end_at, b.end_at))) / 60.0)::integer AS calc_gap
    FROM schedule_items a
    JOIN schedule_items b
      ON (a.item_type::text < b.item_type::text)
      OR (a.item_type = b.item_type AND a.item_id < b.item_id)
    WHERE NOT (a.item_type = 'poll_option' AND b.item_type = 'poll_option' AND a.poll_id = b.poll_id)
  ),
  classified AS (
    -- Strict overlaps (adjacent intervals where end_a = start_b have is_overlap = false per AC-25)
    SELECT
      'overlap'::public.conflict_kind AS conflict_kind,
      CASE
        WHEN tier_a IN ('confirmed', 'private_busy') AND tier_b IN ('confirmed', 'private_busy')
          THEN 'high'::public.conflict_severity
        WHEN tier_a IN ('confirmed', 'private_busy') OR tier_b IN ('confirmed', 'private_busy')
          THEN 'medium'::public.conflict_severity
        ELSE 'low'::public.conflict_severity
      END AS severity,
      item_a_type,
      item_a_id,
      item_b_type,
      item_b_id,
      GREATEST(start_a, start_b) AS overlap_start_at,
      LEAST(end_a, end_b) AS overlap_end_at,
      NULL::integer AS gap_minutes
    FROM raw_pairs
    WHERE is_overlap = true

    UNION ALL

    -- Optional travel/prep buffer warning between non-overlapping confirmed/private_busy items (AC-25)
    SELECT
      'travel_buffer'::public.conflict_kind AS conflict_kind,
      'medium'::public.conflict_severity AS severity,
      item_a_type,
      item_a_id,
      item_b_type,
      item_b_id,
      NULL::timestamptz AS overlap_start_at,
      NULL::timestamptz AS overlap_end_at,
      calc_gap AS gap_minutes
    FROM raw_pairs
    WHERE is_overlap = false
      AND v_buffer > 0
      AND tier_a IN ('confirmed', 'private_busy')
      AND tier_b IN ('confirmed', 'private_busy')
      AND calc_gap >= 0
      AND calc_gap < v_buffer
  )
  INSERT INTO pg_temp._computed_conflicts (
    conflict_kind, severity, item_a_type, item_a_id, item_b_type, item_b_id,
    overlap_start_at, overlap_end_at, gap_minutes, fingerprint
  )
  SELECT
    c.conflict_kind,
    c.severity,
    c.item_a_type,
    c.item_a_id,
    c.item_b_type,
    c.item_b_id,
    c.overlap_start_at,
    c.overlap_end_at,
    c.gap_minutes,
    md5(
      c.conflict_kind::text || '|' || c.severity::text || '|' ||
      COALESCE(c.overlap_start_at::text, '') || '|' ||
      COALESCE(c.overlap_end_at::text, '') || '|' ||
      COALESCE(c.gap_minutes::text, '')
    )
  FROM classified c;

  -- Remove conflicts no longer active (AC-19)
  DELETE FROM public.user_conflicts uc
  WHERE uc.user_id = p_user_id
    AND NOT EXISTS (
      SELECT 1 FROM pg_temp._computed_conflicts cc
      WHERE cc.item_a_type = uc.item_a_type
        AND cc.item_a_id = uc.item_a_id
        AND cc.item_b_type = uc.item_b_type
        AND cc.item_b_id = uc.item_b_id
    );

  -- Upsert active conflicts
  INSERT INTO public.user_conflicts (
    user_id, conflict_kind, severity, item_a_type, item_a_id, item_b_type, item_b_id,
    overlap_start_at, overlap_end_at, gap_minutes, fingerprint
  )
  SELECT
    p_user_id, cc.conflict_kind, cc.severity, cc.item_a_type, cc.item_a_id, cc.item_b_type, cc.item_b_id,
    cc.overlap_start_at, cc.overlap_end_at, cc.gap_minutes, cc.fingerprint
  FROM pg_temp._computed_conflicts cc
  ON CONFLICT (user_id, item_a_type, item_a_id, item_b_type, item_b_id)
  DO UPDATE SET
    conflict_kind = EXCLUDED.conflict_kind,
    severity = EXCLUDED.severity,
    overlap_start_at = EXCLUDED.overlap_start_at,
    overlap_end_at = EXCLUDED.overlap_end_at,
    gap_minutes = EXCLUDED.gap_minutes,
    fingerprint = EXCLUDED.fingerprint
  WHERE public.user_conflicts.fingerprint IS DISTINCT FROM EXCLUDED.fingerprint;

  SELECT count(*)::int INTO v_count
  FROM public.user_conflicts
  WHERE user_id = p_user_id;

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public._schedule_default_event_reminders(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._recalculate_user_conflicts_internal(uuid) FROM PUBLIC;

-- Public RPC wrapper (users can only trigger recalculation for themselves)
CREATE OR REPLACE FUNCTION public.recalculate_user_conflicts(p_user_id uuid DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_target uuid := COALESCE(p_user_id, v_uid);
BEGIN
  IF v_uid IS NULL OR v_target <> v_uid THEN
    RAISE EXCEPTION 'You can only recalculate conflicts for your own schedule'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN public._recalculate_user_conflicts_internal(v_target);
END;
$$;

-- =========================================================================
-- 5. Phase 2 Event, Personal Event, Preference & Membership Revocation Triggers
-- =========================================================================

CREATE OR REPLACE FUNCTION public.guard_event_updates_before()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF OLD.status IN ('completed', 'cancelled') AND (
    NEW.start_at IS DISTINCT FROM OLD.start_at
    OR NEW.end_at IS DISTINCT FROM OLD.end_at
    OR NEW.status IS DISTINCT FROM OLD.status
  ) THEN
    RAISE EXCEPTION 'Completed or cancelled events cannot have their time or status modified'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Material edit on confirmed event increments event_version (AC-14)
  IF OLD.status = 'confirmed' AND NEW.status = 'confirmed' AND (
    NEW.start_at IS DISTINCT FROM OLD.start_at
    OR NEW.end_at IS DISTINCT FROM OLD.end_at
    OR NEW.time_zone IS DISTINCT FROM OLD.time_zone
    OR NEW.location_name IS DISTINCT FROM OLD.location_name
    OR NEW.location_address IS DISTINCT FROM OLD.location_address
  ) THEN
    NEW.event_version := OLD.event_version + 1;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_event_material_change_before
  BEFORE UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.guard_event_updates_before();

CREATE OR REPLACE FUNCTION public.handle_event_change_after()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_participant_uid uuid;
BEGIN
  -- Material edit on confirmed event: reset RSVPs, reschedule reminders, recalc conflicts, audit (AC-14)
  IF OLD.status = 'confirmed' AND NEW.status = 'confirmed' AND NEW.event_version > OLD.event_version THEN
    UPDATE public.event_participants
    SET
      rsvp_status = 'no_response'::public.rsvp_status,
      rsvp_note = NULL,
      rsvp_reset_at = now()
    WHERE event_id = NEW.id;

    IF NEW.start_at IS DISTINCT FROM OLD.start_at THEN
      UPDATE public.event_reminders
      SET status = 'cancelled'::public.reminder_status
      WHERE event_id = NEW.id AND status = 'scheduled';

      PERFORM public._schedule_default_event_reminders(NEW.id);
    END IF;

    FOR v_participant_uid IN
      SELECT user_id FROM public.event_participants WHERE event_id = NEW.id
    LOOP
      PERFORM public._recalculate_user_conflicts_internal(v_participant_uid);
    END LOOP;

    INSERT INTO public.audit_logs (band_id, actor_id, action, entity_type, entity_id, metadata)
    VALUES (
      NEW.band_id, auth.uid(), 'event.material_change', 'event', NEW.id,
      jsonb_build_object('event_version', NEW.event_version)
    );
  END IF;

  -- Event cancelled: cancel all pending reminders & recalculate conflicts (AC-19)
  IF OLD.status <> 'cancelled' AND NEW.status = 'cancelled' THEN
    UPDATE public.event_reminders
    SET status = 'cancelled'::public.reminder_status
    WHERE event_id = NEW.id AND status = 'scheduled';

    FOR v_participant_uid IN
      SELECT user_id FROM public.event_participants WHERE event_id = NEW.id
    LOOP
      PERFORM public._recalculate_user_conflicts_internal(v_participant_uid);
    END LOOP;

    INSERT INTO public.audit_logs (band_id, actor_id, action, entity_type, entity_id)
    VALUES (NEW.band_id, auth.uid(), 'event.cancelled', 'event', NEW.id);
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_event_material_change_and_cancel_after
  AFTER UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.handle_event_change_after();

-- Keep conflicts synced when event_participants are added/removed or RSVP changes
CREATE OR REPLACE FUNCTION public.handle_event_participant_conflict_sync()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public._recalculate_user_conflicts_internal(OLD.user_id);
    RETURN OLD;
  END IF;

  IF TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND OLD.rsvp_status IS DISTINCT FROM NEW.rsvp_status) THEN
    PERFORM public._recalculate_user_conflicts_internal(NEW.user_id);
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_event_participants_conflict_sync
  AFTER INSERT OR UPDATE OR DELETE ON public.event_participants
  FOR EACH ROW EXECUTE FUNCTION public.handle_event_participant_conflict_sync();

-- Keep conflicts synced when personal_events change
CREATE OR REPLACE FUNCTION public.handle_personal_event_conflict_sync()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public._recalculate_user_conflicts_internal(OLD.user_id);
    RETURN OLD;
  END IF;

  PERFORM public._recalculate_user_conflicts_internal(NEW.user_id);
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_personal_events_conflict_sync
  AFTER INSERT OR UPDATE OR DELETE ON public.personal_events
  FOR EACH ROW EXECUTE FUNCTION public.handle_personal_event_conflict_sync();

-- Keep travel-buffer conflicts synced when user_preferences.travel_buffer_minutes changes (AC-25)
CREATE OR REPLACE FUNCTION public.handle_user_travel_buffer_sync()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF OLD.travel_buffer_minutes IS DISTINCT FROM NEW.travel_buffer_minutes THEN
    PERFORM public._recalculate_user_conflicts_internal(NEW.user_id);
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_user_preferences_buffer_sync
  AFTER UPDATE ON public.user_preferences
  FOR EACH ROW EXECUTE FUNCTION public.handle_user_travel_buffer_sync();

-- Upgrade Phase 1 membership revocation trigger with Phase 2 hooks (polls & conflicts)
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

    -- Recalculate user conflicts immediately so revoked band events vanish
    PERFORM public._recalculate_user_conflicts_internal(NEW.user_id);
  END IF;
  RETURN NEW;
END;
$$;

-- Upgrade Phase 1 delete_band RPC to cancel pending reminders & open polls cleanly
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
  SET status = 'revoked'::public.invitation_status, revoked_by = v_uid, revoked_at = now()
  WHERE band_id = p_band_id AND status = 'pending';

  UPDATE public.event_reminders
  SET status = 'cancelled'::public.reminder_status
  WHERE band_id = p_band_id AND status = 'scheduled';

  UPDATE public.polls
  SET status = 'cancelled'::public.poll_status, closed_at = COALESCE(closed_at, now())
  WHERE band_id = p_band_id AND status IN ('draft', 'open');

  UPDATE public.band_members
  SET status = 'removed'::public.membership_status, left_at = now(), removed_by = v_uid
  WHERE band_id = p_band_id AND status = 'active';

  PERFORM set_config('bandtime.trusted_membership_rpc', 'false', true);
  PERFORM set_config('bandtime.allow_owner_transition', 'false', true);

  INSERT INTO public.audit_logs (band_id, actor_id, action, entity_type, entity_id)
  VALUES (p_band_id, v_uid, 'band.deleted', 'band', p_band_id);
END;
$$;

-- =========================================================================
-- 6. Authoritative Phase 2 RPCs
-- =========================================================================

-- 6.1 create_event (Admin helper to create event + invitees atomically)
CREATE OR REPLACE FUNCTION public.create_event(
  p_band_id uuid,
  p_title text,
  p_event_type public.event_type,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_time_zone text DEFAULT 'UTC',
  p_status public.event_status DEFAULT 'confirmed',
  p_location_name text DEFAULT NULL,
  p_location_address text DEFAULT NULL,
  p_location_map_url text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_participant_user_ids uuid[] DEFAULT NULL,
  p_required_user_ids uuid[] DEFAULT '{}'
)
RETURNS public.events
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_event public.events;
  v_member_uid uuid;
BEGIN
  IF v_uid IS NULL OR NOT public.is_band_admin(p_band_id) THEN
    RAISE EXCEPTION 'Only Band Owner or Admin can create events' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_status NOT IN ('draft', 'tentative', 'confirmed') THEN
    RAISE EXCEPTION 'Initial event status must be draft, tentative, or confirmed'
      USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO public.events (
    band_id, title, event_type, status, start_at, end_at, time_zone,
    location_name, location_address, location_map_url, description,
    created_by,
    confirmed_by, confirmed_at
  )
  VALUES (
    p_band_id, trim(p_title), p_event_type, p_status, p_start_at, p_end_at,
    COALESCE(NULLIF(trim(p_time_zone), ''), 'UTC'),
    p_location_name, p_location_address, p_location_map_url, p_description,
    v_uid,
    CASE WHEN p_status = 'confirmed' THEN v_uid ELSE NULL END,
    CASE WHEN p_status = 'confirmed' THEN now() ELSE NULL END
  )
  RETURNING * INTO v_event;

  IF p_participant_user_ids IS NULL THEN
    INSERT INTO public.event_participants (band_id, event_id, user_id, is_required, invited_by)
    SELECT
      p_band_id,
      v_event.id,
      bm.user_id,
      bm.user_id = ANY(COALESCE(p_required_user_ids, '{}')),
      v_uid
    FROM public.band_members bm
    WHERE bm.band_id = p_band_id AND bm.status = 'active';
  ELSE
    FOREACH v_member_uid IN ARRAY p_participant_user_ids LOOP
      INSERT INTO public.event_participants (band_id, event_id, user_id, is_required, invited_by)
      VALUES (
        p_band_id, v_event.id, v_member_uid,
        v_member_uid = ANY(COALESCE(p_required_user_ids, '{}')),
        v_uid
      )
      ON CONFLICT (event_id, user_id) DO NOTHING;
    END LOOP;
  END IF;

  IF p_status = 'confirmed' THEN
    PERFORM public._schedule_default_event_reminders(v_event.id);
  END IF;

  INSERT INTO public.audit_logs (band_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    p_band_id, v_uid, 'event.created', 'event', v_event.id,
    jsonb_build_object('status', p_status, 'title', v_event.title)
  );

  RETURN v_event;
END;
$$;

-- 6.2 confirm_event (Admin-only)
CREATE OR REPLACE FUNCTION public.confirm_event(p_event_id uuid)
RETURNS public.events
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_event public.events;
  v_participant_uid uuid;
BEGIN
  SELECT * INTO v_event FROM public.events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_uid IS NULL OR NOT public.is_band_admin(v_event.band_id) THEN
    RAISE EXCEPTION 'Only Band Owner or Admin can confirm events' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_event.status IN ('cancelled', 'completed') THEN
    RAISE EXCEPTION 'Cancelled or completed events cannot be confirmed' USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.events
  SET
    status = 'confirmed'::public.event_status,
    confirmed_by = v_uid,
    confirmed_at = COALESCE(confirmed_at, now())
  WHERE id = p_event_id
  RETURNING * INTO v_event;

  -- If no participants were explicitly added yet, invite all active band members
  IF NOT EXISTS (SELECT 1 FROM public.event_participants WHERE event_id = p_event_id) THEN
    INSERT INTO public.event_participants (band_id, event_id, user_id, invited_by)
    SELECT v_event.band_id, v_event.id, bm.user_id, v_uid
    FROM public.band_members bm
    WHERE bm.band_id = v_event.band_id AND bm.status = 'active';
  END IF;

  PERFORM public._schedule_default_event_reminders(v_event.id);

  FOR v_participant_uid IN
    SELECT user_id FROM public.event_participants WHERE event_id = v_event.id
  LOOP
    PERFORM public._recalculate_user_conflicts_internal(v_participant_uid);
  END LOOP;

  INSERT INTO public.audit_logs (band_id, actor_id, action, entity_type, entity_id)
  VALUES (v_event.band_id, v_uid, 'event.confirmed', 'event', v_event.id);

  RETURN v_event;
END;
$$;

-- 6.3 cancel_event (Admin-only; AC-19)
CREATE OR REPLACE FUNCTION public.cancel_event(p_event_id uuid)
RETURNS public.events
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_event public.events;
BEGIN
  SELECT * INTO v_event FROM public.events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_uid IS NULL OR NOT public.is_band_admin(v_event.band_id) THEN
    RAISE EXCEPTION 'Only Band Owner or Admin can cancel events' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_event.status = 'cancelled' THEN
    RETURN v_event;
  END IF;

  IF v_event.status = 'completed' THEN
    RAISE EXCEPTION 'Completed events cannot be cancelled' USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.events
  SET
    status = 'cancelled'::public.event_status,
    cancelled_by = v_uid,
    cancelled_at = now()
  WHERE id = p_event_id
  RETURNING * INTO v_event;

  RETURN v_event;
END;
$$;

-- 6.4 set_event_rsvp (Participant-only; supports optional rsvp_note for Not going)
CREATE OR REPLACE FUNCTION public.set_event_rsvp(
  p_event_id uuid,
  p_rsvp_status public.rsvp_status,
  p_rsvp_note text DEFAULT NULL
)
RETURNS public.event_participants
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_event public.events;
  v_ep public.event_participants;
  v_clean_note text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_event FROM public.events WHERE id = p_event_id;
  IF NOT FOUND OR NOT public.is_band_member(v_event.band_id) THEN
    RAISE EXCEPTION 'Event not found or unauthorized' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_event.status NOT IN ('tentative', 'confirmed') THEN
    RAISE EXCEPTION 'RSVP is only available for tentative or confirmed events'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_ep
  FROM public.event_participants
  WHERE event_id = p_event_id AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'You are not invited to this event' USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_clean_note := NULLIF(trim(COALESCE(p_rsvp_note, '')), '');

  UPDATE public.event_participants
  SET
    rsvp_status = p_rsvp_status,
    rsvp_note = CASE
      WHEN v_clean_note IS NOT NULL THEN v_clean_note
      WHEN p_rsvp_status <> 'not_going' THEN NULL
      ELSE NULL
    END,
    rsvp_updated_at = now()
  WHERE id = v_ep.id
  RETURNING * INTO v_ep;

  INSERT INTO public.audit_logs (band_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_event.band_id, v_uid, 'event.rsvp_updated', 'event', v_event.id,
    jsonb_build_object('rsvp_status', p_rsvp_status, 'has_note', v_ep.rsvp_note IS NOT NULL)
  );

  RETURN v_ep;
END;
$$;

-- 6.5 review_event_proposal (Admin-only: approve -> tentative event, or decline)
CREATE OR REPLACE FUNCTION public.review_event_proposal(
  p_proposal_id uuid,
  p_decision text
)
RETURNS public.event_proposals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_prop public.event_proposals;
  v_event public.events;
BEGIN
  SELECT * INTO v_prop FROM public.event_proposals WHERE id = p_proposal_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event proposal not found' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_uid IS NULL OR NOT public.is_band_admin(v_prop.band_id) THEN
    RAISE EXCEPTION 'Only Band Owner or Admin can review proposals' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_prop.status <> 'pending' THEN
    RAISE EXCEPTION 'Proposal has already been reviewed' USING ERRCODE = 'check_violation';
  END IF;

  IF p_decision = 'approve' THEN
    v_event := public.create_event(
      v_prop.band_id,
      v_prop.title,
      v_prop.event_type,
      v_prop.proposed_start_at,
      v_prop.proposed_end_at,
      v_prop.time_zone,
      'tentative'::public.event_status,
      v_prop.location_name,
      NULL,
      NULL,
      v_prop.notes
    );

    UPDATE public.event_proposals
    SET
      status = 'approved'::public.proposal_status,
      reviewed_by = v_uid,
      reviewed_at = now(),
      resulting_event_id = v_event.id
    WHERE id = p_proposal_id
    RETURNING * INTO v_prop;
  ELSIF p_decision = 'decline' THEN
    UPDATE public.event_proposals
    SET
      status = 'declined'::public.proposal_status,
      reviewed_by = v_uid,
      reviewed_at = now()
    WHERE id = p_proposal_id
    RETURNING * INTO v_prop;
  ELSE
    RAISE EXCEPTION 'Decision must be approve or decline' USING ERRCODE = 'check_violation';
  END IF;

  RETURN v_prop;
END;
$$;

-- 6.6 publish_poll (Admin-only; AC-05)
CREATE OR REPLACE FUNCTION public.publish_poll(
  p_poll_id uuid,
  p_participant_ids uuid[] DEFAULT NULL,
  p_required_user_ids uuid[] DEFAULT '{}'
)
RETURNS public.polls
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_poll public.polls;
  v_target_uid uuid;
  v_participant_count integer := 0;
BEGIN
  SELECT * INTO v_poll FROM public.polls WHERE id = p_poll_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Poll not found' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_uid IS NULL OR NOT public.is_band_admin(v_poll.band_id) THEN
    RAISE EXCEPTION 'Only Band Owner or Admin can publish polls' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_poll.status <> 'draft' THEN
    RAISE EXCEPTION 'Only draft polls can be published' USING ERRCODE = 'check_violation';
  END IF;

  -- Snapshot participants if provided or target_all_members
  IF p_participant_ids IS NOT NULL THEN
    FOREACH v_target_uid IN ARRAY p_participant_ids LOOP
      IF NOT EXISTS (
        SELECT 1 FROM public.band_members bm
        WHERE bm.band_id = v_poll.band_id AND bm.user_id = v_target_uid AND bm.status = 'active'
      ) THEN
        RAISE EXCEPTION 'All poll participants must be active members of this band'
          USING ERRCODE = 'check_violation';
      END IF;

      INSERT INTO public.poll_participants (band_id, poll_id, user_id, is_required, was_required, is_active)
      VALUES (
        v_poll.band_id,
        v_poll.id,
        v_target_uid,
        v_target_uid = ANY(COALESCE(p_required_user_ids, '{}')),
        v_target_uid = ANY(COALESCE(p_required_user_ids, '{}')),
        true
      )
      ON CONFLICT (poll_id, user_id) DO UPDATE SET
        is_required = EXCLUDED.is_required,
        was_required = EXCLUDED.was_required,
        is_active = true;
    END LOOP;
  ELSIF NOT EXISTS (SELECT 1 FROM public.poll_participants WHERE poll_id = v_poll.id AND is_active = true) THEN
    INSERT INTO public.poll_participants (band_id, poll_id, user_id, is_required, was_required, is_active)
    SELECT
      v_poll.band_id,
      v_poll.id,
      bm.user_id,
      bm.user_id = ANY(COALESCE(p_required_user_ids, '{}')),
      bm.user_id = ANY(COALESCE(p_required_user_ids, '{}')),
      true
    FROM public.band_members bm
    WHERE bm.band_id = v_poll.band_id AND bm.status = 'active'
    ON CONFLICT (poll_id, user_id) DO UPDATE SET
      is_required = EXCLUDED.is_required,
      was_required = EXCLUDED.was_required,
      is_active = true;
  ELSIF array_length(p_required_user_ids, 1) IS NOT NULL THEN
    UPDATE public.poll_participants
    SET
      is_required = (user_id = ANY(p_required_user_ids)),
      was_required = (user_id = ANY(p_required_user_ids))
    WHERE poll_id = v_poll.id AND is_active = true;
  END IF;

  SELECT count(*)::int INTO v_participant_count
  FROM public.poll_participants
  WHERE poll_id = v_poll.id AND is_active = true;

  IF v_participant_count = 0 THEN
    RAISE EXCEPTION 'Poll must have at least one active participant' USING ERRCODE = 'check_violation';
  END IF;

  -- Transitions draft -> open (trg_prevent_publish_poll_without_two_options validates >=2 options & timestamps)
  UPDATE public.polls
  SET status = 'open'::public.poll_status, opened_at = now()
  WHERE id = v_poll.id
  RETURNING * INTO v_poll;

  -- Recalculate proposed conflicts for all snapshotted participants on scheduling polls
  IF v_poll.poll_type IN ('date_time', 'event_option') THEN
    FOR v_target_uid IN
      SELECT user_id FROM public.poll_participants WHERE poll_id = v_poll.id AND is_active = true
    LOOP
      PERFORM public._recalculate_user_conflicts_internal(v_target_uid);
    END LOOP;
  END IF;

  INSERT INTO public.audit_logs (band_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_poll.band_id, v_uid, 'poll.published', 'poll', v_poll.id,
    jsonb_build_object('participant_count', v_participant_count, 'title', v_poll.title)
  );

  RETURN v_poll;
END;
$$;

-- 6.7 submit_poll_vote (AC-06, AC-07, AC-23)
CREATE OR REPLACE FUNCTION public.submit_poll_vote(
  p_poll_id uuid,
  p_option_id uuid,
  p_availability public.availability_vote DEFAULT NULL
)
RETURNS public.poll_votes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_poll public.polls;
  v_participant public.poll_participants;
  v_weight smallint;
  v_vote public.poll_votes;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_poll FROM public.polls WHERE id = p_poll_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Poll not found' USING ERRCODE = 'no_data_found';
  END IF;

  IF NOT public.is_band_member(v_poll.band_id) THEN
    RAISE EXCEPTION 'Unauthorized band access' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_poll.status <> 'open' THEN
    RAISE EXCEPTION 'Poll is not open for voting (AC-23)' USING ERRCODE = 'check_violation';
  END IF;

  IF v_poll.deadline_at IS NOT NULL AND now() >= v_poll.deadline_at THEN
    RAISE EXCEPTION 'Poll deadline has passed (AC-23)' USING ERRCODE = 'check_violation';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.poll_options WHERE id = p_option_id AND poll_id = p_poll_id
  ) THEN
    RAISE EXCEPTION 'Option does not belong to this poll' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_participant
  FROM public.poll_participants
  WHERE poll_id = p_poll_id AND user_id = v_uid AND is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'You are not an active participant in this poll' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_poll.voting_mode = 'availability' THEN
    IF p_availability IS NULL THEN
      RAISE EXCEPTION 'Availability response is required' USING ERRCODE = 'check_violation';
    END IF;
    v_weight := CASE p_availability
      WHEN 'preferred' THEN 3
      WHEN 'available' THEN 2
      WHEN 'maybe' THEN 1
      WHEN 'unavailable' THEN 0
    END;
  ELSE
    IF p_availability IS NOT NULL THEN
      RAISE EXCEPTION 'Choice polls do not accept availability values' USING ERRCODE = 'check_violation';
    END IF;
    v_weight := 1;

    IF v_poll.voting_mode = 'single_choice' THEN
      IF NOT v_poll.allow_vote_changes AND EXISTS (
        SELECT 1 FROM public.poll_votes
        WHERE poll_id = p_poll_id AND participant_id = v_participant.id AND option_id <> p_option_id
      ) THEN
        RAISE EXCEPTION 'This poll does not allow changing your choice' USING ERRCODE = 'check_violation';
      END IF;

      DELETE FROM public.poll_votes
      WHERE poll_id = p_poll_id AND participant_id = v_participant.id AND option_id <> p_option_id;
    END IF;
  END IF;

  INSERT INTO public.poll_votes (
    band_id, poll_id, option_id, participant_id, user_id, availability, weight
  )
  VALUES (
    v_poll.band_id, p_poll_id, p_option_id, v_participant.id, v_uid, p_availability, v_weight
  )
  ON CONFLICT (option_id, participant_id)
  DO UPDATE SET
    availability = EXCLUDED.availability,
    weight = EXCLUDED.weight
  RETURNING * INTO v_vote;

  IF v_poll.poll_type IN ('date_time', 'event_option') THEN
    PERFORM public._recalculate_user_conflicts_internal(v_uid);
  END IF;

  RETURN v_vote;
END;
$$;

-- 6.8 get_poll_recommendations (AC-07, AC-08, AC-09, AC-26 + results_visibility)
CREATE OR REPLACE FUNCTION public.get_poll_recommendations(p_poll_id uuid)
RETURNS TABLE (
  option_id uuid,
  label text,
  start_at timestamptz,
  end_at timestamptz,
  time_zone text,
  location_name text,
  sort_order integer,
  results_hidden boolean,
  total_participants integer,
  responded_participants integer,
  available_count integer,
  maybe_count integer,
  unavailable_count integer,
  pending_count integer,
  score integer,
  is_eligible boolean,
  known_permitted_conflict_count integer,
  is_preliminary boolean,
  is_tied boolean,
  has_eligible_option boolean,
  unmet_requirements text[],
  rank_order integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_poll public.polls;
  v_can_view boolean;
  v_total_participants integer;
  v_responded_participants integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_poll FROM public.polls WHERE id = p_poll_id;
  IF NOT FOUND OR NOT public.is_band_member(v_poll.band_id) THEN
    RAISE EXCEPTION 'Unauthorized poll access' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_poll.status = 'draft' AND NOT public.is_band_admin(v_poll.band_id) THEN
    RAISE EXCEPTION 'Draft polls are only visible to Band Admins' USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_can_view := public.can_view_poll_results(p_poll_id, v_uid);

  SELECT count(*)::int INTO v_total_participants
  FROM public.poll_participants pp
  WHERE pp.poll_id = p_poll_id AND pp.is_active = true;

  SELECT count(DISTINCT pv.participant_id)::int INTO v_responded_participants
  FROM public.poll_votes pv
  JOIN public.poll_participants pp ON pp.id = pv.participant_id AND pp.is_active = true
  WHERE pv.poll_id = p_poll_id;

  IF NOT v_can_view THEN
    RETURN QUERY
    SELECT
      po.id,
      po.label,
      po.start_at,
      po.end_at,
      po.time_zone,
      po.location_name,
      po.sort_order,
      true AS results_hidden,
      v_total_participants,
      v_responded_participants,
      NULL::integer,
      NULL::integer,
      NULL::integer,
      NULL::integer,
      NULL::integer,
      NULL::boolean,
      NULL::integer,
      NULL::boolean,
      NULL::boolean,
      NULL::boolean,
      '{}'::text[],
      po.sort_order + 1
    FROM public.poll_options po
    WHERE po.poll_id = p_poll_id
    ORDER BY po.sort_order ASC, po.id ASC;
    RETURN;
  END IF;

  RETURN QUERY
  WITH active_parts AS (
    SELECT pp.id AS participant_id, pp.user_id, pp.is_required
    FROM public.poll_participants pp
    WHERE pp.poll_id = p_poll_id AND pp.is_active = true
  ),
  option_metrics AS (
    SELECT
      po.id AS opt_id,
      po.label,
      po.start_at,
      po.end_at,
      po.time_zone,
      po.location_name,
      po.sort_order,
      CASE
        WHEN v_poll.voting_mode = 'availability' THEN
          count(pv.id) FILTER (WHERE pv.availability IN ('preferred', 'available'))::int
        ELSE
          count(pv.id)::int
      END AS avail_cnt,
      CASE
        WHEN v_poll.voting_mode = 'availability' THEN
          count(pv.id) FILTER (WHERE pv.availability = 'maybe')::int
        ELSE 0
      END AS maybe_cnt,
      CASE
        WHEN v_poll.voting_mode = 'availability' THEN
          count(pv.id) FILTER (WHERE pv.availability = 'unavailable')::int
        ELSE 0
      END AS unavail_cnt,
      CASE
        WHEN v_poll.voting_mode = 'availability' THEN
          GREATEST(v_total_participants - count(pv.id)::int, 0)
        ELSE
          GREATEST(v_total_participants - v_responded_participants, 0)
      END AS pend_cnt,
      COALESCE(SUM(pv.weight), 0)::int AS total_score,
      CASE
        WHEN v_poll.voting_mode = 'availability' THEN
          count(ap.participant_id) FILTER (
            WHERE ap.is_required = true
              AND (pv.availability IS NULL OR pv.availability NOT IN ('preferred', 'available'))
          )::int
        ELSE 0
      END AS unmet_required_cnt,
      -- AC-26: Opt-in only generic conflict count (ZERO details of other bands/personal events exposed)
      CASE
        WHEN po.start_at IS NOT NULL AND po.end_at IS NOT NULL THEN (
          SELECT count(DISTINCT ap2.user_id)::int
          FROM active_parts ap2
          JOIN public.user_privacy_settings ups
            ON ups.user_id = ap2.user_id
           AND ups.share_cross_band_conflict_indicator = true
          LEFT JOIN public.poll_votes pv2
            ON pv2.option_id = po.id AND pv2.participant_id = ap2.participant_id
          WHERE (pv2.availability IS NULL OR pv2.availability <> 'unavailable')
            AND (
              EXISTS (
                SELECT 1
                FROM public.events e
                JOIN public.bands b ON b.id = e.band_id AND b.deleted_at IS NULL
                JOIN public.band_members bm
                  ON bm.band_id = e.band_id AND bm.user_id = ap2.user_id AND bm.status = 'active'
                JOIN public.event_participants ep
                  ON ep.event_id = e.id AND ep.user_id = ap2.user_id AND ep.rsvp_status <> 'not_going'
                WHERE e.status = 'confirmed'
                  AND e.id IS DISTINCT FROM v_poll.linked_event_id
                  AND e.start_at < po.end_at
                  AND e.end_at > po.start_at
              )
              OR EXISTS (
                SELECT 1
                FROM public.personal_events pe
                WHERE pe.user_id = ap2.user_id
                  AND pe.is_busy = true
                  AND pe.start_at < po.end_at
                  AND pe.end_at > po.start_at
              )
            )
        )
        ELSE 0
      END AS permitted_conflicts
    FROM public.poll_options po
    LEFT JOIN active_parts ap ON true
    LEFT JOIN public.poll_votes pv
      ON pv.option_id = po.id AND pv.participant_id = ap.participant_id
    WHERE po.poll_id = p_poll_id
    GROUP BY po.id
  ),
  evaluated AS (
    SELECT
      om.*,
      (
        om.avail_cnt >= COALESCE(v_poll.min_attendance, 1)
        AND om.unmet_required_cnt = 0
      ) AS eligible,
      array_remove(ARRAY[
        CASE
          WHEN om.avail_cnt < COALESCE(v_poll.min_attendance, 1) THEN
            'Minimum attendance not met (' || om.avail_cnt || ' of ' || COALESCE(v_poll.min_attendance, 1) || ')'
          ELSE NULL
        END,
        CASE
          WHEN om.unmet_required_cnt > 0 THEN
            'Required participant unavailable or pending (' || om.unmet_required_cnt || ')'
          ELSE NULL
        END
      ], NULL) AS unmet_reasons
    FROM option_metrics om
  ),
  ranked AS (
    SELECT
      ev.*,
      bool_or(ev.pend_cnt > 0) OVER () AS poll_is_preliminary,
      bool_or(ev.eligible) OVER () AS poll_has_eligible,
      (count(*) OVER (
        PARTITION BY ev.eligible, ev.avail_cnt, ev.total_score, ev.permitted_conflicts, ev.pend_cnt
      ) > 1) AS tied,
      row_number() OVER (
        ORDER BY
          ev.eligible DESC,
          ev.avail_cnt DESC,
          ev.total_score DESC,
          ev.permitted_conflicts ASC,
          ev.pend_cnt ASC,
          ev.sort_order ASC,
          ev.opt_id ASC
      )::int AS rnk
    FROM evaluated ev
  )
  SELECT
    r.opt_id,
    r.label,
    r.start_at,
    r.end_at,
    r.time_zone,
    r.location_name,
    r.sort_order,
    false AS results_hidden,
    v_total_participants,
    v_responded_participants,
    r.avail_cnt,
    r.maybe_cnt,
    r.unavail_cnt,
    r.pend_cnt,
    r.total_score,
    r.eligible,
    r.permitted_conflicts,
    r.poll_is_preliminary,
    r.tied,
    r.poll_has_eligible,
    r.unmet_reasons,
    r.rnk
  FROM ranked r
  ORDER BY r.rnk ASC;
END;
$$;

-- 6.9 close_poll (Admin-only)
CREATE OR REPLACE FUNCTION public.close_poll(p_poll_id uuid)
RETURNS public.polls
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_poll public.polls;
  v_part_uid uuid;
BEGIN
  SELECT * INTO v_poll FROM public.polls WHERE id = p_poll_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Poll not found' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_uid IS NULL OR NOT public.is_band_admin(v_poll.band_id) THEN
    RAISE EXCEPTION 'Only Band Owner or Admin can close polls' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_poll.status <> 'open' THEN
    RAISE EXCEPTION 'Only open polls can be closed' USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.polls
  SET status = 'closed'::public.poll_status, closed_at = now()
  WHERE id = p_poll_id
  RETURNING * INTO v_poll;

  IF v_poll.poll_type IN ('date_time', 'event_option') THEN
    FOR v_part_uid IN
      SELECT user_id FROM public.poll_participants WHERE poll_id = p_poll_id AND is_active = true
    LOOP
      PERFORM public._recalculate_user_conflicts_internal(v_part_uid);
    END LOOP;
  END IF;

  INSERT INTO public.audit_logs (band_id, actor_id, action, entity_type, entity_id)
  VALUES (v_poll.band_id, v_uid, 'poll.closed', 'poll', v_poll.id);

  RETURN v_poll;
END;
$$;

-- 6.10 resolve_poll (Admin-only, ACID, idempotent; AC-10, AC-22)
CREATE OR REPLACE FUNCTION public.resolve_poll(
  p_poll_id uuid,
  p_option_id uuid,
  p_idempotency_key text DEFAULT NULL,
  p_override_ineligible boolean DEFAULT false
)
RETURNS TABLE (
  poll_id uuid,
  resolved_option_id uuid,
  resolved_event_id uuid,
  already_resolved boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_poll public.polls;
  v_option public.poll_options;
  v_is_eligible boolean := true;
  v_unmet text[] := '{}';
  v_event_id uuid := NULL;
  v_part_uid uuid;
  v_clean_key text := NULLIF(trim(COALESCE(p_idempotency_key, '')), '');
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Lock poll row to prevent race conditions / double resolution (AC-22)
  SELECT * INTO v_poll FROM public.polls WHERE id = p_poll_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Poll not found' USING ERRCODE = 'no_data_found';
  END IF;

  IF NOT public.is_band_admin(v_poll.band_id) THEN
    RAISE EXCEPTION 'Only Band Owner or Admin can resolve polls' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_poll.status = 'cancelled' THEN
    RAISE EXCEPTION 'Cancelled polls cannot be resolved' USING ERRCODE = 'check_violation';
  END IF;

  IF v_poll.status = 'draft' THEN
    RAISE EXCEPTION 'Draft polls must be published before resolving' USING ERRCODE = 'check_violation';
  END IF;

  -- Idempotent replay check (AC-22)
  IF v_poll.status = 'resolved' THEN
    IF (v_clean_key IS NOT NULL AND v_poll.resolution_idempotency_key = v_clean_key)
       OR v_poll.resolved_option_id = p_option_id THEN
      RETURN QUERY SELECT v_poll.id, v_poll.resolved_option_id, v_poll.resolved_event_id, true;
      RETURN;
    END IF;
    RAISE EXCEPTION 'Poll has already been resolved to a different option' USING ERRCODE = 'check_violation';
  END IF;

  SELECT po.* INTO v_option
  FROM public.poll_options po
  WHERE po.id = p_option_id AND po.poll_id = p_poll_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Selected option does not belong to this poll' USING ERRCODE = 'check_violation';
  END IF;

  -- Evaluate eligibility unless Admin explicitly confirms override
  IF NOT p_override_ineligible THEN
    SELECT
      (
        CASE
          WHEN v_poll.voting_mode = 'availability' THEN
            (SELECT count(*)::int FROM public.poll_votes pv
             JOIN public.poll_participants pp ON pp.id = pv.participant_id AND pp.is_active = true
             WHERE pv.option_id = p_option_id AND pv.availability IN ('preferred', 'available'))
          ELSE
            (SELECT count(*)::int FROM public.poll_votes pv
             JOIN public.poll_participants pp ON pp.id = pv.participant_id AND pp.is_active = true
             WHERE pv.option_id = p_option_id)
        END >= COALESCE(v_poll.min_attendance, 1)
      )
      AND (
        v_poll.voting_mode <> 'availability'
        OR NOT EXISTS (
          SELECT 1
          FROM public.poll_participants pp
          LEFT JOIN public.poll_votes pv
            ON pv.option_id = p_option_id AND pv.participant_id = pp.id
          WHERE pp.poll_id = p_poll_id
            AND pp.is_active = true
            AND pp.is_required = true
            AND (pv.availability IS NULL OR pv.availability NOT IN ('preferred', 'available'))
        )
      )
    INTO v_is_eligible;

    IF NOT v_is_eligible THEN
      RAISE EXCEPTION 'Selected option does not meet poll eligibility requirements; pass p_override_ineligible = true to confirm override'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  -- Create or confirm linked event atomically for scheduling polls (AC-10)
  IF v_poll.poll_type IN ('date_time', 'event_option') THEN
    IF v_poll.linked_event_id IS NOT NULL THEN
      UPDATE public.events
      SET
        start_at = v_option.start_at,
        end_at = v_option.end_at,
        time_zone = COALESCE(v_option.time_zone, time_zone),
        location_name = COALESCE(v_option.location_name, location_name),
        location_address = COALESCE(v_option.location_address, location_address),
        location_map_url = COALESCE(v_option.location_map_url, location_map_url),
        source_poll_id = v_poll.id,
        status = 'confirmed'::public.event_status,
        confirmed_by = v_uid,
        confirmed_at = now()
      WHERE id = v_poll.linked_event_id
      RETURNING id INTO v_event_id;
    ELSE
      INSERT INTO public.events (
        band_id, title, event_type, status, start_at, end_at, time_zone,
        location_name, location_address, location_map_url, description,
        source_poll_id, created_by, confirmed_by, confirmed_at
      )
      VALUES (
        v_poll.band_id,
        v_poll.title,
        'rehearsal'::public.event_type,
        'confirmed'::public.event_status,
        v_option.start_at,
        v_option.end_at,
        COALESCE(v_option.time_zone, 'UTC'),
        v_option.location_name,
        v_option.location_address,
        v_option.location_map_url,
        v_poll.description,
        v_poll.id,
        v_uid,
        v_uid,
        now()
      )
      RETURNING id INTO v_event_id;
    END IF;

    -- Populate event_participants from active poll_participants with initial RSVP mapped from votes
    INSERT INTO public.event_participants (
      band_id, event_id, user_id, is_required, rsvp_status, rsvp_updated_at, invited_by
    )
    SELECT
      v_poll.band_id,
      v_event_id,
      pp.user_id,
      pp.is_required,
      CASE pv.availability
        WHEN 'preferred' THEN 'going'::public.rsvp_status
        WHEN 'available' THEN 'going'::public.rsvp_status
        WHEN 'maybe' THEN 'maybe'::public.rsvp_status
        WHEN 'unavailable' THEN 'not_going'::public.rsvp_status
        ELSE 'no_response'::public.rsvp_status
      END,
      CASE WHEN pv.id IS NOT NULL THEN now() ELSE NULL END,
      v_uid
    FROM public.poll_participants pp
    LEFT JOIN public.poll_votes pv
      ON pv.option_id = p_option_id AND pv.participant_id = pp.id
    WHERE pp.poll_id = p_poll_id AND pp.is_active = true
    ON CONFLICT (event_id, user_id) DO UPDATE SET
      is_required = EXCLUDED.is_required,
      rsvp_status = EXCLUDED.rsvp_status,
      rsvp_updated_at = EXCLUDED.rsvp_updated_at;

    PERFORM public._schedule_default_event_reminders(v_event_id);
  END IF;

  UPDATE public.polls
  SET
    status = 'resolved'::public.poll_status,
    resolved_option_id = p_option_id,
    resolved_event_id = v_event_id,
    resolved_by = v_uid,
    resolved_at = now(),
    closed_at = COALESCE(closed_at, now()),
    resolution_idempotency_key = COALESCE(v_clean_key, resolution_idempotency_key)
  WHERE id = p_poll_id;

  -- Recalculate conflicts for all active poll participants
  FOR v_part_uid IN
    SELECT pp.user_id FROM public.poll_participants pp WHERE pp.poll_id = p_poll_id AND pp.is_active = true
  LOOP
    PERFORM public._recalculate_user_conflicts_internal(v_part_uid);
  END LOOP;

  INSERT INTO public.audit_logs (band_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_poll.band_id, v_uid, 'poll.resolved', 'poll', v_poll.id,
    jsonb_build_object(
      'resolved_option_id', p_option_id,
      'resolved_event_id', v_event_id,
      'override_ineligible', p_override_ineligible
    )
  );

  RETURN QUERY SELECT v_poll.id, p_option_id, v_event_id, false;
END;
$$;

-- 6.11 get_unified_calendar (All Bands / Selected Band / Personal + Proposed + Conflict Badges)
CREATE OR REPLACE FUNCTION public.get_unified_calendar(
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_band_id uuid DEFAULT NULL,
  p_include_proposed boolean DEFAULT true
)
RETURNS TABLE (
  item_type public.schedule_item_type,
  item_id uuid,
  band_id uuid,
  band_name text,
  band_color_hex text,
  title text,
  subtitle text,
  status text,
  event_type text,
  rsvp_status text,
  rsvp_note text,
  start_at timestamptz,
  end_at timestamptz,
  time_zone text,
  location_name text,
  is_busy boolean,
  poll_id uuid,
  has_conflict boolean,
  highest_conflict_severity public.conflict_severity
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_band_id IS NOT NULL AND NOT public.is_band_member(p_band_id) THEN
    RAISE EXCEPTION 'Unauthorized band access' USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN QUERY
  WITH conflict_summary AS (
    SELECT
      item_type_ref,
      item_id_ref,
      CASE
        WHEN bool_or(sev = 'high') THEN 'high'::public.conflict_severity
        WHEN bool_or(sev = 'medium') THEN 'medium'::public.conflict_severity
        ELSE 'low'::public.conflict_severity
      END AS max_sev
    FROM (
      SELECT uc.item_a_type AS item_type_ref, uc.item_a_id AS item_id_ref, uc.severity AS sev
      FROM public.user_conflicts uc WHERE uc.user_id = v_uid
      UNION ALL
      SELECT uc.item_b_type AS item_type_ref, uc.item_b_id AS item_id_ref, uc.severity AS sev
      FROM public.user_conflicts uc WHERE uc.user_id = v_uid
    ) pairs
    GROUP BY item_type_ref, item_id_ref
  )
  -- 1. Band events (excluding draft for non-admins, excluding cancelled)
  SELECT
    'event'::public.schedule_item_type AS item_type,
    e.id AS item_id,
    e.band_id,
    b.name AS band_name,
    b.color_hex::text AS band_color_hex,
    e.title,
    e.location_name AS subtitle,
    e.status::text AS status,
    e.event_type::text AS event_type,
    ep.rsvp_status::text AS rsvp_status,
    ep.rsvp_note,
    e.start_at,
    e.end_at,
    e.time_zone,
    e.location_name,
    (e.status = 'confirmed' AND COALESCE(ep.rsvp_status::text, 'no_response') <> 'not_going') AS is_busy,
    e.source_poll_id AS poll_id,
    (cs.max_sev IS NOT NULL) AS has_conflict,
    cs.max_sev AS highest_conflict_severity
  FROM public.events e
  JOIN public.bands b ON b.id = e.band_id AND b.deleted_at IS NULL
  JOIN public.band_members bm
    ON bm.band_id = e.band_id AND bm.user_id = v_uid AND bm.status = 'active'
  LEFT JOIN public.event_participants ep
    ON ep.event_id = e.id AND ep.user_id = v_uid
  LEFT JOIN conflict_summary cs
    ON cs.item_type_ref = 'event' AND cs.item_id_ref = e.id
  WHERE e.start_at < p_end_at
    AND e.end_at > p_start_at
    AND e.status <> 'cancelled'
    AND (e.status <> 'draft' OR bm.role IN ('owner', 'admin'))
    AND (p_band_id IS NULL OR e.band_id = p_band_id)
    AND (p_include_proposed = true OR e.status IN ('confirmed', 'completed'))

  UNION ALL

  -- 2. Private personal events (shown when p_band_id IS NULL)
  SELECT
    'personal_event'::public.schedule_item_type AS item_type,
    pe.id AS item_id,
    NULL::uuid AS band_id,
    'Personal'::text AS band_name,
    '#A09AB8'::text AS band_color_hex,
    pe.title,
    pe.category::text AS subtitle,
    CASE WHEN pe.is_busy THEN 'busy' ELSE 'free' END AS status,
    pe.category::text AS event_type,
    NULL::text AS rsvp_status,
    NULL::text AS rsvp_note,
    pe.start_at,
    pe.end_at,
    pe.time_zone,
    NULL::text AS location_name,
    pe.is_busy,
    NULL::uuid AS poll_id,
    (cs.max_sev IS NOT NULL) AS has_conflict,
    cs.max_sev AS highest_conflict_severity
  FROM public.personal_events pe
  LEFT JOIN conflict_summary cs
    ON cs.item_type_ref = 'personal_event' AND cs.item_id_ref = pe.id
  WHERE pe.user_id = v_uid
    AND p_band_id IS NULL
    AND pe.start_at < p_end_at
    AND pe.end_at > p_start_at

  UNION ALL

  -- 3. Proposed open scheduling poll slots (when p_include_proposed = true)
  SELECT
    'poll_option'::public.schedule_item_type AS item_type,
    po.id AS item_id,
    p.band_id,
    b.name AS band_name,
    b.color_hex::text AS band_color_hex,
    p.title AS title,
    po.label AS subtitle,
    'proposed_poll'::text AS status,
    p.poll_type::text AS event_type,
    pv.availability::text AS rsvp_status,
    NULL::text AS rsvp_note,
    po.start_at,
    po.end_at,
    COALESCE(po.time_zone, b.default_time_zone) AS time_zone,
    po.location_name,
    false AS is_busy,
    p.id AS poll_id,
    (cs.max_sev IS NOT NULL) AS has_conflict,
    cs.max_sev AS highest_conflict_severity
  FROM public.poll_options po
  JOIN public.polls p ON p.id = po.poll_id
  JOIN public.bands b ON b.id = p.band_id AND b.deleted_at IS NULL
  JOIN public.band_members bm
    ON bm.band_id = p.band_id AND bm.user_id = v_uid AND bm.status = 'active'
  JOIN public.poll_participants pp
    ON pp.poll_id = p.id AND pp.user_id = v_uid AND pp.is_active = true
  LEFT JOIN public.poll_votes pv
    ON pv.option_id = po.id AND pv.participant_id = pp.id
  LEFT JOIN conflict_summary cs
    ON cs.item_type_ref = 'poll_option' AND cs.item_id_ref = po.id
  WHERE p_include_proposed = true
    AND p.status = 'open'
    AND p.poll_type IN ('date_time', 'event_option')
    AND (p.deadline_at IS NULL OR p.deadline_at > now())
    AND po.start_at IS NOT NULL
    AND po.end_at IS NOT NULL
    AND po.start_at < p_end_at
    AND po.end_at > p_start_at
    AND (p_band_id IS NULL OR p.band_id = p_band_id)
  ORDER BY start_at ASC, item_type ASC;
END;
$$;

-- 6.12 Maintenance jobs (invoked by pg_cron or service_role)
CREATE OR REPLACE FUNCTION public.close_expired_polls()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_closed integer := 0;
  v_uid uuid;
BEGIN
  WITH expired AS (
    UPDATE public.polls
    SET status = 'closed'::public.poll_status, closed_at = now()
    WHERE status = 'open' AND deadline_at IS NOT NULL AND deadline_at <= now()
    RETURNING id
  )
  SELECT count(*)::int INTO v_closed FROM expired;

  IF v_closed > 0 THEN
    FOR v_uid IN
      SELECT DISTINCT pp.user_id
      FROM public.poll_participants pp
      JOIN public.polls p ON p.id = pp.poll_id
      WHERE p.status = 'closed' AND p.closed_at >= now() - interval '2 minutes'
    LOOP
      PERFORM public._recalculate_user_conflicts_internal(v_uid);
    END LOOP;
  END IF;

  RETURN v_closed;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_past_events()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_completed integer := 0;
BEGIN
  UPDATE public.events
  SET status = 'completed'::public.event_status
  WHERE status = 'confirmed' AND end_at < now();

  GET DIAGNOSTICS v_completed = ROW_COUNT;
  RETURN v_completed;
END;
$$;

-- Restrict RPC execution strictly to authenticated users (maintenance jobs to service_role only)
REVOKE ALL ON FUNCTION public.recalculate_user_conflicts(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_event(uuid, text, public.event_type, timestamptz, timestamptz, text, public.event_status, text, text, text, text, uuid[], uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.confirm_event(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cancel_event(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_event_rsvp(uuid, public.rsvp_status, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.review_event_proposal(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.publish_poll(uuid, uuid[], uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.submit_poll_vote(uuid, uuid, public.availability_vote) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_poll_recommendations(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.close_poll(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.resolve_poll(uuid, uuid, text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_unified_calendar(timestamptz, timestamptz, uuid, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.close_expired_polls() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.complete_past_events() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.recalculate_user_conflicts(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_event(uuid, text, public.event_type, timestamptz, timestamptz, text, public.event_status, text, text, text, text, uuid[], uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_event(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_event(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_event_rsvp(uuid, public.rsvp_status, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.review_event_proposal(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.publish_poll(uuid, uuid[], uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_poll_vote(uuid, uuid, public.availability_vote) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_poll_recommendations(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.close_poll(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_poll(uuid, uuid, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_unified_calendar(timestamptz, timestamptz, uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.close_expired_polls() TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_past_events() TO service_role;

-- Schedule pg_cron jobs safely if pg_cron extension is active in this environment
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('close-expired-polls', '* * * * *', 'SELECT public.close_expired_polls();');
    PERFORM cron.schedule('complete-past-events', '*/5 * * * *', 'SELECT public.complete_past_events();');
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Skipping pg_cron scheduling: %', SQLERRM;
END $$;
