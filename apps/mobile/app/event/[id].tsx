import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  LayoutAnimation,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  UIManager,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck, CalendarPlus, Check, Pencil, X } from 'lucide-react-native';
import { useBandContext, useI18n, useTheme } from '@/providers/AppProviders';
import { Button } from '@/components/Button';
import { FilePickerModal, type FilePickerUploadResolution } from '@/components/FilePickerModal';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { ModalBackdrop, modalSurfaceColors } from '@/components/ModalBackdrop';
import { fetchBandDirectory } from '@/api/phase1';
import {
  cancelBandEvent,
  confirmBandEvent,
  fetchEventDetail,
  setEventParticipants,
  setEventRsvp,
} from '@/api/phase2';
import { fetchBandConversations } from '@/api/phase3';
import {
  fetchBandEquipmentInventory,
  fetchBandSetlists,
  fetchEquipmentGroups,
  fetchEventEquipment,
  fetchEventSetlists,
  fetchMyPersonalEquipment,
  setEventLinkedEquipment,
  setEventLinkedSetlist,
  toggleEventEquipmentPacked,
} from '@/api/phase4';
import {
  fetchBandFiles,
  fetchEventFiles,
  setEventAttachedFiles,
  shareBandFile,
  uploadBandFile,
} from '@/api/files';
import {
  BandFileIcon,
  BandInstrumentIcon,
  BandReminderIcon,
  BandSongIcon,
} from '@/components/BandTimeIcons';
import { formatFileDate } from '@/lib/files';
import {
  buildGoogleCalendarUrl,
  isEventSyncedToCalendar,
  markEventSyncedToCalendar,
  syncEventToDeviceCalendar,
} from '@/lib/calendarSync';
import { queryKeys } from '@/lib/queryKeys';
import { supportsEventItinerary } from '@/lib/itinerary';
import { formatShortDate, formatTimeRange, toDateKey } from '@/lib/scheduling';
import { primitives, radii, spacing } from '@/theme/tokens';
import type { EquipmentCategory, RsvpStatus } from '@/types/database';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export default function EventDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const { t, tr } = useI18n();
  const { user, bands } = useBandContext();
  const router = useRouter();
  const queryClient = useQueryClient();
  const userId = user?.id ?? null;

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['event-detail', id],
    queryFn: () => fetchEventDetail(id!),
    enabled: Boolean(id && userId),
  });

  const eventBandId = data?.event.band_id ?? null;

  const { data: bandConvs = [] } = useQuery({
    queryKey:
      userId && eventBandId ? queryKeys.bandConversations(userId, eventBandId) : ['anon', 'convs'],
    queryFn: () => fetchBandConversations(eventBandId!),
    enabled: Boolean(userId && eventBandId),
  });

  const { data: eventSetlists = [] } = useQuery({
    queryKey: ['event-setlists', id],
    queryFn: () => fetchEventSetlists(id!),
    enabled: Boolean(id && userId),
  });

  const { data: eventFiles = [] } = useQuery({
    queryKey: queryKeys.eventFiles(id ?? ''),
    queryFn: () => fetchEventFiles(id!),
    enabled: Boolean(id && userId),
  });

  const { data: eventEquipment = [] } = useQuery({
    queryKey: ['event-equipment', id],
    queryFn: () => fetchEventEquipment(id!),
    enabled: Boolean(id && userId),
  });

  const eventConv = bandConvs.find((c) => c.event_id === id) ?? bandConvs[0] ?? null;
  const linkedSetlist = eventSetlists[0] ?? null;

  const myParticipant = data?.participants.find((p) => p.user_id === userId) ?? null;
  const bandMembership = bands.find((b) => b.band_id === data?.event.band_id) ?? null;
  const isAdmin = bandMembership?.role === 'owner' || bandMembership?.role === 'admin';
  const isPastEvent = useMemo(() => {
    if (!data?.event.end_at) return false;
    return toDateKey(new Date(data.event.end_at)) < toDateKey(new Date());
  }, [data?.event.end_at]);
  const canEditEvent = isAdmin && !isPastEvent;

  // Admin-only band catalogs for linking Setlist / Equipment directly from Event Detail
  const { data: bandSetlists = [] } = useQuery({
    queryKey: ['band-setlists-picker', eventBandId],
    queryFn: () => fetchBandSetlists(eventBandId!),
    enabled: Boolean(isAdmin && eventBandId),
  });

  const { data: bandEquipment = [] } = useQuery({
    queryKey: ['band-equipment-picker', eventBandId],
    queryFn: () => fetchBandEquipmentInventory(eventBandId!),
    enabled: Boolean(isAdmin && eventBandId),
  });

  const { data: myPersonalEquipment = [] } = useQuery({
    queryKey: userId ? queryKeys.personalEquipment(userId) : ['anon', 'personal-equipment'],
    queryFn: () => fetchMyPersonalEquipment(userId!),
    enabled: Boolean(isAdmin && userId),
  });

  const { data: equipmentGroups = [] } = useQuery({
    queryKey: ['equipment-groups-picker', userId],
    queryFn: fetchEquipmentGroups,
    enabled: Boolean(isAdmin && userId),
  });

  // Unified equipment pool (band/shared gear + current user's personal gear) so both grouped & independent items save cleanly
  const selectableEquipment = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string;
        name: string;
        category: EquipmentCategory;
        sourceLabel: string;
        needsBandShare: boolean;
      }
    >();
    for (const eq of bandEquipment) {
      map.set(eq.equipment_id, {
        id: eq.equipment_id,
        name: eq.name,
        category: eq.category,
        sourceLabel: eq.ownership_type === 'band' ? 'Band gear' : 'Shared personal',
        needsBandShare: false,
      });
    }
    for (const eq of myPersonalEquipment) {
      if (!map.has(eq.id)) {
        map.set(eq.id, {
          id: eq.id,
          name: eq.name,
          category: eq.category as EquipmentCategory,
          sourceLabel: 'Personal gear',
          needsBandShare: true,
        });
      }
    }
    for (const grp of equipmentGroups) {
      for (const entry of grp.items) {
        const eq = entry.equipment;
        if (eq && !map.has(eq.id)) {
          map.set(eq.id, {
            id: eq.id,
            name: eq.name,
            category: eq.category as EquipmentCategory,
            sourceLabel: eq.ownership_type === 'band' ? 'Band gear' : 'Personal gear',
            needsBandShare: eq.ownership_type === 'personal',
          });
        }
      }
    }
    return Array.from(map.values());
  }, [bandEquipment, myPersonalEquipment, equipmentGroups]);

  const groupedEquipmentIdSet = useMemo(() => {
    const ids = new Set<string>();
    for (const grp of equipmentGroups) {
      for (const entry of grp.items) {
        ids.add(entry.equipment_id);
      }
    }
    return ids;
  }, [equipmentGroups]);

  const independentEquipment = useMemo(
    () => selectableEquipment.filter((eq) => !groupedEquipmentIdSet.has(eq.id)),
    [selectableEquipment, groupedEquipmentIdSet]
  );

  const { data: bandFiles = [] } = useQuery({
    queryKey:
      userId && eventBandId ? queryKeys.bandFiles(userId, eventBandId) : ['anon', 'band-files'],
    queryFn: () => fetchBandFiles(eventBandId!),
    enabled: Boolean(isAdmin && eventBandId),
  });
  const approvedBandFiles = bandFiles.filter((f) => f.approval_status === 'approved');

  const { data: bandDirectory = [] } = useQuery({
    queryKey:
      userId && eventBandId ? queryKeys.bandMembers(userId, eventBandId) : ['anon', 'band-members'],
    queryFn: () => fetchBandDirectory(eventBandId!),
    enabled: Boolean(isAdmin && eventBandId),
  });
  const activeBandMembers = useMemo(
    () => bandDirectory.filter((m) => m.status === 'active'),
    [bandDirectory]
  );

  const [setlistModalOpen, setSetlistModalOpen] = useState(false);
  const [draftSetlistId, setDraftSetlistId] = useState<string | null>(null);
  const [setlistError, setSetlistError] = useState<string | null>(null);

  const [equipmentModalOpen, setEquipmentModalOpen] = useState(false);
  const [draftEquipmentIds, setDraftEquipmentIds] = useState<string[]>([]);
  const [equipmentError, setEquipmentError] = useState<string | null>(null);

  const [membersModalOpen, setMembersModalOpen] = useState(false);
  const [draftMemberUserIds, setDraftMemberUserIds] = useState<string[]>([]);
  const [membersError, setMembersError] = useState<string | null>(null);

  const [filePickerOpen, setFilePickerOpen] = useState(false);

  const [selectedRsvp, setSelectedRsvp] = useState<RsvpStatus>('no_response');
  const [rsvpNote, setRsvpNote] = useState('');
  const [isEditingNote, setIsEditingNote] = useState(false);
  const [addedToCalendar, setAddedToCalendar] = useState(false);

  useEffect(() => {
    if (!id) return;
    void isEventSyncedToCalendar(id).then(setAddedToCalendar);
  }, [id]);

  useEffect(() => {
    if (myParticipant) {
      setSelectedRsvp(myParticipant.rsvp_status);
      setRsvpNote(myParticipant.rsvp_note ?? '');
    }
  }, [myParticipant?.rsvp_status, myParticipant?.rsvp_note]);

  const invalidateEventCaches = () => {
    queryClient.invalidateQueries({ queryKey: ['event-detail'] });
    if (userId) {
      queryClient.invalidateQueries({ queryKey: queryKeys.userRoot(userId) });
    }
  };

  const rsvpMutation = useMutation({
    mutationFn: ({
      status,
      note,
    }: {
      status: RsvpStatus;
      note?: string | null;
      closeEditor?: boolean;
    }) => setEventRsvp(id!, status, note),
    onSuccess: (_data, vars) => {
      invalidateEventCaches();
      if (vars.closeEditor) {
        Keyboard.dismiss();
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
        setIsEditingNote(false);
      }
    },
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

  const linkSetlistMutation = useMutation({
    mutationFn: async (setlistId: string | null) => {
      if (!eventBandId || !id || !userId) throw new Error('Event context not ready.');
      await setEventLinkedSetlist({
        bandId: eventBandId,
        eventId: id,
        setlistId,
        linkedBy: userId,
      });
    },
    onSuccess: () => {
      setSetlistError(null);
      setSetlistModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ['event-setlists', id] });
    },
    onError: (err: Error) => setSetlistError(err.message),
  });

  const linkEquipmentMutation = useMutation({
    mutationFn: async (selectedIds: string[]) => {
      if (!eventBandId || !id) throw new Error('Event context not ready.');
      const poolById = new Map(selectableEquipment.map((eq) => [eq.id, eq]));
      const chosen = selectedIds
        .map((eqId) => poolById.get(eqId))
        .filter((eq): eq is NonNullable<typeof eq> => Boolean(eq))
        .map((eq) => ({
          id: eq.id,
          name: eq.name,
          category: eq.category,
          needsBandShare: eq.needsBandShare,
        }));
      await setEventLinkedEquipment({
        bandId: eventBandId,
        eventId: id,
        userId: userId ?? undefined,
        items: chosen,
      });
    },
    onSuccess: () => {
      setEquipmentError(null);
      setEquipmentModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ['event-equipment', id] });
      if (eventBandId) {
        queryClient.invalidateQueries({ queryKey: ['band-equipment-picker', eventBandId] });
        if (userId) {
          queryClient.invalidateQueries({ queryKey: queryKeys.bandEquipment(userId, eventBandId) });
        }
      }
    },
    onError: (err: Error) => setEquipmentError(err.message),
  });

  const togglePackedMutation = useMutation({
    mutationFn: ({ eqRowId, isPacked }: { eqRowId: string; isPacked: boolean }) =>
      toggleEventEquipmentPacked(eqRowId, isPacked),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['event-equipment', id] });
    },
    onError: (err: Error) => Alert.alert('Could not update checklist', err.message),
  });

  const attachFilesMutation = useMutation({
    mutationFn: async (fileIds: string[]) => {
      if (!eventBandId || !id || !userId) throw new Error('Event context not ready.');
      await setEventAttachedFiles({
        eventId: id,
        bandId: eventBandId,
        fileIds,
        attachedBy: userId,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.eventFiles(id ?? '') });
      queryClient.invalidateQueries({ queryKey: ['calendar-event-file-counts'] });
      queryClient.invalidateQueries({ queryKey: ['home-event-file-counts'] });
    },
    onError: (err: Error) => Alert.alert('Could not attach files', err.message),
  });

  const inlineUploadMutation = useMutation({
    mutationFn: async (args: FilePickerUploadResolution) => {
      if (!eventBandId || !id || !userId) throw new Error('Event context not ready.');
      const uploaded = await uploadBandFile({
        bandId: eventBandId,
        uploadedBy: userId,
        uri: args.picked.uri,
        name: args.finalName,
        mimeType: args.picked.mimeType,
        sizeBytes: args.picked.sizeBytes,
        isAdmin: true,
        replaceExistingFile: args.replaceExistingFile,
        version: args.version,
      });
      const currentIds = eventFiles.map((f) => f.id);
      const nextIds = currentIds.includes(uploaded.id) ? currentIds : [...currentIds, uploaded.id];
      await setEventAttachedFiles({
        eventId: id,
        bandId: eventBandId,
        fileIds: nextIds,
        attachedBy: userId,
      });
      return uploaded;
    },
    onSuccess: () => {
      if (userId && eventBandId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.bandFiles(userId, eventBandId) });
      }
      queryClient.invalidateQueries({ queryKey: queryKeys.eventFiles(id ?? '') });
      queryClient.invalidateQueries({ queryKey: ['calendar-event-file-counts'] });
      queryClient.invalidateQueries({ queryKey: ['home-event-file-counts'] });
    },
    onError: (err: Error) => Alert.alert('Upload failed', err.message),
  });

  const updateMembersMutation = useMutation({
    mutationFn: async (selectedUserIds: string[]) => {
      if (!eventBandId || !id || !userId) throw new Error('Event context not ready.');
      await setEventParticipants({
        bandId: eventBandId,
        eventId: id,
        userIds: selectedUserIds,
        invitedBy: userId,
      });
    },
    onSuccess: () => {
      setMembersError(null);
      setMembersModalOpen(false);
      invalidateEventCaches();
    },
    onError: (err: Error) => setMembersError(err.message),
  });

  const openMembersPicker = () => {
    const currentUserIds = (data?.participants ?? [])
      .map((p) => p.user_id)
      .filter((uid): uid is string => Boolean(uid));
    setDraftMemberUserIds(currentUserIds);
    setMembersError(null);
    setMembersModalOpen(true);
  };

  const toggleDraftMemberUserId = (memberUserId: string) => {
    setDraftMemberUserIds((prev) =>
      prev.includes(memberUserId) ? prev.filter((x) => x !== memberUserId) : [...prev, memberUserId]
    );
  };

  const openSetlistPicker = () => {
    setDraftSetlistId(linkedSetlist?.id ?? null);
    setSetlistError(null);
    setSetlistModalOpen(true);
  };

  const openEquipmentPicker = () => {
    const currentIds = eventEquipment
      .map((row) => row.equipment_id)
      .filter((eid): eid is string => Boolean(eid));
    setDraftEquipmentIds(currentIds);
    setEquipmentError(null);
    setEquipmentModalOpen(true);
  };

  const toggleDraftEquipmentId = (eqId: string) => {
    setDraftEquipmentIds((prev) =>
      prev.includes(eqId) ? prev.filter((x) => x !== eqId) : [...prev, eqId]
    );
  };

  const toggleEquipmentGroup = (groupItemIds: string[]) => {
    const validIds = groupItemIds.filter((gid) =>
      selectableEquipment.some((eq) => eq.id === gid)
    );
    if (validIds.length === 0) return;
    setDraftEquipmentIds((prev) => {
      const allSelected = validIds.every((gid) => prev.includes(gid));
      if (allSelected) {
        return prev.filter((x) => !validIds.includes(x));
      }
      const next = new Set(prev);
      for (const gid of validIds) next.add(gid);
      return Array.from(next);
    });
  };

  const handleRsvpTap = (status: RsvpStatus) => {
    setSelectedRsvp(status);
    if (status === 'going') {
      Keyboard.dismiss();
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      setIsEditingNote(false);
    } else if (status === 'not_going' && !myParticipant?.rsvp_note) {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      setIsEditingNote(true);
    }
    rsvpMutation.mutate({ status, note: status === 'not_going' ? rsvpNote : null });
  };

  const savedNote = (myParticipant?.rsvp_note ?? '').trim();
  const noteIsDirty = rsvpNote.trim() !== savedNote && rsvpNote.trim().length > 0;

  const openMaps = () => {
    const query = [data?.event.location_name, data?.event.location_address]
      .filter(Boolean)
      .join(', ');
    if (!query) return;
    const url = Platform.select({
      ios: `maps:0,0?q=${encodeURIComponent(query)}`,
      default: `https://maps.google.com/?q=${encodeURIComponent(query)}`,
    });
    if (url) void Linking.openURL(url);
  };

  const goingCount =
    data?.participants.filter((p) => p.rsvp_status === 'going').length ?? 0;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <KeyboardAwareScrollView contentContainerStyle={styles.content}>
          {/* Top Bar (Figma 03.3: ← Back | Edit / Admin pill) */}
          <View style={styles.topBar}>
            <Pressable onPress={() => router.back()} hitSlop={10}>
              <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '700' }}>
                ← {tr('Back', 'Nazad')}
              </Text>
            </Pressable>

            {canEditEvent && data && data.event.status !== 'cancelled' && data.event.status !== 'completed' ? (
              <Pressable
                onPress={() => {
                  const actions: { text: string; style?: 'cancel' | 'destructive' | 'default'; onPress?: () => void }[] = [];
                  if (data.event.status !== 'confirmed') {
                    actions.push({
                      text: t.events.confirmEvent,
                      onPress: () => confirmMutation.mutate(),
                    });
                  }
                  actions.push({
                    text: t.events.cancelEvent,
                    style: 'destructive',
                    onPress: () => cancelMutation.mutate(),
                  });
                  actions.push({ text: tr('Close', 'Zatvori'), style: 'cancel' });
                  Alert.alert(tr('Manage event', 'Upravljaj događajem'), data.event.title, actions);
                }}
                style={[
                  styles.editPill,
                  { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
                ]}
              >
                <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                  {tr('Manage event', 'Upravljaj događajem')}
                </Text>
              </Pressable>
            ) : null}
          </View>

          {isLoading ? (
            <ActivityIndicator color={colors.brandSecondary} style={{ marginTop: 40 }} />
          ) : error || !data ? (
            <View
              style={[
                styles.card,
                { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
              ]}
            >
              <Text style={{ color: colors.statusDanger, fontSize: 14 }}>
                {tr('Could not load event details.', 'Nije moguće učitati detalje događaja.')}
              </Text>
              <Button label={t.states.retry} variant="secondary" onPress={() => refetch()} />
            </View>
          ) : (
            <>
              {/* 1. Event Header Card (Figma 03.3; muted gray when past) */}
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: isPastEvent ? '#1A1826' : colors.bgSurface,
                    borderColor: isPastEvent
                      ? colors.borderSubtle
                      : bandMembership?.band.color_hex ?? colors.brandPrimary,
                    borderWidth: isPastEvent ? 1 : 1.25,
                    opacity: isPastEvent ? 0.72 : 1,
                  },
                ]}
              >
                <View style={[styles.pillRow, { justifyContent: 'space-between' }]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 }}>
                    <View
                      style={[
                        styles.tagPill,
                        { backgroundColor: isPastEvent ? colors.bgElevated : primitives.magenta900 },
                      ]}
                    >
                      <Text
                        style={{
                          color: isPastEvent ? colors.textMuted : primitives.magenta300,
                          fontSize: 11,
                          fontWeight: '700',
                        }}
                      >
                        {bandMembership?.band.name ?? 'Band'}
                      </Text>
                    </View>
                    {isPastEvent ? (
                      <View
                        style={[
                          styles.tagPill,
                          {
                            backgroundColor: colors.bgElevated,
                            borderColor: colors.borderSubtle,
                            borderWidth: 1,
                          },
                        ]}
                      >
                        <Text style={{ color: colors.textMuted, fontSize: 11, fontWeight: '700' }}>
                          {tr('Past • Read only', 'Prošlo • Samo pregled')}
                        </Text>
                      </View>
                    ) : (
                      <View
                        style={[
                          styles.tagPill,
                          {
                            backgroundColor:
                              data.event.status === 'confirmed'
                                ? primitives.emerald900
                                : data.event.status === 'cancelled'
                                ? primitives.coral900
                                : primitives.amber900,
                            borderColor:
                              data.event.status === 'confirmed'
                                ? primitives.emerald500
                                : data.event.status === 'cancelled'
                                ? primitives.coral500
                                : primitives.amber500,
                            borderWidth: 1,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            color:
                              data.event.status === 'confirmed'
                                ? primitives.emerald400
                                : data.event.status === 'cancelled'
                                ? primitives.coral400
                                : primitives.amber400,
                            fontSize: 11,
                            fontWeight: '700',
                          }}
                        >
                          {data.event.status === 'confirmed'
                            ? tr('Confirmed', 'Potvrđeno')
                            : data.event.status === 'cancelled'
                            ? tr('Cancelled', 'Otkazano')
                            : data.event.status === 'tentative'
                            ? tr('Tentative', 'Okvirno')
                            : data.event.status.charAt(0).toUpperCase() + data.event.status.slice(1)}
                        </Text>
                      </View>
                    )}
                  </View>

                  {!isPastEvent && selectedRsvp === 'going' ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={
                        addedToCalendar ? 'Added to calendar' : 'Add event to calendar'
                      }
                      onPress={() => {
                        const payload = {
                          eventId: data.event.id,
                          title: data.event.title,
                          startAt: data.event.start_at,
                          endAt: data.event.end_at,
                          location:
                            [data.event.location_name, data.event.location_address]
                              .filter(Boolean)
                              .join(', ') || null,
                          notes: data.event.description,
                        };
                        Alert.alert(
                          tr('Add to calendar', 'Dodaj u kalendar'),
                          tr(`Add "${data.event.title}" to your calendar?`, `Dodati „${data.event.title}“ u kalendar?`),
                          [
                            {
                              text:
                                Platform.OS === 'ios'
                                  ? tr('Apple Calendar', 'Apple Kalendar')
                                  : tr('Device Calendar', 'Kalendar uređaja'),
                              onPress: () => {
                                void syncEventToDeviceCalendar(payload).then((res) => {
                                  if (res.synced) {
                                    setAddedToCalendar(true);
                                    Alert.alert(
                                      tr('Added to calendar', 'Dodato u kalendar'),
                                      tr(`"${data.event.title}" has been added.`, `„${data.event.title}“ je dodato u kalendar.`)
                                    );
                                  } else if (res.reason === 'denied') {
                                    Alert.alert(
                                      tr('Calendar permission required', 'Potrebna dozvola za kalendar'),
                                      tr('Enable calendar access in Settings to add events.', 'Omogući pristup kalendaru u Podešavanjima da dodaš događaje.')
                                    );
                                  }
                                });
                              },
                            },
                            {
                              text: tr('Google Calendar', 'Google Kalendar'),
                              onPress: () => {
                                setAddedToCalendar(true);
                                void markEventSyncedToCalendar(data.event.id, 'google');
                                void Linking.openURL(buildGoogleCalendarUrl(payload));
                              },
                            },
                            { text: tr('Cancel', 'Otkaži'), style: 'cancel' },
                          ]
                        );
                      }}
                      hitSlop={8}
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 17,
                        borderWidth: 1,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: addedToCalendar
                          ? primitives.emerald900
                          : primitives.cyan900,
                        borderColor: addedToCalendar
                          ? primitives.emerald500
                          : primitives.cyan500,
                      }}
                    >
                      {addedToCalendar ? (
                        <CalendarCheck size={17} color={primitives.emerald400} />
                      ) : (
                        <CalendarPlus size={17} color={primitives.cyan300} />
                      )}
                    </Pressable>
                  ) : null}
                </View>

                <Text
                  style={[
                    styles.title,
                    { color: isPastEvent ? colors.textSecondary : colors.textPrimary },
                  ]}
                >
                  {data.event.title}
                </Text>

                <Text
                  style={{
                    color: isPastEvent ? colors.textMuted : colors.brandSecondary,
                    fontSize: 13,
                    fontWeight: '700',
                  }}
                >
                  {formatShortDate(data.event.start_at)} •{' '}
                  {formatTimeRange(data.event.start_at, data.event.end_at)}
                </Text>

                {data.event.location_name ? (
                  <Pressable onPress={openMaps}>
                    <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                      {data.event.location_name}
                      {data.event.location_address ? `, ${data.event.location_address}` : ''} •{' '}
                      <Text style={{ color: colors.brandSecondary, fontWeight: '600' }}>
                        {tr('Open in maps →', 'Otvori na mapi →')}
                      </Text>
                    </Text>
                  </Pressable>
                ) : null}

                {data.event.description ? (
                  <Text style={{ color: colors.textSecondary, fontSize: 13, marginTop: 2 }}>
                    {data.event.description}
                  </Text>
                ) : null}
              </View>

              {/* RSVP reset notice after material edit */}
              {myParticipant?.rsvp_reset_at && myParticipant.rsvp_status === 'no_response' ? (
                <View
                  style={[
                    styles.card,
                    {
                      backgroundColor: colors.statusWarningBg,
                      borderColor: colors.statusWarning,
                    },
                  ]}
                >
                  <Text style={{ color: colors.statusWarning, fontSize: 13, fontWeight: '600' }}>
                    {t.events.rsvpResetNotice}
                  </Text>
                </View>
              ) : null}

              {/* 2. Your Attendance (RSVP) Card (Figma 03.3) */}
              {isPastEvent ? (
                <View
                  style={[
                    styles.card,
                    {
                      backgroundColor: '#1A1826',
                      borderColor: colors.borderSubtle,
                      opacity: 0.72,
                    },
                  ]}
                >
                  <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '700' }}>
                    {tr('Event ended — read-only', 'Događaj je završen — samo pregled')}
                  </Text>
                  <Text style={{ color: colors.textMuted, fontSize: 12.5, lineHeight: 18 }}>
                    {tr(
                      'This date has passed. Event details, attendance, and linked resources can no longer be modified.',
                      'Ovaj datum je prošao. Detalji događaja, dolazak i povezani resursi više se ne mogu menjati.'
                    )}
                    {myParticipant
                      ? ` ${tr('Your recorded RSVP:', 'Tvoj zabeleženi odgovor:')} ${
                          myParticipant.rsvp_status === 'going'
                            ? tr('Going', 'Dolazim')
                            : myParticipant.rsvp_status === 'maybe'
                            ? tr('Maybe', 'Možda')
                            : myParticipant.rsvp_status === 'not_going'
                            ? tr('Not going', 'Ne dolazim')
                            : tr('No response', 'Bez odgovora')
                        }.`
                      : ''}
                  </Text>
                </View>
              ) : myParticipant &&
              (data.event.status === 'confirmed' || data.event.status === 'tentative') ? (
                <View
                  style={[
                    styles.card,
                    {
                      backgroundColor: colors.bgSurface,
                      borderColor: 'rgba(233, 96, 155, 0.55)',
                      borderWidth: 1.25,
                    },
                  ]}
                >
                  <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '700' }}>
                    {tr('Your attendance (RSVP)', 'Tvoj dolazak (RSVP)')}
                  </Text>

                  <View style={styles.rsvpRow}>
                    <Pressable
                      onPress={() => handleRsvpTap('going')}
                      style={[
                        styles.rsvpBtn,
                        selectedRsvp === 'going'
                          ? { backgroundColor: primitives.emerald500, borderColor: primitives.emerald500 }
                          : { backgroundColor: primitives.emerald900, borderColor: primitives.emerald500 },
                      ]}
                    >
                      <Text
                        style={{
                          color:
                            selectedRsvp === 'going'
                              ? primitives.neutral950
                              : primitives.emerald400,
                          fontSize: 13,
                          fontWeight: '700',
                        }}
                      >
                        {t.events.going}
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() => handleRsvpTap('maybe')}
                      style={[
                        styles.rsvpBtn,
                        selectedRsvp === 'maybe'
                          ? { backgroundColor: primitives.amber500, borderColor: primitives.amber500 }
                          : { backgroundColor: primitives.amber900, borderColor: primitives.amber500 },
                      ]}
                    >
                      <Text
                        style={{
                          color:
                            selectedRsvp === 'maybe'
                              ? primitives.neutral950
                              : primitives.amber400,
                          fontSize: 13,
                          fontWeight: '700',
                        }}
                      >
                        {t.events.maybe}
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() => handleRsvpTap('not_going')}
                      style={[
                        styles.rsvpBtn,
                        selectedRsvp === 'not_going'
                          ? { backgroundColor: primitives.coral500, borderColor: primitives.coral500 }
                          : { backgroundColor: primitives.coral900, borderColor: primitives.coral500 },
                      ]}
                    >
                      <Text
                        style={{
                          color:
                            selectedRsvp === 'not_going'
                              ? primitives.white
                              : primitives.coral400,
                          fontSize: 13,
                          fontWeight: '700',
                        }}
                      >
                        {t.events.notGoing}
                      </Text>
                    </Pressable>
                  </View>

                  <View style={styles.noteHeader}>
                    <Text style={{ color: primitives.coral400, fontSize: 12, fontWeight: '700' }}>
                      {tr('Reason or explanation', 'Razlog ili napomena')}
                    </Text>
                    <Text style={{ color: colors.textMuted, fontSize: 11 }}>{tr('Optional', 'Opciono')}</Text>
                  </View>

                  {isEditingNote ? (
                    <View
                      style={[
                        styles.noteBox,
                        { backgroundColor: colors.bgElevated, borderColor: colors.borderDefault },
                      ]}
                    >
                      <TextInput
                        value={rsvpNote}
                        onChangeText={setRsvpNote}
                        placeholder={t.events.notGoingNotePlaceholder}
                        placeholderTextColor={colors.textMuted}
                        multiline
                        autoFocus
                        maxLength={500}
                        style={[styles.noteInput, { color: colors.textPrimary }]}
                      />
                      <View style={styles.noteFooter}>
                        <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                          {tr('Shared with this band only', 'Vidljivo samo ovom bendu')}
                        </Text>
                        <View style={styles.noteActionRow}>
                          <Pressable
                            onPress={() => {
                              Keyboard.dismiss();
                              setRsvpNote(myParticipant.rsvp_note ?? '');
                              LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                              setIsEditingNote(false);
                            }}
                            style={styles.cancelNoteBtn}
                          >
                            <Text style={{ color: colors.textMuted, fontSize: 12, fontWeight: '600' }}>
                              {tr('Cancel', 'Otkaži')}
                            </Text>
                          </Pressable>
                          <Pressable
                            disabled={!noteIsDirty || rsvpMutation.isPending}
                            onPress={() =>
                              rsvpMutation.mutate({
                                status: selectedRsvp === 'no_response' ? 'not_going' : selectedRsvp,
                                note: rsvpNote.trim(),
                                closeEditor: true,
                              })
                            }
                            style={[
                              styles.saveNotePill,
                              {
                                backgroundColor:
                                  noteIsDirty && !rsvpMutation.isPending
                                    ? colors.brandPrimary
                                    : colors.bgInteractive,
                              },
                            ]}
                          >
                            <Text
                              style={{
                                color:
                                  noteIsDirty && !rsvpMutation.isPending
                                    ? primitives.white
                                    : colors.textMuted,
                                fontSize: 11,
                                fontWeight: '700',
                              }}
                            >
                              {rsvpMutation.isPending ? tr('Saving...', 'Čuvanje...') : tr('Save note', 'Sačuvaj napomenu')}
                            </Text>
                          </Pressable>
                        </View>
                      </View>
                    </View>
                  ) : savedNote ? (
                    <View
                      style={[
                        styles.savedNoteBox,
                        { backgroundColor: colors.bgElevated, borderColor: colors.borderSubtle },
                      ]}
                    >
                      <View style={{ flex: 1, gap: 4 }}>
                        <View style={styles.savedBadgeRow}>
                          <Check size={12} color={primitives.emerald400} strokeWidth={3} />
                          <Text style={{ color: primitives.emerald400, fontSize: 11, fontWeight: '700' }}>
                            {tr('Note saved • Shared with this band only', 'Napomena sačuvana • Vidljivo samo ovom bendu')}
                          </Text>
                        </View>
                        <Text style={{ color: colors.textPrimary, fontSize: 13, lineHeight: 19 }}>
                          “{savedNote}”
                        </Text>
                      </View>
                      <Pressable
                        onPress={() => {
                          setRsvpNote(savedNote);
                          LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                          setIsEditingNote(true);
                        }}
                        style={[styles.editNoteBtn, { backgroundColor: primitives.cyan900 }]}
                      >
                        <Pencil size={13} color={primitives.cyan300} />
                        <Text style={{ color: primitives.cyan300, fontSize: 11, fontWeight: '700' }}>
                          {tr('Edit', 'Izmeni')}
                        </Text>
                      </Pressable>
                    </View>
                  ) : (
                    <Pressable
                      onPress={() => {
                        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                        setIsEditingNote(true);
                      }}
                      style={[
                        styles.addNoteTrigger,
                        { backgroundColor: colors.bgElevated, borderColor: colors.borderSubtle },
                      ]}
                    >
                      <Text style={{ color: colors.textMuted, fontSize: 13 }}>
                        + {tr('Add optional reason or note for your band...', 'Dodaj opcioni razlog ili napomenu za bend...')}
                      </Text>
                    </Pressable>
                  )}
                </View>
              ) : data.event.status === 'confirmed' || data.event.status === 'tentative' ? (
                <View
                  style={[
                    styles.card,
                    { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
                  ]}
                >
                  <Text style={{ color: colors.textMuted, fontSize: 12.5, lineHeight: 18 }}>
                    {tr(
                      'View only — you are not listed as a participant on this event. An admin can add you below if your attendance is needed.',
                      'Samo pregled — nisi na spisku učesnika ovog događaja. Admin te može dodati ispod ako je tvoj dolazak potreban.'
                    )}
                  </Text>
                </View>
              ) : null}

              {/* 2.5 Event Itinerary & Transport Card (Concerts / Gigs / Travel only) */}
              {supportsEventItinerary(data.event.event_type) ? (
                <Pressable
                  onPress={() =>
                    router.push({ pathname: '/event/itinerary', params: { eventId: data.event.id } })
                  }
                  style={[
                    styles.card,
                    {
                      backgroundColor: 'rgba(23, 59, 70, 0.45)',
                      borderColor: primitives.cyan500,
                    },
                  ]}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={{ color: primitives.cyan300, fontSize: 14, fontWeight: '800' }}>
                      {tr('Itinerary & Transport', 'Itinerer i prevoz')}
                    </Text>
                    <Text style={{ color: primitives.cyan400, fontSize: 12, fontWeight: '700' }}>
                      {tr('Open workspace →', 'Otvori plan →')}
                    </Text>
                  </View>
                  {data.event.departure_city || data.event.destination_city ? (
                    <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '600' }}>
                      {[data.event.departure_city, data.event.destination_city]
                        .filter(Boolean)
                        .join(' → ')}
                    </Text>
                  ) : (
                    <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                      {tr(
                        'Schedule activities, drivers, vehicles, manifests & print PDF',
                        'Satnica, vozači, vozila, spiskovi i štampa PDF-a'
                      )}
                    </Text>
                  )}
                  {data.event.logistics_notes?.trim() ? (
                    <View
                      style={{
                        backgroundColor: primitives.amber900,
                        borderRadius: radii.md,
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderWidth: 1,
                        borderColor: 'rgba(245, 158, 11, 0.5)',
                      }}
                    >
                      <Text
                        numberOfLines={2}
                        style={{ color: primitives.amber400, fontSize: 11, fontWeight: '700' }}
                      >
                        Trip note: {data.event.logistics_notes.trim()}
                      </Text>
                    </View>
                  ) : null}
                </Pressable>
              ) : null}

              {/* 3. Linked Band Resources Card (Figma 03.3) */}
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: isPastEvent ? '#1A1826' : colors.bgSurface,
                    borderColor: colors.borderSubtle,
                    opacity: isPastEvent ? 0.72 : 1,
                  },
                ]}
              >
                <Text
                  style={{
                    color: isPastEvent ? colors.textMuted : colors.brandSecondary,
                    fontSize: 13,
                    fontWeight: '700',
                  }}
                >
                  {tr('Linked band resources', 'Povezani resursi benda')}
                </Text>

                {/* Setlist Row */}
                <View style={styles.kvRow}>
                  <Pressable
                    onPress={() =>
                      linkedSetlist
                        ? router.push(`/setlists/${linkedSetlist.id}`)
                        : canEditEvent
                        ? openSetlistPicker()
                        : router.push('/setlists')
                    }
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}
                  >
                    <View style={{ width: 20, alignItems: 'center', justifyContent: 'center' }}>
                      <BandSongIcon size={16} color={isPastEvent ? colors.textMuted : primitives.violet400} />
                    </View>
                    <Text style={{ color: colors.textMuted, fontSize: 13 }}>{tr('Setlist', 'Setlista')}</Text>
                  </Pressable>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    {linkedSetlist ? (
                      <Pressable onPress={() => router.push(`/setlists/${linkedSetlist.id}`)}>
                        <Text
                          style={{
                            color: isPastEvent ? colors.textSecondary : colors.textPrimary,
                            fontSize: 13,
                            fontWeight: '600',
                          }}
                          numberOfLines={1}
                        >
                          {linkedSetlist.name} →
                        </Text>
                      </Pressable>
                    ) : !canEditEvent ? (
                      <Text style={{ color: colors.textMuted, fontSize: 13, fontWeight: '600' }}>
                        None linked
                      </Text>
                    ) : null}
                    {canEditEvent ? (
                      <Pressable
                        onPress={openSetlistPicker}
                        style={[
                          styles.resourceActionPill,
                          {
                            backgroundColor: primitives.cyan900,
                            borderColor: primitives.cyan500,
                          },
                        ]}
                      >
                        <Text style={{ color: primitives.cyan300, fontSize: 11, fontWeight: '800' }}>
                          {linkedSetlist ? tr('Change', 'Promeni') : tr('Select +', 'Izaberi +')}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>

                {/* Attached Files Row */}
                <View style={styles.kvRow}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <View style={{ width: 20, alignItems: 'center', justifyContent: 'center' }}>
                      <BandFileIcon size={16} color={isPastEvent ? colors.textMuted : primitives.yellow500} />
                    </View>
                    <Text style={{ color: colors.textMuted, fontSize: 13 }}>{tr('Attached files', 'Priloženi fajlovi')}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text
                      style={{
                        color:
                          eventFiles.length > 0 && !isPastEvent
                            ? colors.textPrimary
                            : colors.textMuted,
                        fontSize: 13,
                        fontWeight: '600',
                      }}
                    >
                      {eventFiles.length > 0
                        ? `${eventFiles.length} file${eventFiles.length === 1 ? '' : 's'}`
                        : canEditEvent
                        ? ''
                        : 'None attached'}
                    </Text>
                    {canEditEvent ? (
                      <Pressable
                        onPress={() => setFilePickerOpen(true)}
                        style={[
                          styles.resourceActionPill,
                          {
                            backgroundColor: primitives.cyan900,
                            borderColor: primitives.cyan500,
                          },
                        ]}
                      >
                        <Text style={{ color: primitives.cyan300, fontSize: 11, fontWeight: '800' }}>
                          {eventFiles.length > 0 ? tr('Edit', 'Izmeni') : tr('Attach +', 'Priloži +')}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>

                {eventFiles.length > 0 ? (
                  <View style={{ gap: 6, marginTop: 2 }}>
                    {eventFiles.map((f) => (
                      <Pressable
                        key={f.id}
                        onPress={() => {
                          void shareBandFile(f).catch((err: Error) =>
                            Alert.alert('Could not open file', err.message)
                          );
                        }}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          paddingHorizontal: 10,
                          paddingVertical: 8,
                          borderRadius: radii.md,
                          backgroundColor: colors.bgElevated,
                          borderWidth: 1,
                          borderColor: colors.borderSubtle,
                        }}
                      >
                        <View style={{ flex: 1, gap: 2 }}>
                          <Text
                            style={{ color: colors.textPrimary, fontSize: 12, fontWeight: '700' }}
                            numberOfLines={1}
                          >
                            {f.name}
                          </Text>
                          <Text style={{ color: colors.textMuted, fontSize: 10 }}>
                            {f.file_extension} • Added {formatFileDate(f.created_at)}
                          </Text>
                        </View>
                        <Text style={{ color: colors.brandSecondary, fontSize: 11, fontWeight: '700' }}>
                          Share →
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}

                {/* Equipment Checklist Row */}
                <View style={styles.kvRow}>
                  <Pressable
                    onPress={() =>
                      canEditEvent ? openEquipmentPicker() : router.push('/equipment')
                    }
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}
                  >
                    <View style={{ width: 20, alignItems: 'center', justifyContent: 'center' }}>
                      <BandInstrumentIcon
                        size={16}
                        color={isPastEvent ? colors.textMuted : primitives.cyan300}
                      />
                    </View>
                    <Text style={{ color: colors.textMuted, fontSize: 13 }}>{tr('Equipment checklist', 'Spisak opreme')}</Text>
                  </Pressable>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    {eventEquipment.length > 0 ? (
                      <Text
                        style={{
                          color: isPastEvent ? colors.textMuted : colors.textPrimary,
                          fontSize: 12.5,
                          fontWeight: '600',
                        }}
                      >
                        {eventEquipment.filter((e) => e.is_packed).length}/{eventEquipment.length} {tr('packed', 'spakovano')}
                      </Text>
                    ) : !canEditEvent ? (
                      <Pressable onPress={() => router.push('/equipment')}>
                        <Text style={{ color: colors.textMuted, fontSize: 13, fontWeight: '600' }}>
                          None linked
                        </Text>
                      </Pressable>
                    ) : null}
                    {canEditEvent ? (
                      <Pressable
                        onPress={openEquipmentPicker}
                        style={[
                          styles.resourceActionPill,
                          {
                            backgroundColor: primitives.cyan900,
                            borderColor: primitives.cyan500,
                          },
                        ]}
                      >
                        <Text style={{ color: primitives.cyan300, fontSize: 11, fontWeight: '800' }}>
                          {eventEquipment.length > 0 ? tr('Edit', 'Izmeni') : tr('Select gear +', 'Izaberi opremu +')}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>

                {eventEquipment.length > 0 ? (
                  <View style={{ gap: 6, marginTop: 2 }}>
                    {eventEquipment.map((eqRow) => (
                      <Pressable
                        key={eqRow.id}
                        disabled={isPastEvent}
                        onPress={() => {
                          if (isPastEvent) return;
                          togglePackedMutation.mutate({
                            eqRowId: eqRow.id,
                            isPacked: !eqRow.is_packed,
                          });
                        }}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                          paddingHorizontal: 10,
                          paddingVertical: 8,
                          borderRadius: radii.md,
                          backgroundColor: colors.bgElevated,
                          borderWidth: 1,
                          borderColor: eqRow.is_packed
                            ? 'rgba(44, 229, 155, 0.45)'
                            : colors.borderSubtle,
                        }}
                      >
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9, flex: 1 }}>
                          <View
                            style={{
                              width: 18,
                              height: 18,
                              borderRadius: 5,
                              borderWidth: 1.5,
                              borderColor: eqRow.is_packed
                                ? primitives.emerald400
                                : colors.borderStrong,
                              backgroundColor: eqRow.is_packed
                                ? primitives.emerald500
                                : 'transparent',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            {eqRow.is_packed ? (
                              <Check size={12} color={primitives.neutral950} strokeWidth={3} />
                            ) : null}
                          </View>
                          <Text
                            style={{
                              color: eqRow.is_packed ? colors.textMuted : colors.textPrimary,
                              fontSize: 12.5,
                              fontWeight: '700',
                              textDecorationLine: eqRow.is_packed ? 'line-through' : 'none',
                              flex: 1,
                            }}
                            numberOfLines={1}
                          >
                            {eqRow.equipment_name_snapshot}
                          </Text>
                        </View>
                        <Text
                          style={{
                            color: isPastEvent
                              ? colors.textMuted
                              : eqRow.is_packed
                              ? primitives.emerald400
                              : colors.textMuted,
                            fontSize: 11,
                            fontWeight: '700',
                          }}
                        >
                          {eqRow.is_packed ? tr('Packed', 'Spakovano') : isPastEvent ? tr('Not packed', 'Nije spakovano') : tr('Tap to pack', 'Dodirni za pakovanje')}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}

                <View style={styles.kvRow}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <View style={{ width: 20, alignItems: 'center', justifyContent: 'center' }}>
                      <BandReminderIcon size={16} color={primitives.amber400} />
                    </View>
                    <Text style={{ color: colors.textMuted, fontSize: 13 }}>{tr('Reminders', 'Podsetnici')}</Text>
                  </View>
                  <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '600' }}>
                    {tr('24h and 2h before start', '24h i 2h pre početka')}
                  </Text>
                </View>
              </View>

              {/* 4. Participants Card (Figma 03.3) */}
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: isPastEvent ? '#1A1826' : colors.bgSurface,
                    borderColor: colors.borderSubtle,
                    opacity: isPastEvent ? 0.72 : 1,
                  },
                ]}
              >
                <View style={styles.kvRow}>
                  <Text
                    style={{
                      color: isPastEvent ? colors.textSecondary : colors.textPrimary,
                      fontSize: 14,
                      fontWeight: '700',
                    }}
                  >
                    {tr('Participants', 'Učesnici')} ({goingCount}/{data.participants.length} {tr('going', 'dolazi')})
                  </Text>
                  {canEditEvent ? (
                    <Pressable
                      onPress={openMembersPicker}
                      style={[
                        styles.resourceActionPill,
                        {
                          backgroundColor: primitives.cyan900,
                          borderColor: primitives.cyan500,
                        },
                      ]}
                    >
                      <Text style={{ color: primitives.cyan300, fontSize: 11, fontWeight: '800' }}>
                        {tr('Manage', 'Upravljaj')}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>

                {data.participants.map((p) => {
                  const name = p.guest_full_name
                    ? p.guest_full_name
                    : p.profile
                    ? `${p.profile.first_name} ${p.profile.last_name}`
                    : (p.user_id?.slice(0, 8) ?? 'Guest');
                  const statusColor =
                    p.rsvp_status === 'going'
                      ? primitives.emerald400
                      : p.rsvp_status === 'not_going'
                      ? primitives.coral400
                      : p.rsvp_status === 'maybe'
                      ? primitives.amber400
                      : colors.textMuted;
                  const statusLabel =
                    p.rsvp_status === 'going'
                      ? tr('Going', 'Dolazim')
                      : p.rsvp_status === 'maybe'
                      ? tr('Maybe', 'Možda')
                      : p.rsvp_status === 'not_going'
                      ? tr('Not going', 'Ne dolazim')
                      : tr('Pending', 'Na čekanju');

                  return (
                    <View
                      key={p.id}
                      style={[styles.memberRow, { borderBottomColor: colors.borderSubtle }]}
                    >
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '600' }}>
                          {name}
                          {p.is_required ? (
                            <Text style={{ color: colors.textMuted, fontWeight: '500' }}>
                              {' '}
                              • Required
                            </Text>
                          ) : null}
                        </Text>
                        {p.rsvp_note ? (
                          <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                            “{p.rsvp_note}”
                          </Text>
                        ) : null}
                      </View>
                      <Text style={{ color: statusColor, fontSize: 12, fontWeight: '700' }}>
                        {statusLabel}
                      </Text>
                    </View>
                  );
                })}
              </View>

              {/* 5. Full-width Cyan CTA (Figma 03.3: Open event discussion) */}
              <Pressable
                onPress={() =>
                  eventConv
                    ? router.push(`/messages/${eventConv.conversation_id}`)
                    : router.push('/(tabs)/messages')
                }
                style={styles.cyanCta}
              >
                <Text style={styles.cyanCtaText}>{tr('Open event discussion', 'Otvori razgovor događaja')}</Text>
              </Pressable>
            </>
          )}
      </KeyboardAwareScrollView>

      {/* Admin Modal: Link / Change Setlist */}
      <Modal
        visible={setlistModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setSetlistModalOpen(false)}
      >
        <ModalBackdrop align="center" onPress={() => setSetlistModalOpen(false)}>
          <View
            style={[
              styles.pickerModal,
              {
                backgroundColor: modalSurfaceColors.background,
                borderColor: modalSurfaceColors.border,
              },
            ]}
          >
            <View style={styles.pickerHeader}>
              <Text style={styles.pickerTitle}>{tr('Link Setlist', 'Poveži setlistu')}</Text>
              <Pressable onPress={() => setSetlistModalOpen(false)} hitSlop={10}>
                <X size={20} color={primitives.neutral400} />
              </Pressable>
            </View>

            {setlistError ? (
              <View style={styles.pickerErrorBox}>
                <Text style={{ color: primitives.coral400, fontSize: 12.5, fontWeight: '700' }}>
                  {setlistError}
                </Text>
              </View>
            ) : null}

            <ScrollView style={{ maxHeight: 340 }} contentContainerStyle={{ gap: 8 }}>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => setDraftSetlistId(null)}
                style={[
                  styles.pickerOption,
                  {
                    backgroundColor:
                      draftSetlistId === null ? primitives.cyan900 : modalSurfaceColors.inputBg,
                    borderColor:
                      draftSetlistId === null ? primitives.cyan400 : modalSurfaceColors.subtleBorder,
                  },
                ]}
              >
                <Text style={{ color: primitives.neutral50, fontSize: 14, fontWeight: '700' }}>
                  {tr('None (no setlist linked)', 'Ništa (bez povezane setliste)')}
                </Text>
                {draftSetlistId === null ? <Check size={16} color={primitives.cyan400} /> : null}
              </TouchableOpacity>

              {bandSetlists.length === 0 ? (
                <Text style={{ color: primitives.neutral400, fontSize: 13, paddingVertical: 8 }}>
                  No setlists created for this band yet. Create one under More → Setlists.
                </Text>
              ) : (
                bandSetlists.map((s) => {
                  const active = draftSetlistId === s.id;
                  return (
                    <TouchableOpacity
                      key={s.id}
                      activeOpacity={0.85}
                      onPress={() => setDraftSetlistId(s.id)}
                      style={[
                        styles.pickerOption,
                        {
                          backgroundColor: active ? '#2E1C4F' : modalSurfaceColors.inputBg,
                          borderColor: active
                            ? primitives.violet400
                            : modalSurfaceColors.subtleBorder,
                        },
                      ]}
                    >
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text
                          style={{ color: primitives.neutral50, fontSize: 14, fontWeight: '700' }}
                          numberOfLines={1}
                        >
                          {s.name}
                        </Text>
                        {s.description ? (
                          <Text
                            style={{ color: primitives.neutral400, fontSize: 11.5 }}
                            numberOfLines={1}
                          >
                            {s.description}
                          </Text>
                        ) : null}
                      </View>
                      {active ? <Check size={16} color={primitives.violet300} /> : null}
                    </TouchableOpacity>
                  );
                })
              )}
            </ScrollView>

            <View style={styles.pickerFooter}>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => setSetlistModalOpen(false)}
                style={[styles.pickerBtn, styles.pickerBtnCancel]}
              >
                <Text style={{ color: primitives.neutral100, fontSize: 14, fontWeight: '700' }}>
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.85}
                disabled={linkSetlistMutation.isPending}
                onPress={() => linkSetlistMutation.mutate(draftSetlistId)}
                style={[
                  styles.pickerBtn,
                  styles.pickerBtnSave,
                  linkSetlistMutation.isPending && { opacity: 0.6 },
                ]}
              >
                <Text style={{ color: primitives.neutral950, fontSize: 14, fontWeight: '800' }}>
                  {linkSetlistMutation.isPending ? tr('Saving...', 'Čuvanje...') : tr('Save Setlist', 'Sačuvaj setlistu')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </ModalBackdrop>
      </Modal>

      {/* Admin Modal: Link / Edit Equipment Checklist */}
      <Modal
        visible={equipmentModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setEquipmentModalOpen(false)}
      >
        <ModalBackdrop align="center" onPress={() => setEquipmentModalOpen(false)}>
          <View
            style={[
              styles.pickerModal,
              {
                backgroundColor: modalSurfaceColors.background,
                borderColor: modalSurfaceColors.border,
              },
            ]}
          >
            <View style={styles.pickerHeader}>
              <Text style={styles.pickerTitle}>{tr('Link Equipment', 'Poveži opremu')} ({draftEquipmentIds.length})</Text>
              <Pressable onPress={() => setEquipmentModalOpen(false)} hitSlop={10}>
                <X size={20} color={primitives.neutral400} />
              </Pressable>
            </View>

            {equipmentError ? (
              <View style={styles.pickerErrorBox}>
                <Text style={{ color: primitives.coral400, fontSize: 12.5, fontWeight: '700' }}>
                  {equipmentError}
                </Text>
              </View>
            ) : null}

            <ScrollView style={{ maxHeight: 380 }} contentContainerStyle={{ gap: 12 }}>
              {/* Section 1: Grouped Equipment (Gear Groups) */}
              {equipmentGroups.length > 0 ? (
                <View style={{ gap: 8 }}>
                  <Text style={{ color: primitives.violet300, fontSize: 11, fontWeight: '800', letterSpacing: 0.6 }}>
                    GROUPED EQUIPMENT ({equipmentGroups.length})
                  </Text>
                  {equipmentGroups.map((g) => {
                    const gIds = g.items.map((it) => it.equipment_id);
                    const selectedInGroup = gIds.filter((gid) => draftEquipmentIds.includes(gid)).length;
                    const allSelected = gIds.length > 0 && selectedInGroup === gIds.length;
                    const someSelected = selectedInGroup > 0 && !allSelected;
                    const itemNames = g.items
                      .map((it) => it.equipment?.name)
                      .filter(Boolean)
                      .join(', ');

                    return (
                      <TouchableOpacity
                        key={g.id}
                        activeOpacity={0.85}
                        onPress={() => toggleEquipmentGroup(gIds)}
                        style={[
                          styles.pickerOption,
                          {
                            backgroundColor: allSelected
                              ? 'rgba(139, 92, 246, 0.22)'
                              : someSelected
                              ? 'rgba(139, 92, 246, 0.10)'
                              : modalSurfaceColors.inputBg,
                            borderColor:
                              allSelected || someSelected
                                ? primitives.violet400
                                : modalSurfaceColors.subtleBorder,
                          },
                        ]}
                      >
                        <View style={{ flex: 1, gap: 3 }}>
                          <Text
                            style={{ color: primitives.neutral50, fontSize: 14, fontWeight: '700' }}
                            numberOfLines={1}
                          >
                            {g.name} ({gIds.length})
                          </Text>
                          {itemNames ? (
                            <Text
                              style={{ color: primitives.neutral400, fontSize: 11.5 }}
                              numberOfLines={2}
                            >
                              {itemNames}
                            </Text>
                          ) : null}
                        </View>
                        <View
                          style={{
                            width: 20,
                            height: 20,
                            borderRadius: 6,
                            borderWidth: 1.5,
                            borderColor:
                              allSelected || someSelected
                                ? primitives.violet400
                                : primitives.neutral600,
                            backgroundColor: allSelected ? primitives.violet400 : 'transparent',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          {allSelected ? (
                            <Check size={13} color={primitives.neutral950} strokeWidth={3} />
                          ) : someSelected ? (
                            <View
                              style={{
                                width: 8,
                                height: 2,
                                borderRadius: 1,
                                backgroundColor: primitives.violet300,
                              }}
                            />
                          ) : null}
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ) : null}

              {/* Section 2: Independent Equipment (excludes items already belonging to a Gear Group) */}
              <View style={{ gap: 8 }}>
                <Text style={{ color: primitives.cyan300, fontSize: 11, fontWeight: '800', letterSpacing: 0.6 }}>
                  INDEPENDENT EQUIPMENT ({independentEquipment.length})
                </Text>
                {independentEquipment.length === 0 ? (
                  <Text style={{ color: primitives.neutral400, fontSize: 13, paddingVertical: 8 }}>
                    {equipmentGroups.length > 0
                      ? 'All your equipment is organized into Gear Groups above.'
                      : 'No equipment found yet. Add gear under More → Equipment first.'}
                  </Text>
                ) : (
                  independentEquipment.map((eq) => {
                    const selected = draftEquipmentIds.includes(eq.id);
                    return (
                      <TouchableOpacity
                        key={eq.id}
                        activeOpacity={0.85}
                        onPress={() => toggleDraftEquipmentId(eq.id)}
                        style={[
                          styles.pickerOption,
                          {
                            backgroundColor: selected ? primitives.cyan900 : modalSurfaceColors.inputBg,
                            borderColor: selected ? primitives.cyan400 : modalSurfaceColors.subtleBorder,
                          },
                        ]}
                      >
                        <View style={{ flex: 1, gap: 2 }}>
                          <Text
                            style={{ color: primitives.neutral50, fontSize: 14, fontWeight: '700' }}
                            numberOfLines={1}
                          >
                            {eq.name}
                          </Text>
                          <Text style={{ color: primitives.neutral400, fontSize: 11.5 }}>
                            {eq.category.replace('_', ' ')} • {eq.sourceLabel}
                          </Text>
                        </View>
                        <View
                          style={{
                            width: 20,
                            height: 20,
                            borderRadius: 6,
                            borderWidth: 1.5,
                            borderColor: selected ? primitives.cyan400 : primitives.neutral600,
                            backgroundColor: selected ? primitives.cyan400 : 'transparent',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          {selected ? (
                            <Check size={13} color={primitives.neutral950} strokeWidth={3} />
                          ) : null}
                        </View>
                      </TouchableOpacity>
                    );
                  })
                )}
              </View>
            </ScrollView>

            <View style={styles.pickerFooter}>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => setEquipmentModalOpen(false)}
                style={[styles.pickerBtn, styles.pickerBtnCancel]}
              >
                <Text style={{ color: primitives.neutral100, fontSize: 14, fontWeight: '700' }}>
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.85}
                disabled={linkEquipmentMutation.isPending}
                onPress={() => linkEquipmentMutation.mutate(draftEquipmentIds)}
                style={[
                  styles.pickerBtn,
                  styles.pickerBtnSave,
                  linkEquipmentMutation.isPending && { opacity: 0.6 },
                ]}
              >
                <Text style={{ color: primitives.neutral950, fontSize: 14, fontWeight: '800' }}>
                  {linkEquipmentMutation.isPending ? 'Saving...' : 'Save Checklist'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </ModalBackdrop>
      </Modal>

      {/* Admin Modal: Attach / Edit Files */}
      {/* Admin Modal: Manage Event Participants */}
      <Modal
        visible={membersModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setMembersModalOpen(false)}
      >
        <ModalBackdrop align="center" onPress={() => setMembersModalOpen(false)}>
          <View
            style={{
              width: '100%',
              maxWidth: 420,
              borderRadius: 22,
              borderWidth: 1,
              padding: 18,
              gap: 12,
              backgroundColor: modalSurfaceColors.background,
              borderColor: modalSurfaceColors.border,
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <Text style={{ color: primitives.neutral50, fontSize: 17, fontWeight: '800' }}>
                Event Members ({draftMemberUserIds.length})
              </Text>
              <Pressable onPress={() => setMembersModalOpen(false)} hitSlop={10}>
                <X size={20} color={primitives.neutral400} />
              </Pressable>
            </View>

            {membersError ? (
              <View
                style={{
                  backgroundColor: primitives.coral900,
                  borderColor: primitives.coral500,
                  borderWidth: 1,
                  borderRadius: radii.md,
                  padding: 10,
                }}
              >
                <Text style={{ color: primitives.coral400, fontSize: 12, fontWeight: '600' }}>
                  {membersError}
                </Text>
              </View>
            ) : null}

            <ScrollView style={{ maxHeight: 340 }} contentContainerStyle={{ gap: 8 }}>
              {activeBandMembers.length === 0 ? (
                <Text style={{ color: primitives.neutral400, fontSize: 13 }}>
                  No active band members found.
                </Text>
              ) : (
                activeBandMembers.map((m) => {
                  const selected = draftMemberUserIds.includes(m.user_id);
                  const fullName =
                    `${m.first_name ?? ''} ${m.last_name ?? ''}`.trim() ||
                    m.nickname ||
                    'Band member';
                  const sub = m.role.charAt(0).toUpperCase() + m.role.slice(1);

                  return (
                    <TouchableOpacity
                      key={m.user_id}
                      activeOpacity={0.75}
                      onPress={() => toggleDraftMemberUserId(m.user_id)}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        paddingHorizontal: 12,
                        paddingVertical: 11,
                        borderRadius: radii.md,
                        borderWidth: 1,
                        backgroundColor: selected
                          ? 'rgba(70, 187, 202, 0.14)'
                          : modalSurfaceColors.inputBg,
                        borderColor: selected
                          ? primitives.cyan400
                          : modalSurfaceColors.subtleBorder,
                      }}
                    >
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text
                          style={{ color: primitives.neutral50, fontSize: 14, fontWeight: '700' }}
                          numberOfLines={1}
                        >
                          {fullName}
                        </Text>
                        {sub ? (
                          <Text
                            style={{ color: primitives.neutral400, fontSize: 11.5 }}
                            numberOfLines={1}
                          >
                            {sub}
                          </Text>
                        ) : null}
                      </View>
                      <View
                        style={{
                          width: 20,
                          height: 20,
                          borderRadius: 6,
                          borderWidth: 1.5,
                          borderColor: selected ? primitives.cyan400 : primitives.neutral600,
                          backgroundColor: selected ? primitives.cyan400 : 'transparent',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {selected ? (
                          <Check size={13} color={primitives.neutral950} strokeWidth={3} />
                        ) : null}
                      </View>
                    </TouchableOpacity>
                  );
                })
              )}
            </ScrollView>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Button
                  label="Cancel"
                  variant="secondary"
                  onPress={() => setMembersModalOpen(false)}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  label="Save Members"
                  variant="primary"
                  loading={updateMembersMutation.isPending}
                  onPress={() => updateMembersMutation.mutate(draftMemberUserIds)}
                />
              </View>
            </View>
          </View>
        </ModalBackdrop>
      </Modal>

      {eventBandId && isAdmin ? (
        <FilePickerModal
          visible={filePickerOpen}
          files={approvedBandFiles}
          allBandFiles={bandFiles}
          selectedFileIds={eventFiles.map((f) => f.id)}
          uploading={inlineUploadMutation.isPending}
          canUploadFromPhone={isAdmin}
          onToggleFile={(fileId) => {
            const current = eventFiles.map((f) => f.id);
            const next = current.includes(fileId)
              ? current.filter((x) => x !== fileId)
              : [...current, fileId];
            attachFilesMutation.mutate(next);
          }}
          onUploadResolved={(res) => inlineUploadMutation.mutate(res)}
          onClose={() => setFilePickerOpen(false)}
        />
      ) : null}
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
  editPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  pillRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tagPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  title: { fontSize: 22, fontWeight: '800', letterSpacing: -0.3 },
  rsvpRow: { flexDirection: 'row', gap: 8 },
  rsvpBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: radii.md,
    borderWidth: 1.25,
    alignItems: 'center',
  },
  noteHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
  },
  noteBox: {
    borderRadius: radii.md,
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  noteInput: {
    minHeight: 56,
    textAlignVertical: 'top',
    fontSize: 13,
  },
  noteFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  saveNotePill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.sm,
  },
  noteActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cancelNoteBtn: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  savedNoteBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
    borderRadius: radii.md,
    borderWidth: 1,
    padding: 12,
  },
  savedBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  editNoteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.sm,
  },
  addNoteTrigger: {
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  kvRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 3,
  },
  resourceActionPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  pickerModal: {
    width: '100%',
    maxWidth: 380,
    alignSelf: 'center',
    borderRadius: 24,
    borderWidth: 1.5,
    padding: 20,
    gap: 12,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.55,
    shadowRadius: 28,
    elevation: 24,
  },
  pickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pickerTitle: {
    color: primitives.white,
    fontSize: 17,
    fontWeight: '800',
  },
  pickerErrorBox: {
    backgroundColor: primitives.coral900,
    borderWidth: 1,
    borderColor: primitives.coral500,
    borderRadius: radii.md,
    padding: 10,
  },
  pickerOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  pickerFooter: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  pickerBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerBtnCancel: {
    backgroundColor: '#3A3454',
    borderWidth: 1,
    borderColor: primitives.neutral600,
  },
  pickerBtnSave: {
    backgroundColor: primitives.cyan400,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  cyanCta: {
    backgroundColor: primitives.cyan400,
    minHeight: 48,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: primitives.cyan400,
    shadowOpacity: 0.35,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
  },
  cyanCtaText: {
    color: primitives.neutral950,
    fontSize: 15,
    fontWeight: '800',
  },
});
