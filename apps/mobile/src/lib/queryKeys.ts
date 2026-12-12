// Band-partitioned TanStack Query keys (AC-03 & AC-20)
// Every band workspace query is scoped by [user, userId, band, bandId, resource]
// so switching bands isolates loaded data and revoking a band purges only that band's cache.

import type { QueryClient } from '@tanstack/react-query';

export const queryKeys = {
  userRoot: (userId: string) => ['user', userId] as const,
  profile: (userId: string) => ['user', userId, 'profile'] as const,
  privateContacts: (userId: string) => ['user', userId, 'private-contacts'] as const,
  preferences: (userId: string) => ['user', userId, 'preferences'] as const,
  privacy: (userId: string) => ['user', userId, 'privacy'] as const,
  bands: (userId: string) => ['user', userId, 'bands'] as const,
  unifiedCalendar: (userId: string) => ['user', userId, 'calendar'] as const,
  unifiedCalendarRange: (
    userId: string,
    startIso: string,
    endIso: string,
    bandId: string | null,
    includeProposed: boolean
  ) => ['user', userId, 'calendar', startIso, endIso, bandId ?? 'all', includeProposed] as const,
  personalEvents: (userId: string) => ['user', userId, 'personal-events'] as const,
  userConflicts: (userId: string) => ['user', userId, 'conflicts'] as const,
  notifications: (userId: string) => ['user', userId, 'notifications'] as const,
  notificationPreferences: (userId: string, bandId: string | null) =>
    ['user', userId, 'notification-preferences', bandId ?? 'global'] as const,

  bandRoot: (userId: string, bandId: string) => ['user', userId, 'band', bandId] as const,
  bandDetail: (userId: string, bandId: string) => ['user', userId, 'band', bandId, 'detail'] as const,
  bandMembers: (userId: string, bandId: string) => ['user', userId, 'band', bandId, 'members'] as const,
  bandInvitations: (userId: string, bandId: string) => ['user', userId, 'band', bandId, 'invitations'] as const,
  bandEvents: (userId: string, bandId: string) => ['user', userId, 'band', bandId, 'events'] as const,
  eventDetail: (userId: string, bandId: string, eventId: string) =>
    ['user', userId, 'band', bandId, 'events', eventId] as const,
  eventItinerary: (eventId: string) => ['event-itinerary', eventId] as const,
  bandProposals: (userId: string, bandId: string) => ['user', userId, 'band', bandId, 'proposals'] as const,
  bandPolls: (userId: string, bandId: string) => ['user', userId, 'band', bandId, 'polls'] as const,
  pollDetail: (userId: string, bandId: string, pollId: string) =>
    ['user', userId, 'band', bandId, 'polls', pollId] as const,
  pollRecommendations: (userId: string, bandId: string, pollId: string) =>
    ['user', userId, 'band', bandId, 'polls', pollId, 'recommendations'] as const,
  bandMessages: (userId: string, bandId: string) => ['user', userId, 'band', bandId, 'messages'] as const,
  bandConversations: (userId: string, bandId: string) =>
    ['user', userId, 'band', bandId, 'messages', 'conversations'] as const,
  conversationThread: (userId: string, bandId: string, conversationId: string) =>
    ['user', userId, 'band', bandId, 'messages', conversationId] as const,
  bandEquipment: (userId: string, bandId: string) =>
    ['user', userId, 'band', bandId, 'equipment'] as const,
  personalEquipment: (userId: string) => ['user', userId, 'personal-equipment'] as const,
  equipmentGroups: (userId: string) => ['user', userId, 'equipment-groups'] as const,
  bandSongs: (userId: string, bandId: string) => ['user', userId, 'band', bandId, 'songs'] as const,
  bandSharedSongs: (userId: string, bandId: string) =>
    ['user', userId, 'band', bandId, 'songs', 'shared'] as const,
  personalSongs: (userId: string) => ['user', userId, 'personal-songs'] as const,
  bandSetlists: (userId: string, bandId: string) =>
    ['user', userId, 'band', bandId, 'setlists'] as const,
  setlistDetail: (userId: string, bandId: string, setlistId: string) =>
    ['user', userId, 'band', bandId, 'setlists', setlistId] as const,
  bandFiles: (userId: string, bandId: string) =>
    ['user', userId, 'band', bandId, 'files'] as const,
  eventFiles: (eventId: string) => ['event-files', eventId] as const,
  rehearsalStudios: (region: string, city: string, area: string, q: string) =>
    ['rehearsal-studios', region, city, area, q] as const,
} as const;

/**
 * Surgically removes all cached queries belonging to a single band when
 * membership is left or revoked, while retaining other bands' caches (AC-20).
 */
export function purgeBandCache(queryClient: QueryClient, userId: string, bandId: string): void {
  queryClient.removeQueries({ queryKey: queryKeys.bandRoot(userId, bandId) });
  queryClient.invalidateQueries({ queryKey: queryKeys.bands(userId) });
  queryClient.invalidateQueries({ queryKey: queryKeys.unifiedCalendar(userId) });
}

/**
 * Clears all protected query caches on logout or account deletion (PRD §12).
 */
export function purgeAllUserCaches(queryClient: QueryClient): void {
  queryClient.clear();
}
