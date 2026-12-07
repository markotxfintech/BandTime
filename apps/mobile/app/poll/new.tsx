import React, { useState } from 'react';
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';
import { Calendar as CalendarIcon } from 'lucide-react-native';
import { useBandContext, useTheme } from '@/providers/AppProviders';
import { DatePickerModal } from '@/components/DatePickerModal';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { fetchBandDirectory } from '@/api/phase1';
import { createPollWithOptions } from '@/api/phase2';
import { queryKeys } from '@/lib/queryKeys';
import { gradients, primitives, radii, spacing } from '@/theme/tokens';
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
  { id: 'song_selection', label: 'Song', defaultMode: 'multi_choice' },
];

const VISIBILITY_OPTIONS: ReadonlyArray<{ id: PollResultsVisibility; label: string }> = [
  { id: 'live', label: 'Live during voting' },
  { id: 'after_vote', label: 'After voting' },
  { id: 'after_close', label: 'After close' },
];

export default function NewPollScreen() {
  const { colors } = useTheme();
  const { user, activeBand, activeBandId } = useBandContext();
  const router = useRouter();
  const queryClient = useQueryClient();

  const defaultDay1 = new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const [title, setTitle] = useState('');
  const [pollType, setPollType] = useState<PollType>('date_time');
  const [votingMode, setVotingMode] = useState<PollVotingMode>('availability');
  const [visibility, setVisibility] = useState<PollResultsVisibility>('live');
  const [minAttendance, setMinAttendance] = useState('3');
  const [requiredIds, setRequiredIds] = useState<string[]>([]);
  const [datePickerOptionIdx, setDatePickerOptionIdx] = useState<number | null>(null);
  const [options, setOptions] = useState<OptionDraft[]>([
    {
      label: 'Evening rehearsal 1',
      dateStr: defaultDay1,
      startTime: '19:00',
      endTime: '22:00',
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
    const last = options[options.length - 1];
    const baseDate = last?.dateStr ? new Date(`${last.dateStr}T12:00:00`) : new Date();
    baseDate.setDate(baseDate.getDate() + 1);
    const nextDate = Number.isNaN(baseDate.getTime())
      ? new Date(Date.now() + (options.length + 4) * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
      : baseDate.toISOString().slice(0, 10);
    setOptions((prev) => [
      ...prev,
      {
        label: isScheduling ? `Time slot ${prev.length + 1}` : `Option ${prev.length + 1}`,
        dateStr: nextDate,
        startTime: '19:00',
        endTime: '22:00',
        locationName: activeBand?.band.default_rehearsal_location ?? '',
      },
    ]);
  };

  const addSameDayTimeSlot = () => {
    const last = options[options.length - 1];
    const sameDate = last?.dateStr || defaultDay1;
    // Suggest a different time window on the same day
    const lastStartHour = parseInt((last?.startTime || '19:00').split(':')[0] ?? '19', 10);
    const nextStartHour = lastStartHour >= 18 ? Math.max(10, lastStartHour - 3) : Math.min(20, lastStartHour + 3);
    const nextEndHour = Math.min(23, nextStartHour + 3);
    const pad2 = (n: number) => String(n).padStart(2, '0');
    setOptions((prev) => [
      ...prev,
      {
        label: `Time slot ${prev.length + 1}`,
        dateStr: sameDate,
        startTime: `${pad2(nextStartHour)}:00`,
        endTime: `${pad2(nextEndHour)}:00`,
        locationName: last?.locationName ?? activeBand?.band.default_rehearsal_location ?? '',
      },
    ]);
  };

  const removeOption = (idx: number) => {
    setOptions((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  };

  const createMutation = useMutation({
    mutationFn: async (publishImmediately: boolean) => {
      if (!user || !activeBandId) throw new Error('Select a band first');
      if (!title.trim()) throw new Error('Poll title is required');
      if (isScheduling && options.length < 1) throw new Error('Add at least 1 date option');
      if (!isScheduling && options.length < 2) throw new Error('Add at least 2 options');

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
      <KeyboardAwareScrollView contentContainerStyle={styles.content}>
          {/* Top Bar matching Figma 04.3: Cancel | New poll | Draft */}
          <View style={styles.topBar}>
            <Pressable onPress={() => router.back()} hitSlop={10}>
              <Text style={{ color: colors.textMuted, fontSize: 14, fontWeight: '600' }}>
                Cancel
              </Text>
            </Pressable>
            <Text style={{ color: colors.textPrimary, fontSize: 17, fontWeight: '800' }}>
              New poll
            </Text>
            <Pressable onPress={() => createMutation.mutate(false)} hitSlop={10}>
              <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '700' }}>
                Draft
              </Text>
            </Pressable>
          </View>

          {/* Type Chips Row (Figma 04.3: Date & time Cyan active) */}
          <View style={styles.chipRow}>
            {POLL_TYPES.map((t) => {
              const active = pollType === t.id;
              return (
                <Pressable
                  key={t.id}
                  onPress={() => selectPollType(t.id, t.defaultMode)}
                  style={[
                    styles.typeChip,
                    {
                      backgroundColor: active ? primitives.cyan400 : colors.bgSurface,
                      borderColor: active ? primitives.cyan400 : colors.borderSubtle,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: active ? primitives.neutral950 : colors.textSecondary,
                      fontSize: 12,
                      fontWeight: '700',
                    }}
                  >
                    {t.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Poll title* */}
          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>Poll title*</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="e.g. January soundcheck date"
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
          </View>

          {/* Date / Options Card */}
          <View
            style={[
              styles.card,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
            ]}
          >
            <Text style={{ color: colors.brandSecondary, fontSize: 13, fontWeight: '700' }}>
              {isScheduling ? 'Date & time options' : 'Options (minimum 2)'}
            </Text>

            {options.map((opt, idx) => (
              <View
                key={idx}
                style={[
                  styles.optBox,
                  { backgroundColor: colors.bgElevated, borderColor: colors.borderSubtle },
                ]}
              >
                <View style={styles.optHeaderRow}>
                  <TextInput
                    value={opt.label}
                    onChangeText={(val) => updateOption(idx, { label: val })}
                    placeholder={`${idx + 1}. Option label`}
                    placeholderTextColor={colors.textMuted}
                    style={[
                      styles.optInput,
                      { flex: 1, color: colors.textPrimary, borderColor: colors.borderSubtle },
                    ]}
                  />
                  {options.length > 1 ? (
                    <Pressable
                      onPress={() => removeOption(idx)}
                      hitSlop={8}
                      style={[styles.removeOptBtn, { backgroundColor: primitives.coral900 }]}
                    >
                      <Text style={{ color: primitives.coral400, fontSize: 11, fontWeight: '700' }}>
                        Remove
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
                {isScheduling ? (
                  <View style={styles.row}>
                    <View
                      style={[
                        styles.dateBox,
                        {
                          flex: 1.5,
                          backgroundColor: colors.bgSurface,
                          borderColor: colors.borderDefault,
                        },
                      ]}
                    >
                      <TextInput
                        value={opt.dateStr}
                        onChangeText={(val) => updateOption(idx, { dateStr: val })}
                        placeholder="YYYY-MM-DD"
                        placeholderTextColor={colors.textMuted}
                        style={[styles.dateText, { color: colors.textPrimary }]}
                      />
                      <Pressable
                        onPress={() => setDatePickerOptionIdx(idx)}
                        hitSlop={8}
                        style={[styles.calBtn, { backgroundColor: primitives.cyan900 }]}
                      >
                        <CalendarIcon size={14} color={primitives.cyan300} />
                      </Pressable>
                    </View>
                    <TextInput
                      value={opt.startTime}
                      onChangeText={(val) => updateOption(idx, { startTime: val })}
                      placeholder="19:00"
                      placeholderTextColor={colors.textMuted}
                      style={[
                        styles.smallInput,
                        {
                          flex: 0.9,
                          backgroundColor: colors.bgSurface,
                          borderColor: colors.borderDefault,
                          color: colors.textPrimary,
                        },
                      ]}
                    />
                    <TextInput
                      value={opt.endTime}
                      onChangeText={(val) => updateOption(idx, { endTime: val })}
                      placeholder="22:00"
                      placeholderTextColor={colors.textMuted}
                      style={[
                        styles.smallInput,
                        {
                          flex: 0.9,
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

            {isScheduling ? (
              <View style={styles.addBtnRow}>
                <Pressable
                  onPress={addSameDayTimeSlot}
                  style={[
                    styles.addDateBtn,
                    {
                      flex: 1,
                      backgroundColor: primitives.violet900,
                      borderColor: 'rgba(166, 107, 255, 0.55)',
                    },
                  ]}
                >
                  <Text style={{ color: primitives.violet300, fontSize: 12, fontWeight: '700' }}>
                    + Same day, new time
                  </Text>
                </Pressable>
                <Pressable
                  onPress={addOption}
                  style={[
                    styles.addDateBtn,
                    {
                      flex: 1,
                      backgroundColor: primitives.cyan900,
                      borderColor: 'rgba(70, 187, 202, 0.55)',
                    },
                  ]}
                >
                  <Text style={{ color: primitives.cyan300, fontSize: 12, fontWeight: '700' }}>
                    + Add date
                  </Text>
                </Pressable>
              </View>
            ) : (
              <Pressable
                onPress={addOption}
                style={[
                  styles.addDateBtn,
                  { backgroundColor: primitives.cyan900, borderColor: 'rgba(70, 187, 202, 0.55)' },
                ]}
              >
                <Text style={{ color: primitives.cyan300, fontSize: 13, fontWeight: '700' }}>
                  + Add option
                </Text>
              </Pressable>
            )}
          </View>

          {/* Voting Rules Card matching Figma 04.3 */}
          <View
            style={[
              styles.card,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
            ]}
          >
            <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '700' }}>
              Voting rules
            </Text>

            <View style={styles.ruleRow}>
              <Text style={{ color: colors.textMuted, fontSize: 13 }}>Minimum attendance</Text>
              <TextInput
                value={minAttendance}
                onChangeText={setMinAttendance}
                keyboardType="number-pad"
                style={[
                  styles.miniNumInput,
                  {
                    backgroundColor: colors.bgElevated,
                    borderColor: colors.borderDefault,
                    color: colors.textPrimary,
                  },
                ]}
              />
            </View>

            <View style={{ gap: 6 }}>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>Results visibility</Text>
              <View style={styles.chipRow}>
                {VISIBILITY_OPTIONS.map((v) => {
                  const active = visibility === v.id;
                  return (
                    <Pressable
                      key={v.id}
                      onPress={() => setVisibility(v.id)}
                      style={[
                        styles.smallChip,
                        {
                          backgroundColor: active ? primitives.cyan900 : colors.bgElevated,
                          borderColor: active ? primitives.cyan500 : colors.borderSubtle,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: active ? primitives.cyan300 : colors.textSecondary,
                          fontSize: 11,
                          fontWeight: '700',
                        }}
                      >
                        {v.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {isScheduling && members.length > 0 ? (
              <View style={{ gap: 6 }}>
                <Text style={{ color: colors.textMuted, fontSize: 12 }}>Required members</Text>
                <View style={styles.chipRow}>
                  {members.map((m) => {
                    const selected = requiredIds.includes(m.user_id);
                    return (
                      <Pressable
                        key={m.user_id}
                        onPress={() => toggleRequired(m.user_id)}
                        style={[
                          styles.smallChip,
                          {
                            backgroundColor: selected ? primitives.magenta900 : colors.bgElevated,
                            borderColor: selected ? colors.brandPrimary : colors.borderSubtle,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            color: selected ? primitives.magenta300 : colors.textSecondary,
                            fontSize: 11,
                            fontWeight: '700',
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
          </View>

          {/* Glowing Magenta→Violet CTA (Figma 04.3) */}
          <Pressable
            onPress={() => createMutation.mutate(true)}
            disabled={createMutation.isPending}
          >
            <LinearGradient
              colors={[...gradients.stageNeon]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={[styles.publishCta, createMutation.isPending && { opacity: 0.7 }]}
            >
              <Text style={styles.publishCtaText}>
                {createMutation.isPending ? 'Publishing...' : 'Publish poll and notify band'}
              </Text>
            </LinearGradient>
          </Pressable>
      </KeyboardAwareScrollView>

      <DatePickerModal
        visible={datePickerOptionIdx !== null}
        mode="single"
        title={
          datePickerOptionIdx !== null
            ? `Option ${datePickerOptionIdx + 1} date`
            : 'Select date'
        }
        startDate={
          datePickerOptionIdx !== null && options[datePickerOptionIdx]
            ? options[datePickerOptionIdx].dateStr
            : defaultDay1
        }
        onClose={() => setDatePickerOptionIdx(null)}
        onConfirm={({ startDate: picked }) => {
          if (datePickerOptionIdx !== null) {
            updateOption(datePickerOptionIdx, { dateStr: picked });
          }
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { paddingHorizontal: spacing.lg, paddingTop: 24, paddingBottom: 48, gap: 14 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  typeChip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  smallChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  field: { gap: 6 },
  label: { fontSize: 12, fontWeight: '700' },
  input: {
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  optBox: {
    borderRadius: radii.md,
    borderWidth: 1,
    padding: 10,
    gap: 8,
  },
  optHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  removeOptBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.full,
  },
  addBtnRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  addDateBtn: {
    minHeight: 40,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optInput: {
    fontSize: 14,
    fontWeight: '600',
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  row: { flexDirection: 'row', gap: 8 },
  smallInput: {
    borderWidth: 1,
    borderRadius: radii.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 12,
  },
  dateBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radii.sm,
    paddingLeft: 8,
    paddingRight: 4,
    gap: 4,
  },
  dateText: {
    flex: 1,
    fontSize: 12,
    paddingVertical: 8,
  },
  calBtn: {
    width: 28,
    height: 28,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ruleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  miniNumInput: {
    width: 60,
    borderWidth: 1,
    borderRadius: radii.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '700',
  },
  publishCta: {
    minHeight: 50,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: primitives.magenta500,
    shadowOpacity: 0.35,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
  },
  publishCtaText: {
    color: primitives.white,
    fontSize: 15,
    fontWeight: '800',
  },
});
