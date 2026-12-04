-- BandTime Phase 3 — Migration 0011: Messaging/Notification RLS, Private Attachments Bucket, Realtime & RPCs
-- Covers: AC-18, AC-19 (reminders), deep-link revocation checks & privacy-safe push claiming

-- =========================================================================
-- 1. Conversation Authorization Helper (AC-18)
-- =========================================================================
CREATE OR REPLACE FUNCTION public.can_access_conversation(p_conversation_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.conversations c
    JOIN public.bands b ON b.id = c.band_id AND b.deleted_at IS NULL
    JOIN public.band_members bm
      ON bm.band_id = c.band_id
     AND bm.user_id = auth.uid()
     AND bm.status = 'active'
    WHERE c.id = p_conversation_id
      AND (
        c.conversation_type <> 'event_discussion'
        OR bm.role IN ('owner', 'admin')
        OR EXISTS (
          SELECT 1 FROM public.event_participants ep
          WHERE ep.event_id = c.event_id AND ep.user_id = auth.uid()
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.can_access_conversation(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_access_conversation(uuid) TO authenticated;

-- =========================================================================
-- 2. Default-Deny & Force RLS on All Phase 3 Tables
-- =========================================================================
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;

ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations FORCE ROW LEVEL SECURITY;

ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages FORCE ROW LEVEL SECURITY;

ALTER TABLE public.message_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_reactions FORCE ROW LEVEL SECURITY;

ALTER TABLE public.message_reads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_reads FORCE ROW LEVEL SECURITY;

ALTER TABLE public.attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attachments FORCE ROW LEVEL SECURITY;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications FORCE ROW LEVEL SECURITY;

ALTER TABLE public.notification_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_deliveries FORCE ROW LEVEL SECURITY;

ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_preferences FORCE ROW LEVEL SECURITY;

ALTER TABLE public.device_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.device_tokens FORCE ROW LEVEL SECURITY;

-- =========================================================================
-- 3. Phase 3 RLS Policies
-- =========================================================================

-- conversations
CREATE POLICY conversations_select_accessible
  ON public.conversations FOR SELECT TO authenticated
  USING ((SELECT public.can_access_conversation(id)));

CREATE POLICY conversations_manage_admin
  ON public.conversations FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_band_admin(band_id)));

CREATE POLICY conversations_update_admin
  ON public.conversations FOR UPDATE TO authenticated
  USING ((SELECT public.is_band_admin(band_id)))
  WITH CHECK ((SELECT public.is_band_admin(band_id)));

-- messages (AC-18: strictly authorized channel members; no posting in system; only Admins post in announcements)
CREATE POLICY messages_select_accessible
  ON public.messages FOR SELECT TO authenticated
  USING ((SELECT public.can_access_conversation(conversation_id)));

CREATE POLICY messages_insert_authorized
  ON public.messages FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = (SELECT auth.uid())
    AND (SELECT public.can_access_conversation(conversation_id))
    AND EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = conversation_id
        AND c.band_id = messages.band_id
        AND c.conversation_type <> 'system'
        AND (
          c.conversation_type <> 'announcements'
          OR (SELECT public.is_band_admin(c.band_id))
        )
    )
  );

CREATE POLICY messages_update_author_or_admin
  ON public.messages FOR UPDATE TO authenticated
  USING (
    (SELECT public.can_access_conversation(conversation_id))
    AND (
      sender_id = (SELECT auth.uid())
      OR (SELECT public.is_band_admin(band_id))
    )
  )
  WITH CHECK (
    (SELECT public.can_access_conversation(conversation_id))
    AND (
      sender_id = (SELECT auth.uid())
      OR (SELECT public.is_band_admin(band_id))
    )
  );

-- message_reactions
CREATE POLICY message_reactions_select_accessible
  ON public.message_reactions FOR SELECT TO authenticated
  USING ((SELECT public.can_access_conversation(conversation_id)));

CREATE POLICY message_reactions_insert_self
  ON public.message_reactions FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND (SELECT public.can_access_conversation(conversation_id))
  );

CREATE POLICY message_reactions_delete_self
  ON public.message_reactions FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- message_reads
CREATE POLICY message_reads_select_self
  ON public.message_reads FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY message_reads_insert_self
  ON public.message_reads FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND (SELECT public.can_access_conversation(conversation_id))
  );

CREATE POLICY message_reads_update_self
  ON public.message_reads FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY message_reads_delete_self
  ON public.message_reads FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- attachments
CREATE POLICY attachments_select_authorized
  ON public.attachments FOR SELECT TO authenticated
  USING (
    owner_user_id = (SELECT auth.uid())
    OR (
      band_id IS NOT NULL
      AND (SELECT public.is_band_member(band_id))
      AND entity_type <> 'equipment_private'
    )
  );

CREATE POLICY attachments_insert_owner
  ON public.attachments FOR INSERT TO authenticated
  WITH CHECK (
    owner_user_id = (SELECT auth.uid())
    AND (band_id IS NULL OR (SELECT public.is_band_member(band_id)))
  );

CREATE POLICY attachments_delete_owner_or_admin
  ON public.attachments FOR DELETE TO authenticated
  USING (
    owner_user_id = (SELECT auth.uid())
    OR (band_id IS NOT NULL AND (SELECT public.is_band_admin(band_id)))
  );

-- notifications (strictly self; inserts via SECURITY DEFINER triggers/RPCs only)
CREATE POLICY notifications_select_self
  ON public.notifications FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY notifications_update_self
  ON public.notifications FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY notifications_delete_self
  ON public.notifications FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- notification_deliveries: intentionally ZERO authenticated/anon policies (service_role only!)

-- notification_preferences (strictly self)
CREATE POLICY notification_preferences_all_self
  ON public.notification_preferences FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

-- device_tokens (strictly self)
CREATE POLICY device_tokens_all_self
  ON public.device_tokens FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

-- =========================================================================
-- 4. Private Storage Bucket: band-attachments (10 MB, strict MIME allowlist)
-- =========================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'band-attachments',
  'band-attachments',
  false,
  10485760,
  ARRAY[
    'image/jpeg', 'image/png', 'image/webp',
    'application/pdf', 'text/plain',
    'audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/wav'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE POLICY storage_band_attachments_select_member
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'band-attachments'
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    AND (SELECT public.is_band_member(((storage.foldername(name))[1])::uuid))
  );

CREATE POLICY storage_band_attachments_insert_member
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'band-attachments'
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    AND (SELECT public.is_band_member(((storage.foldername(name))[1])::uuid))
  );

CREATE POLICY storage_band_attachments_delete_admin_or_owner
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'band-attachments'
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    AND (
      owner = (SELECT auth.uid())
      OR (SELECT public.is_band_admin(((storage.foldername(name))[1])::uuid))
    )
  );

-- =========================================================================
-- 5. Authoritative Phase 3 RPCs
-- =========================================================================

-- 5.1 mark_conversation_read
CREATE OR REPLACE FUNCTION public.mark_conversation_read(
  p_conversation_id uuid,
  p_last_read_message_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_band_id uuid;
  v_msg_id uuid := p_last_read_message_id;
BEGIN
  IF v_uid IS NULL OR NOT public.can_access_conversation(p_conversation_id) THEN
    RAISE EXCEPTION 'Unauthorized conversation access' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT band_id INTO v_band_id FROM public.conversations WHERE id = p_conversation_id;

  IF v_msg_id IS NULL THEN
    SELECT id INTO v_msg_id
    FROM public.messages
    WHERE conversation_id = p_conversation_id AND deleted_at IS NULL
    ORDER BY created_at DESC, id DESC
    LIMIT 1;
  END IF;

  INSERT INTO public.message_reads (conversation_id, band_id, user_id, last_read_message_id, last_read_at)
  VALUES (p_conversation_id, v_band_id, v_uid, v_msg_id, now())
  ON CONFLICT (conversation_id, user_id)
  DO UPDATE SET
    last_read_message_id = COALESCE(EXCLUDED.last_read_message_id, public.message_reads.last_read_message_id),
    last_read_at = now();
END;
$$;

-- 5.2 toggle_message_pin (Admin-only)
CREATE OR REPLACE FUNCTION public.toggle_message_pin(
  p_message_id uuid,
  p_pinned boolean
)
RETURNS public.messages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_msg public.messages;
BEGIN
  SELECT * INTO v_msg FROM public.messages WHERE id = p_message_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Message not found' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_uid IS NULL OR NOT public.is_band_admin(v_msg.band_id) THEN
    RAISE EXCEPTION 'Only Band Owner or Admin can pin messages' USING ERRCODE = 'insufficient_privilege';
  END IF;

  PERFORM set_config('bandtime.trusted_message_rpc', 'true', true);

  UPDATE public.messages
  SET
    is_pinned = p_pinned,
    pinned_by = CASE WHEN p_pinned THEN v_uid ELSE NULL END,
    pinned_at = CASE WHEN p_pinned THEN now() ELSE NULL END
  WHERE id = p_message_id
  RETURNING * INTO v_msg;

  PERFORM set_config('bandtime.trusted_message_rpc', 'false', true);

  INSERT INTO public.audit_logs (band_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_msg.band_id, v_uid,
    CASE WHEN p_pinned THEN 'message.pinned' ELSE 'message.unpinned' END,
    'message', v_msg.id,
    jsonb_build_object('conversation_id', v_msg.conversation_id)
  );

  RETURN v_msg;
END;
$$;

-- 5.3 soft_delete_message (Author or Band Admin)
CREATE OR REPLACE FUNCTION public.soft_delete_message(p_message_id uuid)
RETURNS public.messages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_msg public.messages;
BEGIN
  SELECT * INTO v_msg FROM public.messages WHERE id = p_message_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Message not found' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_uid IS NULL OR NOT public.can_access_conversation(v_msg.conversation_id) THEN
    RAISE EXCEPTION 'Unauthorized message access' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_msg.sender_id IS DISTINCT FROM v_uid AND NOT public.is_band_admin(v_msg.band_id) THEN
    RAISE EXCEPTION 'You can only delete your own messages unless you are a Band Admin'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  PERFORM set_config('bandtime.trusted_message_rpc', 'true', true);

  UPDATE public.messages
  SET
    body = NULL,
    is_pinned = false,
    deleted_at = now(),
    deleted_by = v_uid
  WHERE id = p_message_id
  RETURNING * INTO v_msg;

  PERFORM set_config('bandtime.trusted_message_rpc', 'false', true);

  RETURN v_msg;
END;
$$;

-- 5.4 mark_notifications_read
CREATE OR REPLACE FUNCTION public.mark_notifications_read(p_notification_ids uuid[] DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_updated integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_notification_ids IS NULL THEN
    UPDATE public.notifications
    SET read_at = now()
    WHERE user_id = v_uid AND read_at IS NULL;
  ELSE
    UPDATE public.notifications
    SET read_at = now()
    WHERE user_id = v_uid AND read_at IS NULL AND id = ANY(p_notification_ids);
  END IF;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated;
END;
$$;

-- 5.5 get_band_conversations_with_unread
CREATE OR REPLACE FUNCTION public.get_band_conversations_with_unread(p_band_id uuid)
RETURNS TABLE (
  conversation_id uuid,
  band_id uuid,
  conversation_type public.conversation_type,
  event_id uuid,
  title text,
  unread_count integer,
  last_message_body text,
  last_message_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT public.is_band_member(p_band_id) THEN
    RAISE EXCEPTION 'Unauthorized band access' USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN QUERY
  SELECT
    c.id AS conversation_id,
    c.band_id,
    c.conversation_type,
    c.event_id,
    c.title,
    (
      SELECT count(*)::int
      FROM public.messages m
      WHERE m.conversation_id = c.id
        AND m.deleted_at IS NULL
        AND m.sender_id IS DISTINCT FROM v_uid
        AND m.created_at > COALESCE(mr.last_read_at, '1970-01-01'::timestamptz)
    ) AS unread_count,
    lm.body AS last_message_body,
    lm.created_at AS last_message_at
  FROM public.conversations c
  LEFT JOIN public.message_reads mr
    ON mr.conversation_id = c.id AND mr.user_id = v_uid
  LEFT JOIN LATERAL (
    SELECT m2.body, m2.created_at
    FROM public.messages m2
    WHERE m2.conversation_id = c.id AND m2.deleted_at IS NULL
    ORDER BY m2.created_at DESC, m2.id DESC
    LIMIT 1
  ) lm ON true
  WHERE c.band_id = p_band_id
    AND public.can_access_conversation(c.id)
  ORDER BY
    CASE c.conversation_type
      WHEN 'announcements' THEN 0
      WHEN 'general' THEN 1
      WHEN 'event_discussion' THEN 2
      WHEN 'system' THEN 3
    END,
    COALESCE(lm.created_at, c.created_at) DESC;
END;
$$;

-- 5.6 claim_pending_push_deliveries (service_role ONLY — used by dispatch-push Edge Function)
CREATE OR REPLACE FUNCTION public.claim_pending_push_deliveries(p_limit integer DEFAULT 100)
RETURNS TABLE (
  delivery_id uuid,
  notification_id uuid,
  user_id uuid,
  priority public.notification_priority,
  category text,
  title text,
  body text,
  deep_link text,
  expo_push_tokens text[]
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  RETURN QUERY
  WITH claimed AS (
    UPDATE public.notification_deliveries nd
    SET status = 'sending'::public.delivery_status, attempts = nd.attempts + 1
    WHERE nd.id IN (
      SELECT d.id
      FROM public.notification_deliveries d
      WHERE d.channel = 'push'
        AND d.status IN ('pending', 'failed')
        AND d.attempts < 5
        AND d.next_retry_at <= now()
      ORDER BY d.next_retry_at ASC
      LIMIT GREATEST(1, LEAST(p_limit, 100))
      FOR UPDATE SKIP LOCKED
    )
    RETURNING nd.id, nd.notification_id, nd.user_id
  )
  SELECT
    cl.id AS delivery_id,
    cl.notification_id,
    cl.user_id,
    n.priority,
    n.category,
    n.title,
    n.body,
    n.deep_link,
    COALESCE(
      (SELECT array_agg(dt.expo_push_token)
       FROM public.device_tokens dt
       WHERE dt.user_id = cl.user_id AND dt.is_active = true),
      '{}'::text[]
    ) AS expo_push_tokens
  FROM claimed cl
  JOIN public.notifications n ON n.id = cl.notification_id;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_conversation_read(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.toggle_message_pin(uuid, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.soft_delete_message(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mark_notifications_read(uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_band_conversations_with_unread(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.claim_pending_push_deliveries(integer) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.mark_conversation_read(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.toggle_message_pin(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.soft_delete_message(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_notifications_read(uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_band_conversations_with_unread(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_pending_push_deliveries(integer) TO service_role;

-- =========================================================================
-- 6. Supabase Realtime Publication (Strict band/user RLS-bounded tables only)
-- =========================================================================
DO $$
DECLARE
  v_tbl text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH v_tbl IN ARRAY ARRAY['messages', 'message_reactions', 'notifications', 'events', 'polls', 'poll_options'] LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = v_tbl
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_tbl);
      END IF;
    END LOOP;
  END IF;
END $$;
