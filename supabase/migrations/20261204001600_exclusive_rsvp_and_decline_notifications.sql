-- =============================================================================
-- BandTime Migration: Exclusive Overlapping Event Attendance & Decline Alerts
-- =============================================================================
-- Business rules:
-- 1. A musician cannot attend two overlapping events at the same time.
--    When a participant accepts (rsvp_status = 'going') an event, all other
--    confirmed/tentative band events that directly overlap in time are
--    automatically marked 'not_going' (zero cross-band detail leakage).
-- 2. When a participant explicitly declines ('not_going') one of multiple
--    overlapping events, the remaining overlapping events stay untouched so the
--    musician can still choose among them.
-- 3. Every event rejection (explicit OR automatic due to choosing an overlapping
--    event) notifies all other active members of that event's band.
-- =============================================================================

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
  v_prev_status public.rsvp_status;
  v_clean_note text;
  v_actor_name text;
  v_overlap RECORD;
  v_member_id uuid;
  v_notif_body text;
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

  v_prev_status := v_ep.rsvp_status;
  v_clean_note := NULLIF(trim(COALESCE(p_rsvp_note, '')), '');

  SELECT COALESCE(
    NULLIF(trim(concat_ws(' ', p.first_name, p.last_name)), ''),
    'A band member'
  )
  INTO v_actor_name
  FROM public.profiles p
  WHERE p.id = v_uid;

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

  -- Rule 1: Choosing 'going' automatically declines all directly overlapping
  -- confirmed/tentative events for this user and notifies each affected band
  -- (strictly without leaking which other band or event was chosen).
  IF p_rsvp_status = 'going' THEN
    FOR v_overlap IN
      SELECT ep.id AS participant_id, e.id AS other_event_id, e.band_id AS other_band_id,
             e.title AS other_title, e.start_at AS other_start_at
      FROM public.event_participants ep
      JOIN public.events e ON e.id = ep.event_id
      WHERE ep.user_id = v_uid
        AND e.id <> v_event.id
        AND e.status IN ('tentative', 'confirmed')
        AND ep.rsvp_status <> 'not_going'
        AND tstzrange(e.start_at, e.end_at, '[)') && tstzrange(v_event.start_at, v_event.end_at, '[)')
      FOR UPDATE OF ep
    LOOP
      UPDATE public.event_participants
      SET
        rsvp_status = 'not_going',
        rsvp_note = NULL,
        rsvp_updated_at = now()
      WHERE id = v_overlap.participant_id;

      INSERT INTO public.audit_logs (band_id, actor_id, action, entity_type, entity_id, metadata)
      VALUES (
        v_overlap.other_band_id, v_uid, 'event.rsvp_auto_declined_overlap', 'event',
        v_overlap.other_event_id,
        jsonb_build_object('rsvp_status', 'not_going')
      );

      -- Notify all other active members of the auto-declined event's band
      FOR v_member_id IN
        SELECT bm.user_id
        FROM public.band_members bm
        WHERE bm.band_id = v_overlap.other_band_id
          AND bm.status = 'active'
          AND bm.user_id <> v_uid
      LOOP
        PERFORM public._enqueue_notification(
          v_member_id,
          v_overlap.other_band_id,
          'high'::public.notification_priority,
          'rsvp_change',
          v_actor_name || ' cannot attend ' || v_overlap.other_title,
          v_actor_name || ' declined ' || v_overlap.other_title || '.',
          'event',
          v_overlap.other_event_id,
          '/event/' || v_overlap.other_event_id::text,
          NULL
        );
      END LOOP;
    END LOOP;
  END IF;

  -- Rule 2 & 3: Explicit rejection notifies all other active members of this band
  IF p_rsvp_status = 'not_going' AND (v_prev_status <> 'not_going' OR v_clean_note IS NOT NULL) THEN
    v_notif_body := v_actor_name || ' marked Not coming for ' || v_event.title || '.';
    IF v_ep.rsvp_note IS NOT NULL THEN
      v_notif_body := v_notif_body || ' Note: ' || v_ep.rsvp_note;
    END IF;

    FOR v_member_id IN
      SELECT bm.user_id
      FROM public.band_members bm
      WHERE bm.band_id = v_event.band_id
        AND bm.status = 'active'
        AND bm.user_id <> v_uid
    LOOP
      PERFORM public._enqueue_notification(
        v_member_id,
        v_event.band_id,
        'high'::public.notification_priority,
        'rsvp_change',
        v_actor_name || ' cannot attend ' || v_event.title,
        v_notif_body,
        'event',
        v_event.id,
        '/event/' || v_event.id::text,
        NULL
      );
    END LOOP;
  END IF;

  RETURN v_ep;
END;
$$;

REVOKE ALL ON FUNCTION public.set_event_rsvp(uuid, public.rsvp_status, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_event_rsvp(uuid, public.rsvp_status, text) TO authenticated;
