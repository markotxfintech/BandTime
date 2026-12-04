import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useBandContext, useTheme } from '@/providers/AppProviders';
import { BentoCard } from '@/components/BentoCard';
import { Button } from '@/components/Button';
import { createBandEvent, createEventProposal, createPersonalEvent } from '@/api/phase2';
import { queryKeys } from '@/lib/queryKeys';
import { radii, spacing } from '@/theme/tokens';
import type { EventType, PersonalEventCategory } from '@/types/database';

type CreateMode = 'event' | 'proposal' | 'personal';

const EVENT_TYPES: ReadonlyArray<{ id: EventType; label: string }> = [
  { id: 'rehearsal', label: 'Rehearsal' },
  { id: 'concert_gig', label: 'Concert / gig' },
  { id: 'soundcheck', label: 'Soundcheck' },
  { id: 'recording_session', label: 'Recording' },
  { id: 'meeting', label: 'Meeting' },
];

const PERSONAL_CATEGORIES: ReadonlyArray<{ id: PersonalEventCategory; label: string }> = [
  { id: 'work', label: 'Work' },
  { id: 'travel', label: 'Travel' },
  { id: 'holiday', label: 'Holiday' },
  { id: 'personal', label: 'Personal' },
];

export default function NewEventScreen() {
  const params = useLocalSearchParams<{ mode?: string }>();
  const initialMode: CreateMode =
    params.mode === 'personal' ? 'personal' : params.mode === 'proposal' ? 'proposal' : 'event';

  const { colors } = useTheme();
  const { user, activeBand, activeBandId } = useBandContext();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [mode, setMode] = useState<CreateMode>(initialMode);
  const [title, setTitle] = useState('');
  const [eventType, setEventType] = useState<EventType>('rehearsal');
  const [category, setCategory] = useState<PersonalEventCategory>('work');
  const [dateStr, setDateStr] = useState(() => {
    const d = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 10);
  });
  const [startTime, setStartTime] = useState('19:00');
  const [endTime, setEndTime] = useState('21:00');
  const [locationName, setLocationName] = useState(
    activeBand?.band.default_rehearsal_location ?? ''
  );
  const [notes, setNotes] = useState('');

  const mutation = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error('Sign in required');
      if (!title.trim()) throw new Error('Title is required');

      const startAt = new Date(`${dateStr}T${startTime}:00`).toISOString();
      const endAt = new Date(`${dateStr}T${endTime}:00`).toISOString();
      if (new Date(endAt) <= new Date(startAt)) {
        throw new Error('End time must be after start time');
      }
      const tz = activeBand?.band.default_time_zone ?? 'UTC';

      if (mode === 'personal') {
        return createPersonalEvent({
          userId: user.id,
          title,
          category,
          startAt,
          endAt,
          timeZone: tz,
          isBusy: true,
          notes,
        });
      }

      if (!activeBandId) throw new Error('Select a band first');

      if (mode === 'proposal') {
        return createEventProposal({
          bandId: activeBandId,
          proposedBy: user.id,
          title,
          eventType,
          proposedStartAt: startAt,
          proposedEndAt: endAt,
          timeZone: tz,
          locationName,
          notes,
        });
      }

      return createBandEvent({
        bandId: activeBandId,
        title,
        eventType,
        startAt,
        endAt,
        timeZone: tz,
        status: 'confirmed',
        locationName,
        description: notes,
      });
    },
    onSuccess: () => {
      if (user) {
        queryClient.invalidateQueries({ queryKey: queryKeys.unifiedCalendar(user.id) });
        queryClient.invalidateQueries({ queryKey: queryKeys.userConflicts(user.id) });
        if (activeBandId) {
          queryClient.invalidateQueries({ queryKey: queryKeys.bandEvents(user.id, activeBandId) });
          queryClient.invalidateQueries({
            queryKey: queryKeys.bandProposals(user.id, activeBandId),
          });
        }
      }
      router.back();
    },
    onError: (err: Error) => Alert.alert('Could not save', err.message),
  });

  const isAdmin = activeBand?.role === 'owner' || activeBand?.role === 'admin';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable onPress={() => router.back()}>
          <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '600' }}>
            ‹ Back
          </Text>
        </Pressable>

        <BentoCard>
          <Text style={[styles.h1, { color: colors.textPrimary }]}>
            {mode === 'personal'
              ? 'New private busy block'
              : mode === 'proposal'
              ? 'Propose a band date'
              : 'New band event'}
          </Text>

          <View style={styles.chipRow}>
            {isAdmin && activeBand ? (
              <Pressable
                onPress={() => setMode('event')}
                style={[
                  styles.chip,
                  {
                    backgroundColor: mode === 'event' ? colors.brandPrimarySubtle : colors.bgElevated,
                    borderColor: mode === 'event' ? colors.brandPrimary : colors.borderSubtle,
                  },
                ]}
              >
                <Text style={{ color: colors.textPrimary, fontSize: 12, fontWeight: '600' }}>
                  Band event
                </Text>
              </Pressable>
            ) : null}
            {activeBand ? (
              <Pressable
                onPress={() => setMode('proposal')}
                style={[
                  styles.chip,
                  {
                    backgroundColor:
                      mode === 'proposal' ? colors.brandSecondarySubtle : colors.bgElevated,
                    borderColor: mode === 'proposal' ? colors.brandSecondary : colors.borderSubtle,
                  },
                ]}
              >
                <Text style={{ color: colors.textPrimary, fontSize: 12, fontWeight: '600' }}>
                  Propose date
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => setMode('personal')}
              style={[
                styles.chip,
                {
                  backgroundColor:
                    mode === 'personal' ? colors.brandVioletSubtle : colors.bgElevated,
                  borderColor: mode === 'personal' ? colors.brandViolet : colors.borderSubtle,
                },
              ]}
            >
              <Text style={{ color: colors.textPrimary, fontSize: 12, fontWeight: '600' }}>
                Private busy block
              </Text>
            </Pressable>
          </View>

          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>Title</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder={
                mode === 'personal' ? 'e.g. Work trip or family dinner' : 'e.g. Full band rehearsal'
              }
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: colors.bgElevated,
                  borderColor: colors.borderDefault,
                  color: colors.textPrimary,
                },
              ]}
            />
          </View>

          {mode === 'personal' ? (
            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Category</Text>
              <View style={styles.chipRow}>
                {PERSONAL_CATEGORIES.map((c) => (
                  <Pressable
                    key={c.id}
                    onPress={() => setCategory(c.id)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor:
                          category === c.id ? colors.brandVioletSubtle : colors.bgElevated,
                        borderColor: category === c.id ? colors.brandViolet : colors.borderSubtle,
                      },
                    ]}
                  >
                    <Text style={{ color: colors.textPrimary, fontSize: 12 }}>{c.label}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : (
            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Event type</Text>
              <View style={styles.chipRow}>
                {EVENT_TYPES.map((t) => (
                  <Pressable
                    key={t.id}
                    onPress={() => setEventType(t.id)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor:
                          eventType === t.id ? colors.brandSecondarySubtle : colors.bgElevated,
                        borderColor:
                          eventType === t.id ? colors.brandSecondary : colors.borderSubtle,
                      },
                    ]}
                  >
                    <Text style={{ color: colors.textPrimary, fontSize: 12 }}>{t.label}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          )}

          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>Date (YYYY-MM-DD)</Text>
            <TextInput
              value={dateStr}
              onChangeText={setDateStr}
              placeholder="2026-12-10"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: colors.bgElevated,
                  borderColor: colors.borderDefault,
                  color: colors.textPrimary,
                },
              ]}
            />
          </View>

          <View style={styles.row}>
            <View style={[styles.field, { flex: 1 }]}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Start (HH:MM)</Text>
              <TextInput
                value={startTime}
                onChangeText={setStartTime}
                placeholder="19:00"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.bgElevated,
                    borderColor: colors.borderDefault,
                    color: colors.textPrimary,
                  },
                ]}
              />
            </View>
            <View style={[styles.field, { flex: 1 }]}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>End (HH:MM)</Text>
              <TextInput
                value={endTime}
                onChangeText={setEndTime}
                placeholder="21:00"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.bgElevated,
                    borderColor: colors.borderDefault,
                    color: colors.textPrimary,
                  },
                ]}
              />
            </View>
          </View>

          {mode !== 'personal' ? (
            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Location</Text>
              <TextInput
                value={locationName}
                onChangeText={setLocationName}
                placeholder="Studio or venue name"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.bgElevated,
                    borderColor: colors.borderDefault,
                    color: colors.textPrimary,
                  },
                ]}
              />
            </View>
          ) : null}

          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>Notes</Text>
            <TextInput
              value={notes}
              onChangeText={setNotes}
              placeholder="Optional notes"
              placeholderTextColor={colors.textMuted}
              multiline
              style={[
                styles.input,
                {
                  minHeight: 72,
                  textAlignVertical: 'top',
                  backgroundColor: colors.bgElevated,
                  borderColor: colors.borderDefault,
                  color: colors.textPrimary,
                },
              ]}
            />
          </View>

          <Button
            label={
              mode === 'personal'
                ? 'Save busy block'
                : mode === 'proposal'
                ? 'Submit proposal'
                : 'Create and confirm event'
            }
            variant="success"
            onPress={() => mutation.mutate()}
            loading={mutation.isPending}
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
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radii.full, borderWidth: 1 },
  field: { gap: 6 },
  label: { fontSize: 12, fontWeight: '600' },
  row: { flexDirection: 'row', gap: spacing.sm },
  input: {
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    fontSize: 14,
  },
});
