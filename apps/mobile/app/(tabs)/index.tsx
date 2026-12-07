import React, { useMemo } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';
import { Check, Plus, X } from 'lucide-react-native';
import { useBandContext, useTheme } from '@/providers/AppProviders';
import { BandSwitcherBar } from '@/components/BandSwitcherBar';
import {
  fetchBandEvents,
  fetchBandPolls,
  fetchEventDetail,
  fetchUnifiedCalendar,
  fetchUserConflicts,
  setEventRsvp,
} from '@/api/phase2';
import { fetchBandConversations } from '@/api/phase3';
import { fetchBandSetlists } from '@/api/phase4';
import { queryKeys } from '@/lib/queryKeys';
import { formatShortDate, formatTimeRange } from '@/lib/scheduling';
import { en } from '@/i18n/en';
import { gradients, primitives, radii, spacing } from '@/theme/tokens';
import type { RsvpStatus } from '@/types/database';

export default function HomeScreen() {
  const { colors } = useTheme();
  const { user, bands, activeBand, activeBandId, selectBand } = useBandContext();
  const router = useRouter();
  const queryClient = useQueryClient();
  const userId = user?.id ?? null;

  const { startIso, endIso } = useMemo(() => {
    const start = new Date();
    const end = new Date(start.getTime() + 45 * 24 * 60 * 60 * 1000);
    return { startIso: start.toISOString(), endIso: end.toISOString() };
  }, []);

  const { data: bandEvents = [], isLoading: eventsLoading } = useQuery({
    queryKey:
      userId && activeBandId ? queryKeys.bandEvents(userId, activeBandId) : ['anon', 'events'],
    queryFn: () => fetchBandEvents(activeBandId!),
    enabled: Boolean(userId && activeBandId),
  });

  const { data: bandPolls = [], isLoading: pollsLoading } = useQuery({
    queryKey:
      userId && activeBandId ? queryKeys.bandPolls(userId, activeBandId) : ['anon', 'polls'],
    queryFn: () => fetchBandPolls(activeBandId!),
    enabled: Boolean(userId && activeBandId),
  });

  const { data: conversations = [] } = useQuery({
    queryKey:
      userId && activeBandId
        ? queryKeys.bandConversations(userId, activeBandId)
        : ['anon', 'convs'],
    queryFn: () => fetchBandConversations(activeBandId!),
    enabled: Boolean(userId && activeBandId),
  });

  const { data: setlists = [] } = useQuery({
    queryKey:
      userId && activeBandId ? queryKeys.bandSetlists(userId, activeBandId) : ['anon', 'setlists'],
    queryFn: () => fetchBandSetlists(activeBandId!),
    enabled: Boolean(userId && activeBandId),
  });

  const { data: conflicts = [] } = useQuery({
    queryKey: userId ? queryKeys.userConflicts(userId) : ['anon', 'conflicts'],
    queryFn: () => fetchUserConflicts(userId!),
    enabled: Boolean(userId),
  });

  const { data: crossBandUpcoming = [] } = useQuery({
    queryKey: userId
      ? queryKeys.unifiedCalendarRange(userId, startIso, endIso, null, true)
      : ['anon', 'calendar'],
    queryFn: () =>
      fetchUnifiedCalendar({ startAt: startIso, endAt: endIso, bandId: null, includeProposed: true }),
    enabled: Boolean(userId),
  });

  const upcomingEvents = useMemo(
    () => bandEvents.filter((e) => new Date(e.end_at).getTime() > Date.now()),
    [bandEvents]
  );
  const nextEvent = upcomingEvents[0] ?? null;

  const { data: nextEventDetail } = useQuery({
    queryKey: ['event-detail', nextEvent?.id],
    queryFn: () => fetchEventDetail(nextEvent!.id),
    enabled: Boolean(nextEvent?.id && userId),
  });

  const quickRsvpMutation = useMutation({
    mutationFn: ({ eventId, status }: { eventId: string; status: RsvpStatus }) =>
      setEventRsvp(eventId, status, null),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['event-detail'] });
      if (userId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.userRoot(userId) });
      }
    },
    onError: (err: Error) => Alert.alert('Could not update RSVP', err.message),
  });

  const openPolls = useMemo(() => bandPolls.filter((p) => p.status === 'open'), [bandPolls]);
  const leadPoll = openPolls[0] ?? null;
  const announcementConv = useMemo(
    () => conversations.find((c) => c.conversation_type === 'announcements') ?? null,
    [conversations]
  );
  const currentSetlist = setlists[0] ?? null;

  const myNextRsvp =
    nextEventDetail?.participants.find((p) => p.user_id === userId)?.rsvp_status ?? 'no_response';
  const goingCount =
    nextEventDetail?.participants.filter((p) => p.rsvp_status === 'going').length ?? 0;
  const totalParticipants = nextEventDetail?.participants.length ?? 0;

  const highConflicts = useMemo(
    () => conflicts.filter((c) => c.severity === 'high'),
    [conflicts]
  );
  const isAdmin = activeBand?.role === 'owner' || activeBand?.role === 'admin';

  const bandColorMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const b of bands) map[b.band_id] = b.band.color_hex;
    return map;
  }, [bands]);

  // =========================================================================
  // 02.2 Personal Dashboard (All Bands) when activeBand is null
  // =========================================================================
  if (!activeBand) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
        <ScrollView contentContainerStyle={styles.content}>
          {/* Header matching Figma 02.2 */}
          <View style={styles.allHeaderRow}>
            <Text style={[styles.allTitle, { color: colors.textPrimary }]}>All your bands</Text>
            <Pressable
              onPress={() => {
                if (bands[0]) void selectBand(bands[0].band_id);
              }}
              style={[
                styles.bandCountPill,
                { backgroundColor: primitives.violet900, borderColor: primitives.violet500 },
              ]}
            >
              <Text style={{ color: primitives.violet300, fontSize: 12, fontWeight: '700' }}>
                {bands.length} band{bands.length === 1 ? '' : 's'}
              </Text>
            </Pressable>
          </View>
          <Text style={{ color: colors.textMuted, fontSize: 13, marginTop: -8 }}>
            Plan less. Play more. — unified schedule, votes and alerts.
          </Text>

          {/* Conflict Alert Card (Figma 02.2 red-bordered card) */}
          {conflicts.length > 0 ? (
            <Pressable
              onPress={() => router.push('/(tabs)/calendar')}
              style={[
                styles.conflictCard,
                {
                  backgroundColor: 'rgba(69, 26, 40, 0.72)',
                  borderColor: primitives.coral500,
                },
              ]}
            >
              <View style={styles.pillRow}>
                <View style={[styles.solidPill, { backgroundColor: primitives.coral500 }]}>
                  <Text style={{ color: primitives.white, fontSize: 11, fontWeight: '700' }}>
                    {highConflicts.length > 0 ? 'High conflict' : 'Schedule warning'}
                  </Text>
                </View>
                <View style={[styles.solidPill, { backgroundColor: colors.bgElevated }]}>
                  <Text style={{ color: colors.textSecondary, fontSize: 11, fontWeight: '600' }}>
                    Private to you
                  </Text>
                </View>
              </View>
              <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: '700' }}>
                {conflicts.length} overlapping schedule item{conflicts.length === 1 ? '' : 's'}
              </Text>
              <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 19 }}>
                Cross-band or personal overlap detected. Other band admins see nothing.
              </Text>
            </Pressable>
          ) : null}

          {/* Quick Band Switcher Chips */}
          {bands.length > 0 ? (
            <View style={styles.bandChipWrap}>
              {bands.map((b) => (
                <Pressable
                  key={b.band_id}
                  onPress={() => void selectBand(b.band_id)}
                  style={[
                    styles.bandJumpChip,
                    { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
                  ]}
                >
                  <View style={[styles.bandDot, { backgroundColor: b.band.color_hex }]} />
                  <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '700' }}>
                    {b.band.name}
                  </Text>
                </Pressable>
              ))}
              <Pressable
                onPress={() => router.push('/(auth)/create-band')}
                style={[
                  styles.bandJumpChip,
                  { backgroundColor: primitives.cyan900, borderColor: primitives.cyan500 },
                ]}
              >
                <Plus size={14} color={primitives.cyan300} />
                <Text style={{ color: primitives.cyan300, fontSize: 13, fontWeight: '700' }}>
                  New band
                </Text>
              </Pressable>
            </View>
          ) : (
            <View
              style={[
                styles.emptyCard,
                { backgroundColor: colors.bgSurface, borderColor: primitives.violet500 },
              ]}
            >
              <Text style={{ color: colors.textPrimary, fontSize: 18, fontWeight: '700' }}>
                {en.brand.calendarHeadline}
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 13 }}>
                Create your first band workspace or open an invite link to join your bandmates.
              </Text>
              <Pressable onPress={() => router.push('/(auth)/create-band')}>
                <LinearGradient
                  colors={[...gradients.stageNeon]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.gradientCta}
                >
                  <Text style={styles.gradientCtaText}>{en.onboarding.createBandButton}</Text>
                </LinearGradient>
              </Pressable>
            </View>
          )}

          {/* Upcoming across bands (Figma 02.2 left color-bar cards) */}
          <Text style={{ color: colors.brandSecondary, fontSize: 13, fontWeight: '700' }}>
            Upcoming across bands
          </Text>

          {crossBandUpcoming.length === 0 ? (
            <View
              style={[
                styles.emptyCard,
                { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
              ]}
            >
              <Text style={{ color: colors.textMuted, fontSize: 13 }}>
                No upcoming rehearsals, gigs, or busy blocks in the next 45 days.
              </Text>
            </View>
          ) : (
            crossBandUpcoming.slice(0, 8).map((item) => {
              const barColor =
                item.item_type === 'personal_event'
                  ? colors.textMuted
                  : item.band_id
                  ? bandColorMap[item.band_id] ?? colors.brandSecondary
                  : colors.brandPrimary;
              const subtitle =
                item.item_type === 'personal_event'
                  ? `Personal • ${formatShortDate(item.start_at)} • ${formatTimeRange(item.start_at, item.end_at)}`
                  : `${item.band_name ?? 'Band'} • ${formatShortDate(item.start_at)} • ${formatTimeRange(item.start_at, item.end_at)}`;

              return (
                <Pressable
                  key={`${item.item_type}-${item.item_id}`}
                  onPress={() => {
                    if (item.item_type === 'event') {
                      router.push(`/event/${item.item_id}`);
                    } else if (item.item_type === 'poll_option' && item.poll_id) {
                      router.push(`/poll/${item.poll_id}`);
                    } else {
                      router.push('/(tabs)/calendar');
                    }
                  }}
                  style={[
                    styles.upcomingCard,
                    { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
                  ]}
                >
                  <View style={[styles.leftAccentBar, { backgroundColor: barColor }]} />
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text
                      style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '700' }}
                      numberOfLines={1}
                    >
                      {item.title}
                    </Text>
                    <Text style={{ color: colors.textMuted, fontSize: 12 }} numberOfLines={1}>
                      {subtitle}
                    </Text>
                  </View>
                </Pressable>
              );
            })
          )}
        </ScrollView>
      </SafeAreaView>
    );
  }

  // =========================================================================
  // 02.1 Active Band Dashboard (exact Figma match)
  // =========================================================================
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <BandSwitcherBar />

        {/* Subtle conflict pill banner if cross-band overlap exists */}
        {conflicts.length > 0 ? (
          <Pressable
            onPress={() => router.push('/(tabs)/calendar')}
            style={[
              styles.inlineConflictBar,
              {
                backgroundColor: 'rgba(69, 26, 40, 0.72)',
                borderColor: primitives.coral500,
              },
            ]}
          >
            <Text style={{ color: primitives.coral400, fontSize: 12, fontWeight: '700' }}>
              {highConflicts.length > 0 ? 'High conflict:' : 'Conflict warning:'} {conflicts.length}{' '}
              overlapping item{conflicts.length === 1 ? '' : 's'} (private to you) →
            </Text>
          </Pressable>
        ) : null}

        {/* 1. VIVID YELLOW HERO CARD — Next Event (Figma 02.1) */}
        {eventsLoading ? (
          <View style={[styles.yellowHeroCard, { justifyContent: 'center', alignItems: 'center' }]}>
            <ActivityIndicator color={primitives.neutral950} />
          </View>
        ) : nextEvent ? (
          <Pressable
            onPress={() => router.push(`/event/${nextEvent.id}`)}
            style={styles.yellowHeroCard}
          >
            <Text style={styles.yellowEyebrow}>
              Next event • {nextEvent.status === 'confirmed' ? 'Confirmed' : 'Tentative'}
            </Text>
            <Text style={styles.yellowTitle} numberOfLines={2}>
              {nextEvent.title}
            </Text>
            <Text style={styles.yellowMeta} numberOfLines={1}>
              {formatShortDate(nextEvent.start_at)} •{' '}
              {formatTimeRange(nextEvent.start_at, nextEvent.end_at)}
              {nextEvent.location_name ? ` • ${nextEvent.location_name}` : ''}
            </Text>

            <View style={styles.yellowFooterRow}>
              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  quickRsvpMutation.mutate({ eventId: nextEvent.id, status: 'going' });
                }}
                style={[
                  styles.yellowGoingPill,
                  myNextRsvp === 'going'
                    ? { backgroundColor: primitives.neutral950 }
                    : { backgroundColor: 'rgba(22, 20, 33, 0.14)' },
                ]}
              >
                <Text
                  style={{
                    color:
                      myNextRsvp === 'going' ? primitives.emerald400 : primitives.neutral950,
                    fontSize: 12,
                    fontWeight: '700',
                  }}
                >
                  Going
                </Text>
                {myNextRsvp === 'going' ? (
                  <Check size={12} color={primitives.emerald400} strokeWidth={3} />
                ) : null}
              </Pressable>

              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  quickRsvpMutation.mutate({ eventId: nextEvent.id, status: 'maybe' });
                }}
                style={[
                  styles.yellowMaybePill,
                  myNextRsvp === 'maybe'
                    ? { backgroundColor: primitives.neutral950 }
                    : { backgroundColor: 'rgba(22, 20, 33, 0.14)' },
                ]}
              >
                <Text
                  style={{
                    color:
                      myNextRsvp === 'maybe' ? primitives.yellow300 : primitives.neutral950,
                    fontSize: 12,
                    fontWeight: '700',
                  }}
                >
                  Maybe
                </Text>
              </Pressable>

              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  quickRsvpMutation.mutate({ eventId: nextEvent.id, status: 'not_going' });
                }}
                style={[
                  styles.yellowGoingPill,
                  myNextRsvp === 'not_going'
                    ? { backgroundColor: primitives.coral500 }
                    : { backgroundColor: 'rgba(22, 20, 33, 0.14)' },
                ]}
              >
                <Text
                  style={{
                    color:
                      myNextRsvp === 'not_going' ? primitives.white : primitives.neutral950,
                    fontSize: 12,
                    fontWeight: '700',
                  }}
                >
                  Not going
                </Text>
                {myNextRsvp === 'not_going' ? (
                  <X size={12} color={primitives.white} strokeWidth={3} />
                ) : null}
              </Pressable>

              {totalParticipants > 0 ? (
                <Text style={styles.yellowCount}>
                  {goingCount}/{totalParticipants} going
                </Text>
              ) : null}
            </View>
          </Pressable>
        ) : (
          <View style={styles.yellowHeroCard}>
            <Text style={styles.yellowEyebrow}>Next event • {activeBand.band.name}</Text>
            <Text style={styles.yellowTitle}>No upcoming event yet</Text>
            <Text style={styles.yellowMeta}>
              Schedule a rehearsal or gig to lock in your band calendar.
            </Text>
            <View style={styles.yellowFooterRow}>
              <Pressable
                onPress={() =>
                  router.push(isAdmin ? '/event/new?mode=event' : '/event/new?mode=proposal')
                }
                style={[styles.yellowGoingPill, { backgroundColor: primitives.neutral950 }]}
              >
                <Text style={{ color: primitives.yellow300, fontSize: 12, fontWeight: '700' }}>
                  {isAdmin ? '+ Schedule event' : '+ Propose date'}
                </Text>
              </Pressable>
            </View>
          </View>
        )}

        {/* 2. CYAN-BORDERED OPEN POLL CARD (Figma 02.1) */}
        <View
          style={[
            styles.openPollCard,
            {
              backgroundColor: colors.bgSurface,
              borderColor: 'rgba(70, 187, 202, 0.65)',
            },
          ]}
        >
          <View style={styles.pillRow}>
            <View style={[styles.tagPill, { backgroundColor: primitives.cyan900 }]}>
              <Text style={{ color: primitives.cyan300, fontSize: 11, fontWeight: '700' }}>
                {openPolls.length > 0 ? `Open poll${openPolls.length > 1 ? `s (${openPolls.length})` : ''}` : 'Polls'}
              </Text>
            </View>
            {leadPoll ? (
              <View style={[styles.tagPill, { backgroundColor: primitives.yellow900 }]}>
                <Text style={{ color: primitives.yellow300, fontSize: 11, fontWeight: '700' }}>
                  {leadPoll.status === 'open' ? 'Preliminary' : leadPoll.status}
                </Text>
              </View>
            ) : null}
          </View>

          {pollsLoading ? (
            <ActivityIndicator color={colors.brandSecondary} />
          ) : leadPoll ? (
            <>
              <Text style={[styles.pollTitle, { color: colors.textPrimary }]}>
                {leadPoll.title}
              </Text>
              <Text style={{ color: primitives.emerald500, fontSize: 12, fontWeight: '600' }}>
                {en.brand.pollSubheadline}
                {leadPoll.deadline_at ? ` • Closes ${formatShortDate(leadPoll.deadline_at)}` : ' • Open for votes'}
              </Text>
              <Pressable
                onPress={() => router.push(`/poll/${leadPoll.id}`)}
                style={{ marginTop: 4 }}
              >
                <LinearGradient
                  colors={[...gradients.stageNeon]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.gradientCta}
                >
                  <Text style={styles.gradientCtaText}>Vote on slots</Text>
                </LinearGradient>
              </Pressable>
            </>
          ) : (
            <>
              <Text style={[styles.pollTitle, { color: colors.textPrimary }]}>
                No open polls right now
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                {en.brand.pollSubheadline} Start a quick date poll for your next session.
              </Text>
              <Pressable
                onPress={() => router.push(isAdmin ? '/poll/new' : '/(tabs)/polls')}
                style={{ marginTop: 4 }}
              >
                <LinearGradient
                  colors={[...gradients.stageNeon]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.gradientCta}
                >
                  <Text style={styles.gradientCtaText}>
                    {isAdmin ? 'Create a poll' : 'View polls'}
                  </Text>
                </LinearGradient>
              </Pressable>
            </>
          )}
        </View>

        {/* 3. TWO-COLUMN BENTO ROW: Announcement + Current Setlist (Figma 02.1) */}
        <View style={styles.bentoRow}>
          <Pressable
            onPress={() =>
              announcementConv
                ? router.push(`/messages/${announcementConv.conversation_id}`)
                : router.push('/(tabs)/messages')
            }
            style={[
              styles.halfCard,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
            ]}
          >
            <Text style={{ color: colors.brandPrimary, fontSize: 12, fontWeight: '700' }}>
              Announcement
            </Text>
            <Text
              style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '700' }}
              numberOfLines={2}
            >
              {announcementConv?.last_message_body || 'Band board'}
            </Text>
            <Text style={{ color: colors.textMuted, fontSize: 12 }} numberOfLines={2}>
              {announcementConv && announcementConv.unread_count > 0
                ? `${announcementConv.unread_count} unread update${announcementConv.unread_count === 1 ? '' : 's'}`
                : 'Tap to open announcements'}
            </Text>
          </Pressable>

          <Pressable
            onPress={() =>
              currentSetlist
                ? router.push(`/setlists/${currentSetlist.id}`)
                : router.push(isAdmin ? '/setlists?create=1' : '/setlists')
            }
            style={[
              styles.halfCard,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
            ]}
          >
            <Text style={{ color: primitives.violet400, fontSize: 12, fontWeight: '700' }}>
              Current setlist
            </Text>
            <Text
              style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '700' }}
              numberOfLines={2}
            >
              {currentSetlist
                ? currentSetlist.name
                : isAdmin
                ? 'Create setlist'
                : 'Setlists & songs'}
            </Text>
            <Text style={{ color: colors.textMuted, fontSize: 12 }} numberOfLines={1}>
              {currentSetlist
                ? `${currentSetlist.setlist_type === 'concert' ? 'Concert' : 'Rehearsal'} • Tap to open`
                : isAdmin
                ? 'Build songs & live stage'
                : 'No setlist yet • Suggest song'}
            </Text>
          </Pressable>
        </View>

        {/* Quick actions footer row */}
        <View style={styles.quickActionRow}>
          <Pressable
            onPress={() =>
              router.push(isAdmin ? '/event/new?mode=event' : '/event/new?mode=proposal')
            }
            style={[
              styles.quickPill,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
            ]}
          >
            <Text style={{ color: colors.brandSecondary, fontSize: 12, fontWeight: '700' }}>
              + {isAdmin ? en.calendar.addEvent : en.calendar.proposeDate}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => router.push('/band/members')}
            style={[
              styles.quickPill,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
            ]}
          >
            <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
              {en.bands.members}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => router.push('/equipment')}
            style={[
              styles.quickPill,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
            ]}
          >
            <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
              Equipment
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: 112, gap: spacing.md },

  // 02.1 Yellow Hero Card
  yellowHeroCard: {
    backgroundColor: primitives.yellow500,
    borderRadius: 22,
    padding: 18,
    gap: 8,
    minHeight: 148,
    shadowColor: primitives.yellow500,
    shadowOpacity: 0.22,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  yellowEyebrow: {
    color: 'rgba(22, 20, 33, 0.72)',
    fontSize: 12,
    fontWeight: '700',
  },
  yellowTitle: {
    color: primitives.neutral950,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  yellowMeta: {
    color: 'rgba(22, 20, 33, 0.78)',
    fontSize: 13,
    fontWeight: '600',
  },
  yellowFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 6,
  },
  yellowGoingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radii.full,
  },
  yellowMaybePill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radii.full,
  },
  yellowCount: {
    color: 'rgba(22, 20, 33, 0.78)',
    fontSize: 12,
    fontWeight: '700',
    marginLeft: 4,
  },

  // 02.1 Open Poll Card
  openPollCard: {
    borderRadius: 22,
    borderWidth: 1.25,
    padding: 18,
    gap: 8,
  },
  pillRow: { flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
  tagPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  pollTitle: { fontSize: 18, fontWeight: '700', letterSpacing: -0.2 },
  gradientCta: {
    minHeight: 46,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: primitives.magenta500,
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  gradientCtaText: {
    color: primitives.white,
    fontSize: 14,
    fontWeight: '700',
  },

  // 02.1 2-Column Bento
  bentoRow: { flexDirection: 'row', gap: 12 },
  halfCard: {
    flex: 1,
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 6,
    minHeight: 112,
  },

  // Quick actions
  quickActionRow: { flexDirection: 'row', gap: 8 },
  quickPill: {
    flex: 1,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingVertical: 10,
    alignItems: 'center',
  },

  inlineConflictBar: {
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },

  // 02.2 All Bands
  allHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  allTitle: { fontSize: 24, fontWeight: '800', letterSpacing: -0.4 },
  bandCountPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  conflictCard: {
    borderRadius: 20,
    borderWidth: 1.25,
    padding: 16,
    gap: 8,
  },
  solidPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  bandChipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  bandJumpChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  bandDot: { width: 9, height: 9, borderRadius: 999 },
  upcomingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 18,
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  leftAccentBar: { width: 4, height: 34, borderRadius: 999 },
  emptyCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    gap: 10,
  },
});
