import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
  cancelBandEvent,
  confirmBandEvent,
  fetchEventDetail,
  setEventRsvp,
} from '@/api/phase2';
import { queryKeys } from '@/lib/queryKeys';
import { formatEventTypeLabel, formatShortDate, formatTimeRange } from '@/lib/scheduling';
import { en } from '@/i18n/en';
import { radii, spacing } from '@/theme/tokens';
import type { RsvpStatus } from '@/types/database';

export default function EventDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const { user, bands } = useBandContext();
  const router = useRouter();
  const queryClient = useQueryClient();
  const userId = user?.id ?? null;

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['event-detail', id],
    queryFn: () => fetchEventDetail(id!),
    enabled: Boolean(id && userId),
  });

  const myParticipant = data?.participants.find((p) => p.user_id === userId) ?? null;
  const bandMembership = bands.find((b) => b.band_id === data?.event.band_id) ?? null;
  const isAdmin = bandMembership?.role === 'owner' || bandMembership?.role === 'admin';

  const [selectedRsvp, setSelectedRsvp] = useState<RsvpStatus>('no_response');
  const [notGoingNote, setNotGoingNote] = useState('');

  useEffect(() => {
    if (myParticipant) {
      setSelectedRsvp(myParticipant.rsvp_status);
      setNotGoingNote(myParticipant.rsvp_note ?? '');
    }
  }, [myParticipant?.rsvp_status, myParticipant?.rsvp_note]);

  const invalidateEventCaches = () => {
    queryClient.invalidateQueries({ queryKey: ['event-detail', id] });
    if (userId && data?.event.band_id) {
      queryClient.invalidateQueries({ queryKey: queryKeys.bandEvents(userId, data.event.band_id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.unifiedCalendar(userId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.userConflicts(userId) });
    }
  };

  const rsvpMutation = useMutation({
    mutationFn: ({ status, note }: { status: RsvpStatus; note?: string | null }) =>
      setEventRsvp(id!, status, note),
    onSuccess: () => invalidateEventCaches(),
    onError: (err: Error) => Alert.alert('Could not save response', err.message),
  });

  const confirmMutation = useMutation({
    mutationFn: () => confirmBandEvent(id!),
    onSuccess: () => invalidateEventCaches(),
    onError: (err: Error) => Alert.alert('Could not confirm event', err.message),
  });

  const cancelMutation = useMutation({
    mutationFn: () => cancelBandEvent(id!),
    onSuccess: () => invalidateEventCaches(),
    onError: (err: Error) => Alert.alert('Could not cancel event', err.message),
  });

  const handleRsvpTap = (status: RsvpStatus) => {
    setSelectedRsvp(status);
    if (status !== 'not_going') {
      rsvpMutation.mutate({ status, note: null });
    }
  };

  const handleSaveNotGoing = () => {
    rsvpMutation.mutate({ status: 'not_going', note: notGoingNote });
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable onPress={() => router.back()}>
          <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '600' }}>
            ‹ Back
          </Text>
        </Pressable>

        {isLoading ? (
          <ActivityIndicator color={colors.brandSecondary} />
        ) : error || !data ? (
          <BentoCard>
            <Text style={{ color: colors.statusDanger, fontSize: 14 }}>
              Could not load event details.
            </Text>
            <Button label={en.states.retry} variant="secondary" onPress={() => refetch()} />
          </BentoCard>
        ) : (
          <>
            <BentoCard borderColor={bandMembership?.band.color_hex ?? colors.brandPrimary}>
              <Text
                style={{
                  color: bandMembership?.band.color_hex ?? colors.brandPrimary,
                  fontSize: 12,
                  fontWeight: '700',
                }}
              >
                {bandMembership?.band.name ?? 'Band'} • {formatEventTypeLabel(data.event.event_type)} •{' '}
                {data.event.status}
              </Text>
              <Text style={[styles.h1, { color: colors.textPrimary }]}>{data.event.title}</Text>
              <Text style={{ color: colors.textSecondary, fontSize: 14 }}>
                {formatShortDate(data.event.start_at)} •{' '}
                {formatTimeRange(data.event.start_at, data.event.end_at)}
              </Text>
              {data.event.location_name ? (
                <Text style={{ color: colors.textMuted, fontSize: 13 }}>
                  Location: {data.event.location_name}
                  {data.event.location_address ? ` (${data.event.location_address})` : ''}
                </Text>
              ) : null}
              {data.event.description ? (
                <Text style={{ color: colors.textSecondary, fontSize: 13, marginTop: 4 }}>
                  {data.event.description}
                </Text>
              ) : null}
            </BentoCard>

            {/* RSVP reset notice after material edit (AC-14) */}
            {myParticipant?.rsvp_reset_at && myParticipant.rsvp_status === 'no_response' ? (
              <BentoCard
                borderColor={colors.statusWarning}
                style={{ backgroundColor: colors.statusWarningBg }}
              >
                <Text style={{ color: colors.statusWarning, fontSize: 13, fontWeight: '600' }}>
                  {en.events.rsvpResetNotice}
                </Text>
              </BentoCard>
            ) : null}

            {/* RSVP Controls with inline Not going reason field */}
            {myParticipant &&
            (data.event.status === 'confirmed' || data.event.status === 'tentative') ? (
              <BentoCard>
                <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '700' }}>
                  Your attendance
                </Text>
                <View style={styles.rsvpRow}>
                  <Button
                    label={en.events.going}
                    variant={selectedRsvp === 'going' ? 'success' : 'secondary'}
                    onPress={() => handleRsvpTap('going')}
                    loading={rsvpMutation.isPending && selectedRsvp === 'going'}
                    style={{ flex: 1 }}
                  />
                  <Button
                    label={en.events.maybe}
                    variant={selectedRsvp === 'maybe' ? 'primary' : 'secondary'}
                    onPress={() => handleRsvpTap('maybe')}
                    loading={rsvpMutation.isPending && selectedRsvp === 'maybe'}
                    style={{ flex: 1 }}
                  />
                  <Button
                    label={en.events.notGoing}
                    variant={selectedRsvp === 'not_going' ? 'danger' : 'secondary'}
                    onPress={() => handleRsvpTap('not_going')}
                    style={{ flex: 1 }}
                  />
                </View>

                {selectedRsvp === 'not_going' ? (
                  <View style={styles.noteBox}>
                    <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '600' }}>
                      {en.events.notGoingNoteLabel}
                    </Text>
                    <TextInput
                      value={notGoingNote}
                      onChangeText={setNotGoingNote}
                      placeholder={en.events.notGoingNotePlaceholder}
                      placeholderTextColor={colors.textMuted}
                      multiline
                      maxLength={500}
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
                      label={en.events.saveRsvp}
                      variant="danger"
                      onPress={handleSaveNotGoing}
                      loading={rsvpMutation.isPending}
                    />
                  </View>
                ) : null}
              </BentoCard>
            ) : null}

            {/* Attendance roster */}
            <BentoCard>
              <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '700' }}>
                Band attendance ({data.participants.length})
              </Text>
              {data.participants.map((p) => {
                const name = p.profile
                  ? `${p.profile.first_name} ${p.profile.last_name}`
                  : p.user_id.slice(0, 8);
                const statusColor =
                  p.rsvp_status === 'going'
                    ? colors.statusSuccess
                    : p.rsvp_status === 'not_going'
                    ? colors.statusDanger
                    : p.rsvp_status === 'maybe'
                    ? colors.statusWarning
                    : colors.textMuted;
                return (
                  <View
                    key={p.id}
                    style={[styles.memberRow, { borderBottomColor: colors.borderSubtle }]}
                  >
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '600' }}>
                        {name} {p.is_required ? '(Required)' : ''}
                      </Text>
                      {p.rsvp_note ? (
                        <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                          “{p.rsvp_note}”
                        </Text>
                      ) : null}
                    </View>
                    <Text style={{ color: statusColor, fontSize: 12, fontWeight: '700' }}>
                      {p.rsvp_status.replace('_', ' ')}
                    </Text>
                  </View>
                );
              })}
            </BentoCard>

            {/* Admin actions */}
            {isAdmin && data.event.status !== 'cancelled' && data.event.status !== 'completed' ? (
              <BentoCard>
                <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '700' }}>
                  Admin controls
                </Text>
                <View style={styles.rsvpRow}>
                  {data.event.status !== 'confirmed' ? (
                    <Button
                      label={en.events.confirmEvent}
                      variant="success"
                      onPress={() => confirmMutation.mutate()}
                      loading={confirmMutation.isPending}
                      style={{ flex: 1 }}
                    />
                  ) : null}
                  <Button
                    label={en.events.cancelEvent}
                    variant="danger"
                    onPress={() =>
                      Alert.alert(
                        'Cancel event',
                        'Cancel this event? Pending reminders will be cancelled and conflicts cleared.',
                        [
                          { text: 'Keep event', style: 'cancel' },
                          {
                            text: 'Cancel event',
                            style: 'destructive',
                            onPress: () => cancelMutation.mutate(),
                          },
                        ]
                      )
                    }
                    loading={cancelMutation.isPending}
                    style={{ flex: 1 }}
                  />
                </View>
              </BentoCard>
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: 48, gap: spacing.lg },
  h1: { fontSize: 22, fontWeight: '700' },
  rsvpRow: { flexDirection: 'row', gap: spacing.sm },
  noteBox: { gap: spacing.sm, marginTop: spacing.xs },
  input: {
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.md,
    minHeight: 72,
    textAlignVertical: 'top',
    fontSize: 14,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
  },
});
