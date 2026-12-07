import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useBandContext, useTheme } from '@/providers/AppProviders';
import { Button } from '@/components/Button';
import { fetchBandPolls } from '@/api/phase2';
import {
  fetchBandConversations,
  fetchConversationMessages,
  fetchNotifications,
  sendMessage,
} from '@/api/phase3';
import { queryKeys } from '@/lib/queryKeys';
import { formatShortDate } from '@/lib/scheduling';
import { en } from '@/i18n/en';
import { primitives, radii, spacing } from '@/theme/tokens';

type ChannelFilter = 'general' | 'announcements' | 'events';

export default function MessagesScreen() {
  const { colors } = useTheme();
  const { user, activeBand, activeBandId } = useBandContext();
  const router = useRouter();
  const queryClient = useQueryClient();
  const userId = user?.id ?? null;

  const [channelTab, setChannelTab] = useState<ChannelFilter>('general');
  const [draftBody, setDraftBody] = useState('');
  const isAdmin = activeBand?.role === 'owner' || activeBand?.role === 'admin';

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

  const { data: bandPolls = [] } = useQuery({
    queryKey:
      userId && activeBandId ? queryKeys.bandPolls(userId, activeBandId) : ['anon', 'polls'],
    queryFn: () => fetchBandPolls(activeBandId!),
    enabled: Boolean(userId && activeBandId),
  });

  const generalConv = useMemo(
    () => conversations.find((c) => c.conversation_type === 'general') ?? null,
    [conversations]
  );
  const announcementsConv = useMemo(
    () => conversations.find((c) => c.conversation_type === 'announcements') ?? null,
    [conversations]
  );
  const eventConvs = useMemo(
    () => conversations.filter((c) => c.conversation_type === 'event_discussion'),
    [conversations]
  );

  const activeFeedConv =
    channelTab === 'general'
      ? generalConv
      : channelTab === 'announcements'
      ? announcementsConv
      : null;

  const { data: feedMessages = [], isLoading: msgsLoading } = useQuery({
    queryKey:
      userId && activeBandId && activeFeedConv
        ? queryKeys.conversationThread(userId, activeBandId, activeFeedConv.conversation_id)
        : ['anon', 'feed-msgs'],
    queryFn: () => fetchConversationMessages(activeFeedConv!.conversation_id, 40),
    enabled: Boolean(userId && activeFeedConv),
  });

  const sendMutation = useMutation({
    mutationFn: async () => {
      if (!userId || !activeBandId || !activeFeedConv) {
        throw new Error('Channel not ready');
      }
      if (!draftBody.trim()) throw new Error('Enter a message');
      return sendMessage({
        bandId: activeBandId,
        conversationId: activeFeedConv.conversation_id,
        senderId: userId,
        body: draftBody,
      });
    },
    onSuccess: () => {
      setDraftBody('');
      if (userId && activeFeedConv && activeBandId) {
        queryClient.invalidateQueries({
          queryKey: queryKeys.conversationThread(
            userId,
            activeBandId,
            activeFeedConv.conversation_id
          ),
        });
        queryClient.invalidateQueries({
          queryKey: queryKeys.bandConversations(userId, activeBandId),
        });
      }
    },
    onError: (err: Error) => Alert.alert('Could not send message', err.message),
  });

  const unreadAlerts = notifications.filter((n) => !n.read_at).length;
  const openPoll = bandPolls.find((p) => p.status === 'open') ?? null;
  const canCompose =
    Boolean(activeFeedConv) && (channelTab === 'general' || (channelTab === 'announcements' && isAdmin));

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 6 : 0}
      >
        <View style={styles.container}>
          {/* Header matching Figma 05.1: Messages | Band Magenta Pill */}
          <View style={styles.headerRow}>
            <Text style={[styles.h1, { color: colors.textPrimary }]}>{en.messages.title}</Text>
            <View style={styles.headerRight}>
              {unreadAlerts > 0 ? (
                <Pressable
                  onPress={() => router.push('/notifications')}
                  style={[styles.alertPill, { backgroundColor: primitives.cyan900 }]}
                >
                  <Text style={{ color: primitives.cyan300, fontSize: 11, fontWeight: '700' }}>
                    {unreadAlerts} alert{unreadAlerts === 1 ? '' : 's'}
                  </Text>
                </Pressable>
              ) : null}
              {activeBand ? (
                <Pressable
                  onPress={() => router.push('/notifications')}
                  style={[
                    styles.bandPill,
                    {
                      backgroundColor: primitives.magenta900,
                      borderColor: 'rgba(233, 96, 155, 0.5)',
                    },
                  ]}
                >
                  <Text
                    style={{ color: primitives.magenta300, fontSize: 12, fontWeight: '700' }}
                    numberOfLines={1}
                  >
                    {activeBand.band.name}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>

          {/* Channel Pills matching Figma 05.1: General (N) Magenta active | Announcements | Events */}
          <View style={styles.channelRow}>
            {(
              [
                {
                  id: 'general',
                  label:
                    generalConv && generalConv.unread_count > 0
                      ? `General (${generalConv.unread_count})`
                      : 'General',
                },
                {
                  id: 'announcements',
                  label:
                    announcementsConv && announcementsConv.unread_count > 0
                      ? `Announcements (${announcementsConv.unread_count})`
                      : 'Announcements',
                },
                {
                  id: 'events',
                  label: eventConvs.length > 0 ? `Events (${eventConvs.length})` : 'Events',
                },
              ] as const
            ).map((ch) => {
              const active = channelTab === ch.id;
              return (
                <Pressable
                  key={ch.id}
                  onPress={() => setChannelTab(ch.id)}
                  style={[
                    styles.channelPill,
                    {
                      backgroundColor: active ? colors.brandPrimary : colors.bgSurface,
                      borderColor: active ? colors.brandPrimary : colors.borderSubtle,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: active ? primitives.white : colors.textSecondary,
                      fontSize: 12,
                      fontWeight: '700',
                    }}
                  >
                    {ch.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {!activeBand ? (
            <View
              style={[
                styles.emptyCard,
                { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
              ]}
            >
              <Text style={{ color: colors.textMuted, fontSize: 14 }}>
                Join or create a band to open private band channels.
              </Text>
            </View>
          ) : isLoading ? (
            <ActivityIndicator color={colors.brandSecondary} style={{ marginTop: 32 }} />
          ) : error ? (
            <View
              style={[
                styles.emptyCard,
                { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
              ]}
            >
              <Text style={{ color: colors.statusDanger, fontSize: 13 }}>
                Could not load band channels.
              </Text>
              <Button label={en.states.retry} variant="secondary" onPress={() => refetch()} />
            </View>
          ) : channelTab === 'events' ? (
            /* Events discussion thread list */
            <ScrollView contentContainerStyle={styles.feedContent}>
              {eventConvs.length === 0 ? (
                <View
                  style={[
                    styles.emptyCard,
                    { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
                  ]}
                >
                  <Text style={{ color: colors.textMuted, fontSize: 13 }}>
                    No event discussions yet. Every rehearsal or gig creates its own thread.
                  </Text>
                </View>
              ) : (
                eventConvs.map((conv) => (
                  <Pressable
                    key={conv.conversation_id}
                    onPress={() => router.push(`/messages/${conv.conversation_id}`)}
                    style={[
                      styles.eventThreadCard,
                      { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
                    ]}
                  >
                    <View style={styles.rowBetween}>
                      <Text style={{ color: colors.brandSecondary, fontSize: 11, fontWeight: '700' }}>
                        Event discussion
                      </Text>
                      {conv.last_message_at ? (
                        <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                          {formatShortDate(conv.last_message_at)}
                        </Text>
                      ) : null}
                    </View>
                    <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '700' }}>
                      {conv.title ?? 'Event thread'}
                    </Text>
                    <Text style={{ color: colors.textMuted, fontSize: 12 }} numberOfLines={2}>
                      {conv.last_message_body ?? 'Tap to open event discussion.'}
                    </Text>
                  </Pressable>
                ))
              )}
            </ScrollView>
          ) : (
            /* General & Announcements inline feed matching Figma 05.1 */
            <>
              <ScrollView
                style={{ flex: 1 }}
                contentContainerStyle={styles.feedContent}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="interactive"
                automaticallyAdjustKeyboardInsets
              >
                {/* Pinned Announcement Violet Card (Figma 05.1) */}
                {channelTab === 'general' && announcementsConv?.last_message_body ? (
                  <Pressable
                    onPress={() => setChannelTab('announcements')}
                    style={[
                      styles.pinnedCard,
                      {
                        backgroundColor: 'rgba(46, 28, 79, 0.85)',
                        borderColor: primitives.violet500,
                      },
                    ]}
                  >
                    <Text style={{ color: primitives.violet300, fontSize: 11, fontWeight: '700' }}>
                      Pinned announcement
                    </Text>
                    <Text style={{ color: colors.textPrimary, fontSize: 13, lineHeight: 19 }}>
                      {announcementsConv.last_message_body}
                    </Text>
                  </Pressable>
                ) : null}

                {/* System Poll Banner (Figma 05.1 teal bar) */}
                {channelTab === 'general' && openPoll ? (
                  <Pressable
                    onPress={() => router.push(`/poll/${openPoll.id}`)}
                    style={[
                      styles.systemBanner,
                      { backgroundColor: primitives.cyan900, borderColor: 'rgba(70,187,202,0.5)' },
                    ]}
                  >
                    <Text
                      style={{ color: primitives.cyan300, fontSize: 12, fontWeight: '700' }}
                      numberOfLines={1}
                    >
                      System: {openPoll.title} is open → Tap to vote
                    </Text>
                  </Pressable>
                ) : null}

                {msgsLoading ? (
                  <ActivityIndicator color={colors.brandSecondary} />
                ) : feedMessages.length === 0 ? (
                  <View
                    style={[
                      styles.emptyCard,
                      { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
                    ]}
                  >
                    <Text style={{ color: colors.textMuted, fontSize: 13 }}>
                      No messages in {channelTab === 'announcements' ? 'Announcements' : 'General'}{' '}
                      yet. Say hello to {activeBand.band.name}!
                    </Text>
                  </View>
                ) : (
                  feedMessages.map((msg) => {
                    const isMine = msg.sender_id === userId;
                    const senderName = isMine
                      ? 'You'
                      : msg.sender
                      ? `${msg.sender.first_name} ${msg.sender.last_name}`.trim()
                      : 'Bandmate';
                    const timeStr = new Date(msg.created_at).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    });

                    return (
                      <Pressable
                        key={msg.id}
                        onPress={() =>
                          activeFeedConv
                            ? router.push(`/messages/${activeFeedConv.conversation_id}`)
                            : null
                        }
                        style={[
                          styles.bubbleCard,
                          isMine
                            ? {
                                backgroundColor: 'rgba(71, 26, 50, 0.72)',
                                borderColor: colors.brandPrimary,
                              }
                            : {
                                backgroundColor: colors.bgSurface,
                                borderColor: colors.borderSubtle,
                              },
                        ]}
                      >
                        <Text
                          style={{
                            color: isMine ? primitives.magenta300 : colors.brandSecondary,
                            fontSize: 11,
                            fontWeight: '700',
                          }}
                        >
                          {senderName} • {timeStr}
                        </Text>
                        <Text style={{ color: colors.textPrimary, fontSize: 14, lineHeight: 20 }}>
                          {msg.body}
                        </Text>
                        {msg.reactions && msg.reactions.length > 0 ? (
                          <Text style={{ color: primitives.yellow300, fontSize: 11, fontWeight: '700' }}>
                            Reactions: {msg.reactions.length}
                          </Text>
                        ) : null}
                      </Pressable>
                    );
                  })
                )}
              </ScrollView>

              {/* Inline Composer Pill (Figma 05.1: Message General chat... + Magenta Send) */}
              {canCompose ? (
                <View
                  style={[
                    styles.composerBar,
                    { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
                  ]}
                >
                  <TextInput
                    value={draftBody}
                    onChangeText={setDraftBody}
                    placeholder={
                      channelTab === 'announcements'
                        ? 'Post band announcement...'
                        : 'Message General chat...'
                    }
                    placeholderTextColor={colors.textMuted}
                    style={[styles.composerInput, { color: colors.textPrimary }]}
                    returnKeyType="send"
                    onSubmitEditing={() => {
                      if (draftBody.trim() && !sendMutation.isPending) sendMutation.mutate();
                    }}
                  />
                  <Pressable
                    onPress={() => sendMutation.mutate()}
                    disabled={!draftBody.trim() || sendMutation.isPending}
                    style={[
                      styles.sendPill,
                      {
                        backgroundColor: draftBody.trim()
                          ? colors.brandPrimary
                          : colors.bgInteractive,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: draftBody.trim() ? primitives.white : colors.textMuted,
                        fontSize: 12,
                        fontWeight: '700',
                      }}
                    >
                      {sendMutation.isPending ? '...' : 'Send'}
                    </Text>
                  </Pressable>
                </View>
              ) : channelTab === 'announcements' ? (
                <View style={styles.readOnlyNote}>
                  <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                    Only band owners and admins can post to Announcements.
                  </Text>
                </View>
              ) : null}
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { flex: 1, paddingHorizontal: spacing.lg, paddingTop: 44, paddingBottom: 100, gap: 12 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  h1: { fontSize: 24, fontWeight: '800', letterSpacing: -0.4 },
  bandPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.full,
    borderWidth: 1,
    maxWidth: 160,
  },
  alertPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.full,
  },
  channelRow: { flexDirection: 'row', gap: 8 },
  channelPill: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  feedContent: { gap: 10, paddingBottom: 12 },
  pinnedCard: {
    borderRadius: 16,
    borderWidth: 1.25,
    padding: 14,
    gap: 4,
  },
  systemBanner: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  bubbleCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 5,
  },
  eventThreadCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 4,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  emptyCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  composerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radii.full,
    borderWidth: 1,
    paddingLeft: 16,
    paddingRight: 6,
    paddingVertical: 6,
    gap: 8,
  },
  composerInput: { flex: 1, fontSize: 14, paddingVertical: 6 },
  sendPill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: radii.full,
  },
  readOnlyNote: { alignItems: 'center', paddingVertical: 6 },
});
