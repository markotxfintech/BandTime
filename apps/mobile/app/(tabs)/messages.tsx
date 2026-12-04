import React from 'react';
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
import { fetchBandConversations, fetchNotifications } from '@/api/phase3';
import { queryKeys } from '@/lib/queryKeys';
import { formatShortDate } from '@/lib/scheduling';
import { en } from '@/i18n/en';
import { radii, spacing } from '@/theme/tokens';
import type { ConversationType } from '@/types/database';

function channelTypeLabel(type: ConversationType): string {
  if (type === 'announcements') return en.messages.announcements;
  if (type === 'general') return en.messages.general;
  if (type === 'event_discussion') return en.messages.eventDiscussion;
  return en.messages.system;
}

export default function MessagesScreen() {
  const { colors } = useTheme();
  const { user, activeBand, activeBandId } = useBandContext();
  const router = useRouter();
  const userId = user?.id ?? null;

  const {
    data: conversations = [],
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey:
      userId && activeBandId
        ? queryKeys.bandConversations(userId, activeBandId)
        : ['anon', 'conversations'],
    queryFn: () => fetchBandConversations(activeBandId!),
    enabled: Boolean(userId && activeBandId),
  });

  const { data: notifications = [] } = useQuery({
    queryKey: userId ? queryKeys.notifications(userId) : ['anon', 'notifications'],
    queryFn: () => fetchNotifications(userId!, 30),
    enabled: Boolean(userId),
  });

  const unreadAlerts = notifications.filter((n) => !n.read_at).length;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <BandSwitcherBar />

        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.h1, { color: colors.textPrimary }]}>{en.messages.title}</Text>
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>
              {activeBand
                ? `Private channels for ${activeBand.band.name}`
                : 'Select a band to open channels'}
            </Text>
          </View>
          <Button
            label={unreadAlerts > 0 ? `Alerts (${unreadAlerts})` : 'Alerts'}
            variant={unreadAlerts > 0 ? 'primary' : 'secondary'}
            onPress={() => router.push('/notifications')}
          />
        </View>

        {!activeBand ? (
          <BentoCard>
            <Text style={{ color: colors.textMuted, fontSize: 14 }}>
              Join or create a band to chat with bandmates.
            </Text>
          </BentoCard>
        ) : isLoading ? (
          <ActivityIndicator color={colors.brandSecondary} />
        ) : error ? (
          <BentoCard>
            <Text style={{ color: colors.statusDanger, fontSize: 13 }}>
              Could not load band channels.
            </Text>
            <Button label={en.states.retry} variant="secondary" onPress={() => refetch()} />
          </BentoCard>
        ) : conversations.length === 0 ? (
          <BentoCard>
            <Text style={{ color: colors.textMuted, fontSize: 14 }}>
              No channels available in this band yet.
            </Text>
          </BentoCard>
        ) : (
          conversations.map((conv) => {
            const accent =
              conv.conversation_type === 'announcements'
                ? colors.brandPrimary
                : conv.conversation_type === 'event_discussion'
                ? colors.brandSecondary
                : conv.conversation_type === 'system'
                ? colors.brandViolet
                : colors.statusSuccess;

            return (
              <Pressable
                key={conv.conversation_id}
                onPress={() => router.push(`/messages/${conv.conversation_id}`)}
              >
                <BentoCard borderColor={conv.unread_count > 0 ? accent : undefined}>
                  <View style={styles.rowBetween}>
                    <Text style={{ color: accent, fontSize: 11, fontWeight: '700' }}>
                      {channelTypeLabel(conv.conversation_type)}
                    </Text>
                    {conv.unread_count > 0 ? (
                      <View style={[styles.badge, { backgroundColor: accent }]}>
                        <Text
                          style={{
                            color: colors.textInverse,
                            fontSize: 11,
                            fontWeight: '700',
                          }}
                        >
                          {conv.unread_count}
                        </Text>
                      </View>
                    ) : conv.last_message_at ? (
                      <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                        {formatShortDate(conv.last_message_at)}
                      </Text>
                    ) : null}
                  </View>

                  <Text style={[styles.h2, { color: colors.textPrimary }]}>
                    {conv.title ?? channelTypeLabel(conv.conversation_type)}
                  </Text>
                  <Text numberOfLines={2} style={{ color: colors.textSecondary, fontSize: 13 }}>
                    {conv.last_message_body ?? 'No messages yet — start the conversation.'}
                  </Text>
                </BentoCard>
              </Pressable>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: 110, gap: spacing.lg },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  h1: { fontSize: 22, fontWeight: '700' },
  h2: { fontSize: 16, fontWeight: '700' },
  badge: {
    minWidth: 22,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radii.full,
    alignItems: 'center',
  },
});
