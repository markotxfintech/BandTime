-- BandTime Phase 2 — pgTAP Events, RSVP, Structured Polls, Recommendation Engine & Conflicts Test Suite
-- Covers: AC-05, AC-06, AC-07, AC-08, AC-09, AC-10, AC-11, AC-12, AC-13 (Phase 2),
--         AC-14, AC-19, AC-22, AC-23, AC-25, AC-26, rsvp_note, results_visibility

BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(42);

-- Helpers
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

-- Canonical UUIDs from seed.sql:
-- User A: 11111111-1111-4111-8111-111111111111 (Owner of Band A, Member of Band B)
-- User B: 22222222-2222-4222-8222-222222222222 (Admin of Band B only)
-- User C: 33333333-3333-4333-8333-333333333333 (No memberships)
-- User D: 44444444-4444-4444-8444-444444444444 (Owner of Band B)
-- Band A: aaaa1111-1111-4111-8111-aaaaaaaaaaaa
-- Band B: bbbb2222-2222-4222-8222-bbbbbbbbbbbb
-- Seeded Band A Event: e1111111-1111-4111-8111-111111111111 (now + 3d 18h..20h)
-- Seeded Band B Event: e2222222-2222-4222-8222-222222222222 (now + 3d 19h..21h) -> overlaps Band A event for User A

-- =========================================================================
-- 1. Anonymous denial & Cross-band isolation (AC-13 Phase 2)
-- =========================================================================
SELECT pg_temp.as_anon();
SELECT throws_ok(
  $$ SELECT count(*) FROM public.events $$,
  '42501',
  NULL,
  'SEC-P2-01: Anonymous role has zero access to events'
);

SELECT pg_temp.as_user('22222222-2222-4222-8222-222222222222'); -- User B (Band B Admin)
SELECT is(
  (SELECT count(*)::int FROM public.events WHERE band_id = 'aaaa1111-1111-4111-8111-aaaaaaaaaaaa'),
  0,
  'AC-13: User B cannot read Band A events'
);
SELECT is(
  (SELECT count(*)::int FROM public.personal_events WHERE user_id = '11111111-1111-4111-8111-111111111111'),
  0,
  'AC-13: User B cannot read User A private personal_events'
);
SELECT is(
  (SELECT count(*)::int FROM public.user_conflicts WHERE user_id = '11111111-1111-4111-8111-111111111111'),
  0,
  'AC-13: User B cannot read User A user_conflicts'
);

-- =========================================================================
-- 2. Cross-band conflict detection & Unified Calendar (AC-11, AC-12)
-- =========================================================================
SELECT pg_temp.as_user('11111111-1111-4111-8111-111111111111'); -- User A
SELECT is(
  (SELECT count(*)::int FROM public.user_conflicts
   WHERE user_id = '11111111-1111-4111-8111-111111111111'
     AND conflict_kind = 'overlap'
     AND severity = 'high'),
  1,
  'AC-11/AC-12: User A has 1 high-severity cross-band overlap conflict between Band A and Band B events'
);
SELECT is(
  (SELECT count(*)::int FROM public.get_unified_calendar(now(), now() + interval '10 days', NULL, true)
   WHERE has_conflict = true AND highest_conflict_severity = 'high'),
  2,
  'AC-12: Unified calendar flags both overlapping events with high conflict badge'
);

-- =========================================================================
-- 3. RSVP with optional Not going explanation note & conflict clearing
-- =========================================================================
SELECT is(
  (SELECT rsvp_note FROM public.set_event_rsvp(
    'e2222222-2222-4222-8222-222222222222',
    'not_going',
    'Playing Velvet Groove rehearsal at the same time'
  )),
  'Playing Velvet Groove rehearsal at the same time',
  'RSVP-01: Participant can set Not going with optional explanation note'
);
SELECT is(
  (SELECT count(*)::int FROM public.user_conflicts
   WHERE user_id = '11111111-1111-4111-8111-111111111111'
     AND conflict_kind = 'overlap'),
  0,
  'RSVP-02: Marking Not going immediately removes the conflict for User A'
);
SELECT is(
  (SELECT rsvp_note FROM public.set_event_rsvp('e2222222-2222-4222-8222-222222222222', 'going')),
  NULL::text,
  'RSVP-03: Switching RSVP back to Going clears previous Not going note'
);
SELECT is(
  (SELECT count(*)::int FROM public.user_conflicts
   WHERE user_id = '11111111-1111-4111-8111-111111111111'
     AND conflict_kind = 'overlap' AND severity = 'high'),
  0,
  'RSVP-04: Choosing Going on an overlapping event auto-rejects conflicting events and resolves the overlap'
);
SELECT is(
  (SELECT rsvp_status::text FROM public.event_participants
   WHERE event_id = 'e1111111-1111-4111-8111-111111111111'
     AND user_id = '11111111-1111-4111-8111-111111111111'),
  'not_going',
  'RSVP-05: Conflicting Band A event is automatically marked not_going when User A chooses Band B event'
);
-- Switch User A back to Band A event e1111 (18h..20h) -> auto-rejects Band B e2222 and notifies Band B members (User B & User D)
SELECT public.set_event_rsvp('e1111111-1111-4111-8111-111111111111', 'going');

RESET ROLE;
SELECT is(
  (SELECT count(DISTINCT user_id)::int FROM public.notifications
   WHERE band_id = 'bbbb2222-2222-4222-8222-bbbbbbbbbbbb'
     AND category = 'rsvp_change'
     AND entity_id = 'e2222222-2222-4222-8222-222222222222'
     AND user_id IN ('22222222-2222-4222-8222-222222222222', '44444444-4444-4444-8444-444444444444')
     AND body NOT ILIKE '%Velvet Groove%'),
  2,
  'RSVP-06: All other active Band B members receive decline notification without leaking the other band name'
);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);

-- =========================================================================
-- 4. Adjacent events & optional travel buffer (AC-25)
-- =========================================================================
CREATE TEMP TABLE pg_temp.p2_refs (label text, id uuid);

-- Create adjacent Band A event right after e1111 (end_at = now+3d+20h -> new starts now+3d+20h..22h)
INSERT INTO pg_temp.p2_refs
SELECT 'adj_event', id FROM public.create_event(
  'aaaa1111-1111-4111-8111-aaaaaaaaaaaa',
  'Late Soundcheck',
  'soundcheck',
  now() + interval '3 days' + interval '20 hours',
  now() + interval '3 days' + interval '22 hours',
  'Europe/Belgrade',
  'confirmed'
);

-- Wait: adj_event (20h..22h) overlaps Band B event e2222 (19h..21h), NOT Band A event e1111 (18h..20h).
-- Verify NO overlap conflict exists between e1111 and adj_event when travel_buffer_minutes = 0!
SELECT is(
  (SELECT count(*)::int FROM public.user_conflicts
   WHERE user_id = '11111111-1111-4111-8111-111111111111'
     AND (
       (item_a_id = 'e1111111-1111-4111-8111-111111111111' AND item_b_id = (SELECT id FROM pg_temp.p2_refs WHERE label = 'adj_event'))
       OR (item_b_id = 'e1111111-1111-4111-8111-111111111111' AND item_a_id = (SELECT id FROM pg_temp.p2_refs WHERE label = 'adj_event'))
     )),
  0,
  'AC-25: Adjacent events (end_at = next.start_at) produce zero overlap when travel buffer is 0'
);

-- Enable 30-minute travel buffer -> adjacent pair (0 min gap < 30 min) triggers medium travel_buffer conflict
UPDATE public.user_preferences
SET travel_buffer_minutes = 30
WHERE user_id = '11111111-1111-4111-8111-111111111111';

SELECT is(
  (SELECT conflict_kind::text || ':' || severity::text FROM public.user_conflicts
   WHERE user_id = '11111111-1111-4111-8111-111111111111'
     AND (
       (item_a_id = 'e1111111-1111-4111-8111-111111111111' AND item_b_id = (SELECT id FROM pg_temp.p2_refs WHERE label = 'adj_event'))
       OR (item_b_id = 'e1111111-1111-4111-8111-111111111111' AND item_a_id = (SELECT id FROM pg_temp.p2_refs WHERE label = 'adj_event'))
     )),
  'travel_buffer:medium',
  'AC-25: Enabling 30-min travel buffer warns on adjacent confirmed events with 0-min gap'
);

-- Reset travel buffer to 0 for remaining tests
UPDATE public.user_preferences
SET travel_buffer_minutes = 0
WHERE user_id = '11111111-1111-4111-8111-111111111111';

-- =========================================================================
-- 5. Material edit resets RSVPs & increments version (AC-14); Cancel clears reminders & conflicts (AC-19)
-- =========================================================================
SELECT is(
  (SELECT count(*)::int FROM public.event_reminders
   WHERE event_id = (SELECT id FROM pg_temp.p2_refs WHERE label = 'adj_event')
     AND status = 'scheduled'),
  2,
  'REM-01: Confirming future event creates 2 default scheduled reminders (24h & 2h)'
);

SELECT public.set_event_rsvp((SELECT id FROM pg_temp.p2_refs WHERE label = 'adj_event'), 'going');

UPDATE public.events
SET location_name = 'New Arena Stage', start_at = start_at + interval '1 hour', end_at = end_at + interval '1 hour'
WHERE id = (SELECT id FROM pg_temp.p2_refs WHERE label = 'adj_event');

SELECT is(
  (SELECT event_version FROM public.events WHERE id = (SELECT id FROM pg_temp.p2_refs WHERE label = 'adj_event')),
  2,
  'AC-14: Material edit on confirmed event increments event_version to 2'
);
SELECT is(
  (SELECT rsvp_status::text FROM public.event_participants
   WHERE event_id = (SELECT id FROM pg_temp.p2_refs WHERE label = 'adj_event')
     AND user_id = '11111111-1111-4111-8111-111111111111'),
  'no_response',
  'AC-14: Material edit resets participant RSVP to no_response'
);
SELECT is(
  (SELECT count(*)::int FROM public.event_reminders
   WHERE event_id = (SELECT id FROM pg_temp.p2_refs WHERE label = 'adj_event')
     AND status = 'scheduled' AND event_version = 2),
  2,
  'AC-14: Rescheduling start_at creates fresh scheduled reminders for event_version 2'
);

-- Cancel adj_event -> cancels all scheduled reminders (AC-19)
SELECT public.cancel_event((SELECT id FROM pg_temp.p2_refs WHERE label = 'adj_event'));
SELECT is(
  (SELECT count(*)::int FROM public.event_reminders
   WHERE event_id = (SELECT id FROM pg_temp.p2_refs WHERE label = 'adj_event')
     AND status = 'scheduled'),
  0,
  'AC-19: Cancelling event cancels all scheduled reminders'
);

-- Cancel Band B event e2222 as User B -> clears User A's cross-band conflict (AC-19)
SELECT pg_temp.as_user('22222222-2222-4222-8222-222222222222');
SELECT public.cancel_event('e2222222-2222-4222-8222-222222222222');

SELECT pg_temp.as_user('11111111-1111-4111-8111-111111111111');
SELECT is(
  (SELECT count(*)::int FROM public.user_conflicts
   WHERE user_id = '11111111-1111-4111-8111-111111111111'),
  0,
  'AC-19: Cancelling overlapping Band B event clears User A conflict immediately'
);

-- =========================================================================
-- 6. Structured Polls: PRD §6 5-Musician Worked Example (AC-05, AC-06, AC-07, AC-08, AC-09, AC-10, AC-22, AC-23)
-- =========================================================================
-- Provision 4 extra Band A musicians (total 5 in Band A including User A; User 5 is required drummer)
SET LOCAL ROLE postgres;
INSERT INTO auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
VALUES
  ('55555555-5555-4555-8555-555555555551', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'm2@bandtime.test', now(), '{"first_name":"Maya","last_name":"Keys"}'::jsonb, now(), now()),
  ('55555555-5555-4555-8555-555555555552', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'm3@bandtime.test', now(), '{"first_name":"Luka","last_name":"Guitar"}'::jsonb, now(), now()),
  ('55555555-5555-4555-8555-555555555553', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'm4@bandtime.test', now(), '{"first_name":"Sara","last_name":"Vocals"}'::jsonb, now(), now()),
  ('55555555-5555-4555-8555-555555555554', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'drummer@bandtime.test', now(), '{"first_name":"Nemanja","last_name":"Drums"}'::jsonb, now(), now());

INSERT INTO public.band_members (band_id, user_id, role, musical_roles, status)
VALUES
  ('aaaa1111-1111-4111-8111-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555551', 'member', ARRAY['Keys'], 'active'),
  ('aaaa1111-1111-4111-8111-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555552', 'member', ARRAY['Guitar'], 'active'),
  ('aaaa1111-1111-4111-8111-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555553', 'member', ARRAY['Vocals'], 'active'),
  ('aaaa1111-1111-4111-8111-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555554', 'member', ARRAY['Drums'], 'active');

-- User A (Owner of Band A) creates a draft scheduling poll with 1 option -> publish must fail
SELECT pg_temp.as_user('11111111-1111-4111-8111-111111111111');
WITH ins AS (
  INSERT INTO public.polls (band_id, title, poll_type, voting_mode, min_attendance, deadline_at, created_by)
  VALUES (
    'aaaa1111-1111-4111-8111-aaaaaaaaaaaa',
    'Thursday vs Friday Rehearsal',
    'date_time',
    'availability',
    3,
    now() + interval '2 days',
    '11111111-1111-4111-8111-111111111111'
  )
  RETURNING id
)
INSERT INTO pg_temp.p2_refs (label, id)
SELECT 'poll_main', id FROM ins;

WITH ins AS (
  INSERT INTO public.poll_options (band_id, poll_id, sort_order, label, start_at, end_at, time_zone, location_name)
  VALUES (
    'aaaa1111-1111-4111-8111-aaaaaaaaaaaa',
    (SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_main'),
    0,
    'Thu 19:00',
    now() + interval '6 days' + interval '19 hours',
    now() + interval '6 days' + interval '21 hours',
    'Europe/Belgrade',
    'Studio 5B'
  )
  RETURNING id
)
INSERT INTO pg_temp.p2_refs (label, id)
SELECT 'opt_a', id FROM ins;

SELECT throws_ok(
  $$ SELECT public.publish_poll((SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_main')) $$,
  '23514',
  NULL,
  'AC-05: Publishing a poll with fewer than 2 options is rejected'
);

-- Add Option B & Option C, then publish with Drummer marked required (AC-05)
WITH ins AS (
  INSERT INTO public.poll_options (band_id, poll_id, sort_order, label, start_at, end_at, time_zone, location_name)
  VALUES (
    'aaaa1111-1111-4111-8111-aaaaaaaaaaaa',
    (SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_main'),
    1,
    'Fri 19:00',
    now() + interval '7 days' + interval '19 hours',
    now() + interval '7 days' + interval '21 hours',
    'Europe/Belgrade',
    'Studio 5B'
  )
  RETURNING id
)
INSERT INTO pg_temp.p2_refs (label, id)
SELECT 'opt_b', id FROM ins;

SELECT is(
  (SELECT status::text FROM public.publish_poll(
    (SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_main'),
    NULL,
    ARRAY['55555555-5555-4555-8555-555555555554']::uuid[]
  )),
  'open',
  'AC-05: Publishing poll transitions draft -> open and snapshots participants'
);
SELECT is(
  (SELECT count(*)::int FROM public.poll_participants
   WHERE poll_id = (SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_main') AND is_active = true),
  5,
  'AC-05: All 5 active Band A members are snapshotted into poll_participants'
);

-- Cast votes on separate slots (AC-06)
-- Option A: User A=preferred(3), m2=preferred(3), m3=preferred(3), m4=available(2), drummer=unavailable(0) -> score 11, avail 4, INELIGIBLE (required drummer unavailable!)
-- Option B: User A=available(2), m2=available(2), m3=maybe(1), m4=unavailable(0), drummer=available(2) -> score 7, avail 3, ELIGIBLE!
SELECT public.submit_poll_vote((SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_main'), (SELECT id FROM pg_temp.p2_refs WHERE label = 'opt_a'), 'preferred');
SELECT public.submit_poll_vote((SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_main'), (SELECT id FROM pg_temp.p2_refs WHERE label = 'opt_b'), 'maybe');

-- AC-09: Outstanding votes -> is_preliminary = true
SELECT is(
  (SELECT bool_and(is_preliminary) FROM public.get_poll_recommendations((SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_main'))),
  true,
  'AC-09: Outstanding votes mark recommendations as preliminary'
);

-- AC-07: User A changes vote on Option B from maybe -> available before deadline
SELECT is(
  (SELECT availability::text FROM public.submit_poll_vote(
    (SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_main'),
    (SELECT id FROM pg_temp.p2_refs WHERE label = 'opt_b'),
    'available'
  )),
  'available',
  'AC-07: Participant can update vote before deadline'
);

-- Remaining 4 musicians vote
SELECT pg_temp.as_user('55555555-5555-4555-8555-555555555551');
SELECT public.submit_poll_vote((SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_main'), (SELECT id FROM pg_temp.p2_refs WHERE label = 'opt_a'), 'preferred');
SELECT public.submit_poll_vote((SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_main'), (SELECT id FROM pg_temp.p2_refs WHERE label = 'opt_b'), 'available');

SELECT pg_temp.as_user('55555555-5555-4555-8555-555555555552');
SELECT public.submit_poll_vote((SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_main'), (SELECT id FROM pg_temp.p2_refs WHERE label = 'opt_a'), 'preferred');
SELECT public.submit_poll_vote((SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_main'), (SELECT id FROM pg_temp.p2_refs WHERE label = 'opt_b'), 'maybe');

SELECT pg_temp.as_user('55555555-5555-4555-8555-555555555553');
SELECT public.submit_poll_vote((SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_main'), (SELECT id FROM pg_temp.p2_refs WHERE label = 'opt_a'), 'available');
SELECT public.submit_poll_vote((SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_main'), (SELECT id FROM pg_temp.p2_refs WHERE label = 'opt_b'), 'unavailable');

SELECT pg_temp.as_user('55555555-5555-4555-8555-555555555554'); -- Required Drummer
SELECT public.submit_poll_vote((SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_main'), (SELECT id FROM pg_temp.p2_refs WHERE label = 'opt_a'), 'unavailable');
SELECT public.submit_poll_vote((SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_main'), (SELECT id FROM pg_temp.p2_refs WHERE label = 'opt_b'), 'available');

SELECT pg_temp.as_user('11111111-1111-4111-8111-111111111111');
SELECT is(
  (SELECT is_eligible FROM public.get_poll_recommendations((SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_main'))
   WHERE option_id = (SELECT id FROM pg_temp.p2_refs WHERE label = 'opt_a')),
  false,
  'AC-08: Option A (score 11, 4 avail) is INELIGIBLE because required drummer voted unavailable'
);
SELECT is(
  (SELECT option_id FROM public.get_poll_recommendations((SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_main'))
   WHERE rank_order = 1),
  (SELECT id FROM pg_temp.p2_refs WHERE label = 'opt_b'),
  'AC-08: Eligible Option B (score 7, 3 avail + required drummer) ranks #1 ahead of higher-scoring ineligible Option A'
);
SELECT is(
  (SELECT bool_or(is_preliminary) FROM public.get_poll_recommendations((SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_main'))),
  false,
  'AC-09: Once all 5 participants vote on all options, is_preliminary becomes false'
);

-- Resolving ineligible Option A without override is rejected
SELECT throws_ok(
  $$ SELECT * FROM public.resolve_poll((SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_main'), (SELECT id FROM pg_temp.p2_refs WHERE label = 'opt_a'), 'idem-inelig', false) $$,
  '23514',
  NULL,
  'AC-08: Resolving ineligible option without explicit override is rejected'
);

-- AC-10 & AC-22: Resolve Option B atomically -> confirms 1 event; duplicate call is idempotent
CREATE TEMP TABLE pg_temp.res1 AS
SELECT * FROM public.resolve_poll(
  (SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_main'),
  (SELECT id FROM pg_temp.p2_refs WHERE label = 'opt_b'),
  'idem-key-001',
  false
);

SELECT is(
  (SELECT already_resolved FROM pg_temp.res1),
  false,
  'AC-10: First resolve_poll call resolves poll and confirms event'
);
SELECT is(
  (SELECT status::text FROM public.events WHERE id = (SELECT resolved_event_id FROM pg_temp.res1)),
  'confirmed',
  'AC-10: Resolved scheduling poll creates a confirmed event'
);
SELECT is(
  (SELECT already_resolved FROM public.resolve_poll(
    (SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_main'),
    (SELECT id FROM pg_temp.p2_refs WHERE label = 'opt_b'),
    'idem-key-001',
    false
  )),
  true,
  'AC-22: Duplicate resolve_poll request is idempotent (already_resolved = true)'
);
SELECT is(
  (SELECT count(*)::int FROM public.events WHERE source_poll_id = (SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_main')),
  1,
  'AC-22: Double resolution creates exactly 1 event (zero duplicates)'
);

-- =========================================================================
-- 7. Voting after deadline / closed poll rejected (AC-23) + results_visibility = after_close
-- =========================================================================
SELECT pg_temp.as_user('22222222-2222-4222-8222-222222222222'); -- User B (Band B Admin)
WITH ins AS (
  INSERT INTO public.polls (band_id, title, poll_type, voting_mode, results_visibility, deadline_at, created_by)
  VALUES (
    'bbbb2222-2222-4222-8222-bbbbbbbbbbbb',
    'Band B Blind Rehearsal Vote',
    'date_time',
    'availability',
    'after_close',
    now() + interval '1 day',
    '22222222-2222-4222-8222-222222222222'
  )
  RETURNING id
)
INSERT INTO pg_temp.p2_refs (label, id)
SELECT 'poll_secret', id FROM ins;

-- Option 1 overlaps User A's confirmed Band A event e1111 (now + 3d 18h..20h) -> tests AC-26 too!
WITH ins AS (
  INSERT INTO public.poll_options (band_id, poll_id, sort_order, label, start_at, end_at, time_zone)
  VALUES (
    'bbbb2222-2222-4222-8222-bbbbbbbbbbbb',
    (SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_secret'),
    0,
    'Overlaps Band A',
    now() + interval '3 days' + interval '18 hours 30 minutes',
    now() + interval '3 days' + interval '20 hours 30 minutes',
    'Europe/Belgrade'
  )
  RETURNING id
)
INSERT INTO pg_temp.p2_refs (label, id)
SELECT 'secret_opt1', id FROM ins;

WITH ins AS (
  INSERT INTO public.poll_options (band_id, poll_id, sort_order, label, start_at, end_at, time_zone)
  VALUES (
    'bbbb2222-2222-4222-8222-bbbbbbbbbbbb',
    (SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_secret'),
    1,
    'Clear Slot',
    now() + interval '9 days' + interval '18 hours',
    now() + interval '9 days' + interval '20 hours',
    'Europe/Belgrade'
  )
  RETURNING id
)
INSERT INTO pg_temp.p2_refs (label, id)
SELECT 'secret_opt2', id FROM ins;

SELECT public.publish_poll((SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_secret'));

-- User A votes on Band B secret poll
SELECT pg_temp.as_user('11111111-1111-4111-8111-111111111111');
SELECT public.submit_poll_vote(
  (SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_secret'),
  (SELECT id FROM pg_temp.p2_refs WHERE label = 'secret_opt1'),
  'maybe'
);

-- User B (Band B Admin) checks direct poll_votes SELECT & recommendations while poll is OPEN -> hidden!
SELECT pg_temp.as_user('22222222-2222-4222-8222-222222222222');
SELECT is(
  (SELECT count(*)::int FROM public.poll_votes
   WHERE poll_id = (SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_secret')
     AND user_id = '11111111-1111-4111-8111-111111111111'),
  0,
  'VIS-01: Direct SELECT on other user poll_votes is blocked while after_close poll is open'
);
SELECT is(
  (SELECT bool_and(results_hidden) FROM public.get_poll_recommendations((SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_secret'))),
  true,
  'VIS-02: get_poll_recommendations hides counts and scores while after_close poll is open'
);

-- Expire deadline by 1 second -> voting must be rejected server-side (AC-23)
SET LOCAL ROLE postgres;
UPDATE public.polls
SET deadline_at = now() - interval '1 second'
WHERE id = (SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_secret');

SELECT pg_temp.as_user('22222222-2222-4222-8222-222222222222');
SELECT throws_ok(
  $$ SELECT public.submit_poll_vote(
       (SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_secret'),
       (SELECT id FROM pg_temp.p2_refs WHERE label = 'secret_opt2'),
       'available'
     ) $$,
  '23514',
  NULL,
  'AC-23: Voting 1 second past deadline_at is rejected server-side'
);

-- Close poll -> results become visible, and voting on closed poll is rejected (AC-23)
SELECT public.close_poll((SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_secret'));
SELECT throws_ok(
  $$ SELECT public.submit_poll_vote(
       (SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_secret'),
       (SELECT id FROM pg_temp.p2_refs WHERE label = 'secret_opt2'),
       'available'
     ) $$,
  '23514',
  NULL,
  'AC-23: Voting on a closed poll is rejected server-side'
);
SELECT is(
  (SELECT bool_or(results_hidden) FROM public.get_poll_recommendations((SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_secret'))),
  false,
  'VIS-03: Closing after_close poll reveals results cleanly'
);

-- =========================================================================
-- 8. Cross-band conflict privacy in polls (AC-26)
-- =========================================================================
-- Default: User A has share_cross_band_conflict_indicator = false -> User B sees 0 conflicts on secret_opt1
SELECT is(
  (SELECT known_permitted_conflict_count FROM public.get_poll_recommendations((SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_secret'))
   WHERE option_id = (SELECT id FROM pg_temp.p2_refs WHERE label = 'secret_opt1')),
  0,
  'AC-26: Without consent, Band B Admin sees 0 conflict count for User A private Band A conflict'
);

-- User A opts in to share generic conflict indicator
SELECT pg_temp.as_user('11111111-1111-4111-8111-111111111111');
UPDATE public.user_privacy_settings
SET share_cross_band_conflict_indicator = true
WHERE user_id = '11111111-1111-4111-8111-111111111111';

-- Now User B sees generic count = 1 on overlapping slot, 0 on clear slot (and still 0 Band A rows!)
SELECT pg_temp.as_user('22222222-2222-4222-8222-222222222222');
SELECT is(
  (SELECT known_permitted_conflict_count FROM public.get_poll_recommendations((SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_secret'))
   WHERE option_id = (SELECT id FROM pg_temp.p2_refs WHERE label = 'secret_opt1')),
  1,
  'AC-26: With explicit consent, Band B Admin sees generic conflict count = 1 on overlapping slot'
);
SELECT is(
  (SELECT known_permitted_conflict_count FROM public.get_poll_recommendations((SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_secret'))
   WHERE option_id = (SELECT id FROM pg_temp.p2_refs WHERE label = 'secret_opt2')),
  0,
  'AC-26: Clear slot shows 0 permitted conflicts'
);

-- =========================================================================
-- 9. Tie detection check
-- =========================================================================
-- Create a 2-option live poll with identical scores (0 votes each) -> both options is_tied = true
WITH ins AS (
  INSERT INTO public.polls (band_id, title, poll_type, voting_mode, created_by)
  VALUES ('bbbb2222-2222-4222-8222-bbbbbbbbbbbb', 'Location Choice', 'location', 'single_choice', '22222222-2222-4222-8222-222222222222')
  RETURNING id
)
INSERT INTO pg_temp.p2_refs (label, id)
SELECT 'poll_tie', id FROM ins;

INSERT INTO public.poll_options (band_id, poll_id, sort_order, label)
VALUES
  ('bbbb2222-2222-4222-8222-bbbbbbbbbbbb', (SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_tie'), 0, 'Studio A'),
  ('bbbb2222-2222-4222-8222-bbbbbbbbbbbb', (SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_tie'), 1, 'Studio B');

SELECT public.publish_poll((SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_tie'));

SELECT is(
  (SELECT bool_and(is_tied) FROM public.get_poll_recommendations((SELECT id FROM pg_temp.p2_refs WHERE label = 'poll_tie'))),
  true,
  'TIE-01: Equal-metric poll options are flagged with is_tied = true'
);

SELECT * FROM finish();
ROLLBACK;
