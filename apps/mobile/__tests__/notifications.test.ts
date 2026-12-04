import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import {
  buildSafePushPayload,
  resolveAuthorizedNotificationRoute,
} from '@/lib/notifications';
import { purgeBandCache, queryKeys } from '@/lib/queryKeys';
import type { BandMembershipSummary } from '@/types/database';

const activeBandA: BandMembershipSummary = {
  member_id: 'm1',
  band_id: 'band-a',
  role: 'owner',
  status: 'active',
  musical_roles: ['Bass'],
  band: {
    id: 'band-a',
    name: 'The Velvet Groove',
    color_hex: '#E9609B',
    default_time_zone: 'Europe/Belgrade',
    logo_path: null,
    genres: ['Funk'],
    description: null,
    home_city: 'Belgrade',
    home_country: 'Serbia',
    default_rehearsal_location: 'Studio 5B',
    created_by: 'u1',
    deleted_at: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
};

describe('Phase 3 Notification Privacy, Deep-Link Guards & Message Cache Purge', () => {
  it('never leaks private contact or cross-band details in push payload data', () => {
    const payload = buildSafePushPayload({
      notificationId: 'n-1',
      category: 'conflict',
      title: 'Schedule conflict detected',
      body: 'You have overlapping items on your personal calendar.',
      deepLink: '/(tabs)/calendar',
      extra: {
        email: 'secret@example.com',
        phone: '+381641112222',
        address: 'Secret Home Street 42',
        other_band_name: 'The Velvet Groove',
        serial_number: 'SN-9999',
      },
    });

    expect(payload.data).toEqual({
      notificationId: 'n-1',
      category: 'conflict',
      deepLink: '/(tabs)/calendar',
    });
    expect(JSON.stringify(payload)).not.toContain('Secret Home Street');
    expect(JSON.stringify(payload)).not.toContain('+381641112222');
    expect(JSON.stringify(payload)).not.toContain('SN-9999');
  });

  it('blocks deep-link routing when the user no longer holds active membership in that band', () => {
    const revokedRes = resolveAuthorizedNotificationRoute(
      { band_id: 'band-b', deep_link: '/messages/conv-band-b' },
      [activeBandA]
    );
    expect(revokedRes.allowed).toBe(false);
    expect(revokedRes.route).toBeNull();

    const allowedRes = resolveAuthorizedNotificationRoute(
      { band_id: 'band-a', deep_link: '/messages/conv-band-a' },
      [activeBandA]
    );
    expect(allowedRes.allowed).toBe(true);
    expect(allowedRes.route).toBe('/messages/conv-band-a');
  });

  it('purges Phase 3 band conversations & message threads on band revocation without affecting other bands', () => {
    const qc = new QueryClient();
    const uid = 'user-a';
    qc.setQueryData(queryKeys.bandConversations(uid, 'band-a'), [{ conversation_id: 'ca' }]);
    qc.setQueryData(queryKeys.conversationThread(uid, 'band-a', 'ca'), [{ id: 'ma' }]);
    qc.setQueryData(queryKeys.bandConversations(uid, 'band-b'), [{ conversation_id: 'cb' }]);
    qc.setQueryData(queryKeys.conversationThread(uid, 'band-b', 'cb'), [{ id: 'mb' }]);

    purgeBandCache(qc, uid, 'band-b');

    expect(qc.getQueryData(queryKeys.bandConversations(uid, 'band-b'))).toBeUndefined();
    expect(qc.getQueryData(queryKeys.conversationThread(uid, 'band-b', 'cb'))).toBeUndefined();
    expect(qc.getQueryData(queryKeys.bandConversations(uid, 'band-a'))).toEqual([
      { conversation_id: 'ca' },
    ]);
    expect(qc.getQueryData(queryKeys.conversationThread(uid, 'band-a', 'ca'))).toEqual([
      { id: 'ma' },
    ]);
  });
});
