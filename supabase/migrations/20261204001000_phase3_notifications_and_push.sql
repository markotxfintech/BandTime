-- BandTime Phase 3 — Migration 0010: Notifications, Push Outbox, Preferences, Device Tokens & Reminder Workers

-- =========================================================================
-- 1. Notifications & Push Delivery Outbox
-- =========================================================================
CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  band_id uuid REFERENCES public.bands(id) ON DELETE CASCADE,
  priority public.notification_priority NOT NULL DEFAULT 'normal',
  category text NOT NULL,
  title text NOT NULL CHECK (char_length(title) <= 160),
  body text NOT NULL CHECK (char_length(body) <= 500),
  entity_type text,
  entity_id uuid,
  deep_link text,
  dedup_key text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uq_notifications_dedup_key
  ON public.notifications (dedup_key)
  WHERE dedup_key IS NOT NULL;

CREATE INDEX idx_notifications_user_unread
  ON public.notifications (user_id, created_at DESC)
  WHERE read_at IS NULL;

CREATE INDEX idx_notifications_user_all
  ON public.notifications (user_id, created_at DESC);

CREATE TABLE public.notification_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id uuid NOT NULL REFERENCES public.notifications(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  channel public.delivery_channel NOT NULL,
  status public.delivery_status NOT NULL DEFAULT 'pending',
  expo_ticket_id text,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_retry_at timestamptz NOT NULL DEFAULT now(),
  error_message text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (notification_id, channel)
);

CREATE INDEX idx_notification_deliveries_queue
  ON public.notification_deliveries (next_retry_at)
  WHERE status IN ('pending', 'failed') AND attempts < 5;

-- =========================================================================
-- 2. Per-Band & Global Notification Preferences + Device Push Tokens
-- =========================================================================
CREATE TABLE public.notification_preferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  band_id uuid REFERENCES public.bands(id) ON DELETE CASCADE, -- NULL = global default
  push_enabled boolean NOT NULL DEFAULT true,
  chat_muted boolean NOT NULL DEFAULT false,
  critical_alerts_enabled boolean NOT NULL DEFAULT true,
  poll_notifications_enabled boolean NOT NULL DEFAULT true,
  event_notifications_enabled boolean NOT NULL DEFAULT true,
  setlist_notifications_enabled boolean NOT NULL DEFAULT true,
  equipment_notifications_enabled boolean NOT NULL DEFAULT true,
  default_reminder_offsets integer[] NOT NULL DEFAULT '{1440, 120}',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uq_notification_prefs_global
  ON public.notification_preferences (user_id)
  WHERE band_id IS NULL;

CREATE UNIQUE INDEX uq_notification_prefs_band
  ON public.notification_preferences (user_id, band_id)
  WHERE band_id IS NOT NULL;

CREATE TRIGGER trg_notification_preferences_updated_at
  BEFORE UPDATE ON public.notification_preferences
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.device_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  expo_push_token text NOT NULL CHECK (char_length(trim(expo_push_token)) BETWEEN 10 AND 255),
  platform public.device_platform NOT NULL,
  device_name text CHECK (device_name IS NULL OR char_length(device_name) <= 120),
  is_active boolean NOT NULL DEFAULT true,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, expo_push_token)
);

CREATE INDEX idx_device_tokens_active_user
  ON public.device_tokens (user_id)
  WHERE is_active = true;

-- =========================================================================
-- 3. Privacy-Safe Notification Enqueue Helper (Idempotent via dedup_key)
-- =========================================================================
CREATE OR REPLACE FUNCTION public._enqueue_notification(
  p_user_id uuid,
  p_band_id uuid,
  p_priority public.notification_priority,
  p_category text,
  p_title text,
  p_body text,
  p_entity_type text DEFAULT NULL,
  p_entity_id uuid DEFAULT NULL,
  p_deep_link text DEFAULT NULL,
  p_dedup_key text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_notif_id uuid;
  v_pref public.notification_preferences;
  v_should_push boolean := true;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.notifications (
    user_id, band_id, priority, category, title, body,
    entity_type, entity_id, deep_link, dedup_key
  )
  VALUES (
    p_user_id, p_band_id, p_priority, p_category,
    left(trim(p_title), 160),
    left(trim(p_body), 500),
    p_entity_type, p_entity_id, p_deep_link, p_dedup_key
  )
  ON CONFLICT (dedup_key) WHERE dedup_key IS NOT NULL DO NOTHING
  RETURNING id INTO v_notif_id;

  -- Duplicate dedup_key -> skip push enqueue cleanly
  IF v_notif_id IS NULL THEN
    RETURN NULL;
  END IF;

  -- Resolve effective preferences: band-specific override -> global default -> built-in defaults
  SELECT * INTO v_pref
  FROM public.notification_preferences
  WHERE user_id = p_user_id
    AND (band_id = p_band_id OR band_id IS NULL)
  ORDER BY (band_id IS NOT NULL) DESC
  LIMIT 1;

  IF FOUND THEN
    IF NOT v_pref.push_enabled THEN
      v_should_push := false;
    ELSIF p_priority = 'high' AND v_pref.critical_alerts_enabled THEN
      v_should_push := true;
    ELSIF p_category = 'message' AND v_pref.chat_muted THEN
      v_should_push := false;
    ELSIF p_category IN ('poll_open', 'poll_deadline', 'poll_resolved') AND NOT v_pref.poll_notifications_enabled THEN
      v_should_push := false;
    ELSIF p_category IN ('event_confirm', 'event_change', 'event_cancel', 'reminder', 'rsvp_change')
          AND NOT v_pref.event_notifications_enabled THEN
      v_should_push := false;
    ELSIF p_category = 'setlist_update' AND NOT v_pref.setlist_notifications_enabled THEN
      v_should_push := false;
    ELSIF p_category = 'equipment_assign' AND NOT v_pref.equipment_notifications_enabled THEN
      v_should_push := false;
    END IF;
  END IF;

  INSERT INTO public.notification_deliveries (notification_id, user_id, channel, status)
  VALUES (
    v_notif_id,
    p_user_id,
    'push'::public.delivery_channel,
    CASE WHEN v_should_push THEN 'pending'::public.delivery_status ELSE 'skipped'::public.delivery_status END
  )
  ON CONFLICT (notification_id, channel) DO NOTHING;

  RETURN v_notif_id;
END;
$$;

REVOKE ALL ON FUNCTION public._enqueue_notification(uuid, uuid, public.notification_priority, text, text, text, text, uuid, text, text) FROM PUBLIC;

-- =========================================================================
-- 4. Domain Notification Triggers (Messages, Polls, Events, Conflicts)
-- =========================================================================

-- 4.1 New message -> notify authorized channel recipients (never leaking private contact PII)
CREATE OR REPLACE FUNCTION public.handle_message_notify_after()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_conv public.conversations;
  v_band_name text;
  v_sender_name text;
  v_recipient_uid uuid;
  v_priority public.notification_priority;
  v_category text;
  v_title text;
  v_body text;
BEGIN
  IF NEW.deleted_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_conv FROM public.conversations WHERE id = NEW.conversation_id;
  IF NOT FOUND OR v_conv.conversation_type = 'system' THEN
    RETURN NEW;
  END IF;

  SELECT name INTO v_band_name FROM public.bands WHERE id = NEW.band_id;
  SELECT COALESCE(NULLIF(trim(first_name || ' ' || last_name), ''), 'Bandmate')
  INTO v_sender_name
  FROM public.profiles
  WHERE id = NEW.sender_id;

  IF v_conv.conversation_type = 'announcements' THEN
    v_priority := 'high'::public.notification_priority;
    v_category := 'announcement';
    v_title := COALESCE(v_band_name, 'Band') || ' • Announcement';
  ELSIF v_conv.conversation_type = 'event_discussion' THEN
    v_priority := 'normal'::public.notification_priority;
    v_category := 'message';
    v_title := COALESCE(v_conv.title, 'Event chat');
  ELSE
    v_priority := 'normal'::public.notification_priority;
    v_category := 'message';
    v_title := COALESCE(v_band_name, 'Band') || ' • General chat';
  END IF;

  v_body := COALESCE(v_sender_name, 'Bandmate') || ': ' || left(COALESCE(NEW.body, 'Sent an attachment'), 140);

  IF v_conv.conversation_type = 'event_discussion' THEN
    FOR v_recipient_uid IN
      SELECT DISTINCT bm.user_id
      FROM public.band_members bm
      WHERE bm.band_id = NEW.band_id
        AND bm.status = 'active'
        AND bm.user_id IS DISTINCT FROM NEW.sender_id
        AND (
          bm.role IN ('owner', 'admin')
          OR EXISTS (
            SELECT 1 FROM public.event_participants ep
            WHERE ep.event_id = v_conv.event_id AND ep.user_id = bm.user_id
          )
        )
    LOOP
      PERFORM public._enqueue_notification(
        v_recipient_uid,
        NEW.band_id,
        v_priority,
        v_category,
        v_title,
        v_body,
        'conversation',
        NEW.conversation_id,
        '/messages/' || NEW.conversation_id::text,
        'msg:' || NEW.id::text || ':' || v_recipient_uid::text
      );
    END LOOP;
  ELSE
    FOR v_recipient_uid IN
      SELECT bm.user_id
      FROM public.band_members bm
      WHERE bm.band_id = NEW.band_id
        AND bm.status = 'active'
        AND bm.user_id IS DISTINCT FROM NEW.sender_id
    LOOP
      PERFORM public._enqueue_notification(
        v_recipient_uid,
        NEW.band_id,
        v_priority,
        v_category,
        v_title,
        v_body,
        'conversation',
        NEW.conversation_id,
        '/messages/' || NEW.conversation_id::text,
        'msg:' || NEW.id::text || ':' || v_recipient_uid::text
      );
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_message_notify_after
  AFTER INSERT ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.handle_message_notify_after();

-- 4.2 Poll published / resolved -> notify active poll participants (AC-05)
CREATE OR REPLACE FUNCTION public.handle_poll_notify_after()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_band_name text;
  v_uid uuid;
BEGIN
  SELECT name INTO v_band_name FROM public.bands WHERE id = NEW.band_id;

  IF OLD.status = 'draft' AND NEW.status = 'open' THEN
    FOR v_uid IN
      SELECT pp.user_id
      FROM public.poll_participants pp
      WHERE pp.poll_id = NEW.id
        AND pp.is_active = true
        AND pp.user_id IS DISTINCT FROM auth.uid()
    LOOP
      PERFORM public._enqueue_notification(
        v_uid,
        NEW.band_id,
        'normal'::public.notification_priority,
        'poll_open',
        COALESCE(v_band_name, 'Band') || ' • New poll',
        'Vote now: ' || NEW.title,
        'poll',
        NEW.id,
        '/poll/' || NEW.id::text,
        'poll_open:' || NEW.id::text || ':' || v_uid::text
      );
    END LOOP;
  ELSIF OLD.status <> 'resolved' AND NEW.status = 'resolved' THEN
    FOR v_uid IN
      SELECT pp.user_id
      FROM public.poll_participants pp
      WHERE pp.poll_id = NEW.id AND pp.is_active = true
    LOOP
      PERFORM public._enqueue_notification(
        v_uid,
        NEW.band_id,
        'high'::public.notification_priority,
        'poll_resolved',
        COALESCE(v_band_name, 'Band') || ' • Poll resolved',
        'Result confirmed for ' || NEW.title,
        'poll',
        NEW.id,
        CASE WHEN NEW.resolved_event_id IS NOT NULL THEN '/event/' || NEW.resolved_event_id::text ELSE '/poll/' || NEW.id::text END,
        'poll_resolved:' || NEW.id::text || ':' || v_uid::text
      );
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_poll_notify_after
  AFTER UPDATE ON public.polls
  FOR EACH ROW EXECUTE FUNCTION public.handle_poll_notify_after();

-- 4.3 Event confirm / material change / cancel -> high-priority alerts (AC-14, AC-19)
CREATE OR REPLACE FUNCTION public.handle_event_notify_after()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_band_name text;
  v_uid uuid;
BEGIN
  SELECT name INTO v_band_name FROM public.bands WHERE id = NEW.band_id;

  IF OLD.status <> 'confirmed' AND NEW.status = 'confirmed' THEN
    FOR v_uid IN
      SELECT ep.user_id FROM public.event_participants ep WHERE ep.event_id = NEW.id
    LOOP
      PERFORM public._enqueue_notification(
        v_uid,
        NEW.band_id,
        'high'::public.notification_priority,
        'event_confirm',
        COALESCE(v_band_name, 'Band') || ' • Event confirmed',
        NEW.title || ' is confirmed.',
        'event',
        NEW.id,
        '/event/' || NEW.id::text,
        'event_confirm:' || NEW.id::text || ':v' || NEW.event_version::text || ':' || v_uid::text
      );
    END LOOP;
  ELSIF OLD.status = 'confirmed' AND NEW.status = 'confirmed' AND NEW.event_version > OLD.event_version THEN
    FOR v_uid IN
      SELECT ep.user_id FROM public.event_participants ep WHERE ep.event_id = NEW.id
    LOOP
      PERFORM public._enqueue_notification(
        v_uid,
        NEW.band_id,
        'high'::public.notification_priority,
        'event_change',
        COALESCE(v_band_name, 'Band') || ' • Event updated',
        NEW.title || ' details changed — please confirm your attendance again.',
        'event',
        NEW.id,
        '/event/' || NEW.id::text,
        'event_change:' || NEW.id::text || ':v' || NEW.event_version::text || ':' || v_uid::text
      );
    END LOOP;
  ELSIF OLD.status <> 'cancelled' AND NEW.status = 'cancelled' THEN
    FOR v_uid IN
      SELECT ep.user_id FROM public.event_participants ep WHERE ep.event_id = NEW.id
    LOOP
      PERFORM public._enqueue_notification(
        v_uid,
        NEW.band_id,
        'high'::public.notification_priority,
        'event_cancel',
        COALESCE(v_band_name, 'Band') || ' • Event cancelled',
        NEW.title || ' has been cancelled.',
        'event',
        NEW.id,
        '/event/' || NEW.id::text,
        'event_cancel:' || NEW.id::text || ':' || v_uid::text
      );
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_event_notify_after
  AFTER UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.handle_event_notify_after();

-- 4.4 Conflict newly created or escalated -> notify affected user ONLY (never cross-band details in push)
CREATE OR REPLACE FUNCTION public.handle_conflict_notify_after()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_should_notify boolean := false;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_should_notify := (NEW.severity IN ('high', 'medium'));
  ELSIF TG_OP = 'UPDATE' THEN
    v_should_notify := (
      NEW.severity = 'high'
      AND (NEW.notified_severity IS NULL OR NEW.notified_severity <> 'high')
    );
  END IF;

  IF v_should_notify THEN
    PERFORM public._enqueue_notification(
      NEW.user_id,
      NULL, -- Personal cross-band alert; band_id intentionally NULL for privacy
      'high'::public.notification_priority,
      'conflict',
      'Schedule conflict detected',
      'You have overlapping items on your personal calendar. Open BandTime to review.',
      'conflict',
      NEW.id,
      '/(tabs)/calendar',
      'conflict:' || NEW.id::text || ':' || NEW.severity::text || ':' || NEW.fingerprint
    );

    UPDATE public.user_conflicts
    SET notified_severity = NEW.severity
    WHERE id = NEW.id AND notified_severity IS DISTINCT FROM NEW.severity;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_conflict_notify_after
  AFTER INSERT OR UPDATE ON public.user_conflicts
  FOR EACH ROW EXECUTE FUNCTION public.handle_conflict_notify_after();

-- =========================================================================
-- 5. Scheduled Reminder Workers (Idempotent, SKIP LOCKED; AC-19)
-- =========================================================================

CREATE OR REPLACE FUNCTION public.process_due_reminders()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_rem RECORD;
  v_band_name text;
  v_uid uuid;
  v_processed integer := 0;
BEGIN
  FOR v_rem IN
    SELECT r.*, e.title AS event_title, e.status AS event_status, e.start_at AS event_start_at
    FROM public.event_reminders r
    JOIN public.events e ON e.id = r.event_id
    WHERE r.status = 'scheduled'
      AND r.scheduled_for <= now()
    FOR UPDATE OF r SKIP LOCKED
  LOOP
    IF v_rem.event_status <> 'confirmed' THEN
      UPDATE public.event_reminders
      SET status = 'cancelled'::public.reminder_status
      WHERE id = v_rem.id;
      CONTINUE;
    END IF;

    SELECT name INTO v_band_name FROM public.bands WHERE id = v_rem.band_id AND deleted_at IS NULL;
    IF v_band_name IS NULL THEN
      UPDATE public.event_reminders
      SET status = 'cancelled'::public.reminder_status
      WHERE id = v_rem.id;
      CONTINUE;
    END IF;

    FOR v_uid IN
      SELECT ep.user_id
      FROM public.event_participants ep
      JOIN public.band_members bm
        ON bm.band_id = ep.band_id AND bm.user_id = ep.user_id AND bm.status = 'active'
      WHERE ep.event_id = v_rem.event_id
        AND ep.rsvp_status <> 'not_going'
    LOOP
      PERFORM public._enqueue_notification(
        v_uid,
        v_rem.band_id,
        'high'::public.notification_priority,
        'reminder',
        v_band_name || ' • Upcoming event',
        v_rem.event_title || ' starts in ' ||
          CASE
            WHEN v_rem.offset_minutes >= 60 THEN (v_rem.offset_minutes / 60)::text || 'h'
            ELSE v_rem.offset_minutes::text || 'm'
          END || '.',
        'event',
        v_rem.event_id,
        '/event/' || v_rem.event_id::text,
        'reminder:' || v_rem.id::text || ':' || v_uid::text
      );
    END LOOP;

    UPDATE public.event_reminders
    SET status = 'sent'::public.reminder_status, sent_at = now()
    WHERE id = v_rem.id;

    v_processed := v_processed + 1;
  END LOOP;

  RETURN v_processed;
END;
$$;

CREATE OR REPLACE FUNCTION public.send_poll_deadline_reminders()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row RECORD;
  v_sent integer := 0;
  v_notif_id uuid;
BEGIN
  FOR v_row IN
    SELECT p.id AS poll_id, p.band_id, p.title, b.name AS band_name, pp.user_id
    FROM public.polls p
    JOIN public.bands b ON b.id = p.band_id AND b.deleted_at IS NULL
    JOIN public.poll_participants pp ON pp.poll_id = p.id AND pp.is_active = true
    JOIN public.band_members bm
      ON bm.band_id = p.band_id AND bm.user_id = pp.user_id AND bm.status = 'active'
    WHERE p.status = 'open'
      AND p.deadline_at IS NOT NULL
      AND p.deadline_at > now()
      AND p.deadline_at <= now() + interval '24 hours'
      AND NOT EXISTS (
        SELECT 1 FROM public.poll_votes pv
        WHERE pv.poll_id = p.id AND pv.participant_id = pp.id
      )
  LOOP
    v_notif_id := public._enqueue_notification(
      v_row.user_id,
      v_row.band_id,
      'normal'::public.notification_priority,
      'poll_deadline',
      v_row.band_name || ' • Poll closing soon',
      'Reminder to vote on: ' || v_row.title,
      'poll',
      v_row.poll_id,
      '/poll/' || v_row.poll_id::text,
      'poll_deadline:' || v_row.poll_id::text || ':' || v_row.user_id::text
    );
    IF v_notif_id IS NOT NULL THEN
      v_sent := v_sent + 1;
    END IF;
  END LOOP;

  RETURN v_sent;
END;
$$;

REVOKE ALL ON FUNCTION public.process_due_reminders() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.send_poll_deadline_reminders() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.process_due_reminders() TO service_role;
GRANT EXECUTE ON FUNCTION public.send_poll_deadline_reminders() TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('process-due-reminders', '* * * * *', 'SELECT public.process_due_reminders();');
    PERFORM cron.schedule('send-poll-deadline-reminders', '*/15 * * * *', 'SELECT public.send_poll_deadline_reminders();');
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Skipping Phase 3 pg_cron scheduling: %', SQLERRM;
END $$;
