// Phase 3 Notification Privacy & Deep-Link Membership Guard Helpers (Unit-Tested)
import type { AppNotification, BandMembershipSummary } from '@/types/database';

const FORBIDDEN_PUSH_KEYS = [
  'email',
  'phone',
  'address',
  'serial_number',
  'purchase_price',
  'estimated_value',
  'other_band_name',
] as const;

export interface SanitizedPushData {
  notificationId: string;
  category: string;
  deepLink: string | null;
}

/**
 * Strips any private contact, equipment financial, or cross-band fields from push payloads.
 */
export function buildSafePushPayload(input: {
  notificationId: string;
  category: string;
  title: string;
  body: string;
  deepLink: string | null;
  extra?: Record<string, unknown>;
}): { title: string; body: string; data: SanitizedPushData } {
  const safeData: Record<string, unknown> = {
    ...(input.extra ?? {}),
    notificationId: input.notificationId,
    category: input.category,
    deepLink: input.deepLink,
  };
  for (const forbidden of FORBIDDEN_PUSH_KEYS) {
    delete safeData[forbidden];
  }
  return {
    title: input.title.trim().slice(0, 120),
    body: input.body.trim().slice(0, 240),
    data: {
      notificationId: String(safeData.notificationId),
      category: String(safeData.category),
      deepLink: typeof safeData.deepLink === 'string' ? safeData.deepLink : null,
    },
  };
}

/**
 * Re-verifies active band membership before allowing a notification deep-link to navigate (PRD §10).
 */
export function resolveAuthorizedNotificationRoute(
  notification: Pick<AppNotification, 'band_id' | 'deep_link'>,
  activeBands: BandMembershipSummary[]
): { allowed: boolean; route: string | null } {
  if (!notification.deep_link) {
    return { allowed: false, route: null };
  }
  if (notification.band_id) {
    const stillMember = activeBands.some(
      (b) => b.band_id === notification.band_id && b.status === 'active'
    );
    if (!stillMember) {
      return { allowed: false, route: null };
    }
  }
  return { allowed: true, route: notification.deep_link };
}
