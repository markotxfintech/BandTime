-- BandTime Phase 1 — pgTAP RLS, RBAC, Invitation & Privacy Security Test Suite
-- Tests: AC-01, AC-02, AC-04, AC-13, AC-20, AC-21 + column-level privacy + direct mutation guards

BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(27);

-- Helper: impersonate a specific authenticated Supabase user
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

-- Canonical fixture UUIDs from supabase/seed.sql
-- User A: 11111111-1111-4111-8111-111111111111 (Owner of Band A, Member of Band B)
-- User B: 22222222-2222-4222-8222-222222222222 (Admin of Band B only)
-- User C: 33333333-3333-4333-8333-333333333333 (No memberships)
-- User D: 44444444-4444-4444-8444-444444444444 (Owner of Band B)
-- Band A: aaaa1111-1111-4111-8111-aaaaaaaaaaaa
-- Band B: bbbb2222-2222-4222-8222-bbbbbbbbbbbb

-- =========================================================================
-- 1. Anonymous denial
-- =========================================================================
SELECT pg_temp.as_anon();
SELECT throws_ok(
  $$ SELECT count(*) FROM public.bands $$,
  '42501',
  NULL,
  'SEC-01: Anonymous role has zero table privileges on bands'
);

-- =========================================================================
-- 2. Cross-band isolation (AC-13)
-- =========================================================================
SELECT pg_temp.as_user('22222222-2222-4222-8222-222222222222'); -- User B (Admin of Band B only)
SELECT is(
  (SELECT count(*)::int FROM public.bands WHERE id = 'aaaa1111-1111-4111-8111-aaaaaaaaaaaa'),
  0,
  'AC-13: User B (Band B Admin) cannot see Band A'
);
SELECT is(
  (SELECT count(*)::int FROM public.bands WHERE id = 'bbbb2222-2222-4222-8222-bbbbbbbbbbbb'),
  1,
  'AC-13: User B can see Band B'
);
SELECT throws_ok(
  $$ SELECT * FROM public.get_band_member_directory('aaaa1111-1111-4111-8111-aaaaaaaaaaaa') $$,
  '42501',
  NULL,
  'AC-13: User B calling get_band_member_directory on Band A is denied'
);

SELECT pg_temp.as_user('33333333-3333-4333-8333-333333333333'); -- User C (No memberships)
SELECT is(
  (SELECT count(*)::int FROM public.bands),
  0,
  'AC-13: User C (no memberships) sees zero bands'
);
SELECT is(
  (SELECT count(*)::int FROM public.profiles WHERE id = '11111111-1111-4111-8111-111111111111'),
  0,
  'AC-13: User C cannot see User A profile without shared active band'
);

-- =========================================================================
-- 3. Column-level contact privacy enforcement (CT-01)
-- =========================================================================
SELECT pg_temp.as_user('22222222-2222-4222-8222-222222222222'); -- User B (Band B Admin)
SELECT is(
  (SELECT count(*)::int FROM public.user_private_contacts WHERE user_id = '11111111-1111-4111-8111-111111111111'),
  0,
  'PRIV-01: Direct SELECT on user_private_contacts for bandmate returns 0 rows'
);
SELECT is(
  (SELECT address FROM public.get_band_member_directory('bbbb2222-2222-4222-8222-bbbbbbbbbbbb') WHERE user_id = '11111111-1111-4111-8111-111111111111'),
  NULL::text,
  'PRIV-02: User A home address remains private even from Band B Admin via directory RPC'
);
SELECT is(
  (SELECT phone FROM public.get_band_member_directory('bbbb2222-2222-4222-8222-bbbbbbbbbbbb') WHERE user_id = '11111111-1111-4111-8111-111111111111'),
  '+381641112222',
  'PRIV-03: Band B Admin sees User A phone under default band_admins visibility'
);

-- Ordinary Member (User A in Band B) cannot see User B's phone (default band_admins)
SELECT pg_temp.as_user('11111111-1111-4111-8111-111111111111');
SELECT is(
  (SELECT phone FROM public.get_band_member_directory('bbbb2222-2222-4222-8222-bbbbbbbbbbbb') WHERE user_id = '22222222-2222-4222-8222-222222222222'),
  NULL::text,
  'PRIV-04: Ordinary member cannot see bandmate phone when visibility is band_admins'
);

-- =========================================================================
-- 4. Band creation → Creator becomes Owner (AC-01)
-- =========================================================================
SELECT pg_temp.as_user('33333333-3333-4333-8333-333333333333'); -- User C creates Band C
CREATE TEMP TABLE pg_temp.created_bands AS
SELECT id FROM public.create_band('Midnight Echo', '#E8E138', 'UTC');

SELECT is(
  (SELECT role::text FROM public.band_members
   WHERE band_id = (SELECT id FROM pg_temp.created_bands LIMIT 1)
     AND user_id = '33333333-3333-4333-8333-333333333333'
     AND status = 'active'),
  'owner',
  'AC-01: Creating a band makes the creator active Owner automatically'
);

-- =========================================================================
-- 5. Direct role escalation guard & RBAC removal rules (AC-04)
-- =========================================================================
SELECT pg_temp.as_user('11111111-1111-4111-8111-111111111111'); -- User A is Member in Band B
SELECT throws_ok(
  $$ UPDATE public.band_members SET role = 'owner' WHERE band_id = 'bbbb2222-2222-4222-8222-bbbbbbbbbbbb' AND user_id = '11111111-1111-4111-8111-111111111111' $$,
  '42501',
  NULL,
  'SEC-02: Member cannot self-escalate to owner via direct UPDATE on band_members'
);
SELECT throws_ok(
  $$ UPDATE public.band_members SET role = 'admin' WHERE band_id = 'bbbb2222-2222-4222-8222-bbbbbbbbbbbb' AND user_id = '11111111-1111-4111-8111-111111111111' $$,
  '42501',
  NULL,
  'SEC-03: Member cannot self-escalate to admin via direct UPDATE on band_members'
);
SELECT throws_ok(
  $$ SELECT public.remove_band_member('bbbb2222-2222-4222-8222-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222') $$,
  '42501',
  NULL,
  'AC-04: Member attempting to remove another member is denied'
);

-- User B (Admin of Band B) cannot remove Owner (User D) or promote to Admin
SELECT pg_temp.as_user('22222222-2222-4222-8222-222222222222');
SELECT throws_ok(
  $$ SELECT public.remove_band_member('bbbb2222-2222-4222-8222-bbbbbbbbbbbb', '44444444-4444-4444-8444-444444444444') $$,
  '42501',
  NULL,
  'RBAC-01: Admin cannot remove Band Owner'
);
SELECT throws_ok(
  $$ SELECT public.update_member_role('bbbb2222-2222-4222-8222-bbbbbbbbbbbb', '11111111-1111-4111-8111-111111111111', 'admin') $$,
  '42501',
  NULL,
  'RBAC-02: Admin cannot grant Admin role (Owner only)'
);

-- =========================================================================
-- 6. Invitations: email match, idempotent acceptance, expiry, revocation (AC-02)
-- =========================================================================
SELECT pg_temp.as_user('11111111-1111-4111-8111-111111111111'); -- User A (Owner of Band A) invites User C by email
CREATE TEMP TABLE pg_temp.inv_tokens (label text, inv_id uuid, raw_token text);
INSERT INTO pg_temp.inv_tokens
SELECT 'email_c', invitation_id, raw_token
FROM public.create_band_invitation('aaaa1111-1111-4111-8111-aaaaaaaaaaaa', 'email', 'user.c@bandtime.test', 1, 7);

-- User B tries to hijack User C's email-bound invitation -> denied
SELECT pg_temp.as_user('22222222-2222-4222-8222-222222222222');
SELECT throws_ok(
  $$ SELECT * FROM public.accept_band_invitation((SELECT raw_token FROM pg_temp.inv_tokens WHERE label = 'email_c')) $$,
  '42501',
  NULL,
  'INV-01: Email-bound invitation rejects non-matching account'
);

-- User C accepts -> joins Band A once; re-accepting is idempotent with 1 active row (AC-02)
SELECT pg_temp.as_user('33333333-3333-4333-8333-333333333333');
SELECT is(
  (SELECT already_member FROM public.accept_band_invitation((SELECT raw_token FROM pg_temp.inv_tokens WHERE label = 'email_c'))),
  false,
  'AC-02: User C accepts Band A invitation successfully'
);
SELECT is(
  (SELECT already_member FROM public.accept_band_invitation((SELECT raw_token FROM pg_temp.inv_tokens WHERE label = 'email_c'))),
  true,
  'AC-02: Re-accepting invitation is idempotent without duplication'
);
SELECT is(
  (SELECT count(*)::int FROM public.band_members
   WHERE band_id = 'aaaa1111-1111-4111-8111-aaaaaaaaaaaa'
     AND user_id = '33333333-3333-4333-8333-333333333333'
     AND status = 'active'),
  1,
  'AC-02: Band A appears exactly once in User C active memberships'
);

-- Revoked link invitation cannot be accepted
SELECT pg_temp.as_user('11111111-1111-4111-8111-111111111111');
INSERT INTO pg_temp.inv_tokens
SELECT 'revoked_link', invitation_id, raw_token
FROM public.create_band_invitation('aaaa1111-1111-4111-8111-aaaaaaaaaaaa', 'link', NULL, 5, 7);
SELECT public.revoke_band_invitation((SELECT inv_id FROM pg_temp.inv_tokens WHERE label = 'revoked_link'));

SELECT pg_temp.as_user('22222222-2222-4222-8222-222222222222');
SELECT throws_ok(
  $$ SELECT * FROM public.accept_band_invitation((SELECT raw_token FROM pg_temp.inv_tokens WHERE label = 'revoked_link')) $$,
  '23514',
  NULL,
  'INV-02: Revoked generic link invitation is rejected'
);

-- Expired invitation cannot be accepted
SELECT pg_temp.as_user('11111111-1111-4111-8111-111111111111');
INSERT INTO pg_temp.inv_tokens
SELECT 'expired_link', invitation_id, raw_token
FROM public.create_band_invitation('aaaa1111-1111-4111-8111-aaaaaaaaaaaa', 'link', NULL, 5, 7);
SET LOCAL ROLE postgres;
UPDATE public.band_invitations
SET expires_at = now() - interval '1 minute'
WHERE id = (SELECT inv_id FROM pg_temp.inv_tokens WHERE label = 'expired_link');

SELECT pg_temp.as_user('22222222-2222-4222-8222-222222222222');
SELECT throws_ok(
  $$ SELECT * FROM public.accept_band_invitation((SELECT raw_token FROM pg_temp.inv_tokens WHERE label = 'expired_link')) $$,
  '23514',
  NULL,
  'INV-03: Expired generic link invitation is rejected'
);

-- =========================================================================
-- 7. Leaving band & Owner transfer guard (AC-20, AC-21)
-- =========================================================================
SELECT pg_temp.as_user('11111111-1111-4111-8111-111111111111'); -- User A leaves Band B (Member)
SELECT lives_ok(
  $$ SELECT public.leave_band('bbbb2222-2222-4222-8222-bbbbbbbbbbbb') $$,
  'AC-20: User A leaves Band B cleanly'
);
SELECT is(
  (SELECT count(*)::int FROM public.bands WHERE id = 'bbbb2222-2222-4222-8222-bbbbbbbbbbbb'),
  0,
  'AC-20: Leaving Band B revokes Band B access immediately'
);
SELECT is(
  (SELECT count(*)::int FROM public.bands WHERE id = 'aaaa1111-1111-4111-8111-aaaaaaaaaaaa'),
  1,
  'AC-20: Leaving Band B retains Band A access'
);

-- User A (Owner of Band A) tries to leave Band A without transferring -> blocked (AC-21)
SELECT throws_ok(
  $$ SELECT public.leave_band('aaaa1111-1111-4111-8111-aaaaaaaaaaaa') $$,
  '23514',
  NULL,
  'AC-21: Band Owner cannot leave before transferring ownership or deleting band'
);

-- Transfer ownership to User C, then User A can leave cleanly (AC-21)
SELECT lives_ok(
  $$
    SELECT public.transfer_band_ownership('aaaa1111-1111-4111-8111-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'admin');
    SELECT public.leave_band('aaaa1111-1111-4111-8111-aaaaaaaaaaaa');
  $$,
  'AC-21: After transferring ownership to User C, former Owner can leave Band A'
);

SELECT * FROM finish();
ROLLBACK;
