import React, { useEffect, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  fetchBandConversations,
  fetchNotifications,
  markNotificationsRead,
} from '@/api/phase3';
import { queryKeys } from '@/lib/queryKeys';
interface FloatingTabBarProps {
  state: {
    index: number;
    routes: ReadonlyArray<{ key: string; name: string }>;
  };
  navigateToTab?: (routeKey: string) => void;
  emitter?: {
    emit: (options: {
      type: 'tabPress';
      target: string;
      canPreventDefault: true;
    }) => { defaultPrevented?: boolean };
  };
  navigation?: {
    emit: (event: { type: 'tabPress'; target: string; canPreventDefault: true }) => {
      defaultPrevented?: boolean;
    };
    navigate: (name: string) => void;
  };
}
import { LinearGradient } from 'expo-linear-gradient';
import { BarChart3, Calendar, Home, LayoutGrid, MessageCircle } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { gradients, primitives, radii } from '@/theme/tokens';
import { useBandContext, useI18n, useTheme } from '@/providers/AppProviders';

const TAB_META: Record<string, { label: string; Icon: typeof Home }> = {
  index: { label: 'Home', Icon: Home },
  calendar: { label: 'Calendar', Icon: Calendar },
  polls: { label: 'Polls', Icon: BarChart3 },
  messages: { label: 'Messages', Icon: MessageCircle },
  more: { label: 'More', Icon: LayoutGrid },
};

/**
 * BandTime Floating Pill Bottom Tab Bar (Figma 07. UX Patterns — 13:135)
 */
export function FloatingTabBar({
  state,
  navigateToTab,
  emitter,
  navigation,
}: FloatingTabBarProps) {
  const { colors } = useTheme();
  const { user, activeBandId } = useBandContext();
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const userId = user?.id ?? null;

  const { data: notifications = [] } = useQuery({
    queryKey: userId ? queryKeys.notifications(userId) : ['anon', 'notifications'],
    queryFn: () => fetchNotifications(userId!, 50),
    enabled: Boolean(userId),
    staleTime: 5_000,
    refetchInterval: 10_000,
    refetchIntervalInBackground: false,
  });

  const { data: conversations = [] } = useQuery({
    queryKey:
      userId && activeBandId
        ? queryKeys.bandConversations(userId, activeBandId)
        : ['anon', 'conversations'],
    queryFn: () => fetchBandConversations(activeBandId!),
    enabled: Boolean(userId && activeBandId),
    staleTime: 5_000,
    refetchInterval: 10_000,
    refetchIntervalInBackground: false,
  });

  const unreadNotifsByTab = useMemo(() => {
    const unread = notifications.filter((n) => !n.read_at);
    const matchIds = (keywords: string[]) =>
      unread
        .filter((n) => {
          const haystack = `${n.category ?? ''} ${n.entity_type ?? ''}`.toLowerCase();
          return keywords.some((kw) => haystack.includes(kw));
        })
        .map((n) => n.id);

    return {
      calendar: matchIds(['event', 'rsvp', 'proposal']),
      polls: matchIds(['poll']),
      messages: matchIds(['message', 'chat', 'announcement']),
    };
  }, [notifications]);

  const tabHasBadge = useMemo<Record<string, boolean>>(() => {
    const hasUnreadMessages = conversations.some(
      (c) => c.conversation_type !== 'system' && (c.unread_count ?? 0) > 0
    );
    return {
      calendar: unreadNotifsByTab.calendar.length > 0,
      polls: unreadNotifsByTab.polls.length > 0,
      messages: hasUnreadMessages,
    };
  }, [conversations, unreadNotifsByTab]);

  // Keep the OS app icon badge count (WhatsApp-style) synced with unread messages + alerts
  const appIconBadgeCount = useMemo(() => {
    const unreadMessageCount = conversations
      .filter((c) => c.conversation_type !== 'system')
      .reduce((sum, c) => sum + (c.unread_count ?? 0), 0);
    const nonMessageUnreadAlerts = notifications.filter((n) => {
      if (n.read_at) return false;
      const haystack = `${n.category ?? ''} ${n.entity_type ?? ''}`.toLowerCase();
      return !['message', 'chat', 'announcement'].some((kw) => haystack.includes(kw));
    }).length;
    return unreadMessageCount + nonMessageUnreadAlerts;
  }, [conversations, notifications]);

  useEffect(() => {
    void Notifications.setBadgeCountAsync(userId ? appIconBadgeCount : 0).catch(() => {});
  }, [userId, appIconBadgeCount]);

  const clearTabNotifications = (routeName: string) => {
    if (!userId) return;
    const ids =
      routeName === 'calendar'
        ? unreadNotifsByTab.calendar
        : routeName === 'polls'
        ? unreadNotifsByTab.polls
        : routeName === 'messages'
        ? unreadNotifsByTab.messages
        : [];
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const nowIso = new Date().toISOString();
    queryClient.setQueryData<Array<{ id: string; read_at: string | null }>>(
      queryKeys.notifications(userId),
      (prev) => (prev ? prev.map((n) => (idSet.has(n.id) ? { ...n, read_at: nowIso } : n)) : prev)
    );
    void markNotificationsRead(ids)
      .then(() => {
        queryClient.invalidateQueries({ queryKey: queryKeys.notifications(userId) });
      })
      .catch(() => {});
  };

  return (
    <View
      pointerEvents="box-none"
      style={[styles.outerWrap, { paddingBottom: Math.max(insets.bottom, 12) }]}
    >
      <View
        style={[
          styles.dock,
          { backgroundColor: colors.bgElevated, borderColor: colors.borderDefault },
        ]}
      >
        {state.routes.map((route, idx) => {
          const isFocused = state.index === idx;
          const meta = TAB_META[route.name] ?? { label: route.name, Icon: LayoutGrid };
          const tabLabel =
            route.name === 'index'
              ? t.tabs.home
              : route.name === 'calendar'
              ? t.tabs.calendar
              : route.name === 'polls'
              ? t.tabs.polls
              : route.name === 'messages'
              ? t.tabs.messages
              : route.name === 'more'
              ? t.tabs.more
              : meta.label;
          const IconComponent = meta.Icon;
          const showDot = Boolean(tabHasBadge[route.name]);

          const onPress = () => {
            clearTabNotifications(route.name);
            const event = emitter
              ? emitter.emit({
                  type: 'tabPress',
                  target: route.key,
                  canPreventDefault: true,
                })
              : navigation?.emit({
                  type: 'tabPress',
                  target: route.key,
                  canPreventDefault: true,
                });
            if (!isFocused && !event?.defaultPrevented) {
              if (navigateToTab) {
                navigateToTab(route.key);
              } else {
                navigation?.navigate(route.name);
              }
            }
          };

          if (isFocused) {
            return (
              <Pressable
                key={route.key}
                onPress={onPress}
                accessibilityRole="tab"
                accessibilityLabel={meta.label}
                accessibilityState={{ selected: true }}
                style={styles.activeWrap}
              >
                <LinearGradient
                  colors={[...gradients.stageNeon]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.activePill}
                >
                  <View style={styles.iconBadgeWrap}>
                    <IconComponent size={18} color={primitives.white} />
                    {showDot ? <View style={styles.notifDotActive} /> : null}
                  </View>
                  <Text style={styles.activeLabel}>{tabLabel}</Text>
                </LinearGradient>
              </Pressable>
            );
          }

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              accessibilityRole="tab"
              accessibilityLabel={meta.label}
              accessibilityState={{ selected: false }}
              style={styles.inactiveSlot}
            >
              <View style={styles.iconBadgeWrap}>
                <IconComponent size={19} color={colors.textMuted} />
                {showDot ? (
                  <View style={[styles.notifDot, { borderColor: colors.bgElevated }]} />
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outerWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 0,
  },
  dock: {
    height: 62,
    borderRadius: radii.full,
    borderWidth: 1,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  activeWrap: {
    borderRadius: radii.full,
    overflow: 'hidden',
  },
  activePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radii.full,
  },
  activeLabel: {
    color: primitives.white,
    fontSize: 12,
    fontWeight: '700',
  },
  inactiveSlot: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconBadgeWrap: {
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  notifDot: {
    position: 'absolute',
    top: -3,
    right: -5,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: primitives.coral500,
    borderWidth: 1.5,
  },
  notifDotActive: {
    position: 'absolute',
    top: -3,
    right: -4,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: primitives.coral500,
    borderWidth: 1.5,
    borderColor: primitives.white,
  },
});
