import React, { useMemo, useState } from 'react';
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
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useBandContext, useI18n, useTheme } from '@/providers/AppProviders';
import { BentoCard } from '@/components/BentoCard';
import { Button } from '@/components/Button';
import { fetchNotifications, markNotificationsRead } from '@/api/phase3';
import { resolveAuthorizedNotificationRoute } from '@/lib/notifications';
import { queryKeys } from '@/lib/queryKeys';
import { formatShortDate } from '@/lib/scheduling';
import { radii, spacing } from '@/theme/tokens';
import type { AppNotification } from '@/types/database';

export default function NotificationsScreen() {
  const { colors } = useTheme();
  const { t, tr } = useI18n();
  const { user, bands } = useBandContext();
  const router = useRouter();
  const queryClient = useQueryClient();
  const userId = user?.id ?? null;

  const [filter, setFilter] = useState<'unread' | 'all'>('unread');

  const {
    data: notifications = [],
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: userId ? queryKeys.notifications(userId) : ['anon', 'notifications'],
    queryFn: () => fetchNotifications(userId!, 60),
    enabled: Boolean(userId),
  });

  const markReadMutation = useMutation({
    mutationFn: (ids?: string[] | null) => markNotificationsRead(ids),
    onSuccess: () => {
      if (userId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.notifications(userId) });
      }
    },
  });

  const visible = useMemo(
    () => (filter === 'unread' ? notifications.filter((n) => !n.read_at) : notifications),
    [notifications, filter]
  );

  const handleOpenNotification = (notif: AppNotification) => {
    if (!notif.read_at) {
      markReadMutation.mutate([notif.id]);
    }
    const res = resolveAuthorizedNotificationRoute(notif, bands);
    if (!res.allowed || !res.route) {
      if (notif.band_id) {
        Alert.alert(tr('Access unavailable', 'Pristup nije dostupan'), t.notifications.revokedAccess);
      }
      return;
    }
    router.push(res.route as never);
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.headerRow}>
          <Pressable onPress={() => router.back()}>
            <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '600' }}>
              ‹ {tr('Back', 'Nazad')}
            </Text>
          </Pressable>
          <Pressable onPress={() => router.push('/notifications/preferences')}>
            <Text style={{ color: colors.brandPrimary, fontSize: 13, fontWeight: '600' }}>
              {tr('Preferences', 'Podešavanja')}
            </Text>
          </Pressable>
        </View>

        <View style={styles.headerRow}>
          <Text style={[styles.h1, { color: colors.textPrimary }]}>{t.notifications.title}</Text>
          <Button
            label={t.notifications.markAllRead}
            variant="ghost"
            onPress={() => markReadMutation.mutate(null)}
            loading={markReadMutation.isPending}
          />
        </View>

        <View style={styles.tabRow}>
          {(['unread', 'all'] as const).map((tab) => {
            const active = filter === tab;
            return (
              <Pressable
                key={tab}
                onPress={() => setFilter(tab)}
                style={[
                  styles.chip,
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
                  {tab === 'unread' ? t.notifications.unread : t.notifications.all}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {isLoading ? (
          <ActivityIndicator color={colors.brandPrimary} />
        ) : error ? (
          <BentoCard>
            <Text style={{ color: colors.statusDanger, fontSize: 13 }}>
              {tr('Could not load notifications.', 'Nije moguće učitati obaveštenja.')}
            </Text>
            <Button label={t.states.retry} variant="secondary" onPress={() => refetch()} />
          </BentoCard>
        ) : visible.length === 0 ? (
          <BentoCard>
            <Text style={{ color: colors.textMuted, fontSize: 14 }}>{t.notifications.empty}</Text>
          </BentoCard>
        ) : (
          visible.map((notif) => (
            <Pressable key={notif.id} onPress={() => handleOpenNotification(notif)}>
              <BentoCard
                borderColor={
                  !notif.read_at
                    ? notif.priority === 'high'
                      ? colors.statusDanger
                      : colors.brandSecondary
                    : undefined
                }
              >
                <View style={styles.headerRow}>
                  <Text
                    style={{
                      color:
                        notif.priority === 'high' ? colors.statusDanger : colors.brandSecondary,
                      fontSize: 11,
                      fontWeight: '700',
                    }}
                  >
                    {notif.priority === 'high' ? tr('High priority', 'Visok prioritet') : tr('Update', 'Obaveštenje')} •{' '}
                    {notif.category.replace('_', ' ')}
                  </Text>
                  <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                    {formatShortDate(notif.created_at)}
                  </Text>
                </View>
                <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '700' }}>
                  {notif.title}
                </Text>
                <Text style={{ color: colors.textSecondary, fontSize: 13 }}>{notif.body}</Text>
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
  content: { padding: spacing.lg, paddingBottom: 48, gap: spacing.md },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  h1: { fontSize: 22, fontWeight: '700' },
  tabRow: { flexDirection: 'row', gap: spacing.xs },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: radii.full, borderWidth: 1 },
});
