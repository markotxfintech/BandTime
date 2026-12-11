// BandTime Phase 3 Typed Supabase API Layer
// Band Messaging Channels, Realtime Thread Subscriptions, Notification Centre & Preferences
import { supabase } from '@/lib/supabase';
import { triggerPushDispatch } from '@/lib/pushNotifications';
import type {
  AppNotification,
  ChatMessage,
  ConversationSummary,
  DevicePlatform,
  NotificationPreferences,
} from '@/types/database';

// =========================================================================
// Conversations & Messages
// =========================================================================

export async function fetchBandConversations(bandId: string): Promise<ConversationSummary[]> {
  const { data, error } = await supabase.rpc('get_band_conversations_with_unread', {
    p_band_id: bandId,
  });
  if (error) throw error;
  return (data ?? []) as ConversationSummary[];
}

export async function fetchConversationInfo(conversationId: string): Promise<{
  id: string;
  band_id: string;
  conversation_type: ConversationSummary['conversation_type'];
  event_id: string | null;
  title: string | null;
}> {
  const { data, error } = await supabase
    .from('conversations')
    .select('id, band_id, conversation_type, event_id, title')
    .eq('id', conversationId)
    .single();
  if (error) throw error;
  return data;
}

export async function fetchConversationMessages(
  conversationId: string,
  limit = 50
): Promise<ChatMessage[]> {
  const { data, error } = await supabase
    .from('messages')
    .select(
      '*, sender:profiles!messages_sender_id_fkey(first_name, last_name, nickname), reactions:message_reactions(message_id, user_id, emoji)'
    )
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as unknown as ChatMessage[];
}

export async function sendMessage(params: {
  bandId: string;
  conversationId: string;
  senderId: string;
  body: string;
  replyToMessageId?: string | null;
}): Promise<ChatMessage> {
  const { data, error } = await supabase
    .from('messages')
    .insert({
      band_id: params.bandId,
      conversation_id: params.conversationId,
      sender_id: params.senderId,
      body: params.body.trim(),
      reply_to_message_id: params.replyToMessageId ?? null,
    })
    .select('*')
    .single();
  if (error) throw error;
  triggerPushDispatch();
  return data as ChatMessage;
}

export async function toggleMessageReaction(params: {
  bandId: string;
  conversationId: string;
  messageId: string;
  userId: string;
  emoji: string;
  alreadyReacted: boolean;
}): Promise<void> {
  if (params.alreadyReacted) {
    const { error } = await supabase
      .from('message_reactions')
      .delete()
      .eq('message_id', params.messageId)
      .eq('user_id', params.userId)
      .eq('emoji', params.emoji);
    if (error) throw error;
  } else {
    const { error } = await supabase.from('message_reactions').insert({
      band_id: params.bandId,
      conversation_id: params.conversationId,
      message_id: params.messageId,
      user_id: params.userId,
      emoji: params.emoji,
    });
    if (error) throw error;
  }
}

export async function toggleMessagePin(messageId: string, pinned: boolean): Promise<ChatMessage> {
  const { data, error } = await supabase.rpc('toggle_message_pin', {
    p_message_id: messageId,
    p_pinned: pinned,
  });
  if (error) throw error;
  triggerPushDispatch();
  return data as ChatMessage;
}

export async function softDeleteMessage(messageId: string): Promise<ChatMessage> {
  const { data, error } = await supabase.rpc('soft_delete_message', {
    p_message_id: messageId,
  });
  if (error) throw error;
  triggerPushDispatch();
  return data as ChatMessage;
}

export async function updateMessageBody(messageId: string, body: string): Promise<ChatMessage> {
  const trimmed = body.trim();
  if (!trimmed) throw new Error('Message cannot be empty');
  const { data, error } = await supabase
    .from('messages')
    .update({ body: trimmed, edited_at: new Date().toISOString() })
    .eq('id', messageId)
    .select('*')
    .single();
  if (error) throw error;
  triggerPushDispatch();
  return data as ChatMessage;
}

export async function fetchMyLinkedEventIds(
  userId: string,
  eventIds: string[]
): Promise<string[]> {
  if (eventIds.length === 0) return [];
  const { data, error } = await supabase
    .from('event_participants')
    .select('event_id')
    .eq('user_id', userId)
    .in('event_id', eventIds);
  if (error) throw error;
  return ((data ?? []) as { event_id: string }[]).map((r) => r.event_id);
}

export async function markConversationRead(
  conversationId: string,
  lastReadMessageId?: string | null
): Promise<void> {
  const { error } = await supabase.rpc('mark_conversation_read', {
    p_conversation_id: conversationId,
    p_last_read_message_id: lastReadMessageId ?? null,
  });
  if (error) throw error;
}

export function subscribeToConversation(conversationId: string, onChange: () => void) {
  const channel = supabase
    .channel(`conv:${conversationId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'messages',
        filter: `conversation_id=eq.${conversationId}`,
      },
      onChange
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'message_reactions',
        filter: `conversation_id=eq.${conversationId}`,
      },
      onChange
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

// =========================================================================
// Notifications, Preferences & Push Tokens
// =========================================================================

export async function fetchNotifications(userId: string, limit = 50): Promise<AppNotification[]> {
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as AppNotification[];
}

export async function markNotificationsRead(notificationIds?: string[] | null): Promise<number> {
  const { data, error } = await supabase.rpc('mark_notifications_read', {
    p_notification_ids: notificationIds ?? null,
  });
  if (error) throw error;
  return (data ?? 0) as number;
}

export async function fetchNotificationPreferences(
  userId: string,
  bandId: string | null
): Promise<NotificationPreferences | null> {
  let query = supabase.from('notification_preferences').select('*').eq('user_id', userId);
  query = bandId ? query.eq('band_id', bandId) : query.is('band_id', null);
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  return (data as NotificationPreferences | null) ?? null;
}

export async function saveNotificationPreferences(params: {
  userId: string;
  bandId: string | null;
  pushEnabled: boolean;
  chatMuted: boolean;
  criticalAlertsEnabled: boolean;
  pollNotificationsEnabled: boolean;
  eventNotificationsEnabled: boolean;
  setlistNotificationsEnabled: boolean;
  equipmentNotificationsEnabled: boolean;
}): Promise<NotificationPreferences> {
  const existing = await fetchNotificationPreferences(params.userId, params.bandId);
  const payload = {
    user_id: params.userId,
    band_id: params.bandId,
    push_enabled: params.pushEnabled,
    chat_muted: params.chatMuted,
    critical_alerts_enabled: params.criticalAlertsEnabled,
    poll_notifications_enabled: params.pollNotificationsEnabled,
    event_notifications_enabled: params.eventNotificationsEnabled,
    setlist_notifications_enabled: params.setlistNotificationsEnabled,
    equipment_notifications_enabled: params.equipmentNotificationsEnabled,
  };

  if (existing) {
    const { data, error } = await supabase
      .from('notification_preferences')
      .update(payload)
      .eq('id', existing.id)
      .select('*')
      .single();
    if (error) throw error;
    return data as NotificationPreferences;
  }

  const { data, error } = await supabase
    .from('notification_preferences')
    .insert(payload)
    .select('*')
    .single();
  if (error) throw error;
  return data as NotificationPreferences;
}

export async function registerDevicePushToken(params: {
  userId: string;
  expoPushToken: string;
  platform: DevicePlatform;
  deviceName?: string;
}): Promise<void> {
  const { error } = await supabase.from('device_tokens').upsert(
    {
      user_id: params.userId,
      expo_push_token: params.expoPushToken,
      platform: params.platform,
      device_name: params.deviceName ?? null,
      is_active: true,
      last_seen_at: new Date().toISOString(),
    },
    { onConflict: 'user_id,expo_push_token' }
  );
  if (error) throw error;
}

export async function deactivateDevicePushToken(
  userId: string,
  expoPushToken: string
): Promise<void> {
  const { error } = await supabase
    .from('device_tokens')
    .update({ is_active: false })
    .eq('user_id', userId)
    .eq('expo_push_token', expoPushToken);
  if (error) throw error;
}
