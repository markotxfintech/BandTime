-- BandTime Phase 3 — pgTAP Messaging Channels, Notifications, Preferences & Reminder Idempotency Tests
-- Covers: AC-18, AC-19 (reminders), AC-13 (Phase 3), push delivery isolation & notification privacy

BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(24);

CREATE OR REPLACE FUNCTION pg_temp.as_user(p_uid uuid)
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.sub', p_uid::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid::text, 'role', 'authenticated')::text, true);
END;
$$;

CREATE OR REPLACE FUNCTION pg_temp.as_anon()
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  EXECUTE 'SET LOCAL ROLE anon';
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claims', '{}', true);
END;
$$;

-- Canonical fixtures from seed.sql:
-- User A: 11111111-1111-4111-8111-111111111111 (Owner of Band A, Member of Band B)
-- User B: 22222222-2222-4222-8222-222222222222 (Admin of Band B only)
-- User C: 33333333-3333-4333-8333-333333333333 (No memberships)
-- User D: 44444444-4444-4444-8444-444444444444 (Owner of Band B)
-- Band A: aaaa1111-1111-4111-8111-aaaaaaaaaaaa
-- Band B: bbbb2222-2222-4222-8222-bbbbbbbbbbbb

CREATE TEMP TABLE pg_temp.p3_refs (label text, id uuid);
GRANT ALL ON pg_temp.p3_refs TO authenticated;

-- =========================================================================
-- 1. Anonymous denial & service-only notification_deliveries
-- =========================================================================
SELECT pg_temp.as_anon();
SELECT throws_ok(
  $$ SELECT count(*) FROM public.messages $$,
  '42501',
  NULL,
  'SEC-P3-01: Anonymous role has zero access to messages'
);

SELECT pg_temp.as_user('11111111-1111-4111-8111-111111111111');
SELECT is(
  (SELECT count(*)::int FROM public.notification_deliveries),
  0,
  'SEC-P3-02: Authenticated users cannot read notification_deliveries (service_role only)'
);

-- =========================================================================
-- 2. Default band channels & cross-band message isolation (AC-18)
-- =========================================================================
SELECT is(
  (SELECT count(*)::int FROM public.conversations
   WHERE band_id = 'aaaa1111-1111-4111-8111-aaaaaaaaaaaa'
     AND conversation_type IN ('general', 'announcements', 'system')),
  3,
  'MSG-01: Band A automatically has General, Announcements, and System channels'
);

INSERT INTO pg_temp.p3_refs (label, id)
SELECT 'band_a_general', id FROM public.conversations
WHERE band_id = 'aaaa1111-1111-4111-8111-aaaaaaaaaaaa' AND conversation_type = 'general';

INSERT INTO pg_temp.p3_refs (label, id)
SELECT 'band_b_general', id FROM public.conversations
WHERE band_id = 'bbbb2222-2222-4222-8222-bbbbbbbbbbbb' AND conversation_type = 'general';

INSERT INTO pg_temp.p3_refs (label, id)
SELECT 'band_b_announcements', id FROM public.conversations
WHERE band_id = 'bbbb2222-2222-4222-8222-bbbbbbbbbbbb' AND conversation_type = 'announcements';

INSERT INTO pg_temp.p3_refs (label, id)
SELECT 'band_b_system', id FROM public.conversations
WHERE band_id = 'bbbb2222-2222-4222-8222-bbbbbbbbbbbb' AND conversation_type = 'system';

-- User A posts a secret message in Band A General
WITH ins AS (
  INSERT INTO public.messages (band_id, conversation_id, sender_id, body)
  VALUES (
    'aaaa1111-1111-4111-8111-aaaaaaaaaaaa',
    (SELECT id FROM pg_temp.p3_refs WHERE label = 'band_a_general'),
    '11111111-1111-4111-8111-111111111111',
    'Band A private gig payout discussion'
  )
  RETURNING id
)
INSERT INTO pg_temp.p3_refs (label, id) SELECT 'msg_band_a', id FROM ins;

-- User B (Band B Admin) and User C (no bands) must see 0 messages from Band A (AC-18)
SELECT pg_temp.as_user('22222222-2222-4222-8222-222222222222');
SELECT is(
  (SELECT count(*)::int FROM public.messages WHERE id = (SELECT id FROM pg_temp.p3_refs WHERE label = 'msg_band_a')),
  0,
  'AC-18: User B (Band B Admin) cannot see Band A messages'
);
SELECT throws_ok(
  $$ INSERT INTO public.messages (band_id, conversation_id, sender_id, body)
     VALUES (
       'aaaa1111-1111-4111-8111-aaaaaaaaaaaa',
       (SELECT id FROM pg_temp.p3_refs WHERE label = 'band_a_general'),
       '22222222-2222-4222-8222-222222222222',
       'Cross-band injection attempt'
     ) $$,
  '42501',
  NULL,
  'AC-18: User B cannot post into Band A General chat'
);

SELECT pg_temp.as_user('33333333-3333-4333-8333-333333333333');
SELECT is(
  (SELECT count(*)::int FROM public.messages),
  0,
  'AC-18: User C (no memberships) sees zero messages across all bands'
);

-- =========================================================================
-- 3. Event Discussion participant isolation (AC-18)
-- =========================================================================
-- User B creates a Band B event inviting ONLY User B & User D (NOT User A)
SELECT pg_temp.as_user('22222222-2222-4222-8222-222222222222');
INSERT INTO pg_temp.p3_refs (label, id)
SELECT 'band_b_private_event', id FROM public.create_event(
  'bbbb2222-2222-4222-8222-bbbbbbbbbbbb',
  'Horns Only Rehearsal',
  'rehearsal',
  now() + interval '4 days' + interval '18 hours',
  now() + interval '4 days' + interval '20 hours',
  'Europe/Belgrade',
  'confirmed',
  'Room 2',
  NULL,
  NULL,
  NULL,
  ARRAY['22222222-2222-4222-8222-222222222222', '44444444-4444-4444-8444-444444444444']::uuid[]
);

INSERT INTO pg_temp.p3_refs (label, id)
SELECT 'band_b_event_conv', id FROM public.conversations
WHERE event_id = (SELECT id FROM pg_temp.p3_refs WHERE label = 'band_b_private_event');

INSERT INTO public.messages (band_id, conversation_id, sender_id, body)
VALUES (
  'bbbb2222-2222-4222-8222-bbbbbbbbbbbb',
  (SELECT id FROM pg_temp.p3_refs WHERE label = 'band_b_event_conv'),
  '22222222-2222-4222-8222-222222222222',
  'Trumpet section chart notes'
);

-- User A is an active Band B Member, but NOT invited to this event -> cannot see or post!
SELECT pg_temp.as_user('11111111-1111-4111-8111-111111111111');
SELECT is(
  (SELECT count(*)::int FROM public.conversations WHERE id = (SELECT id FROM pg_temp.p3_refs WHERE label = 'band_b_event_conv')),
  0,
  'AC-18: Non-invited Band B member cannot see Event Discussion conversation'
);
SELECT is(
  (SELECT count(*)::int FROM public.messages WHERE conversation_id = (SELECT id FROM pg_temp.p3_refs WHERE label = 'band_b_event_conv')),
  0,
  'AC-18: Non-invited Band B member cannot read Event Discussion messages'
);

-- =========================================================================
-- 4. Channel RBAC: General vs Announcements vs System + Pinning + Read State
-- =========================================================================
-- Ordinary Member (User A in Band B) CANNOT post in Announcements or System
SELECT throws_ok(
  $$ INSERT INTO public.messages (band_id, conversation_id, sender_id, body)
     VALUES (
       'bbbb2222-2222-4222-8222-bbbbbbbbbbbb',
       (SELECT id FROM pg_temp.p3_refs WHERE label = 'band_b_announcements'),
       '11111111-1111-4111-8111-111111111111',
       'Unauthorized announcement'
     ) $$,
  '42501',
  NULL,
  'AC-18: Ordinary Member cannot post in Announcements channel'
);
SELECT throws_ok(
  $$ INSERT INTO public.messages (band_id, conversation_id, sender_id, body)
     VALUES (
       'bbbb2222-2222-4222-8222-bbbbbbbbbbbb',
       (SELECT id FROM pg_temp.p3_refs WHERE label = 'band_b_system'),
       '11111111-1111-4111-8111-111111111111',
       'Fake system alert'
     ) $$,
  '42501',
  NULL,
  'AC-18: Clients cannot post in System channel'
);

-- Ordinary Member CAN post in Band B General chat
SELECT lives_ok(
  $$ INSERT INTO public.messages (band_id, conversation_id, sender_id, body)
     VALUES (
       'bbbb2222-2222-4222-8222-bbbbbbbbbbbb',
       (SELECT id FROM pg_temp.p3_refs WHERE label = 'band_b_general'),
       '11111111-1111-4111-8111-111111111111',
       'Bringing extra patch cables tonight!'
     ) $$,
  'MSG-02: Active Band B Member can post in General chat'
);

-- User A mutes Band B general chat push notifications, keeping critical alerts enabled
INSERT INTO public.notification_preferences (user_id, band_id, push_enabled, chat_muted, critical_alerts_enabled)
VALUES ('11111111-1111-4111-8111-111111111111', 'bbbb2222-2222-4222-8222-bbbbbbbbbbbb', true, true, true);

-- User B (Band B Admin) posts in General (should skip push for User A) AND in Announcements (high priority -> pending push!)
SELECT pg_temp.as_user('22222222-2222-4222-8222-222222222222');
SELECT throws_ok(
  $$ INSERT INTO public.messages (band_id, conversation_id, sender_id, body)
     VALUES (
       'bbbb2222-2222-4222-8222-bbbbbbbbbbbb',
       (SELECT id FROM pg_temp.p3_refs WHERE label = 'band_b_system'),
       '22222222-2222-4222-8222-222222222222',
       'Admin system spoof'
     ) $$,
  '42501',
  NULL,
  'AC-18: Even Band Admin cannot post directly in System channel'
);

WITH ins AS (
  INSERT INTO public.messages (band_id, conversation_id, sender_id, body)
  VALUES (
    'bbbb2222-2222-4222-8222-bbbbbbbbbbbb',
    (SELECT id FROM pg_temp.p3_refs WHERE label = 'band_b_general'),
    '22222222-2222-4222-8222-222222222222',
    'Casual chat message'
  )
  RETURNING id
)
INSERT INTO pg_temp.p3_refs (label, id) SELECT 'msg_b_chat', id FROM ins;

WITH ins AS (
  INSERT INTO public.messages (band_id, conversation_id, sender_id, body)
  VALUES (
    'bbbb2222-2222-4222-8222-bbbbbbbbbbbb',
    (SELECT id FROM pg_temp.p3_refs WHERE label = 'band_b_announcements'),
    '22222222-2222-4222-8222-222222222222',
    'Load-in moved to 17:30 sharp!'
  )
  RETURNING id
)
INSERT INTO pg_temp.p3_refs (label, id) SELECT 'msg_b_announce', id FROM ins;

-- Admin can pin announcement; ordinary member cannot pin
SELECT is(
  (SELECT is_pinned FROM public.toggle_message_pin((SELECT id FROM pg_temp.p3_refs WHERE label = 'msg_b_announce'), true)),
  true,
  'MOD-01: Band Admin can pin an announcement message'
);

SELECT pg_temp.as_user('11111111-1111-4111-8111-111111111111');
SELECT throws_ok(
  $$ SELECT public.toggle_message_pin((SELECT id FROM pg_temp.p3_refs WHERE label = 'msg_b_chat'), true) $$,
  '42501',
  NULL,
  'MOD-02: Ordinary Member cannot pin messages'
);

-- Unread count before & after mark_conversation_read
SELECT is(
  (SELECT unread_count FROM public.get_band_conversations_with_unread('bbbb2222-2222-4222-8222-bbbbbbbbbbbb')
   WHERE conversation_id = (SELECT id FROM pg_temp.p3_refs WHERE label = 'band_b_announcements')),
  1,
  'READ-01: User A sees 1 unread announcement before reading'
);
SELECT public.mark_conversation_read((SELECT id FROM pg_temp.p3_refs WHERE label = 'band_b_announcements'));
SELECT is(
  (SELECT unread_count FROM public.get_band_conversations_with_unread('bbbb2222-2222-4222-8222-bbbbbbbbbbbb')
   WHERE conversation_id = (SELECT id FROM pg_temp.p3_refs WHERE label = 'band_b_announcements')),
  0,
  'READ-02: mark_conversation_read clears unread count to 0'
);

-- User B can soft-delete own message (body cleared & deleted_at set)
SELECT pg_temp.as_user('22222222-2222-4222-8222-222222222222');
SELECT is(
  (SELECT body IS NULL AND deleted_at IS NOT NULL
   FROM public.soft_delete_message((SELECT id FROM pg_temp.p3_refs WHERE label = 'msg_b_chat'))),
  true,
  'MOD-03: Author can soft-delete own message clearing body and setting deleted_at'
);

-- Check notification delivery preference enforcement as postgres (service_role)
SET LOCAL ROLE postgres;
SELECT is(
  (SELECT nd.status::text
   FROM public.notification_deliveries nd
   JOIN public.notifications n ON n.id = nd.notification_id
   WHERE n.dedup_key = 'msg:' || (SELECT id FROM pg_temp.p3_refs WHERE label = 'msg_b_chat')::text || ':11111111-1111-4111-8111-111111111111'),
  'skipped',
  'PREF-01: Muting Band B chat skips push delivery for general chat messages'
);
SELECT is(
  (SELECT nd.status::text
   FROM public.notification_deliveries nd
   JOIN public.notifications n ON n.id = nd.notification_id
   WHERE n.dedup_key = 'msg:' || (SELECT id FROM pg_temp.p3_refs WHERE label = 'msg_b_announce')::text || ':11111111-1111-4111-8111-111111111111'),
  'pending',
  'PREF-02: High-priority Announcement overrides chat mute when critical_alerts_enabled = true'
);

-- =========================================================================
-- 5. Idempotent Due-Reminder Worker & Cancellation Verification (AC-19)
-- =========================================================================
-- Create a due scheduled reminder on Band A confirmed event e1111111-1111-4111-8111-111111111111
INSERT INTO public.event_reminders (band_id, event_id, offset_minutes, scheduled_for, event_version, status, idempotency_key)
VALUES (
  'aaaa1111-1111-4111-8111-aaaaaaaaaaaa',
  'e1111111-1111-4111-8111-111111111111',
  120,
  now() - interval '1 minute',
  1,
  'scheduled',
  'test-due-rem-e1111'
);

SELECT is(
  public.process_due_reminders(),
  1,
  'REM-P3-01: process_due_reminders dispatches 1 due reminder for confirmed event'
);
SELECT is(
  public.process_due_reminders(),
  0,
  'REM-P3-02: Re-running process_due_reminders is strictly idempotent (0 duplicates sent)'
);
SELECT is(
  (SELECT count(*)::int FROM public.notifications
   WHERE user_id = '11111111-1111-4111-8111-111111111111'
     AND category = 'reminder'
     AND entity_id = 'e1111111-1111-4111-8111-111111111111'),
  1,
  'REM-P3-03: Exactly 1 reminder notification created for User A'
);

-- Cancel Band A event e1111 and add a past-due reminder check -> 0 reminders dispatched after cancel (AC-19)
SELECT pg_temp.as_user('11111111-1111-4111-8111-111111111111');
SELECT public.cancel_event('e1111111-1111-4111-8111-111111111111');

SET LOCAL ROLE postgres;
INSERT INTO public.event_reminders (band_id, event_id, offset_minutes, scheduled_for, event_version, status, idempotency_key)
VALUES (
  'aaaa1111-1111-4111-8111-aaaaaaaaaaaa',
  'e1111111-1111-4111-8111-111111111111',
  60,
  now() - interval '1 minute',
  1,
  'scheduled',
  'test-stale-rem-after-cancel'
);

SELECT is(
  public.process_due_reminders(),
  0,
  'AC-19: Worker refuses to send reminders for cancelled events and marks them cancelled'
);

-- =========================================================================
-- 6. Privacy check: User B never sees User A notifications
-- =========================================================================
SELECT pg_temp.as_user('22222222-2222-4222-8222-222222222222');
SELECT is(
  (SELECT count(*)::int FROM public.notifications WHERE user_id = '11111111-1111-4111-8111-111111111111'),
  0,
  'PRIV-P3-01: User B cannot read User A notifications'
);

SELECT * FROM finish();
ROLLBACK;
