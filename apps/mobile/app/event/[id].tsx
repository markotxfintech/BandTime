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
import { Check, Pencil, X } from 'lucide-react-native';
import { useBandContext, useTheme } from '@/providers/AppProviders';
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
import { queryKeys } from '@/lib/queryKeys';
import { supportsEventItinerary } from '@/lib/itinerary';
import { formatShortDate, formatTimeRange, toDateKey } from '@/lib/scheduling';
import { en } from '@/i18n/en';
import { primitives, radii, spacing } from '@/theme/tokens';
import type { EquipmentCategory, RsvpStatus } from '@/types/database';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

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
                ← Back
              </Text>
            </Pressable>

            {canEditEvent && data && data.event.status !== 'cancelled' && data.event.status !== 'completed' ? (
              <Pressable
                onPress={() => {
                  const actions: { text: string; style?: 'cancel' | 'destructive' | 'default'; onPress?: () => void }[] = [];
                  if (data.event.status !== 'confirmed') {
                    actions.push({
                      text: en.events.confirmEvent,
                      onPress: () => confirmMutation.mutate(),
                    });
                  }
                  actions.push({
                    text: en.events.cancelEvent,
                    style: 'destructive',
                    onPress: () => cancelMutation.mutate(),
                  });
                  actions.push({ text: 'Close', style: 'cancel' });
                  Alert.alert('Manage event', data.event.title, actions);
                }}
                style={[
                  styles.editPill,
                  { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
                ]}
              >
                <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                  Manage event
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
                Could not load event details.
              </Text>
              <Button label={en.states.retry} variant="secondary" onPress={() => refetch()} />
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
                <View style={styles.pillRow}>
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
                        Past • Read only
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
                        {data.event.status.charAt(0).toUpperCase() + data.event.status.slice(1)}
                      </Text>
                    </View>
                  )}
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
                        Open in maps →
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
                    {en.events.rsvpResetNotice}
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
                    Event ended — read-only
                  </Text>
                  <Text style={{ color: colors.textMuted, fontSize: 12.5, lineHeight: 18 }}>
                    This date has passed. Event details, attendance, and linked resources can no
                    longer be modified.
                    {myParticipant
                      ? ` Your recorded RSVP: ${
                          myParticipant.rsvp_status === 'going'
                            ? 'Going'
                            : myParticipant.rsvp_status === 'maybe'
                            ? 'Maybe'
                            : myParticipant.rsvp_status === 'not_going'
                            ? 'Not going'
                            : 'No response'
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
                    Your attendance (RSVP)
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
                        {en.events.going}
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
                        {en.events.maybe}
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
                        {en.events.notGoing}
                      </Text>
                    </Pressable>
                  </View>

                  <View style={styles.noteHeader}>
                    <Text style={{ color: primitives.coral400, fontSize: 12, fontWeight: '700' }}>
                      Reason or explanation
                    </Text>
                    <Text style={{ color: colors.textMuted, fontSize: 11 }}>Optional</Text>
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
                        placeholder={en.events.notGoingNotePlaceholder}
                        placeholderTextColor={colors.textMuted}
                        multiline
                        autoFocus
                        maxLength={500}
                        style={[styles.noteInput, { color: colors.textPrimary }]}
                      />
                      <View style={styles.noteFooter}>
                        <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                          Shared with this band only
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
                              Cancel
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
                              {rsvpMutation.isPending ? 'Saving...' : 'Save note'}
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
                            Note saved • Shared with this band only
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
                          Edit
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
                        + Add optional reason or note for your band...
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
                    View only — you are not listed as a participant on this event. An admin can add
                    you below if your attendance is needed.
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
                      Itinerary & Transport
                    </Text>
                    <Text style={{ color: primitives.cyan400, fontSize: 12, fontWeight: '700' }}>
                      Open workspace →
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
                      Schedule activities, drivers, vehicles, manifests & print PDF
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
                  Linked band resources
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
                    <Text style={{ color: colors.textMuted, fontSize: 13 }}>Setlist</Text>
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
                          {linkedSetlist ? 'Change' : 'Select +'}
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
                    <Text style={{ color: colors.textMuted, fontSize: 13 }}>Attached files</Text>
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
                          {eventFiles.length > 0 ? 'Edit' : 'Attach +'}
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
                    <Text style={{ color: colors.textMuted, fontSize: 13 }}>Equipment checklist</Text>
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
                        {eventEquipment.filter((e) => e.is_packed).length}/{eventEquipment.length} packed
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
                          {eventEquipment.length > 0 ? 'Edit' : 'Select gear +'}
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
                          {eqRow.is_packed ? 'Packed' : isPastEvent ? 'Not packed' : 'Tap to pack'}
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
                    <Text style={{ color: colors.textMuted, fontSize: 13 }}>Reminders</Text>
                  </View>
                  <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '600' }}>
                    24h and 2h before start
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
                    Participants ({goingCount}/{data.participants.length} going)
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
                        Manage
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
                      ? 'Going'
                      : p.rsvp_status === 'maybe'
                      ? 'Maybe'
                      : p.rsvp_status === 'not_going'
                      ? 'Not going'
                      : 'Pending';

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
                <Text style={styles.cyanCtaText}>Open event discussion</Text>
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
              <Text style={styles.pickerTitle}>Link Setlist</Text>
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
                  None (no setlist linked)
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
                  {linkSetlistMutation.isPending ? 'Saving...' : 'Save Setlist'}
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
              <Text style={styles.pickerTitle}>Link Equipment ({draftEquipmentIds.length})</Text>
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

              {/* Section 2: Individual Equipment (Independent first, then all other items so any single item is selectable) */}
              <View style={{ gap: 8 }}>
                <Text style={{ color: primitives.cyan300, fontSize: 11, fontWeight: '800', letterSpacing: 0.6 }}>
                  INDIVIDUAL EQUIPMENT ({selectableEquipment.length})
                </Text>
                {selectableEquipment.length === 0 ? (
                  <Text style={{ color: primitives.neutral400, fontSize: 13, paddingVertical: 8 }}>
                    No equipment found yet. Add gear under More → Equipment first.
                  </Text>
                ) : (
                  [
                    ...independentEquipment,
                    ...selectableEquipment.filter((eq) => groupedEquipmentIdSet.has(eq.id)),
                  ].map((eq) => {
                    const selected = draftEquipmentIds.includes(eq.id);
                    const isIndependent = !groupedEquipmentIdSet.has(eq.id);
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
                            {isIndependent ? ' • Independent' : ' • In group'}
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
