import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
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
import { SafeAreaView } from 'react-native-safe-area-context';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { useFocusEffect, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, ArchiveRestore, Pencil, Trash2, X } from 'lucide-react-native';
import { useBandContext, useI18n, useTheme } from '@/providers/AppProviders';
import { Button } from '@/components/Button';
import { ModalBackdrop, modalSurfaceColors } from '@/components/ModalBackdrop';
import { MESSAGE_REACTION_EMOJIS, MessageThreadView } from '@/components/MessageThreadView';
import { SwipeActionCard } from '@/components/SwipeActionCard';
import { fetchBandPolls } from '@/api/phase2';
import {
  fetchBandConversations,
  fetchConversationMessages,
  fetchMyLinkedEventIds,
  fetchNotifications,
  markConversationRead,
  sendMessage,
  softDeleteMessage,
  toggleMessageReaction,
  updateMessageBody,
} from '@/api/phase3';
import {
  getArchivedEventConvIds,
  setArchivedEventConvIds,
} from '@/lib/archivedChatsStorage';
import { queryKeys } from '@/lib/queryKeys';
import { formatShortDate } from '@/lib/scheduling';
import { primitives, radii, spacing } from '@/theme/tokens';
import type { ChatMessage } from '@/types/database';

type ChannelFilter = 'announcements' | 'general' | 'events';

export default function MessagesScreen() {
  const { colors } = useTheme();
  const { user, activeBand, activeBandId } = useBandContext();
  const { t, tr } = useI18n();
  const router = useRouter();
  const [isFocused, setIsFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      return () => setIsFocused(false);
    }, [])
  );
  const queryClient = useQueryClient();
  const userId = user?.id ?? null;

  const [channelTab, setChannelTab] = useState<ChannelFilter>('announcements');
  const [draftBody, setDraftBody] = useState('');
  const [archivedConvIds, setArchivedConvIds] = useState<string[]>([]);
  const [showArchivedEvents, setShowArchivedEvents] = useState(false);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [reactingAnnouncement, setReactingAnnouncement] = useState<ChatMessage | null>(null);
  const [customEmoji, setCustomEmoji] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const announcementsScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const edgeSwipeStartXRef = useRef(999);
  const edgeSwipeHandledRef = useRef(false);
  const isAdmin = activeBand?.role === 'owner' || activeBand?.role === 'admin';

  // Allow iOS-style left-edge swipe right to go back from Messages tab as well
  const edgeBackGesture = usePanGesture({
    disableReanimated: true,
    runOnJS: true,
    activeOffsetX: 24,
    failOffsetY: [-20, 20],
    onBegin: (event) => {
      edgeSwipeStartXRef.current = event.absoluteX;
      edgeSwipeHandledRef.current = false;
    },
    onUpdate: (event) => {
      if (
        !edgeSwipeHandledRef.current &&
        edgeSwipeStartXRef.current <= 32 &&
        event.translationX > 56
      ) {
        edgeSwipeHandledRef.current = true;
        if (router.canGoBack()) {
          router.back();
        } else {
          router.replace('/(tabs)');
        }
      }
    },
  });

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => {
      setKeyboardVisible(true);
    });
    const didShowSub = Keyboard.addListener('keyboardDidShow', () => {
      announcementsScrollRef.current?.scrollToEnd({ animated: true });
    });
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));
    return () => {
      showSub.remove();
      didShowSub.remove();
      hideSub.remove();
    };
  }, []);

  const handleRefresh = async () => {
    if (!userId) return;
    setRefreshing(true);
    try {
      await Promise.all([
        refetch(),
        activeBandId && activeFeedConv
          ? queryClient.refetchQueries({
              queryKey: queryKeys.conversationThread(
                userId,
                activeBandId,
                activeFeedConv.conversation_id
              ),
            })
          : Promise.resolve(),
        queryClient.refetchQueries({ queryKey: queryKeys.notifications(userId) }),
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (!userId) {
      setArchivedConvIds([]);
      return;
    }
    void getArchivedEventConvIds(userId).then(setArchivedConvIds);
  }, [userId]);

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
  const allEventConvs = useMemo(
    () => conversations.filter((c) => c.conversation_type === 'event_discussion'),
    [conversations]
  );

  const allEventIds = useMemo(
    () =>
      allEventConvs
        .map((c) => c.event_id)
        .filter((eid): eid is string => Boolean(eid))
        .sort(),
    [allEventConvs]
  );

  const { data: myLinkedEventIds = [] } = useQuery({
    queryKey: ['my-linked-event-ids', userId, allEventIds.join(',')],
    queryFn: () => fetchMyLinkedEventIds(userId!, allEventIds),
    enabled: Boolean(userId && allEventIds.length > 0),
  });

  // Only show event chats for events the user is linked to, sorted newest message first
  const linkedEventConvs = useMemo(() => {
    const linkedSet = new Set(myLinkedEventIds);
    return allEventConvs
      .filter((c) => Boolean(c.event_id && linkedSet.has(c.event_id)))
      .sort((a, b) => {
        const ta = a.last_message_at ? new Date(a.last_message_at).getTime() : 0;
        const tb = b.last_message_at ? new Date(b.last_message_at).getTime() : 0;
        return tb - ta;
      });
  }, [allEventConvs, myLinkedEventIds]);

  const archivedSet = useMemo(() => new Set(archivedConvIds), [archivedConvIds]);

  const activeEventConvs = useMemo(
    () => linkedEventConvs.filter((c) => !archivedSet.has(c.conversation_id)),
    [linkedEventConvs, archivedSet]
  );

  const archivedEventConvs = useMemo(
    () => linkedEventConvs.filter((c) => archivedSet.has(c.conversation_id)),
    [linkedEventConvs, archivedSet]
  );

  const toggleArchiveEventConv = (convId: string) => {
    if (!userId) return;
    setArchivedConvIds((prev) => {
      const next = prev.includes(convId) ? prev.filter((id) => id !== convId) : [...prev, convId];
      void setArchivedEventConvIds(userId, next);
      return next;
    });
  };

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

  const editMutation = useMutation({
    mutationFn: async () => {
      if (!editingMsg) throw new Error('No announcement selected');
      return updateMessageBody(editingMsg.id, editDraft);
    },
    onSuccess: () => {
      setEditError(null);
      setEditingMsg(null);
      setEditDraft('');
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
    onError: (err: Error) => setEditError(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (msgId: string) => softDeleteMessage(msgId),
    onSuccess: () => {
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
    onError: (err: Error) => Alert.alert('Could not delete announcement', err.message),
  });

  const announcementReactionMutation = useMutation({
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
    onSuccess: () => {
      if (userId && activeFeedConv && activeBandId) {
        queryClient.invalidateQueries({
          queryKey: queryKeys.conversationThread(
            userId,
            activeBandId,
            activeFeedConv.conversation_id
          ),
        });
      }
    },
  });

  // Mark Announcements read ONLY when the Messages tab is focused and Announcements is active
  useEffect(() => {
    if (!isFocused || channelTab !== 'announcements' || !announcementsConv || !userId || !activeBandId) return;
    const latest = feedMessages[feedMessages.length - 1];
    // Immediately clear unread dot optimistically so FloatingTabBar updates with zero delay
    queryClient.setQueryData<Array<{ conversation_id: string; unread_count: number }>>(
      queryKeys.bandConversations(userId, activeBandId),
      (prev) =>
        prev
          ? prev.map((c) =>
              c.conversation_id === announcementsConv.conversation_id
                ? { ...c, unread_count: 0 }
                : c
            )
          : prev
    );
    markConversationRead(announcementsConv.conversation_id, latest?.id ?? null)
      .then(() => {
        queryClient.invalidateQueries({
          queryKey: queryKeys.bandConversations(userId, activeBandId),
        });
      })
      .catch(() => {});
  }, [isFocused, channelTab, announcementsConv?.conversation_id, feedMessages.length, userId, activeBandId, queryClient]);

  const visibleFeedMessages = useMemo(
    () => feedMessages.filter((m) => !m.deleted_at),
    [feedMessages]
  );

  const unreadAlerts = notifications.filter((n) => !n.read_at).length;
  const openPoll = bandPolls.find((p) => p.status === 'open') ?? null;
  const canCompose =
    Boolean(activeFeedConv) && (channelTab === 'general' || (channelTab === 'announcements' && isAdmin));

  return (
    <GestureDetector gesture={edgeBackGesture}>
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={0}
      >
        <View style={[styles.container, { paddingBottom: keyboardVisible ? 8 : 76 }]}>
          {/* Top Back Button + Header matching Figma 05.1: Messages | Band Magenta Pill */}
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
            hitSlop={10}
            style={{ alignSelf: 'flex-start', paddingVertical: 2 }}
          >
            <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '700' }}>
              ← {tr('Back', 'Nazad')}
            </Text>
          </Pressable>
          <View style={styles.headerRow}>
            <Text style={[styles.h1, { color: colors.textPrimary }]}>{t.messages.title}</Text>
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

          {/* Channel Pills: Announcements (Admin) | General (All) | Events (Linked Members) */}
          <View style={styles.channelRow}>
            {(
              [
                {
                  id: 'announcements',
                  label:
                    announcementsConv && announcementsConv.unread_count > 0
                      ? `${t.messages.announcements} (${announcementsConv.unread_count})`
                      : t.messages.announcements,
                  hasUnread: (announcementsConv?.unread_count ?? 0) > 0,
                },
                {
                  id: 'general',
                  label:
                    generalConv && generalConv.unread_count > 0
                      ? `${tr('General', 'Opšte')} (${generalConv.unread_count})`
                      : tr('General', 'Opšte'),
                  hasUnread: (generalConv?.unread_count ?? 0) > 0,
                },
                {
                  id: 'events',
                  label:
                    activeEventConvs.length > 0
                      ? `${tr('Events', 'Događaji')} (${activeEventConvs.length})`
                      : tr('Events', 'Događaji'),
                  hasUnread: activeEventConvs.some((c) => (c.unread_count ?? 0) > 0),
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
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 6,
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
                  {ch.hasUnread ? (
                    <View
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: 4,
                        backgroundColor: primitives.coral500,
                        borderWidth: active ? 1 : 0,
                        borderColor: primitives.white,
                      }}
                    />
                  ) : null}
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
                {tr('Join or create a band to open private band channels.', 'Pridruži se bendu ili napravi novi da otvoriš kanale.')}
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
                {tr('Could not load band channels.', 'Nije moguće učitati kanale benda.')}
              </Text>
              <Button label={t.states.retry} variant="secondary" onPress={() => refetch()} />
            </View>
          ) : channelTab === 'events' ? (
            /* Events discussion thread list (linked members only, newest first, swipe to archive) */
            <ScrollView
              contentContainerStyle={styles.feedContent}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={handleRefresh}
                  tintColor={colors.brandSecondary}
                  colors={[colors.brandSecondary]}
                />
              }
            >
              {activeEventConvs.length === 0 ? (
                <View
                  style={[
                    styles.emptyCard,
                    { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
                  ]}
                >
                  <Text style={{ color: colors.textMuted, fontSize: 13 }}>
                    {archivedEventConvs.length > 0
                      ? tr('All your event chats are archived.', 'Svi razgovori događaja su arhivirani.')
                      : tr(
                          'No event discussions yet. Event chats appear here for events you are linked to.',
                          'Još nema razgovora za događaje. Ovde se prikazuju razgovori događaja u kojima učestvuješ.'
                        )}
                  </Text>
                </View>
              ) : (
                <>
                  <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                    {tr(
                      'Swipe left on a chat to archive it. Newest messages appear on top.',
                      'Prevuci ulevo da arhiviraš razgovor. Najnovije poruke su na vrhu.'
                    )}
                  </Text>
                  {activeEventConvs.map((conv) => (
                    <SwipeActionCard
                      key={conv.conversation_id}
                      rightAction={{
                        label: tr('Archive', 'Arhiviraj'),
                        backgroundColor: primitives.amber900,
                        textColor: primitives.amber400,
                        icon: <Archive size={17} color={primitives.amber400} />,
                        onPress: () => toggleArchiveEventConv(conv.conversation_id),
                      }}
                    >
                      <Pressable
                        onPress={() => router.push(`/messages/${conv.conversation_id}`)}
                        style={[
                          styles.eventThreadCard,
                          { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
                        ]}
                      >
                        <View style={styles.rowBetween}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Text style={{ color: colors.brandSecondary, fontSize: 11, fontWeight: '700' }}>
                              {tr('Event discussion', 'Razgovor događaja')}
                            </Text>
                            {(conv.unread_count ?? 0) > 0 ? (
                              <View
                                style={{
                                  width: 7,
                                  height: 7,
                                  borderRadius: 4,
                                  backgroundColor: primitives.coral500,
                                }}
                              />
                            ) : null}
                          </View>
                          {conv.last_message_at ? (
                            <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                              {formatShortDate(conv.last_message_at)}
                            </Text>
                          ) : null}
                        </View>
                        <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '700' }}>
                          {conv.title ?? tr('Event thread', 'Tema događaja')}
                        </Text>
                        <Text style={{ color: colors.textMuted, fontSize: 12 }} numberOfLines={2}>
                          {conv.last_message_body ?? tr('Tap to open event discussion.', 'Dodirni da otvoriš razgovor događaja.')}
                        </Text>
                      </Pressable>
                    </SwipeActionCard>
                  ))}
                </>
              )}

              {archivedEventConvs.length > 0 ? (
                <View style={{ gap: 10, marginTop: 6 }}>
                  <Pressable
                    onPress={() => setShowArchivedEvents((v) => !v)}
                    style={{
                      alignSelf: 'flex-start',
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 6,
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderRadius: radii.full,
                      borderWidth: 1,
                      borderColor: colors.borderSubtle,
                      backgroundColor: colors.bgSurface,
                    }}
                  >
                    <Archive size={13} color={colors.textMuted} />
                    <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                      {showArchivedEvents ? tr('Hide', 'Sakrij') : tr('Show', 'Prikaži')} {tr('archived', 'arhivirano')} ({archivedEventConvs.length})
                    </Text>
                  </Pressable>

                  {showArchivedEvents
                    ? archivedEventConvs.map((conv) => (
                        <SwipeActionCard
                          key={`archived-${conv.conversation_id}`}
                          leftAction={{
                            label: tr('Unarchive', 'Vrati'),
                            backgroundColor: primitives.cyan900,
                            textColor: primitives.cyan300,
                            icon: <ArchiveRestore size={17} color={primitives.cyan300} />,
                            onPress: () => toggleArchiveEventConv(conv.conversation_id),
                          }}
                        >
                          <Pressable
                            onPress={() => router.push(`/messages/${conv.conversation_id}`)}
                            style={[
                              styles.eventThreadCard,
                              {
                                backgroundColor: colors.bgSurface,
                                borderColor: colors.borderSubtle,
                                opacity: 0.72,
                              },
                            ]}
                          >
                            <View style={styles.rowBetween}>
                              <Text style={{ color: colors.textMuted, fontSize: 11, fontWeight: '700' }}>
                                {tr('Archived event chat • Swipe right to restore', 'Arhiviran razgovor • Prevuci udesno za vraćanje')}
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
                        </SwipeActionCard>
                      ))
                    : null}
                </View>
              ) : null}
            </ScrollView>
          ) : channelTab === 'general' && generalConv && activeBandId ? (
            /* General discussion: full single-tier chat identical to Event discussion */
            <MessageThreadView
              conversationId={generalConv.conversation_id}
              bandId={activeBandId}
              conversationType="general"
              inTabBar
              topBanner={
                openPoll ? (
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
                      {tr('System:', 'Sistem:')} {openPoll.title} {tr('is open → Tap to vote', 'je otvoreno → Dodirni za glasanje')}
                    </Text>
                  </Pressable>
                ) : null
              }
            />
          ) : (
            /* Announcements inline feed (admin-only posts, swipe left for Edit + Delete) */
            <>
              <ScrollView
                ref={announcementsScrollRef}
                style={{ flex: 1 }}
                contentContainerStyle={styles.feedContent}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="interactive"
                onLayout={() => announcementsScrollRef.current?.scrollToEnd({ animated: false })}
                onContentSizeChange={() =>
                  announcementsScrollRef.current?.scrollToEnd({ animated: false })
                }
                refreshControl={
                  <RefreshControl
                    refreshing={refreshing}
                    onRefresh={handleRefresh}
                    tintColor={colors.brandSecondary}
                    colors={[colors.brandSecondary]}
                  />
                }
              >
                {channelTab === 'announcements' && isAdmin && visibleFeedMessages.length > 0 ? (
                  <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                    {tr(
                      'Swipe left on an announcement to edit or delete.',
                      'Prevuci obaveštenje ulevo za izmenu ili brisanje.'
                    )}
                  </Text>
                ) : null}

                {msgsLoading ? (
                  <ActivityIndicator color={colors.brandSecondary} />
                ) : visibleFeedMessages.length === 0 ? (
                  <View
                    style={[
                      styles.emptyCard,
                      { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
                    ]}
                  >
                    <Text style={{ color: colors.textMuted, fontSize: 13 }}>
                      {tr('No announcements yet.', 'Još nema obaveštenja.')}
                    </Text>
                  </View>
                ) : (
                  visibleFeedMessages.map((msg) => {
                    const isMine = msg.sender_id === userId;
                    const senderName = isMine
                      ? tr('You', 'Ti')
                      : msg.sender
                      ? `${msg.sender.first_name} ${msg.sender.last_name}`.trim()
                      : tr('Bandmate', 'Član benda');
                    const timeStr = new Date(msg.created_at).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    });
                    const canSwipeManageAnnouncement = channelTab === 'announcements' && isAdmin;

                    const groupedAnnReactions = Array.from(
                      (msg.reactions ?? []).reduce((acc, r) => {
                        const prev = acc.get(r.emoji) ?? { count: 0, active: false };
                        acc.set(r.emoji, {
                          count: prev.count + 1,
                          active: prev.active || r.user_id === userId,
                        });
                        return acc;
                      }, new Map<string, { count: number; active: boolean }>())
                    );

                    const card = (
                      <Pressable
                        onLongPress={() => {
                          setCustomEmoji('');
                          setReactingAnnouncement(msg);
                        }}
                        delayLongPress={260}
                        style={[
                          styles.bubbleCard,
                          {
                            backgroundColor: 'rgba(232, 225, 56, 0.11)',
                            borderColor: 'rgba(232, 225, 56, 0.5)',
                            paddingHorizontal: 12,
                            paddingVertical: 9,
                            gap: 4,
                          },
                        ]}
                      >
                        <View style={styles.rowBetween}>
                          <Text
                            style={{
                              color: primitives.yellow300,
                              fontSize: 11,
                              fontWeight: '700',
                            }}
                          >
                            {senderName}
                          </Text>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            {msg.edited_at ? (
                              <View
                                style={{
                                  paddingHorizontal: 6,
                                  paddingVertical: 1,
                                  borderRadius: radii.full,
                                  backgroundColor: 'rgba(232, 225, 56, 0.2)',
                                }}
                              >
                                <Text style={{ color: primitives.yellow300, fontSize: 9.5, fontWeight: '700' }}>
                                  {tr('edited', 'izmenjeno')}
                                </Text>
                              </View>
                            ) : null}
                            <Text style={{ color: colors.textMuted, fontSize: 10 }}>{timeStr}</Text>
                          </View>
                        </View>
                        <Text style={{ color: colors.textPrimary, fontSize: 13.5, lineHeight: 18 }}>
                          {msg.body}
                        </Text>
                        {groupedAnnReactions.length > 0 ? (
                          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 2 }}>
                            {groupedAnnReactions.map(([emoji, info]) => (
                              <Pressable
                                key={emoji}
                                onPress={() => announcementReactionMutation.mutate({ msg, emoji })}
                                style={{
                                  paddingHorizontal: 6,
                                  paddingVertical: 2,
                                  borderRadius: radii.full,
                                  backgroundColor: info.active
                                    ? 'rgba(232, 225, 56, 0.24)'
                                    : colors.bgElevated,
                                  borderWidth: 1,
                                  borderColor: info.active ? primitives.yellow300 : 'transparent',
                                }}
                              >
                                <Text style={{ fontSize: 11, color: colors.textPrimary }}>
                                  {emoji} {info.count}
                                </Text>
                              </Pressable>
                            ))}
                          </View>
                        ) : null}
                      </Pressable>
                    );

                    if (!canSwipeManageAnnouncement) {
                      return <React.Fragment key={msg.id}>{card}</React.Fragment>;
                    }

                    return (
                      <SwipeActionCard
                        key={msg.id}
                        rightActions={[
                          {
                            label: 'Edit',
                            backgroundColor: primitives.cyan900,
                            textColor: primitives.cyan300,
                            icon: <Pencil size={15} color={primitives.cyan300} />,
                            onPress: () => {
                              setEditingMsg(msg);
                              setEditDraft(msg.body ?? '');
                              setEditError(null);
                            },
                          },
                          {
                            label: 'Delete',
                            backgroundColor: primitives.coral900,
                            textColor: primitives.coral400,
                            icon: <Trash2 size={15} color={primitives.coral400} />,
                            onPress: () => deleteMutation.mutate(msg.id),
                          },
                        ]}
                      >
                        {card}
                      </SwipeActionCard>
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
                    onFocus={() =>
                      setTimeout(
                        () => announcementsScrollRef.current?.scrollToEnd({ animated: true }),
                        120
                      )
                    }
                    placeholder={
                      channelTab === 'announcements'
                        ? tr('Post band announcement...', 'Objavi obaveštenje za bend...')
                        : tr('Message General chat...', 'Napiši poruku u opštem četu...')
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
                      {sendMutation.isPending ? '...' : t.messages.send}
                    </Text>
                  </Pressable>
                </View>
              ) : channelTab === 'announcements' ? (
                <View style={styles.readOnlyNote}>
                  <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                    {t.messages.announcementsReadOnly}
                  </Text>
                </View>
              ) : null}
            </>
          )}
        </View>
      </KeyboardAvoidingView>

      {/* Long-Press Emoji Picker for Announcements */}
      <Modal
        visible={Boolean(reactingAnnouncement)}
        transparent
        animationType="fade"
        onRequestClose={() => setReactingAnnouncement(null)}
      >
        <ModalBackdrop align="center" onPress={() => setReactingAnnouncement(null)}>
          <View
            style={{
              width: '100%',
              maxWidth: 360,
              borderRadius: 22,
              borderWidth: 1,
              padding: 16,
              gap: 12,
              backgroundColor: modalSurfaceColors.background,
              borderColor: modalSurfaceColors.border,
            }}
          >
            <View style={styles.rowBetween}>
              <Text style={{ color: primitives.neutral50, fontSize: 15, fontWeight: '800' }}>
                React to announcement
              </Text>
              <Pressable onPress={() => setReactingAnnouncement(null)} hitSlop={10}>
                <X size={18} color={primitives.neutral400} />
              </Pressable>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 6 }}>
              {MESSAGE_REACTION_EMOJIS.map((emoji) => (
                <Pressable
                  key={emoji}
                  onPress={() => {
                    if (reactingAnnouncement) {
                      announcementReactionMutation.mutate({ msg: reactingAnnouncement, emoji });
                    }
                    setReactingAnnouncement(null);
                  }}
                  style={{
                    flex: 1,
                    height: 44,
                    borderRadius: radii.md,
                    backgroundColor: modalSurfaceColors.inputBg,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text style={{ fontSize: 22 }}>{emoji}</Text>
                </Pressable>
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <TextInput
                value={customEmoji}
                onChangeText={setCustomEmoji}
                placeholder="Or pick any OS emoji..."
                placeholderTextColor={primitives.neutral400}
                maxLength={8}
                style={{
                  flex: 1,
                  height: 40,
                  borderRadius: radii.md,
                  borderWidth: 1,
                  borderColor: modalSurfaceColors.subtleBorder,
                  backgroundColor: modalSurfaceColors.inputBg,
                  color: primitives.neutral50,
                  paddingHorizontal: 12,
                  fontSize: 14,
                }}
              />
              <Pressable
                disabled={!customEmoji.trim()}
                onPress={() => {
                  const chosen = customEmoji.trim();
                  if (reactingAnnouncement && chosen) {
                    announcementReactionMutation.mutate({
                      msg: reactingAnnouncement,
                      emoji: chosen,
                    });
                  }
                  setCustomEmoji('');
                  setReactingAnnouncement(null);
                }}
                style={{
                  height: 40,
                  paddingHorizontal: 14,
                  borderRadius: radii.md,
                  backgroundColor: customEmoji.trim()
                    ? colors.brandPrimary
                    : colors.bgInteractive,
                  justifyContent: 'center',
                  alignItems: 'center',
                }}
              >
                <Text
                  style={{
                    color: customEmoji.trim() ? primitives.white : colors.textMuted,
                    fontSize: 12,
                    fontWeight: '700',
                  }}
                >
                  Add
                </Text>
              </Pressable>
            </View>
          </View>
        </ModalBackdrop>
      </Modal>

      {/* Admin Modal: Edit Announcement */}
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
            <View style={styles.rowBetween}>
              <Text style={{ color: primitives.neutral50, fontSize: 17, fontWeight: '800' }}>
                Edit announcement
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
              placeholder="Update announcement..."
              placeholderTextColor={primitives.neutral400}
              multiline
              autoFocus
              style={{
                minHeight: 96,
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
    </SafeAreaView>
    </GestureDetector>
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
