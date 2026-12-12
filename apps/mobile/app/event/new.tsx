import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Calendar as CalendarIcon, Check, Paperclip, X } from 'lucide-react-native';
import { useBandContext, useI18n, useTheme } from '@/providers/AppProviders';
import { Button } from '@/components/Button';
import { DatePickerModal, type OccupiedDateEntry } from '@/components/DatePickerModal';
import { FilePickerModal, type FilePickerUploadResolution } from '@/components/FilePickerModal';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { ModalBackdrop, modalSurfaceColors } from '@/components/ModalBackdrop';
import { fetchBandDirectory } from '@/api/phase1';
import {
  createBandEvent,
  createEventProposal,
  createPersonalEvent,
  fetchUnifiedCalendar,
} from '@/api/phase2';
import { fetchBandSetlists, setEventLinkedSetlist } from '@/api/phase4';
import { fetchBandFiles, setEventAttachedFiles, uploadBandFile } from '@/api/files';
import {
  COMMON_EVENT_TIME_ZONES,
  DEFAULT_EVENT_TIME_ZONE,
  supportsEventItinerary,
} from '@/lib/itinerary';
import { formatTimeRange, toDateKey } from '@/lib/scheduling';
import {
  displayDMYToIso,
  formatDateInputDMY,
  formatTimeInput,
  isoToDisplayDMY,
} from '@/lib/inputMasks';
import { queryKeys } from '@/lib/queryKeys';
import { primitives, radii, spacing } from '@/theme/tokens';
import type { BandEvent, EventType, PersonalEventCategory } from '@/types/database';

type CreateMode = 'event' | 'proposal' | 'personal';
type PickerTarget = 'start' | 'end' | 'range' | null;

const EVENT_TYPES: ReadonlyArray<{ id: EventType; label: string }> = [
  { id: 'rehearsal', label: 'Rehearsal' },
  { id: 'concert_gig', label: 'Concert / gig' },
  { id: 'travel', label: 'Travel' },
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
  const { tr } = useI18n();
  const { user, activeBand, activeBandId } = useBandContext();
  const router = useRouter();
  const queryClient = useQueryClient();

  const eventTypeOptions = useMemo(
    () =>
      EVENT_TYPES.map((et) => ({
        ...et,
        label:
          et.id === 'rehearsal'
            ? tr('Rehearsal', 'Proba')
            : et.id === 'concert_gig'
            ? tr('Concert / gig', 'Koncert / svirka')
            : et.id === 'travel'
            ? tr('Travel', 'Putovanje')
            : et.id === 'soundcheck'
            ? tr('Soundcheck', 'Tonska proba')
            : et.id === 'recording_session'
            ? tr('Recording', 'Snimanje')
            : tr('Meeting', 'Sastanak'),
      })),
    [tr]
  );

  const personalCategoryOptions = useMemo(
    () =>
      PERSONAL_CATEGORIES.map((pc) => ({
        ...pc,
        label:
          pc.id === 'work'
            ? tr('Work', 'Posao')
            : pc.id === 'travel'
            ? tr('Travel', 'Putovanje')
            : pc.id === 'holiday'
            ? tr('Holiday', 'Odmor')
            : tr('Personal', 'Lično'),
      })),
    [tr]
  );

  const defaultDate = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const [mode, setMode] = useState<CreateMode>(initialMode);
  const [title, setTitle] = useState('');
  const [eventType, setEventType] = useState<EventType>('rehearsal');
  const [category, setCategory] = useState<PersonalEventCategory>('work');
  const [startDate, setStartDate] = useState(defaultDate);
  const [endDate, setEndDate] = useState(defaultDate);
  const [startDateText, setStartDateText] = useState(() => isoToDisplayDMY(defaultDate));
  const [endDateText, setEndDateText] = useState(() => isoToDisplayDMY(defaultDate));
  const [allDay, setAllDay] = useState(false);
  const [startTime, setStartTime] = useState('19:00');
  const [endTime, setEndTime] = useState('21:00');
  const [locationName, setLocationName] = useState(
    activeBand?.band.default_rehearsal_location ?? ''
  );
  const [departureCity, setDepartureCity] = useState(activeBand?.band.home_city ?? '');
  const [destinationCity, setDestinationCity] = useState('');
  const [eventTimeZone, setEventTimeZone] = useState(
    activeBand?.band.default_time_zone || DEFAULT_EVENT_TIME_ZONE
  );
  const [logisticsNotes, setLogisticsNotes] = useState('');
  const [notes, setNotes] = useState('');
  const [pickerTarget, setPickerTarget] = useState<PickerTarget>(null);
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [rosterInitializedForBand, setRosterInitializedForBand] = useState<string | null>(null);
  const [selectedSetlistId, setSelectedSetlistId] = useState<string | null>(null);
  const [selectedFileIds, setSelectedFileIds] = useState<string[]>([]);
  const [filePickerOpen, setFilePickerOpen] = useState(false);
  const [conflictConfirmOpts, setConflictConfirmOpts] = useState<{
    continueToItinerary: boolean;
  } | null>(null);

  const isAdmin = activeBand?.role === 'owner' || activeBand?.role === 'admin';

  const { data: bandMembers = [] } = useQuery({
    queryKey:
      user && activeBandId ? queryKeys.bandMembers(user.id, activeBandId) : ['anon', 'members'],
    queryFn: () => fetchBandDirectory(activeBandId!),
    enabled: Boolean(user && activeBandId && mode === 'event'),
  });

  const { data: bandSetlists = [] } = useQuery({
    queryKey:
      user && activeBandId ? queryKeys.bandSetlists(user.id, activeBandId) : ['anon', 'setlists'],
    queryFn: () => fetchBandSetlists(activeBandId!),
    enabled: Boolean(user && activeBandId && mode === 'event' && isAdmin),
  });

  const { data: bandFiles = [] } = useQuery({
    queryKey:
      user && activeBandId ? queryKeys.bandFiles(user.id, activeBandId) : ['anon', 'files'],
    queryFn: () => fetchBandFiles(activeBandId!),
    enabled: Boolean(user && activeBandId && mode === 'event' && isAdmin),
  });

  const approvedBandFiles = useMemo(
    () => bandFiles.filter((f) => f.approval_status === 'approved'),
    [bandFiles]
  );

  const toggleAttachedFile = (fileId: string) => {
    setSelectedFileIds((prev) =>
      prev.includes(fileId) ? prev.filter((x) => x !== fileId) : [...prev, fileId]
    );
  };

  const inlineUploadMutation = useMutation({
    mutationFn: (args: FilePickerUploadResolution) =>
      uploadBandFile({
        bandId: activeBandId!,
        uploadedBy: user!.id,
        uri: args.picked.uri,
        name: args.finalName,
        mimeType: args.picked.mimeType,
        sizeBytes: args.picked.sizeBytes,
        isAdmin: true,
        replaceExistingFile: args.replaceExistingFile,
        version: args.version,
      }),
    onSuccess: (uploaded) => {
      if (user && activeBandId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.bandFiles(user.id, activeBandId) });
      }
      setSelectedFileIds((prev) => (prev.includes(uploaded.id) ? prev : [...prev, uploaded.id]));
    },
    onError: (err: Error) => Alert.alert('Upload failed', err.message),
  });

  const activeSetlists = useMemo(
    () => bandSetlists.filter((s) => !s.archived_at),
    [bandSetlists]
  );

  const activeBandMembers = bandMembers.filter((m) => m.status === 'active');

  useEffect(() => {
    if (activeBandId && activeBandMembers.length > 0 && rosterInitializedForBand !== activeBandId) {
      setSelectedUserIds(activeBandMembers.map((m) => m.user_id));
      setRosterInitializedForBand(activeBandId);
    }
  }, [activeBandId, activeBandMembers, rosterInitializedForBand]);

  const toggleRosterMember = (uid: string) => {
    setSelectedUserIds((prev) =>
      prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]
    );
  };

  const showTouringLogistics = mode === 'event' && supportsEventItinerary(eventType);

  // Load unified calendar window so occupied dates are visible in the date picker & when typing dates
  const calWindow = useMemo(() => {
    const start = new Date();
    start.setDate(start.getDate() - 30);
    const end = new Date();
    end.setDate(end.getDate() + 365);
    return { startIso: start.toISOString(), endIso: end.toISOString() };
  }, []);

  const { data: unifiedItems = [] } = useQuery({
    queryKey: user
      ? queryKeys.unifiedCalendarRange(user.id, calWindow.startIso, calWindow.endIso, null, true)
      : ['anon', 'cal-occupied'],
    queryFn: () =>
      fetchUnifiedCalendar({
        startAt: calWindow.startIso,
        endAt: calWindow.endIso,
        bandId: null,
        includeProposed: true,
      }),
    enabled: Boolean(user),
  });

  const occupiedDates = useMemo<Record<string, OccupiedDateEntry[]>>(() => {
    const map: Record<string, OccupiedDateEntry[]> = {};
    for (const item of unifiedItems) {
      if (item.rsvp_status === 'not_going') continue;
      const start = new Date(item.start_at);
      const end = new Date(item.end_at);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) continue;

      const kind: OccupiedDateEntry['kind'] =
        item.item_type === 'personal_event'
          ? 'busy'
          : item.status === 'confirmed'
          ? 'confirmed'
          : 'proposed';
      const timeLabel = formatTimeRange(item.start_at, item.end_at);

      const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
      const endDay = new Date(end.getFullYear(), end.getMonth(), end.getDate());
      let guard = 0;
      while (cursor <= endDay && guard < 31) {
        const key = toDateKey(cursor);
        if (!map[key]) map[key] = [];
        map[key].push({ title: item.title, timeLabel, kind });
        cursor.setDate(cursor.getDate() + 1);
        guard++;
      }
    }
    return map;
  }, [unifiedItems]);

  const typedRangeConflicts = useMemo(() => {
    if (startDate.length !== 10) return [];
    const rangeEnd = endDate.length === 10 && endDate >= startDate ? endDate : startDate;
    const list: Array<OccupiedDateEntry & { dateKey: string }> = [];
    for (const [k, entries] of Object.entries(occupiedDates)) {
      if (k >= startDate && k <= rangeEnd) {
        for (const e of entries) {
          list.push({ ...e, dateKey: k });
        }
      }
    }
    return list;
  }, [occupiedDates, startDate, endDate]);

  const handleRequestSubmit = (opts: { continueToItinerary: boolean }) => {
    if (typedRangeConflicts.length > 0) {
      setConflictConfirmOpts(opts);
      return;
    }
    mutation.mutate(opts);
  };

  const mutation = useMutation({
    mutationFn: async (opts?: { continueToItinerary?: boolean }) => {
      if (!user) throw new Error('Sign in required');
      if (!title.trim()) throw new Error('Title is required');

      const effectiveStartTime = allDay ? '00:00' : startTime;
      const effectiveEndTime = allDay ? '23:59' : endTime;

      const startAt = new Date(`${startDate}T${effectiveStartTime}:00`).toISOString();
      const endAt = new Date(`${endDate}T${effectiveEndTime}:00`).toISOString();

      if (Number.isNaN(new Date(startAt).getTime()) || Number.isNaN(new Date(endAt).getTime())) {
        throw new Error('Please enter valid dates (YYYY-MM-DD) and times (HH:MM)');
      }
      if (new Date(endAt) <= new Date(startAt)) {
        throw new Error('End date & time must be after start date & time');
      }

      const tz =
        showTouringLogistics
          ? eventTimeZone || DEFAULT_EVENT_TIME_ZONE
          : activeBand?.band.default_time_zone || DEFAULT_EVENT_TIME_ZONE;

      if (mode === 'personal') {
        await createPersonalEvent({
          userId: user.id,
          title,
          category,
          startAt,
          endAt,
          timeZone: tz,
          isBusy: true,
          notes,
        });
        return { createdEvent: null as BandEvent | null, continueToItinerary: false };
      }

      if (!activeBandId) throw new Error('Select a band first');

      if (mode === 'proposal') {
        await createEventProposal({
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
        return { createdEvent: null as BandEvent | null, continueToItinerary: false };
      }

      const createdEvent = await createBandEvent({
        bandId: activeBandId,
        title,
        eventType,
        startAt,
        endAt,
        timeZone: tz,
        status: 'confirmed',
        locationName,
        description: notes,
        participantUserIds: activeBandMembers.length > 0 ? selectedUserIds : null,
        departureCity: showTouringLogistics ? departureCity : undefined,
        destinationCity: showTouringLogistics ? destinationCity : undefined,
        logisticsNotes: showTouringLogistics ? logisticsNotes : undefined,
      });
      if (selectedSetlistId && user) {
        await setEventLinkedSetlist({
          bandId: activeBandId,
          eventId: createdEvent.id,
          setlistId: selectedSetlistId,
          linkedBy: user.id,
        });
      }
      if (selectedFileIds.length > 0 && user) {
        await setEventAttachedFiles({
          bandId: activeBandId,
          eventId: createdEvent.id,
          fileIds: selectedFileIds,
          attachedBy: user.id,
        });
      }
      return {
        createdEvent,
        continueToItinerary: Boolean(opts?.continueToItinerary && showTouringLogistics),
      };
    },
    onSuccess: (result) => {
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
      if (mode === 'proposal') {
        Alert.alert(
          tr('Proposal submitted', 'Predlog poslat'),
          tr(
            'Your proposed date is now pending admin review. Once approved, it will appear in Open polls.',
            'Tvoj predloženi termin čeka odobrenje admina. Kada bude odobren, pojaviće se u Otvorenim glasanjima.'
          ),
          [{ text: 'OK', onPress: () => router.back() }]
        );
      } else if (result.continueToItinerary && result.createdEvent) {
        router.replace({
          pathname: '/event/itinerary',
          params: { eventId: result.createdEvent.id, autoAdd: '1' },
        });
      } else {
        router.back();
      }
    },
    onError: (err: Error) => Alert.alert(tr('Could not save', 'Nije moguće sačuvati'), err.message),
  });

  const isMultiDay = startDate !== endDate;

  const handleDateModalConfirm = (result: { startDate: string; endDate: string }) => {
    if (pickerTarget === 'start') {
      setStartDate(result.startDate);
      setStartDateText(isoToDisplayDMY(result.startDate));
      if (result.startDate > endDate) {
        setEndDate(result.startDate);
        setEndDateText(isoToDisplayDMY(result.startDate));
      }
    } else if (pickerTarget === 'end') {
      if (result.startDate < startDate) {
        setStartDate(result.startDate);
        setStartDateText(isoToDisplayDMY(result.startDate));
        setEndDate(startDate);
        setEndDateText(isoToDisplayDMY(startDate));
      } else {
        setEndDate(result.startDate);
        setEndDateText(isoToDisplayDMY(result.startDate));
      }
    } else if (pickerTarget === 'range') {
      setStartDate(result.startDate);
      setStartDateText(isoToDisplayDMY(result.startDate));
      setEndDate(result.endDate);
      setEndDateText(isoToDisplayDMY(result.endDate));
      if (result.startDate !== result.endDate) {
        setAllDay(true);
      }
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        <KeyboardAwareScrollView contentContainerStyle={[styles.content, { paddingBottom: 32 }]}>
          <View style={styles.topBar}>
            <Pressable onPress={() => router.back()} hitSlop={10}>
              <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '700' }}>
                ← {tr('Back', 'Nazad')}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setPickerTarget('range')}
              style={[
                styles.rangePill,
                { backgroundColor: primitives.cyan900, borderColor: 'rgba(70,187,202,0.55)' },
              ]}
            >
              <CalendarIcon size={13} color={primitives.cyan300} />
              <Text style={{ color: primitives.cyan300, fontSize: 12, fontWeight: '700' }}>
                {tr('Pick date range', 'Izaberi opseg datuma')}
              </Text>
            </Pressable>
          </View>

          <View
            style={[
              styles.card,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
            ]}
          >
            <Text style={[styles.h1, { color: colors.textPrimary }]}>
              {mode === 'personal'
                ? tr('New private busy block', 'Novo lično zauzeće')
                : mode === 'proposal'
                ? tr('Propose a band date', 'Predloži termin benda')
                : tr('New band event', 'Novi događaj benda')}
            </Text>

            {/* Mode Switcher */}
            <View style={styles.chipRow}>
              {isAdmin && activeBand ? (
                <Pressable
                  onPress={() => setMode('event')}
                  style={[
                    styles.chip,
                    {
                      backgroundColor:
                        mode === 'event' ? colors.brandPrimarySubtle : colors.bgElevated,
                      borderColor: mode === 'event' ? colors.brandPrimary : colors.borderSubtle,
                    },
                  ]}
                >
                  <Text style={{ color: colors.textPrimary, fontSize: 12, fontWeight: '700' }}>
                    {tr('Band event', 'Događaj benda')}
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
                      borderColor:
                        mode === 'proposal' ? colors.brandSecondary : colors.borderSubtle,
                    },
                  ]}
                >
                  <Text style={{ color: colors.textPrimary, fontSize: 12, fontWeight: '700' }}>
                    {tr('Propose date', 'Predloži termin')}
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
                <Text style={{ color: colors.textPrimary, fontSize: 12, fontWeight: '700' }}>
                  {tr('Private busy block', 'Lično zauzeće')}
                </Text>
              </Pressable>
            </View>

            {/* Title */}
            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>{tr('Title*', 'Naziv*')}</Text>
              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder={
                  mode === 'personal'
                    ? tr('Add title', 'Unesi naziv')
                    : tr('Add event title', 'Unesi naziv događaja')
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

            {/* Category or Event Type */}
            {mode === 'personal' ? (
              <View style={styles.field}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>{tr('Category', 'Kategorija')}</Text>
                <View style={styles.chipRow}>
                  {personalCategoryOptions.map((c) => (
                    <Pressable
                      key={c.id}
                      onPress={() => setCategory(c.id)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor:
                            category === c.id ? colors.brandVioletSubtle : colors.bgElevated,
                          borderColor:
                            category === c.id ? colors.brandViolet : colors.borderSubtle,
                        },
                      ]}
                    >
                      <Text style={{ color: colors.textPrimary, fontSize: 12, fontWeight: '600' }}>
                        {c.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : (
              <View style={styles.field}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>{tr('Event type', 'Tip događaja')}</Text>
                <View style={styles.chipRow}>
                  {eventTypeOptions.map((t) => (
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
                      <Text style={{ color: colors.textPrimary, fontSize: 12, fontWeight: '600' }}>
                        {t.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            )}

            {/* Start Date & End Date with Calendar Modal Icon Buttons */}
            <View style={styles.row}>
              <View style={[styles.field, { flex: 1 }]}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>{tr('Start date', 'Datum početka')}</Text>
                <View
                  style={[
                    styles.dateInputBox,
                    { backgroundColor: colors.bgElevated, borderColor: colors.borderDefault },
                  ]}
                >
                  <TextInput
                    value={startDateText}
                    onChangeText={(val) => {
                      const masked = formatDateInputDMY(val);
                      setStartDateText(masked);
                      const iso = displayDMYToIso(masked);
                      if (iso) {
                        setStartDate(iso);
                        if (iso > endDate) {
                          setEndDate(iso);
                          setEndDateText(masked);
                        }
                      }
                    }}
                    placeholder="DD/MM/YYYY"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="number-pad"
                    maxLength={10}
                    style={[styles.dateTextInput, { color: colors.textPrimary }]}
                  />
                  <Pressable
                    onPress={() => setPickerTarget('start')}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel="Open start date calendar"
                    style={[styles.calIconBtn, { backgroundColor: primitives.cyan900 }]}
                  >
                    <CalendarIcon size={16} color={primitives.cyan300} />
                  </Pressable>
                </View>
              </View>

              <View style={[styles.field, { flex: 1 }]}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>{tr('End date', 'Datum završetka')}</Text>
                <View
                  style={[
                    styles.dateInputBox,
                    { backgroundColor: colors.bgElevated, borderColor: colors.borderDefault },
                  ]}
                >
                  <TextInput
                    value={endDateText}
                    onChangeText={(val) => {
                      const masked = formatDateInputDMY(val);
                      setEndDateText(masked);
                      const iso = displayDMYToIso(masked);
                      if (iso) setEndDate(iso);
                    }}
                    placeholder="DD/MM/YYYY"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="number-pad"
                    maxLength={10}
                    style={[styles.dateTextInput, { color: colors.textPrimary }]}
                  />
                  <Pressable
                    onPress={() => setPickerTarget('end')}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel="Open end date calendar"
                    style={[styles.calIconBtn, { backgroundColor: primitives.cyan900 }]}
                  >
                    <CalendarIcon size={16} color={primitives.cyan300} />
                  </Pressable>
                </View>
              </View>
            </View>

            {/* Live Occupied Date Warning (shows immediately when picking OR typing an occupied date) */}
            {typedRangeConflicts.length > 0 ? (
              <View
                style={{
                  backgroundColor: 'rgba(244, 63, 94, 0.14)',
                  borderWidth: 1,
                  borderColor: 'rgba(244, 63, 94, 0.45)',
                  borderRadius: radii.md,
                  paddingHorizontal: 12,
                  paddingVertical: 9,
                  gap: 4,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <AlertTriangle size={14} color={primitives.coral400} />
                  <Text style={{ color: primitives.coral400, fontSize: 12, fontWeight: '800' }}>
                    {tr('Date already occupied on calendar', 'Datum je već zauzet u kalendaru')}
                  </Text>
                </View>
                {typedRangeConflicts.map((c, idx) => (
                  <Text
                    key={`${c.dateKey}-${idx}`}
                    numberOfLines={1}
                    style={{ color: primitives.neutral100, fontSize: 11, fontWeight: '600' }}
                  >
                    • {c.dateKey}: {c.title}
                    {c.timeLabel ? ` (${c.timeLabel})` : ''}
                  </Text>
                ))}
              </View>
            ) : null}

            {/* All-day toggle (especially handy for multi-day trips/holidays) */}
            <View
              style={[
                styles.allDayRow,
                { backgroundColor: colors.bgElevated, borderColor: colors.borderSubtle },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '700' }}>
                  {tr('All day', 'Ceo dan')}{isMultiDay ? ` (${tr('multi-day span', 'višednevno')})` : ''}
                </Text>
                <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                  {allDay
                    ? tr(
                        `Blocks ${startDate}${isMultiDay ? ` through ${endDate}` : ''} completely`,
                        `Zauzima ${startDateText}${isMultiDay ? ` do ${endDateText}` : ''} u potpunosti`
                      )
                    : tr('Set exact start and end hours below', 'Unesi tačno vreme početka i kraja ispod')}
                </Text>
              </View>
              <Switch
                value={allDay}
                onValueChange={setAllDay}
                trackColor={{ false: colors.bgInteractive, true: primitives.emerald500 }}
                thumbColor={primitives.white}
              />
            </View>

            {/* Start & End Time (hidden when All day is ON) */}
            {!allDay ? (
              <View style={styles.row}>
                <View style={[styles.field, { flex: 1 }]}>
                  <Text style={[styles.label, { color: colors.textSecondary }]}>{tr('Start (HH:MM)', 'Početak (HH:MM)')}</Text>
                  <TextInput
                    value={startTime}
                    onChangeText={(val) => setStartTime(formatTimeInput(val))}
                    placeholder="HH:MM"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="number-pad"
                    maxLength={5}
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
                  <Text style={[styles.label, { color: colors.textSecondary }]}>{tr('End (HH:MM)', 'Kraj (HH:MM)')}</Text>
                  <TextInput
                    value={endTime}
                    onChangeText={(val) => setEndTime(formatTimeInput(val))}
                    placeholder="HH:MM"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="number-pad"
                    maxLength={5}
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
            ) : null}

            {/* Location (band events & proposals) */}
            {mode !== 'personal' ? (
              <View style={styles.field}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>{tr('Location', 'Lokacija')}</Text>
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
            ) : null}

            {/* Touring & Concert Logistics (Concerts / Gigs / Travel only) */}
            {showTouringLogistics ? (
              <>
                <View style={styles.row}>
                  <View style={[styles.field, { flex: 1 }]}>
                    <Text style={[styles.label, { color: colors.textSecondary }]}>
                      {tr('Departure city', 'Grad polaska')}
                    </Text>
                    <TextInput
                      value={departureCity}
                      onChangeText={setDepartureCity}
                      placeholder={tr('Add departure city', 'Dodaj grad polaska')}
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
                    <Text style={[styles.label, { color: colors.textSecondary }]}>
                      {tr('Destination city', 'Grad odredišta')}
                    </Text>
                    <TextInput
                      value={destinationCity}
                      onChangeText={setDestinationCity}
                      placeholder={tr('Add destination city', 'Dodaj grad odredišta')}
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

                <View style={styles.field}>
                  <Text style={[styles.label, { color: colors.textSecondary }]}>
                    {tr('Event time zone*', 'Vremenska zona događaja*')}
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 6 }}
                  >
                    {COMMON_EVENT_TIME_ZONES.map((tzOpt) => {
                      const active = eventTimeZone === tzOpt;
                      return (
                        <Pressable
                          key={tzOpt}
                          onPress={() => setEventTimeZone(tzOpt)}
                          style={[
                            styles.chip,
                            {
                              backgroundColor: active
                                ? colors.brandSecondarySubtle
                                : colors.bgElevated,
                              borderColor: active ? colors.brandSecondary : colors.borderSubtle,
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
                            {tzOpt}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>

                <View style={styles.field}>
                  <Text style={[styles.label, { color: primitives.amber400 }]}>
                    {tr('Trip notes / Important reminders', 'Napomene za put / Važni podsetnici')}
                  </Text>
                  <TextInput
                    value={logisticsNotes}
                    onChangeText={setLogisticsNotes}
                    placeholder={tr(
                      'e.g. Bring passports, ATA Carnet docs, black stage attire...',
                      'npr. Poneti pasoše, ATA karnet, crnu garderobu za binu...'
                    )}
                    placeholderTextColor={colors.textMuted}
                    multiline
                    style={[
                      styles.input,
                      {
                        minHeight: 68,
                        textAlignVertical: 'top',
                        backgroundColor: colors.bgElevated,
                        borderColor: 'rgba(245, 158, 11, 0.45)',
                        color: colors.textPrimary,
                      },
                    ]}
                  />
                </View>
              </>
            ) : null}

            {/* Optional Setlist Link (Admin-selected, never automated) */}
            {mode === 'event' && isAdmin ? (
              <View style={styles.field}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={[styles.label, { color: colors.textSecondary }]}>
                    {tr('Link setlist (optional)', 'Poveži setlistu (opciono)')}
                  </Text>
                  {selectedSetlistId ? (
                    <Pressable onPress={() => setSelectedSetlistId(null)}>
                      <Text style={{ color: colors.brandSecondary, fontSize: 11, fontWeight: '700' }}>
                        {tr('Clear', 'Ukloni')}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
                {activeSetlists.length === 0 ? (
                  <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                    {tr('No saved setlists in this band yet.', 'Još nema sačuvanih setlista u ovom bendu.')}
                  </Text>
                ) : (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 8 }}
                  >
                    <Pressable
                      onPress={() => setSelectedSetlistId(null)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor:
                            selectedSetlistId === null
                              ? colors.brandSecondarySubtle
                              : colors.bgElevated,
                          borderColor:
                            selectedSetlistId === null
                              ? colors.brandSecondary
                              : colors.borderSubtle,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color:
                            selectedSetlistId === null
                              ? primitives.cyan300
                              : colors.textSecondary,
                          fontSize: 12,
                          fontWeight: '700',
                        }}
                      >
                        None
                      </Text>
                    </Pressable>
                    {activeSetlists.map((sl) => {
                      const active = selectedSetlistId === sl.id;
                      return (
                        <Pressable
                          key={sl.id}
                          onPress={() => setSelectedSetlistId(active ? null : sl.id)}
                          style={[
                            styles.chip,
                            {
                              backgroundColor: active
                                ? colors.brandPrimarySubtle
                                : colors.bgElevated,
                              borderColor: active ? colors.brandPrimary : colors.borderSubtle,
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 6,
                            },
                          ]}
                        >
                          {active ? <Check size={12} color={primitives.magenta300} /> : null}
                          <Text
                            style={{
                              color: active ? primitives.magenta300 : colors.textPrimary,
                              fontSize: 12,
                              fontWeight: '700',
                            }}
                          >
                            {sl.name}
                          </Text>
                          <Text
                            style={{
                              color: colors.textMuted,
                              fontSize: 10,
                              fontWeight: '600',
                              textTransform: 'capitalize',
                            }}
                          >
                            • {sl.setlist_type}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                )}
              </View>
            ) : null}

            {/* Optional File Attachments — "Attach file +" opens the band file database */}
            {mode === 'event' && isAdmin ? (
              <View style={styles.field}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={[styles.label, { color: colors.textSecondary }]}>
                    {tr('Attach files (optional', 'Priloži fajlove (opciono')}{selectedFileIds.length > 0 ? ` • ${selectedFileIds.length} ${tr('attached', 'priloženo')}` : ''})
                  </Text>
                </View>

                <Pressable
                  onPress={() => setFilePickerOpen(true)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    paddingVertical: 12,
                    paddingHorizontal: 14,
                    borderRadius: radii.md,
                    backgroundColor: colors.bgElevated,
                    borderWidth: 1,
                    borderColor: colors.brandSecondary,
                    borderStyle: 'dashed',
                  }}
                >
                  <Paperclip size={15} color={primitives.cyan300} />
                  <Text style={{ color: primitives.cyan300, fontSize: 13, fontWeight: '700' }}>
                    {tr('Attach file +', 'Priloži fajl +')}
                  </Text>
                </Pressable>

                {selectedFileIds.length > 0 ? (
                  <View style={{ gap: 6, marginTop: 4 }}>
                    {selectedFileIds.map((fid) => {
                      const file = approvedBandFiles.find((f) => f.id === fid);
                      if (!file) return null;
                      return (
                        <View
                          key={file.id}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            paddingHorizontal: 12,
                            paddingVertical: 9,
                            borderRadius: radii.md,
                            backgroundColor: colors.brandPrimarySubtle,
                            borderWidth: 1,
                            borderColor: 'rgba(233, 96, 155, 0.5)',
                          }}
                        >
                          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Paperclip size={13} color={primitives.magenta300} />
                            <Text
                              style={{
                                color: colors.textPrimary,
                                fontSize: 12,
                                fontWeight: '700',
                                flexShrink: 1,
                              }}
                              numberOfLines={1}
                            >
                              {file.name}
                            </Text>
                            <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '600' }}>
                              • {file.file_extension}
                            </Text>
                          </View>
                          <Pressable onPress={() => toggleAttachedFile(file.id)} hitSlop={8}>
                            <X size={15} color={primitives.magenta300} />
                          </Pressable>
                        </View>
                      );
                    })}
                  </View>
                ) : null}
              </View>
            ) : null}

            {/* Event Roster Selector (all Band Events — Permanent & Reserve selectable) */}
            {mode === 'event' && activeBandMembers.length > 0 ? (
              <View style={styles.field}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={[styles.label, { color: colors.textSecondary }]}>
                    {tr('Event roster', 'Učesnici događaja')} ({selectedUserIds.length}/{activeBandMembers.length} {tr('selected', 'izabrano')})
                  </Text>
                  <Pressable
                    onPress={() =>
                      setSelectedUserIds(
                        selectedUserIds.length === activeBandMembers.length
                          ? []
                          : activeBandMembers.map((m) => m.user_id)
                      )
                    }
                  >
                    <Text style={{ color: colors.brandSecondary, fontSize: 11, fontWeight: '700' }}>
                      {selectedUserIds.length === activeBandMembers.length ? tr('Clear all', 'Ukloni sve') : tr('Select all', 'Izaberi sve')}
                    </Text>
                  </Pressable>
                </View>
                <View style={{ gap: 6 }}>
                  {activeBandMembers.map((m) => {
                    const checked = selectedUserIds.includes(m.user_id);
                    const isReserve = m.member_tier === 'reserve';
                    const roleText =
                      m.band_instruments.length > 0
                        ? m.band_instruments.join(', ')
                        : m.profile_instruments.join(', ');
                    return (
                      <Pressable
                        key={m.member_id}
                        onPress={() => toggleRosterMember(m.user_id)}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          paddingHorizontal: 12,
                          paddingVertical: 9,
                          borderRadius: radii.md,
                          backgroundColor: colors.bgElevated,
                          borderWidth: 1,
                          borderColor: checked ? primitives.cyan500 : colors.borderSubtle,
                        }}
                      >
                        <View style={{ flex: 1, gap: 1 }}>
                          <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '700' }}>
                            {`${m.first_name} ${m.last_name}`.trim()}
                          </Text>
                          {roleText ? (
                            <Text style={{ color: colors.textMuted, fontSize: 11 }}>{roleText}</Text>
                          ) : null}
                        </View>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          <View
                            style={{
                              paddingHorizontal: 8,
                              paddingVertical: 3,
                              borderRadius: radii.full,
                              backgroundColor: isReserve ? primitives.amber900 : primitives.violet900,
                            }}
                          >
                            <Text
                              style={{
                                color: isReserve ? primitives.amber400 : primitives.violet300,
                                fontSize: 10,
                                fontWeight: '700',
                              }}
                            >
                              {isReserve ? 'Reserve' : 'Permanent'}
                            </Text>
                          </View>
                          <View
                            style={{
                              width: 22,
                              height: 22,
                              borderRadius: 6,
                              alignItems: 'center',
                              justifyContent: 'center',
                              backgroundColor: checked ? primitives.emerald500 : 'transparent',
                              borderWidth: 1.5,
                              borderColor: checked ? primitives.emerald500 : colors.borderDefault,
                            }}
                          >
                            {checked ? <Check size={14} color={primitives.neutral950} strokeWidth={3} /> : null}
                          </View>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            {/* Notes */}
            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>{tr('Notes', 'Napomene')}</Text>
              <TextInput
                value={notes}
                onChangeText={setNotes}
                placeholder={tr('Add notes', 'Dodaj napomene')}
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

            {/* Primary Submit CTAs — Guided Continue flow for Concerts/Gigs/Travel */}
            {showTouringLogistics ? (
              <View style={{ gap: 10 }}>
                <Pressable
                  onPress={() => handleRequestSubmit({ continueToItinerary: true })}
                  disabled={mutation.isPending}
                  style={[styles.emeraldCta, mutation.isPending && { opacity: 0.7 }]}
                >
                  <Text style={styles.emeraldCtaText}>
                    {mutation.isPending ? tr('Saving...', 'Čuvanje...') : tr('Continue to itinerary →', 'Nastavi na itinerer →')}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => handleRequestSubmit({ continueToItinerary: false })}
                  disabled={mutation.isPending}
                  style={{
                    minHeight: 44,
                    borderRadius: radii.lg,
                    borderWidth: 1,
                    borderColor: colors.borderDefault,
                    backgroundColor: colors.bgElevated,
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: mutation.isPending ? 0.6 : 1,
                  }}
                >
                  <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '700' }}>
                    {tr('Save & finish for now (edit later)', 'Sačuvaj za sada (izmeni kasnije)')}
                  </Text>
                </Pressable>
              </View>
            ) : (
              <Pressable
                onPress={() => handleRequestSubmit({ continueToItinerary: false })}
                disabled={mutation.isPending}
                style={[styles.emeraldCta, mutation.isPending && { opacity: 0.7 }]}
              >
                <Text style={styles.emeraldCtaText}>
                  {mutation.isPending
                    ? tr('Saving...', 'Čuvanje...')
                    : mode === 'personal'
                    ? tr('Save busy block', 'Sačuvaj zauzeće')
                    : mode === 'proposal'
                    ? tr('Submit proposal', 'Pošalji predlog')
                    : tr('Create and confirm event', 'Napravi i potvrdi događaj')}
                </Text>
              </Pressable>
            )}
          </View>
        </KeyboardAwareScrollView>
      </KeyboardAvoidingView>

      {/* Calendar Picker Modal (shows occupied dates!) */}
      <DatePickerModal
        visible={pickerTarget !== null}
        mode={pickerTarget === 'range' ? 'range' : 'single'}
        title={
          pickerTarget === 'start'
            ? 'Select start date'
            : pickerTarget === 'end'
            ? 'Select end date'
            : 'Select date range'
        }
        startDate={pickerTarget === 'end' ? endDate : startDate}
        endDate={endDate}
        occupiedDates={occupiedDates}
        onClose={() => setPickerTarget(null)}
        onConfirm={handleDateModalConfirm}
      />

      <FilePickerModal
        visible={filePickerOpen}
        files={approvedBandFiles}
        allBandFiles={bandFiles}
        selectedFileIds={selectedFileIds}
        uploading={inlineUploadMutation.isPending}
        canUploadFromPhone={isAdmin}
        onToggleFile={toggleAttachedFile}
        onUploadResolved={(res) => inlineUploadMutation.mutate(res)}
        onClose={() => setFilePickerOpen(false)}
      />

      {/* Conflict Warning Confirmation Modal */}
      <Modal
        visible={Boolean(conflictConfirmOpts)}
        transparent
        animationType="fade"
        onRequestClose={() => setConflictConfirmOpts(null)}
      >
        <ModalBackdrop align="center" onPress={() => setConflictConfirmOpts(null)}>
          <View
            style={{
              width: '100%',
              maxWidth: 420,
              borderRadius: 22,
              borderWidth: 1,
              padding: 18,
              gap: 12,
              backgroundColor: modalSurfaceColors.background,
              borderColor: primitives.coral500,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <AlertTriangle size={18} color={primitives.coral400} />
              <Text style={{ color: primitives.coral400, fontSize: 17, fontWeight: '800' }}>
                {tr('Schedule conflict detected', 'Otkriven konflikt u rasporedu')}
              </Text>
            </View>
            <Text style={{ color: primitives.neutral200, fontSize: 13, lineHeight: 19 }}>
              {tr(
                `This date already has ${typedRangeConflicts.length} scheduled ${
                  typedRangeConflicts.length === 1 ? 'event' : 'events'
                }. Creating it anyway will double-book your band’s schedule.`,
                `Ovaj datum već ima ${typedRangeConflicts.length} zakazan${
                  typedRangeConflicts.length === 1 ? ' događaj' : 'ih događaja'
                }. Ako ga ipak napraviš, doći će do preklapanja u rasporedu benda.`
              )}
            </Text>
            <ScrollView style={{ maxHeight: 160 }} contentContainerStyle={{ gap: 6 }}>
              {typedRangeConflicts.map((c, idx) => (
                <View
                  key={`${c.dateKey}-${idx}`}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 8,
                    borderRadius: radii.md,
                    backgroundColor: modalSurfaceColors.inputBg,
                    borderWidth: 1,
                    borderColor: modalSurfaceColors.subtleBorder,
                  }}
                >
                  <Text
                    style={{ color: primitives.neutral50, fontSize: 13, fontWeight: '700' }}
                    numberOfLines={1}
                  >
                    {c.title}
                  </Text>
                  <Text style={{ color: primitives.neutral400, fontSize: 11 }}>
                    {c.dateKey} • {c.timeLabel}
                  </Text>
                </View>
              ))}
            </ScrollView>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
              <View style={{ flex: 1 }}>
                <Button
                  label={tr('Change date', 'Promeni datum')}
                  variant="secondary"
                  onPress={() => setConflictConfirmOpts(null)}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  label={tr('Create anyway', 'Ipak napravi')}
                  variant="primary"
                  loading={mutation.isPending}
                  onPress={() => {
                    const pending = conflictConfirmOpts;
                    setConflictConfirmOpts(null);
                    if (pending) mutation.mutate(pending);
                  }}
                />
              </View>
            </View>
          </View>
        </ModalBackdrop>
      </Modal>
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
  rangePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  card: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 18,
    gap: 14,
  },
  h1: { fontSize: 22, fontWeight: '800', letterSpacing: -0.3 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: radii.full, borderWidth: 1 },
  field: { gap: 6 },
  label: { fontSize: 12, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 10 },
  input: {
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
  },
  dateInputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radii.md,
    paddingLeft: 10,
    paddingRight: 5,
    minHeight: 44,
    gap: 6,
  },
  dateTextInput: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    paddingVertical: 8,
  },
  calIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  allDayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  emeraldCta: {
    backgroundColor: primitives.emerald500,
    minHeight: 50,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: primitives.emerald500,
    shadowOpacity: 0.35,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
  },
  emeraldCtaText: {
    color: primitives.neutral950,
    fontSize: 15,
    fontWeight: '800',
  },
});
