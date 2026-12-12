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
import { Calendar as CalendarIcon, MapPin, X } from 'lucide-react-native';
import { useBandContext, useI18n, useTheme } from '@/providers/AppProviders';
import { BandFileIcon } from '@/components/BandTimeIcons';
import { DatePickerModal } from '@/components/DatePickerModal';
import { FilePickerModal, type FilePickerUploadResolution } from '@/components/FilePickerModal';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { fetchBandDirectory } from '@/api/phase1';
import { createPollWithOptions } from '@/api/phase2';
import { fetchBandFiles, uploadBandFile } from '@/api/files';
import { encodePollAttachments } from '@/lib/files';
import {
  displayDMYToIso,
  formatDateInputDMY,
  formatTimeInput,
  isoToDisplayDMY,
} from '@/lib/inputMasks';
import { queryKeys } from '@/lib/queryKeys';
import { gradients, primitives, radii, spacing } from '@/theme/tokens';

interface OptionDraft {
  label: string;
  dateStr: string;
  startTime: string;
  endTime: string;
}

export default function NewPollScreen() {
  const { colors } = useTheme();
  const { tr } = useI18n();
  const { user, activeBand, activeBandId } = useBandContext();
  const router = useRouter();
  const queryClient = useQueryClient();
  const isAdmin = activeBand?.role === 'owner' || activeBand?.role === 'admin';

  const defaultDay1 = new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const [title, setTitle] = useState('');
  const [locationName, setLocationName] = useState('');
  const [selectedFileIds, setSelectedFileIds] = useState<string[]>([]);
  const [filePickerOpen, setFilePickerOpen] = useState(false);
  const [requiredIds, setRequiredIds] = useState<string[]>([]);
  const [datePickerOptionIdx, setDatePickerOptionIdx] = useState<number | null>(null);
  const [options, setOptions] = useState<OptionDraft[]>([
    {
      label: 'Evening rehearsal 1',
      dateStr: isoToDisplayDMY(defaultDay1),
      startTime: '19:00',
      endTime: '22:00',
    },
  ]);

  const { data: members = [] } = useQuery({
    queryKey:
      user && activeBandId ? queryKeys.bandMembers(user.id, activeBandId) : ['anon', 'members'],
    queryFn: () => fetchBandDirectory(activeBandId!),
    enabled: Boolean(user && activeBandId),
  });

  const { data: bandFiles = [] } = useQuery({
    queryKey:
      user && activeBandId ? queryKeys.bandFiles(user.id, activeBandId) : ['anon', 'band-files'],
    queryFn: () => fetchBandFiles(activeBandId!),
    enabled: Boolean(user && activeBandId),
  });
  const approvedBandFiles = bandFiles.filter((f) => f.approval_status === 'approved');
  const selectedFiles = approvedBandFiles.filter((f) => selectedFileIds.includes(f.id));

  const inlineUploadMutation = useMutation({
    mutationFn: (args: FilePickerUploadResolution) =>
      uploadBandFile({
        bandId: activeBandId!,
        uploadedBy: user!.id,
        uri: args.picked.uri,
        name: args.finalName,
        mimeType: args.picked.mimeType,
        sizeBytes: args.picked.sizeBytes,
        isAdmin,
        replaceExistingFile: args.replaceExistingFile,
        version: args.version,
      }),
    onSuccess: (uploaded) => {
      if (user && activeBandId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.bandFiles(user.id, activeBandId) });
      }
      setSelectedFileIds((prev) => (prev.includes(uploaded.id) ? prev : [...prev, uploaded.id]));
    },
    onError: (err: Error) => Alert.alert(tr('Upload failed', 'Otpremanje nije uspelo'), err.message),
  });

  const toggleAttachedFile = (fileId: string) => {
    setSelectedFileIds((prev) =>
      prev.includes(fileId) ? prev.filter((id) => id !== fileId) : [...prev, fileId]
    );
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
    const lastIso = last?.dateStr ? displayDMYToIso(last.dateStr) : null;
    const baseDate = lastIso ? new Date(`${lastIso}T12:00:00`) : new Date();
    baseDate.setDate(baseDate.getDate() + 1);
    const nextIso = Number.isNaN(baseDate.getTime())
      ? new Date(Date.now() + (options.length + 4) * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
      : baseDate.toISOString().slice(0, 10);
    setOptions((prev) => [
      ...prev,
      {
        label: `Time slot ${prev.length + 1}`,
        dateStr: isoToDisplayDMY(nextIso),
        startTime: '19:00',
        endTime: '22:00',
      },
    ]);
  };

  const addSameDayTimeSlot = () => {
    const last = options[options.length - 1];
    const sameDate = last?.dateStr || isoToDisplayDMY(defaultDay1);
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
      if (options.length < 1) throw new Error('Add at least 1 date option');

      const tz = activeBand?.band.default_time_zone ?? 'UTC';
      const trimmedLocation = locationName.trim() || null;

      const formattedOptions = options.map((o) => {
        if (!o.label.trim()) throw new Error('Every option must have a label');
        const isoDate = displayDMYToIso(o.dateStr);
        if (!isoDate) {
          throw new Error(`Enter a valid date (DD/MM/YYYY) for "${o.label}"`);
        }
        const startAt = new Date(`${isoDate}T${o.startTime}:00`).toISOString();
        const endAt = new Date(`${isoDate}T${o.endTime}:00`).toISOString();
        if (new Date(endAt) <= new Date(startAt)) {
          throw new Error(`End time must be after start time for "${o.label}"`);
        }
        return {
          label: o.label,
          startAt,
          endAt,
          timeZone: tz,
          locationName: trimmedLocation,
        };
      });

      return createPollWithOptions({
        bandId: activeBandId,
        createdBy: user.id,
        title,
        description: encodePollAttachments(undefined, selectedFileIds),
        pollType: 'date_time',
        votingMode: 'availability',
        minAttendance: requiredIds.length > 0 ? requiredIds.length : null,
        resultsVisibility: 'live',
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
    onError: (err: Error) => Alert.alert(tr('Could not create poll', 'Nije moguće napraviti glasanje'), err.message),
  });

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <KeyboardAwareScrollView contentContainerStyle={styles.content}>
          {/* Top Bar matching Figma 04.3: Cancel | New poll | Draft */}
          <View style={styles.topBar}>
            <Pressable onPress={() => router.back()} hitSlop={10}>
              <Text style={{ color: colors.textMuted, fontSize: 14, fontWeight: '600' }}>
                {tr('Cancel', 'Otkaži')}
              </Text>
            </Pressable>
            <Text style={{ color: colors.textPrimary, fontSize: 17, fontWeight: '800' }}>
              {tr('New poll', 'Novo glasanje')}
            </Text>
            <Pressable onPress={() => createMutation.mutate(false)} hitSlop={10}>
              <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '700' }}>
                {tr('Draft', 'Nacrt')}
              </Text>
            </Pressable>
          </View>

          {/* Poll title* */}
          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>{tr('Poll title*', 'Naslov glasanja*')}</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder={tr('Add poll title', 'Unesi naslov glasanja')}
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
              {tr('Date & time options', 'Opcije datuma i vremena')}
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
                    placeholder={`${idx + 1}. ${tr('Option label', 'Naziv opcije')}`}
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
                        {tr('Remove', 'Ukloni')}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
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
                      onChangeText={(val) => updateOption(idx, { dateStr: formatDateInputDMY(val) })}
                      placeholder="DD/MM/YYYY"
                      placeholderTextColor={colors.textMuted}
                      keyboardType="number-pad"
                      maxLength={10}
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
                    onChangeText={(val) => updateOption(idx, { startTime: formatTimeInput(val) })}
                    placeholder="HH:MM"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="number-pad"
                    maxLength={5}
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
                    onChangeText={(val) => updateOption(idx, { endTime: formatTimeInput(val) })}
                    placeholder="HH:MM"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="number-pad"
                    maxLength={5}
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
              </View>
            ))}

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
                  + {tr('Same day, new time', 'Isti dan, novo vreme')}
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
                  + {tr('Add date', 'Dodaj datum')}
                </Text>
              </Pressable>
            </View>
          </View>

          {/* Optional Card 1: Location */}
          <View
            style={[
              styles.card,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <MapPin size={16} color={primitives.cyan300} />
                <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '700' }}>
                  {tr('Location', 'Lokacija')}
                </Text>
              </View>
              <Text style={{ color: colors.textMuted, fontSize: 11 }}>{tr('Optional', 'Opciono')}</Text>
            </View>
            <TextInput
              value={locationName}
              onChangeText={setLocationName}
              placeholder={tr('Add location', 'Dodaj lokaciju')}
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

          {/* Optional Card 2: Add File */}
          <View
            style={[
              styles.card,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <BandFileIcon size={16} color={primitives.yellow500} />
                <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '700' }}>
                  {tr('Add file', 'Dodaj fajl')}
                </Text>
              </View>
              <Pressable
                onPress={() => setFilePickerOpen(true)}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  borderRadius: radii.full,
                  borderWidth: 1,
                  backgroundColor: primitives.cyan900,
                  borderColor: primitives.cyan500,
                }}
              >
                <Text style={{ color: primitives.cyan300, fontSize: 11, fontWeight: '800' }}>
                  {selectedFiles.length > 0 ? tr('Edit', 'Izmeni') : tr('Attach +', 'Priloži +')}
                </Text>
              </Pressable>
            </View>
            {selectedFiles.length === 0 ? (
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                {tr(
                  'Optional — attach a demo, rider, chart, or photo from Band Files or your phone.',
                  'Opciono — priloži demo, rajder, note ili sliku iz Fajlova benda ili sa telefona.'
                )}
              </Text>
            ) : (
              <View style={{ gap: 6 }}>
                {selectedFiles.map((f) => (
                  <View
                    key={f.id}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      paddingHorizontal: 10,
                      paddingVertical: 8,
                      borderRadius: radii.md,
                      backgroundColor: colors.bgElevated,
                      borderWidth: 1,
                      borderColor: colors.borderSubtle,
                    }}
                  >
                    <Text
                      style={{ color: colors.textPrimary, fontSize: 12.5, fontWeight: '600', flex: 1 }}
                      numberOfLines={1}
                    >
                      {f.name}
                    </Text>
                    <Pressable onPress={() => toggleAttachedFile(f.id)} hitSlop={8}>
                      <X size={15} color={colors.textMuted} />
                    </Pressable>
                  </View>
                ))}
              </View>
            )}
          </View>

          {/* Mandatory Members Card (replaces numeric minimum attendance) */}
          <View
            style={[
              styles.card,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
            ]}
          >
            <View style={styles.ruleRow}>
              <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '700' }}>
                {tr('Mandatory members', 'Obavezni članovi')}
              </Text>
              <Text style={{ color: colors.brandSecondary, fontSize: 12, fontWeight: '700' }}>
                {requiredIds.length === 0 ? tr('Optional', 'Opciono') : `${requiredIds.length} ${tr('mandatory', 'obaveznih')}`}
              </Text>
            </View>
            <Text style={{ color: colors.textMuted, fontSize: 12, lineHeight: 17 }}>
              {tr(
                'Select band members who must be available for this event. Unselected members are optional — if they decline, the event can still be confirmed.',
                'Izaberi članove benda koji moraju biti slobodni za ovaj događaj. Neizabrani članovi su opcioni — ako odbiju, događaj se i dalje može potvrditi.'
              )}
            </Text>

            {members.length > 0 ? (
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
                          backgroundColor: selected ? primitives.cyan900 : colors.bgElevated,
                          borderColor: selected ? primitives.cyan400 : colors.borderSubtle,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: selected ? primitives.cyan300 : colors.textSecondary,
                          fontSize: 12,
                          fontWeight: '700',
                        }}
                      >
                        {selected ? '✓ ' : ''}
                        {m.first_name} {m.last_name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                No active band members found.
              </Text>
            )}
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
                {createMutation.isPending ? tr('Publishing...', 'Objavljivanje...') : tr('Publish poll and notify band', 'Objavi glasanje i obavesti bend')}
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
            ? displayDMYToIso(options[datePickerOptionIdx].dateStr) ?? defaultDay1
            : defaultDay1
        }
        onClose={() => setDatePickerOptionIdx(null)}
        onConfirm={({ startDate: picked }) => {
          if (datePickerOptionIdx !== null) {
            updateOption(datePickerOptionIdx, { dateStr: isoToDisplayDMY(picked) });
          }
        }}
      />

      <FilePickerModal
        visible={filePickerOpen}
        files={approvedBandFiles}
        allBandFiles={bandFiles}
        selectedFileIds={selectedFileIds}
        uploading={inlineUploadMutation.isPending}
        canUploadFromPhone={Boolean(isAdmin || activeBand?.band.allow_member_file_uploads)}
        onToggleFile={toggleAttachedFile}
        onUploadResolved={(res) => inlineUploadMutation.mutate(res)}
        onClose={() => setFilePickerOpen(false)}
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
