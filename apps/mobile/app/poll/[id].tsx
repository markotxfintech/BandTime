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
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useBandContext, useTheme } from '@/providers/AppProviders';
import { Button } from '@/components/Button';
import {
  closeBandPoll,
  fetchPollDetail,
  fetchPollRecommendations,
  publishBandPoll,
  resolveBandPoll,
  submitPollVote,
} from '@/api/phase2';
import { fetchBandFiles, shareBandFile } from '@/api/files';
import { BandFileIcon } from '@/components/BandTimeIcons';
import { decodePollAttachments, formatFileDate } from '@/lib/files';
import { queryKeys } from '@/lib/queryKeys';
import { formatShortDate, formatTimeRange } from '@/lib/scheduling';
import { en } from '@/i18n/en';
import { primitives, radii, spacing } from '@/theme/tokens';
import type { AvailabilityVote, PollRecommendation } from '@/types/database';

const COMPACT_AVAILABILITY: ReadonlyArray<{
  value: AvailabilityVote;
  shortLabel: string;
}> = [
  { value: 'preferred', shortLabel: 'Pref' },
  { value: 'available', shortLabel: 'Avail' },
  { value: 'maybe', shortLabel: 'Maybe' },
  { value: 'unavailable', shortLabel: 'No' },
];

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

  const decodedDesc = useMemo(
    () => decodePollAttachments(detail?.poll.description),
    [detail?.poll.description]
  );

  const { data: bandFiles = [] } = useQuery({
    queryKey:
      userId && detail?.poll.band_id
        ? queryKeys.bandFiles(userId, detail.poll.band_id)
        : ['anon', 'band-files'],
    queryFn: () => fetchBandFiles(detail!.poll.band_id),
    enabled: Boolean(userId && detail?.poll.band_id && decodedDesc.fileIds.length > 0),
  });

  const attachedFiles = useMemo(
    () => bandFiles.filter((f) => decodedDesc.fileIds.includes(f.id)),
    [bandFiles, decodedDesc.fileIds]
  );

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
            text: 'Confirm',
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
  const topRecommendation =
    recommendations.find((r) => r.is_eligible === true) ?? recommendations[0] ?? null;

  // Keep poll options in stable chronological / creation order so cards NEVER jump when voting
  const orderedOptions = useMemo(() => {
    return [...recommendations].sort((a, b) => {
      if (a.start_at && b.start_at) {
        const diff = new Date(a.start_at).getTime() - new Date(b.start_at).getTime();
        if (diff !== 0) return diff;
      }
      return a.sort_order - b.sort_order;
    });
  }, [recommendations]);

  const canVote =
    detail?.poll.status === 'open' &&
    (!detail.poll.deadline_at || new Date(detail.poll.deadline_at).getTime() > Date.now());

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <ScrollView contentContainerStyle={styles.content}>
        {/* Top Bar matching Figma 04.2: ← Polls | Preliminary yellow pill */}
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} hitSlop={10}>
            <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '700' }}>
              ← Back
            </Text>
          </Pressable>
          {detail ? (
            <View
              style={[
                styles.statusPill,
                {
                  backgroundColor:
                    detail.poll.status === 'resolved'
                      ? primitives.emerald900
                      : primitives.yellow900,
                  borderColor:
                    detail.poll.status === 'resolved'
                      ? primitives.emerald500
                      : primitives.yellow500,
                },
              ]}
            >
              <Text
                style={{
                  color:
                    detail.poll.status === 'resolved'
                      ? primitives.emerald400
                      : primitives.yellow300,
                  fontSize: 11,
                  fontWeight: '700',
                }}
              >
                {detail.poll.status === 'open' && isPreliminary
                  ? 'Preliminary'
                  : detail.poll.status.charAt(0).toUpperCase() + detail.poll.status.slice(1)}
              </Text>
            </View>
          ) : null}
        </View>

        {detailLoading || recLoading ? (
          <ActivityIndicator color={colors.brandSecondary} style={{ marginTop: 40 }} />
        ) : detailError || !detail ? (
          <View
            style={[
              styles.card,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
            ]}
          >
            <Text style={{ color: colors.statusDanger, fontSize: 14 }}>
              Could not load this poll.
            </Text>
            <Button label={en.states.retry} variant="secondary" onPress={() => refetch()} />
          </View>
        ) : (
          <>
            {/* Poll Title & Rules Subtitle (Figma 04.2) */}
            <View style={{ gap: 4 }}>
              <Text style={[styles.h1, { color: colors.textPrimary }]}>{detail.poll.title}</Text>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                {en.brand.pollSubheadline}
                {detail.poll.min_attendance ? ` • Min ${detail.poll.min_attendance} available` : ''}
                {detail.poll.deadline_at ? ` • Closes ${formatShortDate(detail.poll.deadline_at)}` : ''}
              </Text>
              {decodedDesc.cleanDescription ? (
                <Text style={{ color: colors.textSecondary, fontSize: 13, marginTop: 2 }}>
                  {decodedDesc.cleanDescription}
                </Text>
              ) : null}
            </View>

            {attachedFiles.length > 0 ? (
              <View
                style={{
                  borderRadius: radii.lg,
                  borderWidth: 1,
                  borderColor: colors.borderSubtle,
                  backgroundColor: colors.bgSurface,
                  padding: 14,
                  gap: 8,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <BandFileIcon size={16} color={primitives.yellow500} />
                  <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '700' }}>
                    Attached files ({attachedFiles.length})
                  </Text>
                </View>
                {attachedFiles.map((f) => (
                  <Pressable
                    key={f.id}
                    onPress={() => {
                      void shareBandFile(f).catch((err: Error) =>
                        Alert.alert('Could not open file', err.message)
                      );
                    }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingHorizontal: 10,
                      paddingVertical: 8,
                      borderRadius: radii.md,
                      backgroundColor: colors.bgElevated,
                      borderWidth: 1,
                      borderColor: colors.borderSubtle,
                    }}
                  >
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text
                        style={{ color: colors.textPrimary, fontSize: 12, fontWeight: '700' }}
                        numberOfLines={1}
                      >
                        {f.name}
                      </Text>
                      <Text style={{ color: colors.textMuted, fontSize: 10 }}>
                        {f.file_extension} • Added {formatFileDate(f.created_at)}
                      </Text>
                    </View>
                    <Text style={{ color: colors.brandSecondary, fontSize: 11, fontWeight: '700' }}>
                      Share →
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}

            {detail.poll.resolved_event_id ? (
              <Pressable
                onPress={() => router.push(`/event/${detail.poll.resolved_event_id}`)}
                style={styles.emeraldCta}
              >
                <Text style={styles.emeraldCtaText}>Open confirmed event →</Text>
              </Pressable>
            ) : null}

            {resultsHidden ? (
              <View
                style={[
                  styles.card,
                  { backgroundColor: colors.bgSurface, borderColor: primitives.violet500 },
                ]}
              >
                <Text style={{ color: primitives.violet300, fontSize: 13, fontWeight: '700' }}>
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
              </View>
            ) : null}

            {/* Option Cards in stable chronological / creation order (Figma 04.2) */}
            {orderedOptions.map((rec) => {
              const myVote = myVoteForOption(rec.option_id);
              const isWinner = detail.poll.resolved_option_id === rec.option_id;
              const isBest = !rec.results_hidden && rec.rank_order === 1 && rec.is_eligible === true;
              const isIneligible = !rec.results_hidden && rec.is_eligible === false;

              const dateTitle =
                rec.start_at && rec.end_at
                  ? `${formatShortDate(rec.start_at)} • ${formatTimeRange(rec.start_at, rec.end_at)}`
                  : rec.label;

              return (
                <View
                  key={rec.option_id}
                  style={[
                    styles.card,
                    {
                      backgroundColor: colors.bgSurface,
                      borderColor:
                        isWinner || isBest
                          ? primitives.emerald500
                          : colors.borderSubtle,
                      borderWidth: isWinner || isBest ? 1.5 : 1,
                    },
                  ]}
                >
                  <View style={styles.optTopRow}>
                    <View style={styles.pillRow}>
                      {isWinner ? (
                        <View style={[styles.tagPill, { backgroundColor: primitives.emerald900 }]}>
                          <Text style={{ color: primitives.emerald400, fontSize: 11, fontWeight: '700' }}>
                            Confirmed winner
                          </Text>
                        </View>
                      ) : isBest ? (
                        <View style={[styles.tagPill, { backgroundColor: primitives.emerald900 }]}>
                          <Text style={{ color: primitives.emerald400, fontSize: 11, fontWeight: '700' }}>
                            Recommended • Eligible
                          </Text>
                        </View>
                      ) : isIneligible ? (
                        <View style={[styles.tagPill, { backgroundColor: primitives.coral900 }]}>
                          <Text style={{ color: primitives.coral400, fontSize: 11, fontWeight: '700' }}>
                            Ineligible
                          </Text>
                        </View>
                      ) : (
                        <View style={[styles.tagPill, { backgroundColor: colors.bgElevated }]}>
                          <Text style={{ color: colors.textSecondary, fontSize: 11, fontWeight: '700' }}>
                            Eligible
                          </Text>
                        </View>
                      )}
                    </View>

                    {!rec.results_hidden ? (
                      <Text
                        style={{
                          color: isBest || isWinner ? primitives.yellow300 : colors.textMuted,
                          fontSize: 12,
                          fontWeight: '700',
                        }}
                      >
                        Score {rec.score ?? 0}
                      </Text>
                    ) : null}
                  </View>

                  <Text style={[styles.optionTitle, { color: colors.textPrimary }]}>
                    {dateTitle}
                  </Text>
                  {rec.start_at && rec.label && rec.label !== dateTitle ? (
                    <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                      {rec.label}
                      {rec.location_name ? ` • ${rec.location_name}` : ''}
                    </Text>
                  ) : null}

                  {!rec.results_hidden ? (
                    <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                      {rec.available_count ?? 0} available • {rec.maybe_count ?? 0} maybe •{' '}
                      {rec.pending_count ?? 0} pending
                    </Text>
                  ) : null}

                  {!rec.results_hidden && rec.unmet_requirements.length > 0 ? (
                    <Text style={{ color: primitives.coral400, fontSize: 12, fontWeight: '600' }}>
                      Unmet: {rec.unmet_requirements.join(' • ')}
                    </Text>
                  ) : null}

                  {/* 4 Compact Vote Pills in 1 Row (Figma 04.2: Pref / Avail / Maybe / No) */}
                  {canVote ? (
                    detail.poll.voting_mode === 'availability' ? (
                      <View style={styles.voteRow}>
                        {COMPACT_AVAILABILITY.map((opt) => {
                          const selected = myVote?.availability === opt.value;
                          const count =
                            opt.value === 'preferred'
                              ? null
                              : opt.value === 'available'
                              ? rec.available_count
                              : opt.value === 'maybe'
                              ? rec.maybe_count
                              : rec.unavailable_count;

                          const activeBg =
                            opt.value === 'preferred'
                              ? primitives.cyan400
                              : opt.value === 'available'
                              ? primitives.emerald500
                              : opt.value === 'maybe'
                              ? primitives.amber500
                              : primitives.coral500;

                          const idleTextColor =
                            opt.value === 'preferred'
                              ? primitives.cyan300
                              : opt.value === 'available'
                              ? primitives.emerald400
                              : opt.value === 'maybe'
                              ? primitives.amber400
                              : primitives.coral400;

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
                                styles.votePill,
                                {
                                  backgroundColor: selected ? activeBg : colors.bgElevated,
                                  borderColor: selected ? activeBg : colors.borderSubtle,
                                },
                              ]}
                            >
                              <Text
                                style={{
                                  color: selected
                                    ? opt.value === 'unavailable'
                                      ? primitives.white
                                      : primitives.neutral950
                                    : idleTextColor,
                                  fontSize: 11,
                                  fontWeight: '700',
                                }}
                                numberOfLines={1}
                              >
                                {opt.shortLabel}
                                {!rec.results_hidden && typeof count === 'number'
                                  ? ` (${count})`
                                  : ''}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    ) : (
                      <Button
                        label={myVote ? 'Selected ✓' : 'Vote for this option'}
                        variant={myVote ? 'success' : 'secondary'}
                        onPress={() =>
                          voteMutation.mutate({ optionId: rec.option_id, availability: null })
                        }
                        loading={voteMutation.isPending}
                      />
                    )
                  ) : null}

                  {/* Secondary admin resolve button on non-top options */}
                  {isAdmin &&
                  (detail.poll.status === 'open' || detail.poll.status === 'closed') &&
                  !rec.results_hidden &&
                  topRecommendation?.option_id !== rec.option_id ? (
                    <Pressable
                      onPress={() => handleResolveTap(rec)}
                      style={[
                        styles.subtleResolveBtn,
                        { backgroundColor: colors.bgElevated, borderColor: colors.borderDefault },
                      ]}
                    >
                      <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                        {rec.is_eligible === false ? 'Confirm slot anyway' : 'Confirm this slot'}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              );
            })}

            {/* Full-width Glowing Emerald CTA (Figma 04.2: Confirm event) */}
            {isAdmin &&
            topRecommendation &&
            (detail.poll.status === 'open' || detail.poll.status === 'closed') &&
            !resultsHidden ? (
              <Pressable
                onPress={() => handleResolveTap(topRecommendation)}
                disabled={resolveMutation.isPending}
                style={[styles.emeraldCta, resolveMutation.isPending && { opacity: 0.7 }]}
              >
                <Text style={styles.emeraldCtaText}>
                  {resolveMutation.isPending
                    ? 'Confirming event...'
                    : `Confirm event (${
                        topRecommendation.start_at
                          ? formatShortDate(topRecommendation.start_at)
                          : topRecommendation.label
                      })`}
                </Text>
              </Pressable>
            ) : null}

            {/* Admin draft/close controls */}
            {isAdmin && (detail.poll.status === 'draft' || detail.poll.status === 'open') ? (
              <View style={styles.adminRow}>
                {detail.poll.status === 'draft' ? (
                  <Button
                    label={en.polls.publishPoll}
                    variant="gradient"
                    onPress={() => publishMutation.mutate()}
                    loading={publishMutation.isPending}
                    style={{ flex: 1 }}
                  />
                ) : (
                  <Button
                    label={en.polls.closePoll}
                    variant="ghost"
                    onPress={() => closeMutation.mutate()}
                    loading={closeMutation.isPending}
                    style={{ flex: 1 }}
                  />
                )}
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: 48, gap: 14 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statusPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  h1: { fontSize: 23, fontWeight: '800', letterSpacing: -0.3 },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 8,
  },
  optTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  pillRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  tagPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  optionTitle: { fontSize: 17, fontWeight: '700', letterSpacing: -0.2 },
  voteRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 4,
  },
  votePill: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 4,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subtleResolveBtn: {
    paddingVertical: 9,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
    marginTop: 4,
  },
  emeraldCta: {
    backgroundColor: primitives.emerald500,
    minHeight: 50,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: primitives.emerald500,
    shadowOpacity: 0.35,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
  },
  emeraldCtaText: {
    color: primitives.neutral950,
    fontSize: 15,
    fontWeight: '800',
  },
  adminRow: { flexDirection: 'row', gap: 10 },
});
