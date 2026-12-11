-- BandTime Push Notification Trigger for Newly Created Events / Added Event Participants
-- Ensures band members receive a push notification immediately when added to a new or existing event.

CREATE OR REPLACE FUNCTION public.handle_event_participant_notify_after()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_event public.events;
  v_band_name text;
BEGIN
  IF NEW.user_id IS NULL THEN
    RETURN NEW;
  END IF;

  -- Don't notify the admin who just created/invited themselves
  IF NEW.user_id IS NOT DISTINCT FROM NEW.invited_by THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_event FROM public.events WHERE id = NEW.event_id;
  IF NOT FOUND OR v_event.status IN ('draft', 'cancelled') THEN
    RETURN NEW;
  END IF;

  SELECT name INTO v_band_name FROM public.bands WHERE id = v_event.band_id;

  PERFORM public._enqueue_notification(
    NEW.user_id,
    v_event.band_id,
    'high'::public.notification_priority,
    'event_confirm',
    COALESCE(v_band_name, 'Band') || ' • New event',
    v_event.title || ' has been added to your schedule.',
    'event',
    v_event.id,
    '/event/' || v_event.id::text,
    'event_new:' || v_event.id::text || ':' || NEW.user_id::text
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_event_participant_notify_after ON public.event_participants;
CREATE TRIGGER trg_event_participant_notify_after
  AFTER INSERT ON public.event_participants
  FOR EACH ROW EXECUTE FUNCTION public.handle_event_participant_notify_after();
