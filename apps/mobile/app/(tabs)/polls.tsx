import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useBandContext, useTheme } from '@/providers/AppProviders';
import { BandSwitcherBar } from '@/components/BandSwitcherBar';
import { BentoCard } from '@/components/BentoCard';
import { Button } from '@/components/Button';
import { fetchBandPolls } from '@/api/phase2';
import { queryKeys } from '@/lib/queryKeys';
import { formatShortDate } from '@/lib/scheduling';
import { en } from '@/i18n/en';
import { radii, spacing } from '@/theme/tokens';
import type { PollStatus } from '@/types/database';

type FilterTab = 'open' | 'draft' | 'closed';

export default function PollsScreen() {
  const { colors } = useTheme();
  const { user, activeBand, activeBandId } = useBandContext();
  const router = useRouter();
  const userId = user?.id ?? null;

  const [tab, setTab] = useState<FilterTab>('open');
  const isAdmin = activeBand?.role === 'owner' || activeBand?.role === 'admin';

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

  const filteredPolls = useMemo(() => {
    if (tab === 'open') return polls.filter((p) => p.status === 'open');
    if (tab === 'draft') return polls.filter((p) => p.status === 'draft');
    return polls.filter((p) => p.status === 'closed' || p.status === 'resolved' || p.status === 'cancelled');
  }, [polls, tab]);

  const statusColor = (status: PollStatus) => {
    if (status === 'open') return colors.statusSuccess;
    if (status === 'resolved') return colors.brandSecondary;
    if (status === 'draft') return colors.statusWarning;
    return colors.textMuted;
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <BandSwitcherBar />

        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.h1, { color: colors.textPrimary }]}>{en.polls.title}</Text>
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>
              {en.brand.pollSubheadline}
            </Text>
          </View>
          {isAdmin && activeBand ? (
            <Button
              label={en.polls.createPoll}
              variant="gradient"
              onPress={() => router.push('/poll/new')}
            />
          ) : null}
        </View>

        <View style={styles.tabRow}>
          {(
            [
              { id: 'open', label: 'Open' },
              ...(isAdmin ? [{ id: 'draft', label: 'Drafts' }] : []),
              { id: 'closed', label: 'Closed & resolved' },
            ] as Array<{ id: FilterTab; label: string }>
          ).map((item) => {
            const active = tab === item.id;
            return (
              <Pressable
                key={item.id}
                onPress={() => setTab(item.id)}
                style={[
                  styles.tabChip,
                  {
                    backgroundColor: active ? colors.brandPrimarySubtle : colors.bgSurface,
                    borderColor: active ? colors.brandPrimary : colors.borderSubtle,
                  },
                ]}
              >
                <Text
                  style={{
                    color: active ? colors.brandPrimary : colors.textSecondary,
                    fontSize: 12,
                    fontWeight: '700',
                  }}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {!activeBand ? (
          <BentoCard>
            <Text style={{ color: colors.textMuted, fontSize: 14 }}>
              Select or create a band to view scheduling polls.
            </Text>
          </BentoCard>
        ) : isLoading ? (
          <ActivityIndicator color={colors.brandPrimary} />
        ) : error ? (
          <BentoCard>
            <Text style={{ color: colors.statusDanger, fontSize: 13 }}>
              Could not load polls for this band.
            </Text>
            <Button label={en.states.retry} variant="secondary" onPress={() => refetch()} />
          </BentoCard>
        ) : filteredPolls.length === 0 ? (
          <BentoCard>
            <Text style={{ color: colors.textMuted, fontSize: 14 }}>
              No {tab} polls in {activeBand.band.name} right now.
            </Text>
          </BentoCard>
        ) : (
          filteredPolls.map((poll) => (
            <Pressable key={poll.id} onPress={() => router.push(`/poll/${poll.id}`)}>
              <BentoCard borderColor={poll.status === 'open' ? colors.brandPrimary : undefined}>
                <View style={styles.cardTop}>
                  <Text
                    style={{
                      color: statusColor(poll.status),
                      fontSize: 11,
                      fontWeight: '700',
                    }}
                  >
                    {poll.status.toUpperCase()} • {poll.voting_mode.replace('_', ' ')}
                  </Text>
                  {poll.results_visibility !== 'live' ? (
                    <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                      Results: {poll.results_visibility.replace('_', ' ')}
                    </Text>
                  ) : null}
                </View>

                <Text style={[styles.h2, { color: colors.textPrimary }]}>{poll.title}</Text>
                {poll.description ? (
                  <Text numberOfLines={2} style={{ color: colors.textSecondary, fontSize: 13 }}>
                    {poll.description}
                  </Text>
                ) : null}
                <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                  {poll.deadline_at
                    ? `Deadline: ${formatShortDate(poll.deadline_at)}`
                    : 'No voting deadline'}
                  {poll.min_attendance ? ` • Min attendance: ${poll.min_attendance}` : ''}
                </Text>
              </BentoCard>
            </Pressable>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: 110, gap: spacing.lg },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  h1: { fontSize: 22, fontWeight: '700' },
  h2: { fontSize: 17, fontWeight: '700' },
  tabRow: { flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap' },
  tabChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: radii.full, borderWidth: 1 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
