import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { purgeAllUserCaches, purgeBandCache, queryKeys } from '@/lib/queryKeys';

const USER_A = '11111111-1111-4111-8111-111111111111';
const BAND_A = 'aaaa1111-1111-4111-8111-aaaaaaaaaaaa';
const BAND_B = 'bbbb2222-2222-4222-8222-bbbbbbbbbbbb';

describe('Multi-band client cache isolation & revocation purge (AC-03, AC-20)', () => {
  it('partitions Band A and Band B caches under disjoint query keys (AC-03)', () => {
    const qc = new QueryClient();
    qc.setQueryData(queryKeys.bandMembers(USER_A, BAND_A), [{ name: 'Alex Owner' }]);
    qc.setQueryData(queryKeys.bandMembers(USER_A, BAND_B), [{ name: 'Bojana Admin' }]);

    expect(qc.getQueryData(queryKeys.bandMembers(USER_A, BAND_A))).toEqual([
      { name: 'Alex Owner' },
    ]);
    expect(qc.getQueryData(queryKeys.bandMembers(USER_A, BAND_B))).toEqual([
      { name: 'Bojana Admin' },
    ]);
  });

  it('purges only revoked Band B queries while retaining Band A cache (AC-20)', () => {
    const qc = new QueryClient();
    qc.setQueryData(queryKeys.bandMembers(USER_A, BAND_A), [{ id: 'a-member' }]);
    qc.setQueryData(queryKeys.bandEvents(USER_A, BAND_A), [{ id: 'a-event' }]);
    qc.setQueryData(queryKeys.bandMembers(USER_A, BAND_B), [{ id: 'b-member' }]);
    qc.setQueryData(queryKeys.bandEvents(USER_A, BAND_B), [{ id: 'b-event' }]);
    qc.setQueryData(queryKeys.bandMessages(USER_A, BAND_B), [{ id: 'b-msg' }]);

    purgeBandCache(qc, USER_A, BAND_B);

    // Band B completely wiped
    expect(qc.getQueryData(queryKeys.bandMembers(USER_A, BAND_B))).toBeUndefined();
    expect(qc.getQueryData(queryKeys.bandEvents(USER_A, BAND_B))).toBeUndefined();
    expect(qc.getQueryData(queryKeys.bandMessages(USER_A, BAND_B))).toBeUndefined();

    // Band A untouched
    expect(qc.getQueryData(queryKeys.bandMembers(USER_A, BAND_A))).toEqual([{ id: 'a-member' }]);
    expect(qc.getQueryData(queryKeys.bandEvents(USER_A, BAND_A))).toEqual([{ id: 'a-event' }]);
  });

  it('wipes all protected caches on logout (PRD §12)', () => {
    const qc = new QueryClient();
    qc.setQueryData(queryKeys.profile(USER_A), { first_name: 'Alex' });
    qc.setQueryData(queryKeys.privateContacts(USER_A), { address: 'Secret Street 42' });
    qc.setQueryData(queryKeys.bandMembers(USER_A, BAND_A), [{ id: 'a-member' }]);

    purgeAllUserCaches(qc);

    expect(qc.getQueryData(queryKeys.profile(USER_A))).toBeUndefined();
    expect(qc.getQueryData(queryKeys.privateContacts(USER_A))).toBeUndefined();
    expect(qc.getQueryData(queryKeys.bandMembers(USER_A, BAND_A))).toBeUndefined();
  });
});
