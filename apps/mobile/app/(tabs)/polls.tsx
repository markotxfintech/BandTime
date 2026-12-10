import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';
import { useBandContext, useTheme } from '@/providers/AppProviders';
import { Button } from '@/components/Button';
import {
  approveProposalAsPoll,
  fetchBandPolls,
  fetchBandProposals,
  reviewEventProposal,
} from '@/api/phase2';
import { queryKeys } from '@/lib/queryKeys';
import { formatEventTypeLabel, formatShortDate, formatTimeRange } from '@/lib/scheduling';
import { en } from '@/i18n/en';
import { primitives, radii, spacing } from '@/theme/tokens';
import type { EventProposal, PollType } from '@/types/database';

type FilterTab = 'open' | 'closed';

function pollTypeLabel(type: PollType): string {
  if (type === 'date_time' || type === 'event_option') return 'Date & time';
  if (type === 'song_selection') return 'Song selection';
  if (type === 'location') return 'Location';
  return 'General';
}

export default function PollsScreen() {
  const { colors } = useTheme();
  const { user, activeBand, activeBandId } = useBandContext();
  const router = useRouter();
  const queryClient = useQueryClient();
  const userId = user?.id ?? null;

  const [tab, setTab] = useState<FilterTab>('open');
  const [refreshing, setRefreshing] = useState(false);
  const isAdmin = activeBand?.role === 'owner' || activeBand?.role === 'admin';

  const handleRefresh = async () => {
    if (!userId) return;
    setRefreshing(true);
    try {
      await Promise.all([
        refetch(),
        activeBandId
          ? queryClient.refetchQueries({ queryKey: queryKeys.bandProposals(userId, activeBandId) })
          : Promise.resolve(),
        queryClient.refetchQueries({ queryKey: queryKeys.notifications(userId) }),
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  const {
    data: polls = [],
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey:
      userId && activeBandId ? queryKeys.bandPolls(userId, activeBandId) : ['anon', 'polls'],
    queryFn: () => fetchBandPolls(activeBandId!),
    enabled: Boolean(userId && activeBandId),
  });

  const { data: proposals = [] } = useQuery({
    queryKey:
      userId && activeBandId
        ? queryKeys.bandProposals(userId, activeBandId)
        : ['anon', 'proposals'],
    queryFn: () => fetchBandProposals(activeBandId!),
    enabled: Boolean(userId && activeBandId),
  });

  const pendingProposals = useMemo(
    () => proposals.filter((p) => p.status === 'pending'),
    [proposals]
  );
  const declinedProposals = useMemo(
    () => proposals.filter((p) => p.status === 'declined'),
    [proposals]
  );

  const approveProposalMutation = useMutation({
    mutationFn: (proposal: EventProposal) => approveProposalAsPoll(proposal, userId!),
    onSuccess: () => {
      if (userId && activeBandId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.bandProposals(userId, activeBandId) });
        queryClient.invalidateQueries({ queryKey: queryKeys.bandPolls(userId, activeBandId) });
        queryClient.invalidateQueries({ queryKey: queryKeys.unifiedCalendar(userId) });
      }
      setTab('open');
      Alert.alert('Proposal approved', 'The proposed date is now live in Open polls.');
    },
    onError: (err: Error) => Alert.alert('Could not approve proposal', err.message),
  });

  const declineProposalMutation = useMutation({
    mutationFn: (proposalId: string) => reviewEventProposal(proposalId, 'decline'),
    onSuccess: () => {
      if (userId && activeBandId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.bandProposals(userId, activeBandId) });
      }
    },
    onError: (err: Error) => Alert.alert('Could not decline proposal', err.message),
  });

  const openPolls = useMemo(
    () => polls.filter((p) => p.status === 'open' || (isAdmin && p.status === 'draft')),
    [polls, isAdmin]
  );
  const closedPolls = useMemo(
    () =>
      polls.filter(
        (p) => p.status === 'closed' || p.status === 'resolved' || p.status === 'cancelled'
      ),
    [polls]
  );
  const filteredPolls = tab === 'open' ? openPolls : closedPolls;

  const closedTotalCount = closedPolls.length + declinedProposals.length;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      {/* Header matching Figma 04.1: Polls | + New poll in upper-right at safe y-height (same as Equipment) */}
      <View style={styles.fixedHeader}>
        <View>
          <Text style={[styles.h1, { color: colors.textPrimary }]}>{en.polls.title}</Text>
          <Text style={{ color: colors.brandSecondary, fontSize: 12, fontWeight: '600', marginTop: 2 }}>
            {en.brand.pollSubheadline}
          </Text>
        </View>
        {isAdmin && activeBand ? (
          <TouchableOpacity
            activeOpacity={0.8}
            hitSlop={{ top: 10, bottom: 10, left: 12, right: 12 }}
            onPress={() => router.push('/poll/new')}
            style={[styles.newPollPill, { backgroundColor: colors.brandPrimary }]}
          >
            <Text style={{ color: primitives.white, fontSize: 13, fontWeight: '800' }}>
              + New poll
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={colors.brandSecondary}
            colors={[colors.brandSecondary]}
          />
        }
      >

        {/* 2-Segment Toggle matching Figma 04.1 (Cyan active pill!) */}
        <View
          style={[
            styles.segmentBar,
            { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
          ]}
        >
          <Pressable
            onPress={() => setTab('open')}
            style={[
              styles.segmentBtn,
              tab === 'open' && { backgroundColor: primitives.cyan400 },
            ]}
          >
            <Text
              style={{
                color: tab === 'open' ? primitives.neutral950 : colors.textMuted,
                fontSize: 13,
                fontWeight: '700',
              }}
            >
              Open ({openPolls.length})
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setTab('closed')}
            style={[
              styles.segmentBtn,
              tab === 'closed' && { backgroundColor: primitives.cyan400 },
            ]}
          >
            <Text
              style={{
                color: tab === 'closed' ? primitives.neutral950 : colors.textMuted,
                fontSize: 13,
                fontWeight: '700',
              }}
            >
              Closed & resolved ({closedTotalCount})
            </Text>
          </Pressable>
        </View>

        {!activeBand ? (
          <View
            style={[
              styles.pollCard,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
            ]}
          >
            <Text style={{ color: colors.textMuted, fontSize: 14 }}>
              Select or create a band to view scheduling polls.
            </Text>
          </View>
        ) : isLoading ? (
          <ActivityIndicator color={colors.brandSecondary} style={{ marginTop: 24 }} />
        ) : error ? (
          <View
            style={[
              styles.pollCard,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
            ]}
          >
            <Text style={{ color: colors.statusDanger, fontSize: 13 }}>
              Could not load polls for this band.
            </Text>
            <Button label={en.states.retry} variant="secondary" onPress={() => refetch()} />
          </View>
        ) : filteredPolls.length === 0 && (tab === 'open' || declinedProposals.length === 0) ? (
          <View
            style={[
              styles.pollCard,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
            ]}
          >
            <Text style={{ color: colors.textMuted, fontSize: 14 }}>
              No {tab} polls in {activeBand.band.name} right now.
            </Text>
          </View>
        ) : (
          filteredPolls.map((poll, idx) => {
            const isDatePoll = poll.poll_type === 'date_time' || poll.poll_type === 'event_option';
            const highlightCyan = poll.status === 'open' && (idx === 0 || isDatePoll);
            return (
              <Pressable
                key={poll.id}
                onPress={() => router.push(`/poll/${poll.id}`)}
                style={[
                  styles.pollCard,
                  {
                    backgroundColor: colors.bgSurface,
                    borderColor: highlightCyan
                      ? 'rgba(70, 187, 202, 0.7)'
                      : colors.borderSubtle,
                    borderWidth: highlightCyan ? 1.25 : 1,
                  },
                ]}
              >
                <View style={styles.pillRow}>
                  <View
                    style={[
                      styles.tagPill,
                      {
                        backgroundColor: isDatePoll
                          ? primitives.cyan900
                          : primitives.violet900,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: isDatePoll ? primitives.cyan300 : primitives.violet300,
                        fontSize: 11,
                        fontWeight: '700',
                      }}
                    >
                      {pollTypeLabel(poll.poll_type)}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.tagPill,
                      {
                        backgroundColor:
                          poll.status === 'open'
                            ? primitives.yellow900
                            : poll.status === 'resolved'
                            ? primitives.emerald900
                            : poll.status === 'closed' || poll.status === 'cancelled'
                            ? primitives.coral900
                            : colors.bgElevated,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color:
                          poll.status === 'open'
                            ? primitives.yellow300
                            : poll.status === 'resolved'
                            ? primitives.emerald400
                            : poll.status === 'closed' || poll.status === 'cancelled'
                            ? primitives.coral400
                            : colors.textSecondary,
                        fontSize: 11,
                        fontWeight: '700',
                      }}
                    >
                      {poll.status === 'open'
                        ? poll.voting_mode === 'multi_choice'
                          ? 'Multi-choice'
                          : 'Preliminary'
                        : poll.status === 'resolved'
                        ? 'Accepted • Resolved'
                        : poll.status === 'closed' || poll.status === 'cancelled'
                        ? 'Not accepted'
                        : poll.status.charAt(0).toUpperCase() + poll.status.slice(1)}
                    </Text>
                  </View>
                </View>

                <Text style={[styles.h2, { color: colors.textPrimary }]}>{poll.title}</Text>

                <Text
                  style={{
                    color:
                      poll.status === 'cancelled' || poll.status === 'closed'
                        ? primitives.coral400
                        : primitives.emerald400,
                    fontSize: 12,
                    fontWeight: '600',
                  }}
                >
                  {poll.status === 'resolved'
                    ? 'Accepted • Winning slot confirmed — tap to view results'
                    : poll.status === 'closed'
                    ? 'Not accepted • Closed without passing — tap to view results'
                    : poll.status === 'cancelled'
                    ? 'Not accepted • Poll cancelled — tap to view details'
                    : poll.status === 'draft'
                    ? 'Draft • Ready to publish'
                    : 'Tap to vote and view live ranking'}
                </Text>

                <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                  {poll.status === 'resolved' || poll.status === 'closed' || poll.status === 'cancelled'
                    ? poll.updated_at
                      ? `Completed ${formatShortDate(poll.updated_at)}`
                      : poll.deadline_at
                      ? `Closed ${formatShortDate(poll.deadline_at)}`
                      : 'Polling complete'
                    : poll.deadline_at
                    ? `Closes ${formatShortDate(poll.deadline_at)}`
                    : 'Open until resolved'}
                  {poll.min_attendance ? ` • Min ${poll.min_attendance} available` : ''}
                </Text>

                {/* Magenta → Cyan gradient progress bar (Figma 04.1) */}
                {poll.status !== 'cancelled' ? (
                  <View style={[styles.progressTrack, { backgroundColor: colors.bgElevated }]}>
                    <LinearGradient
                      colors={[primitives.magenta500, primitives.violet500, primitives.cyan400]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={[
                        styles.progressFill,
                        {
                          width:
                            poll.status === 'resolved' || poll.status === 'closed'
                              ? '100%'
                              : idx === 0
                              ? '78%'
                              : '56%',
                        },
                      ]}
                    />
                  </View>
                ) : null}
              </Pressable>
            );
          })
        )}

        {/* Declined Proposals — shown on Closed & resolved as Not accepted */}
        {tab === 'closed' && activeBand && declinedProposals.length > 0 ? (
          <View style={{ gap: 10 }}>
            {declinedProposals.map((prop) => (
              <View
                key={`declined-${prop.id}`}
                style={[
                  styles.pollCard,
                  {
                    backgroundColor: colors.bgSurface,
                    borderColor: 'rgba(255, 77, 109, 0.45)',
                    borderWidth: 1,
                  },
                ]}
              >
                <View style={styles.pillRow}>
                  <View style={[styles.tagPill, { backgroundColor: primitives.violet900 }]}>
                    <Text style={{ color: primitives.violet300, fontSize: 11, fontWeight: '700' }}>
                      {formatEventTypeLabel(prop.event_type)} proposal
                    </Text>
                  </View>
                  <View style={[styles.tagPill, { backgroundColor: primitives.coral900 }]}>
                    <Text style={{ color: primitives.coral400, fontSize: 11, fontWeight: '700' }}>
                      Not accepted
                    </Text>
                  </View>
                </View>

                <Text style={[styles.h2, { color: colors.textPrimary }]}>{prop.title}</Text>
                <Text style={{ color: primitives.coral400, fontSize: 12, fontWeight: '600' }}>
                  Not accepted • Proposal declined by admin
                </Text>
                <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                  Proposed for {formatShortDate(prop.proposed_start_at)} •{' '}
                  {formatTimeRange(prop.proposed_start_at, prop.proposed_end_at)}
                  {prop.location_name ? ` • ${prop.location_name}` : ''}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        {/* Pending Proposals Section — ONLY on Open tab, never in Closed & resolved */}
        {tab === 'open' && activeBand && pendingProposals.length > 0 ? (
          <View style={{ gap: 10 }}>
            <Text style={{ color: primitives.violet300, fontSize: 13, fontWeight: '700' }}>
              Pending poll proposals ({pendingProposals.length})
            </Text>
            {pendingProposals.map((prop) => (
              <View
                key={prop.id}
                style={[
                  styles.pollCard,
                  {
                    backgroundColor: colors.bgSurface,
                    borderColor: primitives.violet500,
                    borderWidth: 1.25,
                  },
                ]}
              >
                <View style={styles.pillRow}>
                  <View style={[styles.tagPill, { backgroundColor: primitives.amber900 }]}>
                    <Text style={{ color: primitives.amber400, fontSize: 11, fontWeight: '700' }}>
                      Pending admin approval
                    </Text>
                  </View>
                  <View style={[styles.tagPill, { backgroundColor: primitives.violet900 }]}>
                    <Text style={{ color: primitives.violet300, fontSize: 11, fontWeight: '700' }}>
                      {formatEventTypeLabel(prop.event_type)}
                    </Text>
                  </View>
                </View>

                <Text style={[styles.h2, { color: colors.textPrimary }]}>{prop.title}</Text>
                <Text style={{ color: colors.brandSecondary, fontSize: 12, fontWeight: '600' }}>
                  {formatShortDate(prop.proposed_start_at)} •{' '}
                  {formatTimeRange(prop.proposed_start_at, prop.proposed_end_at)}
                  {prop.location_name ? ` • ${prop.location_name}` : ''}
                </Text>
                {prop.notes ? (
                  <Text style={{ color: colors.textMuted, fontSize: 12 }}>{prop.notes}</Text>
                ) : null}

                {isAdmin ? (
                  <View style={styles.proposalActionRow}>
                    <TouchableOpacity
                      activeOpacity={0.85}
                      disabled={approveProposalMutation.isPending}
                      onPress={() => approveProposalMutation.mutate(prop)}
                      style={[styles.approveBtn, { backgroundColor: primitives.emerald500 }]}
                    >
                      <Text
                        style={{ color: primitives.neutral950, fontSize: 13, fontWeight: '800' }}
                      >
                        {approveProposalMutation.isPending ? 'Approving...' : 'Approve as poll'}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      activeOpacity={0.85}
                      disabled={declineProposalMutation.isPending}
                      onPress={() => declineProposalMutation.mutate(prop.id)}
                      style={[styles.declineBtn, { backgroundColor: primitives.coral500 }]}
                    >
                      <Text style={{ color: primitives.white, fontSize: 13, fontWeight: '800' }}>
                        Decline
                      </Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                    Once a band admin approves this proposal, it will move to Open polls for voting.
                  </Text>
                )}
              </View>
            ))}
          </View>
        ) : null}

        {/* Bottom Proposal Card (Figma 04.1: Have a date in mind?) — ONLY on Open tab */}
        {tab === 'open' && activeBand ? (
          <View
            style={[
              styles.proposeCard,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
            ]}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '700' }}>
                Have a date in mind?
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                Propose a rehearsal for admin review
              </Text>
            </View>
            <Pressable
              onPress={() => router.push('/event/new?mode=proposal')}
              style={[
                styles.proposePill,
                {
                  backgroundColor: primitives.magenta900,
                  borderColor: 'rgba(233, 96, 155, 0.5)',
                },
              ]}
            >
              <Text style={{ color: primitives.magenta300, fontSize: 12, fontWeight: '700' }}>
                Propose
              </Text>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  fixedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: 48,
    paddingBottom: 10,
    gap: spacing.md,
    zIndex: 20,
  },
  content: { paddingHorizontal: spacing.lg, paddingTop: 4, paddingBottom: 112, gap: 14 },
  h1: { fontSize: 24, fontWeight: '800', letterSpacing: -0.4 },
  h2: { fontSize: 17, fontWeight: '700', letterSpacing: -0.2 },
  newPollPill: {
    paddingHorizontal: 15,
    paddingVertical: 9,
    borderRadius: radii.full,
  },
  newPollActionBtn: {
    minHeight: 44,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentBar: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: 'center',
  },
  pollCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 8,
  },
  pillRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  tagPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  progressTrack: {
    height: 6,
    borderRadius: 999,
    overflow: 'hidden',
    marginTop: 4,
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  proposeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
  },
  proposePill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  proposalActionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  approveBtn: {
    flex: 1.3,
    minHeight: 42,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  declineBtn: {
    flex: 0.9,
    minHeight: 42,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
