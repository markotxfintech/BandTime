import React from 'react';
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
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useBandContext, useTheme } from '@/providers/AppProviders';
import { BentoCard } from '@/components/BentoCard';
import { Button } from '@/components/Button';
import {
  closeBandPoll,
  fetchPollDetail,
  fetchPollRecommendations,
  publishBandPoll,
  resolveBandPoll,
  submitPollVote,
} from '@/api/phase2';
import { queryKeys } from '@/lib/queryKeys';
import { AVAILABILITY_OPTIONS, formatShortDate, formatTimeRange } from '@/lib/scheduling';
import { en } from '@/i18n/en';
import { radii, spacing } from '@/theme/tokens';
import type { AvailabilityVote, PollRecommendation } from '@/types/database';

export default function PollDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const { user, bands } = useBandContext();
  const router = useRouter();
  const queryClient = useQueryClient();
  const userId = user?.id ?? null;

  const { data: detail, isLoading: detailLoading, error: detailError, refetch } = useQuery({
    queryKey: ['poll-detail', id],
    queryFn: () => fetchPollDetail(id!),
    enabled: Boolean(id && userId),
  });

  const { data: recommendations = [], isLoading: recLoading } = useQuery({
    queryKey: ['poll-recommendations', id],
    queryFn: () => fetchPollRecommendations(id!),
    enabled: Boolean(id && userId),
  });

  const bandMembership = bands.find((b) => b.band_id === detail?.poll.band_id) ?? null;
  const isAdmin = bandMembership?.role === 'owner' || bandMembership?.role === 'admin';

  const invalidatePollCaches = () => {
    queryClient.invalidateQueries({ queryKey: ['poll-detail', id] });
    queryClient.invalidateQueries({ queryKey: ['poll-recommendations', id] });
    if (userId && detail?.poll.band_id) {
      queryClient.invalidateQueries({ queryKey: queryKeys.bandPolls(userId, detail.poll.band_id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.bandEvents(userId, detail.poll.band_id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.unifiedCalendar(userId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.userConflicts(userId) });
    }
  };

  const voteMutation = useMutation({
    mutationFn: ({ optionId, availability }: { optionId: string; availability: AvailabilityVote | null }) =>
      submitPollVote({ pollId: id!, optionId, availability }),
    onSuccess: () => invalidatePollCaches(),
    onError: (err: Error) => Alert.alert('Could not record vote', err.message),
  });

  const publishMutation = useMutation({
    mutationFn: () => publishBandPoll(id!),
    onSuccess: () => invalidatePollCaches(),
    onError: (err: Error) => Alert.alert('Could not publish poll', err.message),
  });

  const closeMutation = useMutation({
    mutationFn: () => closeBandPoll(id!),
    onSuccess: () => invalidatePollCaches(),
    onError: (err: Error) => Alert.alert('Could not close poll', err.message),
  });

  const resolveMutation = useMutation({
    mutationFn: ({
      optionId,
      overrideIneligible,
    }: {
      optionId: string;
      overrideIneligible: boolean;
    }) =>
      resolveBandPoll({
        pollId: id!,
        optionId,
        idempotencyKey: `poll:${id}:opt:${optionId}`,
        overrideIneligible,
      }),
    onSuccess: (res) => {
      invalidatePollCaches();
      if (res.resolved_event_id) {
        Alert.alert('Event confirmed', 'The winning slot has been confirmed on the band calendar.');
      }
    },
    onError: (err: Error) => Alert.alert('Could not resolve poll', err.message),
  });

  const handleResolveTap = (rec: PollRecommendation) => {
    if (rec.is_eligible === false) {
      Alert.alert(
        'Confirm ineligible slot?',
        `This option has unmet requirements:\n${rec.unmet_requirements.join('\n')}\n\nConfirm anyway?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: en.polls.overrideIneligible,
            style: 'destructive',
            onPress: () => resolveMutation.mutate({ optionId: rec.option_id, overrideIneligible: true }),
          },
        ]
      );
      return;
    }
    resolveMutation.mutate({ optionId: rec.option_id, overrideIneligible: false });
  };

  const myVoteForOption = (optionId: string) =>
    detail?.myVotes.find((v) => v.option_id === optionId && v.user_id === userId) ?? null;

  const isPreliminary = recommendations.some((r) => r.is_preliminary === true);
  const resultsHidden = recommendations.some((r) => r.results_hidden === true);
  const hasEligibleOption = recommendations.some((r) => r.has_eligible_option === true);
  const canVote =
    detail?.poll.status === 'open' &&
    (!detail.poll.deadline_at || new Date(detail.poll.deadline_at).getTime() > Date.now());

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable onPress={() => router.back()}>
          <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '600' }}>
            ‹ Back
          </Text>
        </Pressable>

        {detailLoading || recLoading ? (
          <ActivityIndicator color={colors.brandPrimary} />
        ) : detailError || !detail ? (
          <BentoCard>
            <Text style={{ color: colors.statusDanger, fontSize: 14 }}>
              Could not load this poll.
            </Text>
            <Button label={en.states.retry} variant="secondary" onPress={() => refetch()} />
          </BentoCard>
        ) : (
          <>
            <BentoCard borderColor={colors.brandPrimary}>
              <Text style={{ color: colors.brandPrimary, fontSize: 12, fontWeight: '700' }}>
                {detail.poll.status.toUpperCase()} • {detail.poll.voting_mode.replace('_', ' ')}
              </Text>
              <Text style={[styles.h1, { color: colors.textPrimary }]}>{detail.poll.title}</Text>
              {detail.poll.description ? (
                <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
                  {detail.poll.description}
                </Text>
              ) : null}
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                {detail.poll.deadline_at
                  ? `Closes ${formatShortDate(detail.poll.deadline_at)}`
                  : 'Open until resolved'}
                {detail.poll.min_attendance ? ` • Min attendance: ${detail.poll.min_attendance}` : ''}
              </Text>
              {detail.poll.resolved_event_id ? (
                <Button
                  label="Open confirmed event"
                  variant="success"
                  onPress={() => router.push(`/event/${detail.poll.resolved_event_id}`)}
                />
              ) : null}
            </BentoCard>

            {/* Preliminary / hidden / no-suitable-option notices */}
            {resultsHidden ? (
              <BentoCard borderColor={colors.brandViolet}>
                <Text style={{ color: colors.brandViolet, fontSize: 13, fontWeight: '600' }}>
                  {detail.poll.results_visibility === 'after_close'
                    ? en.polls.resultsHiddenAfterClose
                    : en.polls.resultsHiddenAfterVote}
                </Text>
                {recommendations[0] ? (
                  <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                    Participation: {recommendations[0].responded_participants} of{' '}
                    {recommendations[0].total_participants} band members voted.
                  </Text>
                ) : null}
              </BentoCard>
            ) : (
              <>
                {isPreliminary ? (
                  <BentoCard
                    borderColor={colors.statusWarning}
                    style={{ backgroundColor: colors.statusWarningBg }}
                  >
                    <Text style={{ color: colors.statusWarning, fontSize: 13, fontWeight: '700' }}>
                      {en.polls.preliminary}
                    </Text>
                  </BentoCard>
                ) : null}
                {recommendations.length > 0 && !hasEligibleOption ? (
                  <BentoCard
                    borderColor={colors.statusDanger}
                    style={{ backgroundColor: colors.statusDangerBg }}
                  >
                    <Text style={{ color: colors.statusDanger, fontSize: 13, fontWeight: '700' }}>
                      {en.polls.noSuitableOption}
                    </Text>
                    <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                      Closest options are shown below with their unmet requirements.
                    </Text>
                  </BentoCard>
                ) : null}
              </>
            )}

            {/* Option cards with voting & server-computed ranking */}
            {recommendations.map((rec) => {
              const myVote = myVoteForOption(rec.option_id);
              const isWinner = detail.poll.resolved_option_id === rec.option_id;
              const isBest = !rec.results_hidden && rec.rank_order === 1 && rec.is_eligible === true;

              return (
                <BentoCard
                  key={rec.option_id}
                  borderColor={
                    isWinner
                      ? colors.statusSuccess
                      : isBest
                      ? colors.brandSecondary
                      : colors.borderSubtle
                  }
                >
                  <View style={styles.optTop}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[styles.h2, { color: colors.textPrimary }]}>{rec.label}</Text>
                      {rec.start_at && rec.end_at ? (
                        <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                          {formatShortDate(rec.start_at)} • {formatTimeRange(rec.start_at, rec.end_at)}
                        </Text>
                      ) : null}
                      {rec.location_name ? (
                        <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                          {rec.location_name}
                        </Text>
                      ) : null}
                    </View>
                    {isWinner ? (
                      <View style={[styles.badge, { backgroundColor: colors.statusSuccessBg }]}>
                        <Text style={{ color: colors.statusSuccess, fontSize: 11, fontWeight: '700' }}>
                          Confirmed
                        </Text>
                      </View>
                    ) : isBest ? (
                      <View style={[styles.badge, { backgroundColor: colors.brandSecondarySubtle }]}>
                        <Text style={{ color: colors.brandSecondary, fontSize: 11, fontWeight: '700' }}>
                          Best match
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  {!rec.results_hidden ? (
                    <View style={styles.metricsWrap}>
                      <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '600' }}>
                        Score: {rec.score ?? 0} • Available: {rec.available_count ?? 0} • Maybe:{' '}
                        {rec.maybe_count ?? 0} • Pending: {rec.pending_count ?? 0}
                      </Text>
                      {rec.is_tied ? (
                        <Text style={{ color: colors.brandAccent, fontSize: 11, fontWeight: '700' }}>
                          {en.polls.tied}
                        </Text>
                      ) : null}
                      {(rec.known_permitted_conflict_count ?? 0) > 0 ? (
                        <Text style={{ color: colors.statusWarning, fontSize: 11, fontWeight: '600' }}>
                          {rec.known_permitted_conflict_count} member(s) flagged a schedule conflict
                        </Text>
                      ) : null}
                      {rec.unmet_requirements.length > 0 ? (
                        <Text style={{ color: colors.statusDanger, fontSize: 12 }}>
                          {rec.unmet_requirements.join(' • ')}
                        </Text>
                      ) : null}
                    </View>
                  ) : null}

                  {/* Voting controls */}
                  {canVote ? (
                    detail.poll.voting_mode === 'availability' ? (
                      <View style={styles.voteRow}>
                        {AVAILABILITY_OPTIONS.map((opt) => {
                          const selected = myVote?.availability === opt.value;
                          const activeColor =
                            opt.value === 'preferred' || opt.value === 'available'
                              ? colors.statusSuccess
                              : opt.value === 'maybe'
                              ? colors.statusWarning
                              : colors.statusDanger;
                          return (
                            <Pressable
                              key={opt.value}
                              onPress={() =>
                                voteMutation.mutate({
                                  optionId: rec.option_id,
                                  availability: opt.value,
                                })
                              }
                              style={[
                                styles.voteChip,
                                {
                                  backgroundColor: selected ? activeColor : colors.bgElevated,
                                  borderColor: selected ? activeColor : colors.borderDefault,
                                },
                              ]}
                            >
                              <Text
                                style={{
                                  color: selected ? colors.textInverse : colors.textPrimary,
                                  fontSize: 11,
                                  fontWeight: '700',
                                }}
                              >
                                {opt.label}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    ) : (
                      <Button
                        label={myVote ? 'Selected' : 'Vote for this option'}
                        variant={myVote ? 'success' : 'secondary'}
                        onPress={() =>
                          voteMutation.mutate({ optionId: rec.option_id, availability: null })
                        }
                        loading={voteMutation.isPending}
                      />
                    )
                  ) : null}

                  {/* Admin Resolve CTA */}
                  {isAdmin &&
                  (detail.poll.status === 'open' || detail.poll.status === 'closed') &&
                  !rec.results_hidden ? (
                    <Button
                      label={
                        rec.is_eligible === false
                          ? en.polls.overrideIneligible
                          : en.polls.resolvePoll
                      }
                      variant={rec.is_eligible === false ? 'ghost' : 'success'}
                      onPress={() => handleResolveTap(rec)}
                      loading={resolveMutation.isPending}
                    />
                  ) : null}
                </BentoCard>
              );
            })}

            {/* Admin draft/open lifecycle controls */}
            {isAdmin && (detail.poll.status === 'draft' || detail.poll.status === 'open') ? (
              <BentoCard>
                <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '700' }}>
                  Admin controls
                </Text>
                {detail.poll.status === 'draft' ? (
                  <Button
                    label={en.polls.publishPoll}
                    variant="gradient"
                    onPress={() => publishMutation.mutate()}
                    loading={publishMutation.isPending}
                  />
                ) : (
                  <Button
                    label={en.polls.closePoll}
                    variant="danger"
                    onPress={() => closeMutation.mutate()}
                    loading={closeMutation.isPending}
                  />
                )}
              </BentoCard>
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: 48, gap: spacing.lg },
  h1: { fontSize: 22, fontWeight: '700' },
  h2: { fontSize: 16, fontWeight: '700' },
  optTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.sm },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radii.full },
  metricsWrap: { gap: 4 },
  voteRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  voteChip: {
    flexGrow: 1,
    minWidth: '22%',
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
  },
});
