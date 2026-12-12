-- BandTime — pgTAP Personal songs, band sharing & frozen band copies (SuBeato charts)
-- Seed: User A owns Band A and is a member of Band B; User B is admin of Band B; User C has no Band B access.

BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(14);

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

CREATE TEMP TABLE pg_temp.ps_refs (label text, id uuid);
GRANT ALL ON pg_temp.ps_refs TO authenticated;

-- =========================================================================
-- 1. Any user can create a personal song (with a chart); nobody else sees it yet
-- =========================================================================
SELECT pg_temp.as_user('11111111-1111-4111-8111-111111111111');
SELECT lives_ok(
  $$ WITH ins AS (
       INSERT INTO public.songs (ownership_type, owner_user_id, created_by, title, musical_key, chart)
       VALUES ('personal', '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111',
               'Vjeruj', 'Cm', '{"version":1,"sections":[]}'::jsonb)
       RETURNING id
     )
     INSERT INTO pg_temp.ps_refs SELECT 'personal', id FROM ins $$,
  'PS-01: User A creates a personal song with a chart'
);

SELECT throws_ok(
  $$ INSERT INTO public.songs (ownership_type, owner_user_id, title)
     VALUES ('personal', '22222222-2222-4222-8222-222222222222', 'Not mine') $$,
  '42501',
  NULL,
  'PS-02: A user cannot create a personal song owned by someone else'
);

SELECT pg_temp.as_user('22222222-2222-4222-8222-222222222222');
SELECT is(
  (SELECT count(*)::int FROM public.songs WHERE id = (SELECT id FROM pg_temp.ps_refs WHERE label = 'personal')),
  0,
  'PS-03: Band B admin cannot see an unshared personal song'
);

-- =========================================================================
-- 2. Owner chooses what to share; only the owner can share
-- =========================================================================
SELECT throws_ok(
  $$ INSERT INTO public.song_band_access (song_id, band_id, granted_by)
     VALUES ((SELECT id FROM pg_temp.ps_refs WHERE label = 'personal'),
             'bbbb2222-2222-4222-8222-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222') $$,
  NULL,
  NULL,
  'PS-04: A non-owner cannot share someone else''s personal song'
);

SELECT pg_temp.as_user('11111111-1111-4111-8111-111111111111');
SELECT lives_ok(
  $$ INSERT INTO public.song_band_access (song_id, band_id, granted_by)
     VALUES ((SELECT id FROM pg_temp.ps_refs WHERE label = 'personal'),
             'bbbb2222-2222-4222-8222-bbbbbbbbbbbb', '11111111-1111-4111-8111-111111111111') $$,
  'PS-05: Owner shares the personal song with Band B'
);

SELECT pg_temp.as_user('22222222-2222-4222-8222-222222222222');
SELECT is(
  (SELECT count(*)::int FROM public.songs WHERE id = (SELECT id FROM pg_temp.ps_refs WHERE label = 'personal')),
  1,
  'PS-06: Band B members can see the shared personal song'
);

UPDATE public.songs SET title = 'Hijacked'
WHERE id = (SELECT id FROM pg_temp.ps_refs WHERE label = 'personal');
SELECT is(
  (SELECT title FROM public.songs WHERE id = (SELECT id FROM pg_temp.ps_refs WHERE label = 'personal')),
  'Vjeruj',
  'PS-07: Band admin cannot edit the original personal song'
);

-- =========================================================================
-- 3. Frozen band copy
-- =========================================================================
SELECT lives_ok(
  $$ INSERT INTO pg_temp.ps_refs
     SELECT 'copy', public.copy_song_to_band(
       (SELECT id FROM pg_temp.ps_refs WHERE label = 'personal'),
       'bbbb2222-2222-4222-8222-bbbbbbbbbbbb') $$,
  'PS-08: Band B admin takes the shared song into the band as a copy'
);

SELECT is(
  public.copy_song_to_band(
    (SELECT id FROM pg_temp.ps_refs WHERE label = 'personal'),
    'bbbb2222-2222-4222-8222-bbbbbbbbbbbb'),
  (SELECT id FROM pg_temp.ps_refs WHERE label = 'copy'),
  'PS-09: Copying again returns the same frozen copy'
);

SELECT lives_ok(
  $$ UPDATE public.songs
     SET musical_key = 'Dm', chart = '{"version":1,"sections":[{"type":"Ver"}]}'::jsonb
     WHERE id = (SELECT id FROM pg_temp.ps_refs WHERE label = 'copy') $$,
  'PS-10: Band admin edits the band copy (key + chart)'
);

SELECT pg_temp.as_user('11111111-1111-4111-8111-111111111111');
SELECT is(
  (SELECT musical_key FROM public.songs WHERE id = (SELECT id FROM pg_temp.ps_refs WHERE label = 'personal')),
  'Cm',
  'PS-11: The original personal song is unchanged by band edits'
);

SELECT pg_temp.as_user('22222222-2222-4222-8222-222222222222');
SELECT throws_ok(
  $$ SELECT public.copy_song_to_band(
       (SELECT id FROM pg_temp.ps_refs WHERE label = 'personal'),
       'aaaa1111-1111-4111-8111-aaaaaaaaaaaa') $$,
  NULL,
  NULL,
  'PS-12: A song cannot be copied into a band it was not shared with'
);

-- =========================================================================
-- 4. Leaving the band revokes sharing; the band keeps its frozen copy
-- =========================================================================
SELECT pg_temp.as_user('11111111-1111-4111-8111-111111111111');
SELECT public.leave_band('bbbb2222-2222-4222-8222-bbbbbbbbbbbb');

SELECT pg_temp.as_user('22222222-2222-4222-8222-222222222222');
SELECT is(
  (SELECT count(*)::int FROM public.songs WHERE id = (SELECT id FROM pg_temp.ps_refs WHERE label = 'personal')),
  0,
  'PS-13: After the owner leaves Band B, the original is no longer visible there'
);
SELECT is(
  (SELECT count(*)::int FROM public.songs WHERE id = (SELECT id FROM pg_temp.ps_refs WHERE label = 'copy')),
  1,
  'PS-14: Band B keeps its frozen copy after the owner leaves'
);

SELECT * FROM finish();
ROLLBACK;
