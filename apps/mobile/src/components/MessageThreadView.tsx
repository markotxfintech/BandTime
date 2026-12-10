import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';
import { Pencil, Pin, PinOff, Reply, Trash2, X } from 'lucide-react-native';
import { useBandContext, useTheme } from '@/providers/AppProviders';
import { Button } from '@/components/Button';
import { ModalBackdrop, modalSurfaceColors } from '@/components/ModalBackdrop';
import { SwipeActionCard, type SwipeActionConfig } from '@/components/SwipeActionCard';
import {
  fetchConversationMessages,
  markConversationRead,
  sendMessage,
  softDeleteMessage,
  subscribeToConversation,
  toggleMessagePin,
  toggleMessageReaction,
  updateMessageBody,
} from '@/api/phase3';
import { queryKeys } from '@/lib/queryKeys';
import { en } from '@/i18n/en';
import { gradients, primitives, radii, spacing } from '@/theme/tokens';
import type { ChatMessage, ConversationType } from '@/types/database';

export const MESSAGE_REACTION_EMOJIS = ['👍', '👎', '🔥', '🙏', '🥁', '💰'] as const;
const EDIT_WINDOW_MS = 60 * 60 * 1000; // 60 minutes

export function isWithinEditWindow(createdAt: string, nowMs = Date.now()): boolean {
  const createdMs = new Date(createdAt).getTime();
  if (Number.isNaN(createdMs)) return false;
  return nowMs - createdMs <= EDIT_WINDOW_MS;
}

interface MessageThreadViewProps {
  conversationId: string;
  bandId: string;
  conversationType: ConversationType;
  /** Optional banner rendered at the top of the scroll view (e.g. open poll banner) */
  topBanner?: React.ReactNode;
  /** Extra bottom padding for composer when nested inside a tab with FloatingTabBar */
  inTabBar?: boolean;
}

export function MessageThreadView({
  conversationId,
  bandId,
  conversationType,
  topBanner,
  inTabBar = false,
}: MessageThreadViewProps) {
  const { colors } = useTheme();
  const { user, bands } = useBandContext();
  const queryClient = useQueryClient();
  const [isFocused, setIsFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      return () => setIsFocused(false);
    }, [])
  );
  const userId = user?.id ?? null;

  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const scrollToLatest = (animated = true) => {
    setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated });
    }, 100);
  };

  useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidShow', () => {
      scrollRef.current?.scrollToEnd({ animated: true });
    });
    return () => sub.remove();
  }, []);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refetch();
      if (userId) {
        await queryClient.refetchQueries({
          queryKey: queryKeys.bandConversations(userId, bandId),
        });
      }
    } finally {
      setRefreshing(false);
    }
  };

  const {
    data: messages = [],
    isLoading: msgsLoading,
    refetch,
  } = useQuery({
    queryKey: ['conversation-messages', conversationId],
    queryFn: () => fetchConversationMessages(conversationId),
    enabled: Boolean(conversationId && userId),
  });

  // Live Realtime updates scoped to this conversation (RLS enforced server-side)
  useEffect(() => {
    if (!conversationId) return;
    return subscribeToConversation(conversationId, () => {
      queryClient.invalidateQueries({ queryKey: ['conversation-messages', conversationId] });
      if (userId) {
        queryClient.invalidateQueries({
          queryKey: queryKeys.bandConversations(userId, bandId),
        });
      }
    });
  }, [conversationId, bandId, userId, queryClient]);

  // Update high-water read cursor ONLY when this screen/tab is actually focused!
  useEffect(() => {
    if (!isFocused || !conversationId || !userId) return;
    const latest = messages[messages.length - 1];
    markConversationRead(conversationId, latest?.id ?? null)
      .then(() => {
        queryClient.invalidateQueries({
          queryKey: queryKeys.bandConversations(userId, bandId),
        });
      })
      .catch(() => {});
  }, [isFocused, conversationId, bandId, messages.length, userId, queryClient]);

  const membership = bands.find((b) => b.band_id === bandId) ?? null;
  const isAdmin = membership?.role === 'owner' || membership?.role === 'admin';

  const canPost = useMemo(() => {
    if (conversationType === 'system') return false;
    if (conversationType === 'announcements') return isAdmin;
    return true;
  }, [conversationType, isAdmin]);

  const pinnedMessages = useMemo(
    () =>
      messages
        .filter((m) => m.is_pinned && !m.deleted_at)
        .sort((a, b) => {
          const ta = a.pinned_at ? new Date(a.pinned_at).getTime() : new Date(a.created_at).getTime();
          const tb = b.pinned_at ? new Date(b.pinned_at).getTime() : new Date(b.created_at).getTime();
          return tb - ta;
        }),
    [messages]
  );

  const messagesById = useMemo(() => {
    const map = new Map<string, ChatMessage>();
    for (const m of messages) map.set(m.id, m);
    return map;
  }, [messages]);

  const invalidateThread = () => {
    queryClient.invalidateQueries({ queryKey: ['conversation-messages', conversationId] });
    if (userId) {
      queryClient.invalidateQueries({
        queryKey: queryKeys.bandConversations(userId, bandId),
      });
    }
  };

  const sendMutation = useMutation({
    mutationFn: () =>
      sendMessage({
        bandId,
        conversationId,
        senderId: userId!,
        body: draft,
        replyToMessageId: replyTo?.id ?? null,
      }),
    onSuccess: () => {
      setDraft('');
      setReplyTo(null);
      invalidateThread();
      refetch();
      scrollToLatest(true);
    },
    onError: (err: Error) => Alert.alert('Could not send message', err.message),
  });

  const editMutation = useMutation({
    mutationFn: async () => {
      if (!editingMsg) throw new Error('No message selected');
      if (!isWithinEditWindow(editingMsg.created_at)) {
        throw new Error('Messages can only be edited within 60 minutes of sending.');
      }
      return updateMessageBody(editingMsg.id, editDraft);
    },
    onSuccess: () => {
      setEditError(null);
      setEditingMsg(null);
      setEditDraft('');
      invalidateThread();
      refetch();
    },
    onError: (err: Error) => setEditError(err.message),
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
    mutationFn: async ({ msgId, nextPinned }: { msgId: string; nextPinned: boolean }) => {
      if (nextPinned) {
        // Unpin any currently pinned message(s) so the newly pinned message becomes the active pin
        const otherPinned = messages.filter((m) => m.is_pinned && !m.deleted_at && m.id !== msgId);
        for (const prev of otherPinned) {
          await toggleMessagePin(prev.id, false);
        }
      }
      return toggleMessagePin(msgId, nextPinned);
    },
    onSuccess: () => {
      invalidateThread();
      refetch();
    },
    onError: (err: Error) => Alert.alert('Could not update pin', err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (msgId: string) => softDeleteMessage(msgId),
    onSuccess: () => {
      invalidateThread();
      refetch();
    },
    onError: (err: Error) => Alert.alert('Could not delete message', err.message),
  });

  if (msgsLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.brandSecondary} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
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
            {pinnedMessages[0]?.body}
          </Text>
        </View>
      ) : null}

      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={[styles.thread, inTabBar && { paddingHorizontal: 0 }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        onLayout={() => scrollRef.current?.scrollToEnd({ animated: false })}
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={colors.brandSecondary}
            colors={[colors.brandSecondary]}
          />
        }
      >
        {topBanner}

        {messages.length === 0 ? (
          <Text style={{ color: colors.textMuted, textAlign: 'center', marginTop: 24 }}>
            No messages yet.
          </Text>
        ) : (
          <>
            <Text style={{ color: colors.textMuted, fontSize: 11 }}>
              Swipe right to reply/pin • Swipe left to edit (60m) or delete.
            </Text>
            {messages.map((msg) => {
              const isMine = msg.sender_id === userId;
              const senderName = isMine
                ? 'You'
                : msg.sender
                ? `${msg.sender.first_name} ${msg.sender.last_name}`.trim()
                : 'BandTime';
              const isDeleted = Boolean(msg.deleted_at);
              const canEdit = !isDeleted && (isMine || isAdmin) && isWithinEditWindow(msg.created_at);
              const canDelete = !isDeleted && (isMine || isAdmin);
              const parentMsg = msg.reply_to_message_id
                ? messagesById.get(msg.reply_to_message_id) ?? null
                : null;

              // Swipe right (left -> right) reveals LEFT tray: Reply + Pin
              const leftActions: SwipeActionConfig[] = [];
              if (!isDeleted && canPost) {
                leftActions.push({
                  label: 'Reply',
                  backgroundColor: primitives.cyan900,
                  textColor: primitives.cyan300,
                  icon: <Reply size={15} color={primitives.cyan300} />,
                  onPress: () => setReplyTo(msg),
                });
              }
              if (!isDeleted && isAdmin) {
                leftActions.push({
                  label: msg.is_pinned ? 'Unpin' : 'Pin',
                  backgroundColor: primitives.violet900,
                  textColor: primitives.violet300,
                  icon: msg.is_pinned ? (
                    <PinOff size={15} color={primitives.violet300} />
                  ) : (
                    <Pin size={15} color={primitives.violet300} />
                  ),
                  onPress: () =>
                    pinMutation.mutate({ msgId: msg.id, nextPinned: !msg.is_pinned }),
                });
              }

              // Swipe left (right -> left) reveals RIGHT tray: Edit + Delete
              const rightActions: SwipeActionConfig[] = [];
              if (canEdit) {
                rightActions.push({
                  label: 'Edit',
                  backgroundColor: primitives.cyan900,
                  textColor: primitives.cyan300,
                  icon: <Pencil size={15} color={primitives.cyan300} />,
                  onPress: () => {
                    setEditingMsg(msg);
                    setEditDraft(msg.body ?? '');
                    setEditError(null);
                  },
                });
              }
              if (canDelete) {
                rightActions.push({
                  label: 'Delete',
                  backgroundColor: primitives.coral900,
                  textColor: primitives.coral400,
                  icon: <Trash2 size={15} color={primitives.coral400} />,
                  onPress: () => deleteMutation.mutate(msg.id),
                });
              }

              return (
                <SwipeActionCard
                  key={msg.id}
                  enabled={!isDeleted && (leftActions.length > 0 || rightActions.length > 0)}
                  leftActions={leftActions}
                  rightActions={rightActions}
                  containerStyle={{
                    alignSelf: isMine ? 'flex-end' : 'flex-start',
                    maxWidth: '86%',
                    minWidth: '64%',
                  }}
                >
                  <View
                    style={[
                      styles.bubble,
                      {
                        backgroundColor: isMine
                          ? 'rgba(23, 74, 88, 0.78)'
                          : '#2B2640',
                        borderWidth: msg.is_pinned ? 1.5 : 0,
                        borderColor: msg.is_pinned ? colors.brandPrimary : 'transparent',
                      },
                    ]}
                  >
                    <View style={styles.metaRow}>
                      <Text
                        style={{
                          color: isMine ? primitives.cyan300 : colors.brandSecondary,
                          fontSize: 11,
                          fontWeight: '700',
                        }}
                      >
                        {senderName}
                        {msg.is_pinned ? ' • Pinned' : ''}
                      </Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        {msg.edited_at && !isDeleted ? (
                          <View
                            style={{
                              paddingHorizontal: 6,
                              paddingVertical: 1,
                              borderRadius: radii.full,
                              backgroundColor: colors.bgElevated,
                            }}
                          >
                            <Text style={{ color: colors.textMuted, fontSize: 9.5, fontWeight: '700' }}>
                              edited
                            </Text>
                          </View>
                        ) : null}
                        <Text style={{ color: colors.textMuted, fontSize: 10 }}>
                          {new Date(msg.created_at).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </Text>
                      </View>
                    </View>

                    {parentMsg && !isDeleted ? (
                      <View
                        style={{
                          borderLeftWidth: 2,
                          borderLeftColor: colors.brandSecondary,
                          paddingLeft: 8,
                          paddingVertical: 2,
                        }}
                      >
                        <Text
                          numberOfLines={1}
                          style={{ color: colors.textMuted, fontSize: 11 }}
                        >
                          Replying to: {parentMsg.deleted_at ? 'Deleted message' : parentMsg.body}
                        </Text>
                      </View>
                    ) : null}

                    <Text
                      style={{
                        color: isDeleted ? colors.textMuted : colors.textPrimary,
                        fontSize: 13.5,
                        lineHeight: 18,
                        fontStyle: isDeleted ? 'italic' : 'normal',
                      }}
                    >
                      {isDeleted ? en.messages.deletedMessage : msg.body ?? ''}
                    </Text>

                    {!isDeleted ? (
                      <View style={styles.actionsRow}>
                        {MESSAGE_REACTION_EMOJIS.map((emoji) => {
                          const count = (msg.reactions ?? []).filter(
                            (r) => r.emoji === emoji
                          ).length;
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
                                  borderColor: active ? colors.brandSecondary : 'transparent',
                                  borderWidth: 1,
                                },
                              ]}
                            >
                              <Text style={{ fontSize: 11, color: colors.textPrimary }}>
                                {emoji}
                                {count > 0 ? ` ${count}` : ''}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    ) : null}
                  </View>
                </SwipeActionCard>
              );
            })}
          </>
        )}
      </ScrollView>

      {canPost ? (
        <View
          style={[
            styles.composerWrap,
            { borderTopColor: colors.borderSubtle },
            inTabBar && { paddingHorizontal: 0, paddingBottom: 0, borderTopWidth: 0 },
          ]}
        >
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
              onFocus={() => scrollToLatest(true)}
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
            <Pressable
              disabled={!draft.trim() || sendMutation.isPending}
              onPress={() => sendMutation.mutate()}
              style={styles.sendBtnWrap}
            >
              {draft.trim() ? (
                <LinearGradient
                  colors={[...gradients.stageNeon]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.sendBtn}
                >
                  <Text style={{ color: primitives.white, fontSize: 13, fontWeight: '700' }}>
                    {sendMutation.isPending ? '...' : en.messages.send}
                  </Text>
                </LinearGradient>
              ) : (
                <View style={[styles.sendBtn, { backgroundColor: colors.bgInteractive }]}>
                  <Text style={{ color: colors.textMuted, fontSize: 13, fontWeight: '700' }}>
                    {sendMutation.isPending ? '...' : en.messages.send}
                  </Text>
                </View>
              )}
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={[styles.readOnlyBar, { borderTopColor: colors.borderSubtle }]}>
          <Text style={{ color: colors.textMuted, fontSize: 12, textAlign: 'center' }}>
            {conversationType === 'announcements'
              ? en.messages.announcementsReadOnly
              : en.messages.systemReadOnly}
          </Text>
        </View>
      )}

      {/* Edit Message Modal (60-minute window) */}
      <Modal
        visible={Boolean(editingMsg)}
        transparent
        animationType="fade"
        onRequestClose={() => setEditingMsg(null)}
      >
        <ModalBackdrop align="center" onPress={() => setEditingMsg(null)}>
          <View
            style={{
              width: '100%',
              maxWidth: 420,
              borderRadius: 22,
              borderWidth: 1,
              padding: 18,
              gap: 12,
              backgroundColor: modalSurfaceColors.background,
              borderColor: modalSurfaceColors.border,
            }}
          >
            <View style={styles.metaRow}>
              <Text style={{ color: primitives.neutral50, fontSize: 17, fontWeight: '800' }}>
                Edit message
              </Text>
              <Pressable onPress={() => setEditingMsg(null)} hitSlop={10}>
                <X size={20} color={primitives.neutral400} />
              </Pressable>
            </View>

            {editError ? (
              <View
                style={{
                  backgroundColor: primitives.coral900,
                  borderColor: primitives.coral500,
                  borderWidth: 1,
                  borderRadius: radii.md,
                  padding: 10,
                }}
              >
                <Text style={{ color: primitives.coral400, fontSize: 12, fontWeight: '600' }}>
                  {editError}
                </Text>
              </View>
            ) : null}

            <TextInput
              value={editDraft}
              onChangeText={setEditDraft}
              placeholder="Edit your message..."
              placeholderTextColor={primitives.neutral400}
              multiline
              autoFocus
              style={{
                minHeight: 88,
                borderRadius: radii.md,
                borderWidth: 1,
                borderColor: modalSurfaceColors.subtleBorder,
                backgroundColor: modalSurfaceColors.inputBg,
                color: primitives.neutral50,
                padding: 12,
                fontSize: 14,
                textAlignVertical: 'top',
              }}
            />

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Button label="Cancel" variant="secondary" onPress={() => setEditingMsg(null)} />
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  label="Save"
                  variant="primary"
                  loading={editMutation.isPending}
                  onPress={() => editMutation.mutate()}
                />
              </View>
            </View>
          </View>
        </ModalBackdrop>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  pinnedBar: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderRadius: radii.md,
    gap: 2,
    marginBottom: 8,
  },
  thread: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, gap: 8, paddingBottom: 18 },
  bubble: {
    width: '100%',
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: radii.lg,
    gap: 3,
  },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md },
  actionsRow: { flexDirection: 'row', flexWrap: 'nowrap', gap: 4, alignItems: 'center', marginTop: 3 },
  emojiBtn: { paddingHorizontal: 5, paddingVertical: 2, borderRadius: radii.full },
  composerWrap: { padding: spacing.md, borderTopWidth: 1, gap: spacing.xs },
  replyBanner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  composerRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  input: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    maxHeight: 100,
    fontSize: 14,
  },
  sendBtnWrap: {
    borderRadius: radii.md,
    overflow: 'hidden',
  },
  sendBtn: {
    height: 44,
    paddingHorizontal: 18,
    borderRadius: radii.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  readOnlyBar: { padding: spacing.md, borderTopWidth: 1 },
});
