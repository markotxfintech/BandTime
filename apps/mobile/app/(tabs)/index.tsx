import React, { useMemo } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useBandContext, useTheme } from '@/providers/AppProviders';
import { BandSwitcherBar } from '@/components/BandSwitcherBar';
import { BentoCard } from '@/components/BentoCard';
import { Button } from '@/components/Button';
import { fetchBandEvents, fetchBandPolls, fetchUnifiedCalendar, fetchUserConflicts } from '@/api/phase2';
import { queryKeys } from '@/lib/queryKeys';
import { formatEventTypeLabel, formatShortDate, formatTimeRange } from '@/lib/scheduling';
import { en } from '@/i18n/en';
import { radii, spacing } from '@/theme/tokens';

export default function HomeScreen() {
  const { colors } = useTheme();
  const { user, bands, activeBand, activeBandId } = useBandContext();
  const router = useRouter();
  const userId = user?.id ?? null;

  const { startIso, endIso } = useMemo(() => {
    const start = new Date();
    const end = new Date(start.getTime() + 30 * 24 * 60 * 60 * 1000);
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
  const openPolls = useMemo(() => bandPolls.filter((p) => p.status === 'open'), [bandPolls]);
  const highConflicts = useMemo(
    () => conflicts.filter((c) => c.severity === 'high'),
    [conflicts]
  );
  const isAdmin = activeBand?.role === 'owner' || activeBand?.role === 'admin';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <BandSwitcherBar />

        {conflicts.length > 0 ? (
          <Pressable onPress={() => router.push('/(tabs)/calendar')}>
            <BentoCard
              borderColor={highConflicts.length > 0 ? colors.statusDanger : colors.statusWarning}
              style={{
                backgroundColor:
                  highConflicts.length > 0 ? colors.statusDangerBg : colors.statusWarningBg,
              }}
            >
              <Text
                style={{
                  color: highConflicts.length > 0 ? colors.statusDanger : colors.statusWarning,
                  fontSize: 12,
                  fontWeight: '700',
                }}
              >
                {highConflicts.length > 0
                  ? `${highConflicts.length} high-priority schedule conflict${highConflicts.length === 1 ? '' : 's'}`
                  : `${conflicts.length} schedule warning${conflicts.length === 1 ? '' : 's'}`}
              </Text>
              <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '600' }}>
                Review overlapping events across your bands in Calendar.
              </Text>
            </BentoCard>
          </Pressable>
        ) : null}

        {activeBand ? (
          <>
            <BentoCard borderColor={activeBand.band.color_hex}>
              <Text style={{ color: activeBand.band.color_hex, fontSize: 12, fontWeight: '700' }}>
                Active workspace • {activeBand.role}
              </Text>
              <Text style={[styles.h1, { color: colors.textPrimary }]}>
                {activeBand.band.name}
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 13 }}>
                {en.brand.heroSubheadline}
              </Text>
              <View style={styles.row}>
                <Button
                  label={isAdmin ? en.calendar.addEvent : en.calendar.proposeDate}
                  variant="gradient"
                  onPress={() =>
                    router.push(isAdmin ? '/event/new?mode=event' : '/event/new?mode=proposal')
                  }
                  style={{ flex: 1 }}
                />
                <Button
                  label={en.bands.members}
                  variant="secondary"
                  onPress={() => router.push('/band/members')}
                  style={{ flex: 1 }}
                />
              </View>
            </BentoCard>

            {/* Next band event */}
            <BentoCard>
              <View style={styles.cardHeader}>
                <Text style={{ color: colors.brandSecondary, fontSize: 12, fontWeight: '700' }}>
                  Next band event
                </Text>
                <Pressable onPress={() => router.push('/(tabs)/calendar')}>
                  <Text style={{ color: colors.brandSecondary, fontSize: 12, fontWeight: '600' }}>
                    Open calendar
                  </Text>
                </Pressable>
              </View>
              {eventsLoading ? (
                <ActivityIndicator color={colors.brandSecondary} />
              ) : nextEvent ? (
                <Pressable
                  onPress={() => router.push(`/event/${nextEvent.id}`)}
                  style={styles.itemBlock}
                >
                  <Text style={[styles.h2, { color: colors.textPrimary }]}>{nextEvent.title}</Text>
                  <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
                    {formatShortDate(nextEvent.start_at)} •{' '}
                    {formatTimeRange(nextEvent.start_at, nextEvent.end_at)}
                  </Text>
                  {nextEvent.location_name ? (
                    <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                      {nextEvent.location_name} • {formatEventTypeLabel(nextEvent.event_type)}
                    </Text>
                  ) : null}
                  <View style={styles.pillRow}>
                    <View
                      style={[
                        styles.pill,
                        {
                          backgroundColor:
                            nextEvent.status === 'confirmed'
                              ? colors.statusSuccessBg
                              : colors.statusWarningBg,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color:
                            nextEvent.status === 'confirmed'
                              ? colors.statusSuccess
                              : colors.statusWarning,
                          fontSize: 11,
                          fontWeight: '700',
                        }}
                      >
                        {nextEvent.status === 'confirmed' ? 'Confirmed' : 'Tentative'}
                      </Text>
                    </View>
                  </View>
                </Pressable>
              ) : (
                <Text style={{ color: colors.textMuted, fontSize: 13 }}>
                  No upcoming events for {activeBand.band.name} yet.
                </Text>
              )}
            </BentoCard>

            {/* Active polls */}
            <BentoCard>
              <View style={styles.cardHeader}>
                <Text style={{ color: colors.brandPrimary, fontSize: 12, fontWeight: '700' }}>
                  Active polls ({openPolls.length})
                </Text>
                <Pressable onPress={() => router.push('/(tabs)/polls')}>
                  <Text style={{ color: colors.brandPrimary, fontSize: 12, fontWeight: '600' }}>
                    View all
                  </Text>
                </Pressable>
              </View>
              {pollsLoading ? (
                <ActivityIndicator color={colors.brandPrimary} />
              ) : openPolls.length > 0 ? (
                openPolls.slice(0, 2).map((poll) => (
                  <Pressable
                    key={poll.id}
                    onPress={() => router.push(`/poll/${poll.id}`)}
                    style={[
                      styles.pollPreview,
                      { backgroundColor: colors.bgElevated, borderColor: colors.borderSubtle },
                    ]}
                  >
                    <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '700' }}>
                      {poll.title}
                    </Text>
                    <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                      {poll.deadline_at
                        ? `Closes ${formatShortDate(poll.deadline_at)}`
                        : 'Open for votes'}
                    </Text>
                  </Pressable>
                ))
              ) : (
                <Text style={{ color: colors.textMuted, fontSize: 13 }}>
                  {en.brand.pollSubheadline} No open polls right now.
                </Text>
              )}
              {isAdmin ? (
                <Button
                  label={en.polls.createPoll}
                  variant="ghost"
                  onPress={() => router.push('/poll/new')}
                />
              ) : null}
            </BentoCard>

            {/* Cross-band personal overview */}
            <BentoCard>
              <Text style={{ color: colors.brandAccent, fontSize: 12, fontWeight: '700' }}>
                All bands overview • Next 30 days
              </Text>
              <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
                {crossBandUpcoming.length} scheduled item
                {crossBandUpcoming.length === 1 ? '' : 's'} across {bands.length} active band
                {bands.length === 1 ? '' : 's'}.
              </Text>
            </BentoCard>
          </>
        ) : (
          <BentoCard borderColor={colors.brandViolet}>
            <Text style={{ color: colors.brandSecondary, fontSize: 12, fontWeight: '700' }}>
              {bands.length} active bands
            </Text>
            <Text style={[styles.h1, { color: colors.textPrimary }]}>
              {en.brand.calendarHeadline}
            </Text>
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>
              {en.brand.heroSubheadline} Create your first band or accept an invitation link.
            </Text>
            <Button
              label={en.onboarding.createBandButton}
              variant="gradient"
              onPress={() => router.push('/(auth)/create-band')}
            />
          </BentoCard>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: 110, gap: spacing.lg },
  h1: { fontSize: 22, fontWeight: '700' },
  h2: { fontSize: 18, fontWeight: '700' },
  row: { flexDirection: 'row', gap: spacing.sm },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  itemBlock: { gap: 4 },
  pillRow: { flexDirection: 'row', gap: spacing.xs, marginTop: 4 },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radii.full },
  pollPreview: {
    padding: spacing.md,
    borderRadius: radii.lg,
    borderWidth: 1,
    gap: 2,
  },
});
