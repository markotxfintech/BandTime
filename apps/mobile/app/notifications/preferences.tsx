import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useBandContext, useI18n, useTheme } from '@/providers/AppProviders';
import { BentoCard } from '@/components/BentoCard';
import { Button } from '@/components/Button';
import { fetchNotificationPreferences, saveNotificationPreferences } from '@/api/phase3';
import { queryKeys } from '@/lib/queryKeys';
import { radii, spacing } from '@/theme/tokens';

export default function NotificationPreferencesScreen() {
  const { colors } = useTheme();
  const { t, tr } = useI18n();
  const { user, bands, activeBandId } = useBandContext();
  const router = useRouter();
  const queryClient = useQueryClient();
  const userId = user?.id ?? null;

  const [scopeBandId, setScopeBandId] = useState<string | null>(activeBandId);

  const { data: prefs, isLoading } = useQuery({
    queryKey: userId
      ? queryKeys.notificationPreferences(userId, scopeBandId)
      : ['anon', 'notif-prefs'],
    queryFn: () => fetchNotificationPreferences(userId!, scopeBandId),
    enabled: Boolean(userId),
  });

  const [pushEnabled, setPushEnabled] = useState(true);
  const [chatMuted, setChatMuted] = useState(false);
  const [criticalAlerts, setCriticalAlerts] = useState(true);
  const [pollAlerts, setPollAlerts] = useState(true);
  const [eventAlerts, setEventAlerts] = useState(true);
  const [setlistAlerts, setSetlistAlerts] = useState(true);
  const [equipmentAlerts, setEquipmentAlerts] = useState(true);

  useEffect(() => {
    setPushEnabled(prefs?.push_enabled ?? true);
    setChatMuted(prefs?.chat_muted ?? false);
    setCriticalAlerts(prefs?.critical_alerts_enabled ?? true);
    setPollAlerts(prefs?.poll_notifications_enabled ?? true);
    setEventAlerts(prefs?.event_notifications_enabled ?? true);
    setSetlistAlerts(prefs?.setlist_notifications_enabled ?? true);
    setEquipmentAlerts(prefs?.equipment_notifications_enabled ?? true);
  }, [prefs]);

  const saveMutation = useMutation({
    mutationFn: () =>
      saveNotificationPreferences({
        userId: userId!,
        bandId: scopeBandId,
        pushEnabled,
        chatMuted,
        criticalAlertsEnabled: criticalAlerts,
        pollNotificationsEnabled: pollAlerts,
        eventNotificationsEnabled: eventAlerts,
        setlistNotificationsEnabled: setlistAlerts,
        equipmentNotificationsEnabled: equipmentAlerts,
      }),
    onSuccess: () => {
      if (userId) {
        queryClient.invalidateQueries({
          queryKey: queryKeys.notificationPreferences(userId, scopeBandId),
        });
      }
      Alert.alert(tr('Saved', 'Sačuvano'), tr('Notification preferences updated.', 'Podešavanja obaveštenja su ažurirana.'));
    },
    onError: (err: Error) => Alert.alert(tr('Could not save preferences', 'Nije moguće sačuvati podešavanja'), err.message),
  });

  const toggles: Array<{ label: string; help: string; value: boolean; onChange: (v: boolean) => void }> = [
    {
      label: tr('Push notifications', 'Push obaveštenja'),
      help: tr('Master switch for mobile push delivery', 'Glavni prekidač za mobilna obaveštenja'),
      value: pushEnabled,
      onChange: setPushEnabled,
    },
    {
      label: tr('Mute general chat', 'Utišaj opšti razgovor'),
      help: tr('Silence regular chat pushes without muting announcements', 'Utišaj običan chat bez utišavanja obaveštenja'),
      value: chatMuted,
      onChange: setChatMuted,
    },
    {
      label: tr('Critical alerts', 'Hitna obaveštenja'),
      help: tr('Event confirmations, cancellations, conflicts, and announcements', 'Potvrde, otkazivanja, konflikti i obaveštenja'),
      value: criticalAlerts,
      onChange: setCriticalAlerts,
    },
    {
      label: tr('Poll alerts', 'Obaveštenja o glasanjima'),
      help: tr('New polls, closing reminders, and poll results', 'Nova glasanja, podsetnici i rezultati'),
      value: pollAlerts,
      onChange: setPollAlerts,
    },
    {
      label: tr('Event alerts & reminders', 'Podsetnici za događaje'),
      help: tr('Upcoming rehearsal/gig reminders and RSVP changes', 'Podsetnici za probe/svirke i promene dolaska'),
      value: eventAlerts,
      onChange: setEventAlerts,
    },
    {
      label: tr('Setlist updates', 'Izmene setlista'),
      help: tr('Debounced alerts when linked event setlists change', 'Obaveštenja kada se promeni setlista događaja'),
      value: setlistAlerts,
      onChange: setSetlistAlerts,
    },
    {
      label: tr('Equipment assignments', 'Zaduženja opreme'),
      help: tr('Packing assignments and gear sharing alerts', 'Spisak za pakovanje i deljenje opreme'),
      value: equipmentAlerts,
      onChange: setEquipmentAlerts,
    },
  ];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable onPress={() => router.back()}>
          <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '600' }}>
            ‹ {tr('Back', 'Nazad')}
          </Text>
        </Pressable>

        <Text style={[styles.h1, { color: colors.textPrimary }]}>
          {t.notifications.preferencesTitle}
        </Text>

        {/* Scope selector: Global default vs Per-band override */}
        <View style={styles.chipRow}>
          <Pressable
            onPress={() => setScopeBandId(null)}
            style={[
              styles.chip,
              {
                backgroundColor:
                  scopeBandId === null ? colors.brandSecondarySubtle : colors.bgSurface,
                borderColor: scopeBandId === null ? colors.brandSecondary : colors.borderSubtle,
              },
            ]}
          >
            <Text style={{ color: colors.textPrimary, fontSize: 12, fontWeight: '600' }}>
              {tr('Global default', 'Globalno podrazumevano')}
            </Text>
          </Pressable>
          {bands.map((b) => {
            const active = scopeBandId === b.band_id;
            return (
              <Pressable
                key={b.band_id}
                onPress={() => setScopeBandId(b.band_id)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.brandPrimarySubtle : colors.bgSurface,
                    borderColor: active ? b.band.color_hex : colors.borderSubtle,
                  },
                ]}
              >
                <Text style={{ color: colors.textPrimary, fontSize: 12, fontWeight: '600' }}>
                  {b.band.name}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <BentoCard>
          {isLoading ? (
            <ActivityIndicator color={colors.brandSecondary} />
          ) : (
            toggles.map((item) => (
              <View
                key={item.label}
                style={[styles.toggleRow, { borderBottomColor: colors.borderSubtle }]}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '600' }}>
                    {item.label}
                  </Text>
                  <Text style={{ color: colors.textMuted, fontSize: 12 }}>{item.help}</Text>
                </View>
                <Switch
                  value={item.value}
                  onValueChange={item.onChange}
                  trackColor={{ false: colors.bgInteractive, true: colors.statusSuccess }}
                  thumbColor={colors.textPrimary}
                />
              </View>
            ))
          )}
          <Button
            label="Save preferences"
            variant="success"
            onPress={() => saveMutation.mutate()}
            loading={saveMutation.isPending}
          />
        </BentoCard>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: 48, gap: spacing.lg },
  h1: { fontSize: 22, fontWeight: '700' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: radii.full, borderWidth: 1 },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
  },
});
