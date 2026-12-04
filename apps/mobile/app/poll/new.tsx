import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useBandContext, useTheme } from '@/providers/AppProviders';
import { BentoCard } from '@/components/BentoCard';
import { Button } from '@/components/Button';
import { fetchBandDirectory } from '@/api/phase1';
import { createPollWithOptions } from '@/api/phase2';
import { queryKeys } from '@/lib/queryKeys';
import { radii, spacing } from '@/theme/tokens';
import type { PollResultsVisibility, PollType, PollVotingMode } from '@/types/database';

interface OptionDraft {
  label: string;
  dateStr: string;
  startTime: string;
  endTime: string;
  locationName: string;
}

const POLL_TYPES: ReadonlyArray<{ id: PollType; label: string; defaultMode: PollVotingMode }> = [
  { id: 'date_time', label: 'Date & time', defaultMode: 'availability' },
  { id: 'location', label: 'Location', defaultMode: 'single_choice' },
  { id: 'general', label: 'General', defaultMode: 'single_choice' },
  { id: 'song_selection', label: 'Song selection', defaultMode: 'multi_choice' },
];

const VISIBILITY_OPTIONS: ReadonlyArray<{ id: PollResultsVisibility; label: string }> = [
  { id: 'live', label: 'Live' },
  { id: 'after_vote', label: 'After vote' },
  { id: 'after_close', label: 'After close' },
];

export default function NewPollScreen() {
  const { colors } = useTheme();
  const { user, activeBand, activeBandId } = useBandContext();
  const router = useRouter();
  const queryClient = useQueryClient();

  const defaultDay1 = new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const defaultDay2 = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [pollType, setPollType] = useState<PollType>('date_time');
  const [votingMode, setVotingMode] = useState<PollVotingMode>('availability');
  const [visibility, setVisibility] = useState<PollResultsVisibility>('live');
  const [minAttendance, setMinAttendance] = useState('3');
  const [requiredIds, setRequiredIds] = useState<string[]>([]);
  const [options, setOptions] = useState<OptionDraft[]>([
    {
      label: 'Option 1',
      dateStr: defaultDay1,
      startTime: '19:00',
      endTime: '21:00',
      locationName: activeBand?.band.default_rehearsal_location ?? '',
    },
    {
      label: 'Option 2',
      dateStr: defaultDay2,
      startTime: '19:00',
      endTime: '21:00',
      locationName: activeBand?.band.default_rehearsal_location ?? '',
    },
  ]);

  const { data: members = [] } = useQuery({
    queryKey:
      user && activeBandId ? queryKeys.bandMembers(user.id, activeBandId) : ['anon', 'members'],
    queryFn: () => fetchBandDirectory(activeBandId!),
    enabled: Boolean(user && activeBandId),
  });

  const isScheduling = pollType === 'date_time' || pollType === 'event_option';

  const selectPollType = (next: PollType, defaultMode: PollVotingMode) => {
    setPollType(next);
    setVotingMode(defaultMode);
  };

  const toggleRequired = (memberUserId: string) => {
    setRequiredIds((prev) =>
      prev.includes(memberUserId)
        ? prev.filter((id) => id !== memberUserId)
        : [...prev, memberUserId]
    );
  };

  const updateOption = (idx: number, patch: Partial<OptionDraft>) => {
    setOptions((prev) => prev.map((o, i) => (i === idx ? { ...o, ...patch } : o)));
  };

  const addOption = () => {
    setOptions((prev) => [
      ...prev,
      {
        label: `Option ${prev.length + 1}`,
        dateStr: defaultDay2,
        startTime: '20:00',
        endTime: '22:00',
        locationName: activeBand?.band.default_rehearsal_location ?? '',
      },
    ]);
  };

  const createMutation = useMutation({
    mutationFn: async (publishImmediately: boolean) => {
      if (!user || !activeBandId) throw new Error('Select a band first');
      if (!title.trim()) throw new Error('Poll title is required');
      if (options.length < 2) throw new Error('Add at least 2 options');

      const tz = activeBand?.band.default_time_zone ?? 'UTC';
      const parsedMin = parseInt(minAttendance, 10);

      const formattedOptions = options.map((o) => {
        if (!o.label.trim()) throw new Error('Every option must have a label');
        if (isScheduling) {
          const startAt = new Date(`${o.dateStr}T${o.startTime}:00`).toISOString();
          const endAt = new Date(`${o.dateStr}T${o.endTime}:00`).toISOString();
          if (new Date(endAt) <= new Date(startAt)) {
            throw new Error(`End time must be after start time for "${o.label}"`);
          }
          return {
            label: o.label,
            startAt,
            endAt,
            timeZone: tz,
            locationName: o.locationName || null,
          };
        }
        return { label: o.label, locationName: o.locationName || null };
      });

      return createPollWithOptions({
        bandId: activeBandId,
        createdBy: user.id,
        title,
        description,
        pollType,
        votingMode,
        minAttendance: Number.isFinite(parsedMin) && parsedMin >= 1 ? parsedMin : null,
        resultsVisibility: visibility,
        allowVoteChanges: true,
        options: formattedOptions,
        requiredUserIds: requiredIds,
        publishImmediately,
      });
    },
    onSuccess: (poll) => {
      if (user && activeBandId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.bandPolls(user.id, activeBandId) });
        queryClient.invalidateQueries({ queryKey: queryKeys.unifiedCalendar(user.id) });
      }
      router.replace(`/poll/${poll.id}`);
    },
    onError: (err: Error) => Alert.alert('Could not create poll', err.message),
  });

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable onPress={() => router.back()}>
          <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '600' }}>
            ‹ Back
          </Text>
        </Pressable>

        <BentoCard>
          <Text style={[styles.h1, { color: colors.textPrimary }]}>New poll</Text>

          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>Poll type</Text>
            <View style={styles.chipRow}>
              {POLL_TYPES.map((t) => (
                <Pressable
                  key={t.id}
                  onPress={() => selectPollType(t.id, t.defaultMode)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor:
                        pollType === t.id ? colors.brandPrimarySubtle : colors.bgElevated,
                      borderColor: pollType === t.id ? colors.brandPrimary : colors.borderSubtle,
                    },
                  ]}
                >
                  <Text style={{ color: colors.textPrimary, fontSize: 12, fontWeight: '600' }}>
                    {t.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>Title</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="e.g. Next week rehearsal"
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

          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>Description</Text>
            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder="Optional context for bandmates"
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
              <Text style={[styles.label, { color: colors.textSecondary }]}>Min attendance</Text>
              <TextInput
                value={minAttendance}
                onChangeText={setMinAttendance}
                keyboardType="number-pad"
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

          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>Results visibility</Text>
            <View style={styles.chipRow}>
              {VISIBILITY_OPTIONS.map((v) => (
                <Pressable
                  key={v.id}
                  onPress={() => setVisibility(v.id)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor:
                        visibility === v.id ? colors.brandSecondarySubtle : colors.bgElevated,
                      borderColor:
                        visibility === v.id ? colors.brandSecondary : colors.borderSubtle,
                    },
                  ]}
                >
                  <Text style={{ color: colors.textPrimary, fontSize: 12 }}>{v.label}</Text>
                </Pressable>
              ))}
            </View>
          </View>

          {isScheduling && members.length > 0 ? (
            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>
                Required participants (optional)
              </Text>
              <View style={styles.chipRow}>
                {members.map((m) => {
                  const selected = requiredIds.includes(m.user_id);
                  return (
                    <Pressable
                      key={m.user_id}
                      onPress={() => toggleRequired(m.user_id)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: selected ? colors.statusWarningBg : colors.bgElevated,
                          borderColor: selected ? colors.statusWarning : colors.borderSubtle,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: selected ? colors.statusWarning : colors.textPrimary,
                          fontSize: 12,
                          fontWeight: '600',
                        }}
                      >
                        {m.first_name} {m.last_name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}
        </BentoCard>

        <BentoCard>
          <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: '700' }}>
            Options ({options.length})
          </Text>
          {options.map((opt, idx) => (
            <View
              key={idx}
              style={[
                styles.optBox,
                { backgroundColor: colors.bgElevated, borderColor: colors.borderSubtle },
              ]}
            >
              <TextInput
                value={opt.label}
                onChangeText={(val) => updateOption(idx, { label: val })}
                placeholder={`Option ${idx + 1} label`}
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.bgSurface,
                    borderColor: colors.borderDefault,
                    color: colors.textPrimary,
                  },
                ]}
              />
              {isScheduling ? (
                <View style={styles.row}>
                  <TextInput
                    value={opt.dateStr}
                    onChangeText={(val) => updateOption(idx, { dateStr: val })}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor={colors.textMuted}
                    style={[
                      styles.input,
                      {
                        flex: 1.4,
                        backgroundColor: colors.bgSurface,
                        borderColor: colors.borderDefault,
                        color: colors.textPrimary,
                      },
                    ]}
                  />
                  <TextInput
                    value={opt.startTime}
                    onChangeText={(val) => updateOption(idx, { startTime: val })}
                    placeholder="19:00"
                    placeholderTextColor={colors.textMuted}
                    style={[
                      styles.input,
                      {
                        flex: 1,
                        backgroundColor: colors.bgSurface,
                        borderColor: colors.borderDefault,
                        color: colors.textPrimary,
                      },
                    ]}
                  />
                  <TextInput
                    value={opt.endTime}
                    onChangeText={(val) => updateOption(idx, { endTime: val })}
                    placeholder="21:00"
                    placeholderTextColor={colors.textMuted}
                    style={[
                      styles.input,
                      {
                        flex: 1,
                        backgroundColor: colors.bgSurface,
                        borderColor: colors.borderDefault,
                        color: colors.textPrimary,
                      },
                    ]}
                  />
                </View>
              ) : null}
            </View>
          ))}
          <Button label="+ Add option" variant="ghost" onPress={addOption} />
        </BentoCard>

        <View style={styles.row}>
          <Button
            label="Save draft"
            variant="secondary"
            onPress={() => createMutation.mutate(false)}
            loading={createMutation.isPending}
            style={{ flex: 1 }}
          />
          <Button
            label="Publish poll"
            variant="success"
            onPress={() => createMutation.mutate(true)}
            loading={createMutation.isPending}
            style={{ flex: 1 }}
          />
        </View>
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
  optBox: { padding: spacing.md, borderRadius: radii.lg, borderWidth: 1, gap: spacing.sm },
});
