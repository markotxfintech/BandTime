import React, { useEffect, useMemo, useState } from 'react';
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
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useBandContext, useTheme } from '@/providers/AppProviders';
import { BentoCard } from '@/components/BentoCard';
import { Button } from '@/components/Button';
import {
  fetchConversationInfo,
  fetchConversationMessages,
  markConversationRead,
  sendMessage,
  softDeleteMessage,
  subscribeToConversation,
  toggleMessagePin,
  toggleMessageReaction,
} from '@/api/phase3';
import { queryKeys } from '@/lib/queryKeys';
import { en } from '@/i18n/en';
import { radii, spacing } from '@/theme/tokens';
import type { ChatMessage } from '@/types/database';

const QUICK_EMOJIS = ['👍', '🔥', '🎸', '🥁'] as const;

export default function ConversationThreadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const { user, bands } = useBandContext();
  const router = useRouter();
  const queryClient = useQueryClient();
  const userId = user?.id ?? null;

  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);

  const { data: convInfo, isLoading: infoLoading, error: infoError } = useQuery({
    queryKey: ['conversation-info', id],
    queryFn: () => fetchConversationInfo(id!),
    enabled: Boolean(id && userId),
  });

  const {
    data: messages = [],
    isLoading: msgsLoading,
    refetch,
  } = useQuery({
    queryKey: ['conversation-messages', id],
    queryFn: () => fetchConversationMessages(id!),
    enabled: Boolean(id && userId && convInfo),
  });

  // Live Realtime updates scoped to this conversation (RLS enforced server-side)
  useEffect(() => {
    if (!id || !convInfo) return;
    return subscribeToConversation(id, () => {
      queryClient.invalidateQueries({ queryKey: ['conversation-messages', id] });
      if (userId) {
        queryClient.invalidateQueries({
          queryKey: queryKeys.bandConversations(userId, convInfo.band_id),
        });
      }
    });
  }, [id, convInfo?.band_id, userId, queryClient]);

  // Update high-water read cursor when opening or receiving messages
  useEffect(() => {
    if (!id || !convInfo || !userId) return;
    const latest = messages[messages.length - 1];
    markConversationRead(id, latest?.id ?? null)
      .then(() => {
        queryClient.invalidateQueries({
          queryKey: queryKeys.bandConversations(userId, convInfo.band_id),
        });
      })
      .catch(() => {});
  }, [id, convInfo?.band_id, messages.length, userId, queryClient]);

  const membership = bands.find((b) => b.band_id === convInfo?.band_id) ?? null;
  const isAdmin = membership?.role === 'owner' || membership?.role === 'admin';

  const canPost = useMemo(() => {
    if (!convInfo) return false;
    if (convInfo.conversation_type === 'system') return false;
    if (convInfo.conversation_type === 'announcements') return isAdmin;
    return true;
  }, [convInfo, isAdmin]);

  const pinnedMessages = useMemo(
    () => messages.filter((m) => m.is_pinned && !m.deleted_at),
    [messages]
  );

  const sendMutation = useMutation({
    mutationFn: () =>
      sendMessage({
        bandId: convInfo!.band_id,
        conversationId: id!,
        senderId: userId!,
        body: draft,
        replyToMessageId: replyTo?.id ?? null,
      }),
    onSuccess: () => {
      setDraft('');
      setReplyTo(null);
      refetch();
    },
    onError: (err: Error) => Alert.alert('Could not send message', err.message),
  });

  const reactionMutation = useMutation({
    mutationFn: ({ msg, emoji }: { msg: ChatMessage; emoji: string }) => {
      const alreadyReacted = (msg.reactions ?? []).some(
        (r) => r.user_id === userId && r.emoji === emoji
      );
      return toggleMessageReaction({
        bandId: msg.band_id,
        conversationId: msg.conversation_id,
        messageId: msg.id,
        userId: userId!,
        emoji,
        alreadyReacted,
      });
    },
    onSuccess: () => refetch(),
  });

  const pinMutation = useMutation({
    mutationFn: ({ msgId, nextPinned }: { msgId: string; nextPinned: boolean }) =>
      toggleMessagePin(msgId, nextPinned),
    onSuccess: () => refetch(),
    onError: (err: Error) => Alert.alert('Could not update pin', err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (msgId: string) => softDeleteMessage(msgId),
    onSuccess: () => refetch(),
    onError: (err: Error) => Alert.alert('Could not delete message', err.message),
  });

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={[styles.topBar, { borderBottomColor: colors.borderSubtle }]}>
          <Pressable onPress={() => router.back()}>
            <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '600' }}>
              ‹ Back
            </Text>
          </Pressable>
          <Text numberOfLines={1} style={[styles.title, { color: colors.textPrimary }]}>
            {convInfo?.title ?? en.messages.title}
          </Text>
          <View style={{ width: 40 }} />
        </View>

        {infoLoading || msgsLoading ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.brandSecondary} />
          </View>
        ) : infoError || !convInfo ? (
          <View style={styles.pad}>
            <BentoCard>
              <Text style={{ color: colors.statusDanger, fontSize: 14 }}>
                This conversation is unavailable or you no longer have access.
              </Text>
            </BentoCard>
          </View>
        ) : (
          <>
            {pinnedMessages.length > 0 ? (
              <View
                style={[
                  styles.pinnedBar,
                  { backgroundColor: colors.brandPrimarySubtle, borderBottomColor: colors.brandPrimary },
                ]}
              >
                <Text style={{ color: colors.brandPrimary, fontSize: 11, fontWeight: '700' }}>
                  {en.messages.pinnedBanner}
                </Text>
                <Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 12 }}>
                  {pinnedMessages[pinnedMessages.length - 1]?.body}
                </Text>
              </View>
            ) : null}

            <ScrollView contentContainerStyle={styles.thread}>
              {messages.length === 0 ? (
                <Text style={{ color: colors.textMuted, textAlign: 'center', marginTop: 24 }}>
                  No messages yet.
                </Text>
              ) : (
                messages.map((msg) => {
                  const isMine = msg.sender_id === userId;
                  const senderName = msg.sender
                    ? `${msg.sender.first_name} ${msg.sender.last_name}`
                    : 'BandTime';
                  const isDeleted = Boolean(msg.deleted_at);

                  return (
                    <View
                      key={msg.id}
                      style={[
                        styles.bubble,
                        {
                          alignSelf: isMine ? 'flex-end' : 'flex-start',
                          backgroundColor: isMine ? colors.brandVioletSubtle : colors.bgSurface,
                          borderColor: msg.is_pinned ? colors.brandPrimary : colors.borderSubtle,
                        },
                      ]}
                    >
                      <View style={styles.metaRow}>
                        <Text style={{ color: colors.brandSecondary, fontSize: 11, fontWeight: '700' }}>
                          {senderName}
                          {msg.is_pinned ? ' • Pinned' : ''}
                        </Text>
                        <Text style={{ color: colors.textMuted, fontSize: 10 }}>
                          {new Date(msg.created_at).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </Text>
                      </View>

                      <Text
                        style={{
                          color: isDeleted ? colors.textMuted : colors.textPrimary,
                          fontSize: 14,
                          fontStyle: isDeleted ? 'italic' : 'normal',
                        }}
                      >
                        {isDeleted ? en.messages.deletedMessage : msg.body ?? ''}
                      </Text>

                      {!isDeleted ? (
                        <View style={styles.actionsRow}>
                          {QUICK_EMOJIS.map((emoji) => {
                            const count = (msg.reactions ?? []).filter((r) => r.emoji === emoji).length;
                            const active = (msg.reactions ?? []).some(
                              (r) => r.emoji === emoji && r.user_id === userId
                            );
                            return (
                              <Pressable
                                key={emoji}
                                onPress={() => reactionMutation.mutate({ msg, emoji })}
                                style={[
                                  styles.emojiBtn,
                                  {
                                    backgroundColor: active
                                      ? colors.brandSecondarySubtle
                                      : colors.bgElevated,
                                  },
                                ]}
                              >
                                <Text style={{ fontSize: 11, color: colors.textPrimary }}>
                                  {emoji} {count > 0 ? count : ''}
                                </Text>
                              </Pressable>
                            );
                          })}
                          {canPost ? (
                            <Pressable onPress={() => setReplyTo(msg)} style={styles.miniAction}>
                              <Text style={{ color: colors.textMuted, fontSize: 11 }}>Reply</Text>
                            </Pressable>
                          ) : null}
                          {isAdmin ? (
                            <Pressable
                              onPress={() =>
                                pinMutation.mutate({ msgId: msg.id, nextPinned: !msg.is_pinned })
                              }
                              style={styles.miniAction}
                            >
                              <Text style={{ color: colors.brandPrimary, fontSize: 11 }}>
                                {msg.is_pinned ? 'Unpin' : 'Pin'}
                              </Text>
                            </Pressable>
                          ) : null}
                          {isMine || isAdmin ? (
                            <Pressable
                              onPress={() => deleteMutation.mutate(msg.id)}
                              style={styles.miniAction}
                            >
                              <Text style={{ color: colors.statusDanger, fontSize: 11 }}>Delete</Text>
                            </Pressable>
                          ) : null}
                        </View>
                      ) : null}
                    </View>
                  );
                })
              )}
            </ScrollView>

            {canPost ? (
              <View style={[styles.composerWrap, { borderTopColor: colors.borderSubtle }]}>
                {replyTo ? (
                  <View style={styles.replyBanner}>
                    <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 12, flex: 1 }}>
                      Replying to: {replyTo.body}
                    </Text>
                    <Pressable onPress={() => setReplyTo(null)}>
                      <Text style={{ color: colors.statusDanger, fontSize: 12, fontWeight: '700' }}>
                        Cancel
                      </Text>
                    </Pressable>
                  </View>
                ) : null}
                <View style={styles.composerRow}>
                  <TextInput
                    value={draft}
                    onChangeText={setDraft}
                    placeholder={en.messages.composerPlaceholder}
                    placeholderTextColor={colors.textMuted}
                    multiline
                    style={[
                      styles.input,
                      {
                        backgroundColor: colors.bgElevated,
                        borderColor: colors.borderDefault,
                        color: colors.textPrimary,
                      },
                    ]}
                  />
                  <Button
                    label={en.messages.send}
                    variant="gradient"
                    disabled={!draft.trim()}
                    loading={sendMutation.isPending}
                    onPress={() => sendMutation.mutate()}
                  />
                </View>
              </View>
            ) : (
              <View style={[styles.readOnlyBar, { borderTopColor: colors.borderSubtle }]}>
                <Text style={{ color: colors.textMuted, fontSize: 12, textAlign: 'center' }}>
                  {convInfo.conversation_type === 'announcements'
                    ? en.messages.announcementsReadOnly
                    : en.messages.systemReadOnly}
                </Text>
              </View>
            )}
          </>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  pad: { padding: spacing.lg },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
  },
  title: { fontSize: 16, fontWeight: '700', flex: 1, textAlign: 'center' },
  pinnedBar: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    gap: 2,
  },
  thread: { padding: spacing.lg, gap: spacing.md, paddingBottom: 24 },
  bubble: {
    maxWidth: '88%',
    padding: spacing.md,
    borderRadius: radii.lg,
    borderWidth: 1,
    gap: 6,
  },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginTop: 2 },
  emojiBtn: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: radii.full },
  miniAction: { paddingHorizontal: 4, paddingVertical: 2 },
  composerWrap: { padding: spacing.md, borderTopWidth: 1, gap: spacing.xs },
  replyBanner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  composerRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    maxHeight: 100,
    fontSize: 14,
  },
  readOnlyBar: { padding: spacing.md, borderTopWidth: 1 },
});
