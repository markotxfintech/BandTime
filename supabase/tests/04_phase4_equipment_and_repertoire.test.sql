-- BandTime Phase 4 — pgTAP Equipment Inventory, Sharing, Setlists, Medleys & Rehearsal Studios Tests
-- Covers: AC-13 (Phase 4), AC-15, AC-16, AC-17, serial/qty=1, max 5 photos, currency totals, allocation privacy, studios

BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(25);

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

CREATE TEMP TABLE pg_temp.p4_refs (label text, id uuid);
GRANT ALL ON pg_temp.p4_refs TO authenticated;

-- Canonical seed UUIDs:
-- User A: 11111111-1111-4111-8111-111111111111 (Owner Band A, Member Band B)
-- User B: 22222222-2222-4222-8222-222222222222 (Admin Band B only)
-- User C: 33333333-3333-4333-8333-333333333333 (No memberships)
-- Band A: aaaa1111-1111-4111-8111-aaaaaaaaaaaa
-- Band B: bbbb2222-2222-4222-8222-bbbbbbbbbbbb
-- Seeded Personal Jazz Bass: 91111111-1111-4111-8111-111111111111 (shared w/ Band A & Band B)
-- Seeded Band A Event: e1111111-1111-4111-8111-111111111111
-- Seeded Band B Event: e2222222-2222-4222-8222-222222222222 (overlaps e1111!)
-- Seeded Band A Setlist: 81111111-1111-4111-8111-111111111111 (linked to e1111)

-- =========================================================================
-- 1. Anonymous denial
-- =========================================================================
SELECT pg_temp.as_anon();
SELECT throws_ok(
  $$ SELECT count(*) FROM public.equipment $$,
  '42501',
  NULL,
  'SEC-P4-01: Anonymous role has zero access to equipment'
);
SELECT throws_ok(
  $$ SELECT count(*) FROM public.rehearsal_studios $$,
  '42501',
  NULL,
  'SEC-P4-02: Anonymous role has zero access to rehearsal_studios'
);

-- =========================================================================
-- 2. Personal equipment stored once, shared with 2 bands + private field masking (AC-15)
-- =========================================================================
SELECT pg_temp.as_user('11111111-1111-4111-8111-111111111111');
SELECT is(
  (SELECT count(*)::int FROM public.equipment WHERE id = '91111111-1111-4111-8111-111111111111'),
  1,
  'AC-15: User A personal Jazz Bass is stored as a single equipment record'
);
SELECT is(
  (SELECT count(*)::int FROM public.equipment_band_access
   WHERE equipment_id = '91111111-1111-4111-8111-111111111111' AND revoked_at IS NULL),
  2,
  'AC-15: Personal bass is shared with both Band A and Band B via two access records'
);

-- User B (Band B Admin) sees the bass in Band B inventory, but serial/value stay masked (NULL)
SELECT pg_temp.as_user('22222222-2222-4222-8222-222222222222');
SELECT is(
  (SELECT count(*)::int FROM public.equipment_private_details
   WHERE equipment_id = '91111111-1111-4111-8111-111111111111'),
  0,
  'AC-15: Direct SELECT on equipment_private_details for bandmate personal gear returns 0 rows'
);
SELECT is(
  (SELECT serial_number IS NULL AND estimated_value IS NULL AND color = '3-Tone Sunburst'
   FROM public.get_band_equipment_inventory('bbbb2222-2222-4222-8222-bbbbbbbbbbbb')
   WHERE equipment_id = '91111111-1111-4111-8111-111111111111'),
  true,
  'AC-15: Band B Admin sees shared bass & color while serial/financials remain masked by default'
);

-- =========================================================================
-- 3. Serialized quantity=1 constraint & Max 5 photos enforcement
-- =========================================================================
SELECT pg_temp.as_user('11111111-1111-4111-8111-111111111111');
WITH ins AS (
  INSERT INTO public.equipment (ownership_type, owner_user_id, name, category, quantity, weight_kg, created_by)
  VALUES ('personal', '11111111-1111-4111-8111-111111111111', 'XLR Cables Pack', 'accessories', 3, 1.5, '11111111-1111-4111-8111-111111111111')
  RETURNING id
)
INSERT INTO pg_temp.p4_refs (label, id) SELECT 'multi_qty_eq', id FROM ins;

SELECT throws_ok(
  $$ INSERT INTO public.equipment_private_details (equipment_id, serial_number)
     VALUES ((SELECT id FROM pg_temp.p4_refs WHERE label = 'multi_qty_eq'), 'SN-MULTI-ERR') $$,
  '23514',
  NULL,
  'EQ-01: Adding serial_number to equipment with quantity > 1 is rejected'
);

-- Insert 5 photos -> succeeds; 6th photo -> rejected by trg_limit_equipment_photos
INSERT INTO public.attachments (owner_user_id, entity_type, entity_id, storage_bucket, storage_path, file_name, mime_type, size_bytes)
SELECT
  '11111111-1111-4111-8111-111111111111',
  'equipment_shared',
  '91111111-1111-4111-8111-111111111111',
  'equipment-files',
  'personal/11111111-1111-4111-8111-111111111111/91111111-1111-4111-8111-111111111111/shared/photo-' || g || '.jpg',
  'photo-' || g || '.jpg',
  'image/jpeg',
  120000
FROM generate_series(1, 5) AS g;

SELECT is(
  (SELECT count(*)::int FROM public.attachments
   WHERE entity_id = '91111111-1111-4111-8111-111111111111' AND mime_type LIKE 'image/%'),
  5,
  'EQ-02: Up to 5 photos can be attached to an equipment item'
);
SELECT throws_ok(
  $$ INSERT INTO public.attachments (owner_user_id, entity_type, entity_id, storage_bucket, storage_path, file_name, mime_type, size_bytes)
     VALUES (
       '11111111-1111-4111-8111-111111111111',
       'equipment_shared',
       '91111111-1111-4111-8111-111111111111',
       'equipment-files',
       'personal/11111111-1111-4111-8111-111111111111/91111111-1111-4111-8111-111111111111/shared/photo-6.jpg',
       'photo-6.jpg',
       'image/jpeg',
       120000
     ) $$,
  '23514',
  NULL,
  'EQ-02: Attaching a 6th photo to an equipment item is rejected server-side'
);

-- =========================================================================
-- 4. Currency-grouped valuation & weight totals
-- =========================================================================
-- Add a Band A USD PA mixer + an unvalued mic stand to Band A
WITH ins AS (
  INSERT INTO public.equipment (ownership_type, owner_band_id, name, category, quantity, weight_kg, created_by)
  VALUES ('band', 'aaaa1111-1111-4111-8111-aaaaaaaaaaaa', 'XR18 Digital Mixer', 'audio_equipment', 1, 3.2, '11111111-1111-4111-8111-111111111111')
  RETURNING id
)
INSERT INTO pg_temp.p4_refs (label, id) SELECT 'band_a_mixer', id FROM ins;

INSERT INTO public.equipment_private_details (equipment_id, estimated_value, currency)
VALUES ((SELECT id FROM pg_temp.p4_refs WHERE label = 'band_a_mixer'), 650.00, 'USD');

INSERT INTO public.equipment (ownership_type, owner_band_id, name, category, quantity, weight_kg, created_by)
VALUES ('band', 'aaaa1111-1111-4111-8111-aaaaaaaaaaaa', 'Boom Mic Stand', 'accessories', 2, NULL, '11111111-1111-4111-8111-111111111111');

SELECT is(
  (SELECT count(*)::int FROM public.get_band_equipment_valuation_summary('aaaa1111-1111-4111-8111-aaaaaaaaaaaa')),
  2,
  'EQ-03: Valuation summary separates EUR and USD into distinct currency groups'
);
SELECT is(
  (SELECT missing_value_count::text || ':' || missing_weight_count::text
   FROM public.get_band_equipment_valuation_summary('aaaa1111-1111-4111-8111-aaaaaaaaaaaa')
   LIMIT 1),
  '1:1',
  'EQ-03: Valuation summary accurately reports missing value and missing weight item counts'
);

-- =========================================================================
-- 5. Cross-band equipment allocation overlap warning (privacy-safe!)
-- =========================================================================
-- User A assigns Jazz Bass to Band A event e1111 (3d 18h..20h)
SELECT is(
  (SELECT has_allocation_conflict FROM public.assign_event_equipment(
    'e1111111-1111-4111-8111-111111111111',
    '91111111-1111-4111-8111-111111111111',
    1
  )),
  false,
  'EQ-04: First assignment of Jazz Bass to Band A event has no conflict'
);

-- User B (Band B Admin) assigns same serialized Jazz Bass to overlapping Band B event e2222 (3d 19h..21h)
SELECT pg_temp.as_user('22222222-2222-4222-8222-222222222222');
CREATE TEMP TABLE pg_temp.alloc_res AS
SELECT * FROM public.assign_event_equipment(
  'e2222222-2222-4222-8222-222222222222',
  '91111111-1111-4111-8111-111111111111',
  1
);

SELECT is(
  (SELECT has_allocation_conflict FROM pg_temp.alloc_res),
  true,
  'EQ-04: Assigning same serialized bass to overlapping Band B event flags allocation conflict'
);
SELECT is(
  (SELECT position('Velvet Groove' IN COALESCE(conflict_warning, '')) = 0 FROM pg_temp.alloc_res),
  true,
  'EQ-04: Generic allocation warning to Band B Admin leaks ZERO Band A details'
);

-- =========================================================================
-- 6. Revoking equipment sharing cuts live RLS access & preserves past snapshots (AC-16)
-- =========================================================================
-- Seed a historical past event in Band B with a snapshot of the Jazz Bass before revocation
SET LOCAL ROLE postgres;
WITH ins AS (
  INSERT INTO public.events (band_id, title, event_type, status, start_at, end_at, time_zone, created_by)
  VALUES (
    'bbbb2222-2222-4222-8222-bbbbbbbbbbbb', 'Past Club Gig', 'concert_gig', 'completed',
    now() - interval '10 days', now() - interval '10 days' + interval '2 hours', 'Europe/Belgrade',
    '22222222-2222-4222-8222-222222222222'
  )
  RETURNING id
)
INSERT INTO pg_temp.p4_refs (label, id) SELECT 'past_band_b_event', id FROM ins;

INSERT INTO public.event_equipment (band_id, event_id, equipment_id, equipment_name_snapshot, category_snapshot, quantity_assigned)
VALUES (
  'bbbb2222-2222-4222-8222-bbbbbbbbbbbb',
  (SELECT id FROM pg_temp.p4_refs WHERE label = 'past_band_b_event'),
  '91111111-1111-4111-8111-111111111111',
  'Fender Jazz Bass American Pro II',
  'instruments',
  1
);

-- User A revokes sharing with Band B (AC-16)
SELECT pg_temp.as_user('11111111-1111-4111-8111-111111111111');
UPDATE public.equipment_band_access
SET revoked_at = now()
WHERE equipment_id = '91111111-1111-4111-8111-111111111111'
  AND band_id = 'bbbb2222-2222-4222-8222-bbbbbbbbbbbb'
  AND revoked_at IS NULL;

-- User B immediately loses live equipment access; future assignment flagged revoked; past snapshot preserved!
SELECT pg_temp.as_user('22222222-2222-4222-8222-222222222222');
SELECT is(
  (SELECT count(*)::int FROM public.equipment WHERE id = '91111111-1111-4111-8111-111111111111'),
  0,
  'AC-16: Revoking Band B sharing immediately cuts live RLS access to personal equipment'
);
SELECT is(
  (SELECT revoked_at IS NOT NULL FROM public.event_equipment
   WHERE event_id = 'e2222222-2222-4222-8222-222222222222'
     AND equipment_id = '91111111-1111-4111-8111-111111111111'),
  true,
  'AC-16: Future Band B event assignment is flagged revoked after sharing revocation'
);
SELECT is(
  (SELECT revoked_at IS NULL AND equipment_name_snapshot = 'Fender Jazz Bass American Pro II'
   FROM public.event_equipment
   WHERE event_id = (SELECT id FROM pg_temp.p4_refs WHERE label = 'past_band_b_event')),
  true,
  'AC-16: Past Band B event preserves non-private historical equipment snapshot'
);

-- =========================================================================
-- 7. Cross-band Setlist/Song isolation (AC-13), Reorder + Debounced Alerts (AC-17), Duplicate Setlist
-- =========================================================================
SELECT pg_temp.as_user('22222222-2222-4222-8222-222222222222');
SELECT is(
  (SELECT count(*)::int FROM public.songs WHERE band_id = 'aaaa1111-1111-4111-8111-aaaaaaaaaaaa'),
  0,
  'AC-13: User B cannot read Band A songs'
);

-- Composite FK prevents linking Band A setlist to Band B event (even as superuser/cross-band bug!)
SET LOCAL ROLE postgres;
SELECT throws_ok(
  $$ INSERT INTO public.event_setlists (band_id, event_id, setlist_id)
     VALUES ('bbbb2222-2222-4222-8222-bbbbbbbbbbbb', 'e2222222-2222-4222-8222-222222222222', '81111111-1111-4111-8111-111111111111') $$,
  '23503',
  NULL,
  'AC-13: Composite FK structurally blocks linking Band A setlist to Band B event'
);

-- Add a second Band A participant to e1111 so AC-17 notification recipient exists
INSERT INTO public.band_members (band_id, user_id, role, status)
VALUES ('aaaa1111-1111-4111-8111-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'member', 'active');
INSERT INTO public.event_participants (band_id, event_id, user_id, rsvp_status)
VALUES ('aaaa1111-1111-4111-8111-aaaaaaaaaaaa', 'e1111111-1111-4111-8111-111111111111', '33333333-3333-4333-8333-333333333333', 'going');

-- User A reorders linked Band A setlist -> queues debounce -> flush sends notification to User C (AC-17)
SELECT pg_temp.as_user('11111111-1111-4111-8111-111111111111');
SELECT public.reorder_setlist_items(
  '81111111-1111-4111-8111-111111111111',
  ARRAY[
    '82111111-1111-4111-8111-111111111112',
    '82111111-1111-4111-8111-111111111111',
    '82111111-1111-4111-8111-111111111113',
    '82111111-1111-4111-8111-111111111114'
  ]::uuid[]
);

SET LOCAL ROLE postgres;
UPDATE public.setlist_notification_debounce
SET notify_after = now() - interval '1 second'
WHERE setlist_id = '81111111-1111-4111-8111-111111111111';

SELECT is(
  public.flush_debounced_setlist_alerts(),
  1,
  'AC-17: Reordering a linked setlist queues and flushes debounced alert'
);
SELECT is(
  (SELECT count(*)::int FROM public.notifications
   WHERE user_id = '33333333-3333-4333-8333-333333333333'
     AND category = 'setlist_update'
     AND entity_id = '81111111-1111-4111-8111-111111111111'),
  1,
  'AC-17: Upcoming event participant receives setlist_update notification'
);

-- Duplicate setlist clones all 4 items and remaps medley group cleanly
SELECT pg_temp.as_user('11111111-1111-4111-8111-111111111111');
CREATE TEMP TABLE pg_temp.dup_set AS
SELECT id FROM public.duplicate_setlist('81111111-1111-4111-8111-111111111111', 'Saturday Festival Set');

SELECT is(
  (SELECT count(*)::int FROM public.setlist_items WHERE setlist_id = (SELECT id FROM pg_temp.dup_set)),
  4,
  'SET-01: duplicate_setlist clones all 4 setlist items with medleys intact'
);

-- =========================================================================
-- 8. Shared Global Rehearsal Studios Directory (OSM + Community additions)
-- =========================================================================
SELECT pg_temp.as_user('22222222-2222-4222-8222-222222222222');
SELECT is(
  (SELECT count(*)::int FROM public.search_rehearsal_studios('Serbia', 'Belgrade', 'Dorcol', NULL)),
  1,
  'STU-01: Cascading Region -> Town -> Neighborhood search returns matching rehearsal studio'
);

-- Any authenticated user can add an unlisted community studio, visible immediately across all bands
SELECT lives_ok(
  $$ INSERT INTO public.rehearsal_studios (source, status, name, country_region, city, neighborhood, address, created_by)
     VALUES ('community', 'active', 'Zemun River Jam Room', 'Serbia', 'Belgrade', 'Zemun', 'Kej Oslobodjenja 15', '22222222-2222-4222-8222-222222222222') $$,
  'STU-02: Musician can add an unlisted community rehearsal studio directly through the app'
);

SELECT throws_ok(
  $$ INSERT INTO public.rehearsal_studios (source, status, name, country_region, city, created_by)
     VALUES ('osm', 'active', 'Spoofed OSM Studio', 'Serbia', 'Belgrade', '22222222-2222-4222-8222-222222222222') $$,
  '42501',
  NULL,
  'STU-03: Clients cannot spoof source=osm rows (reserved for quarterly sync service)'
);

SELECT * FROM finish();
ROLLBACK;
