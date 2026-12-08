import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  LayoutAnimation,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  UIManager,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Pencil } from 'lucide-react-native';
import { useBandContext, useTheme } from '@/providers/AppProviders';
import { Button } from '@/components/Button';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import {
  cancelBandEvent,
  confirmBandEvent,
  fetchEventDetail,
  setEventRsvp,
} from '@/api/phase2';
import { fetchBandConversations } from '@/api/phase3';
import { fetchEventSetlists } from '@/api/phase4';
import { fetchEventFiles, shareBandFile } from '@/api/files';
import {
  BandFileIcon,
  BandInstrumentIcon,
  BandReminderIcon,
  BandSongIcon,
} from '@/components/BandTimeIcons';
import { formatFileDate } from '@/lib/files';
import { queryKeys } from '@/lib/queryKeys';
import { supportsEventItinerary } from '@/lib/itinerary';
import { formatShortDate, formatTimeRange } from '@/lib/scheduling';
import { en } from '@/i18n/en';
import { primitives, radii, spacing } from '@/theme/tokens';
import type { RsvpStatus } from '@/types/database';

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

  const eventConv = bandConvs.find((c) => c.event_id === id) ?? bandConvs[0] ?? null;
  const linkedSetlist = eventSetlists[0] ?? null;

  const myParticipant = data?.participants.find((p) => p.user_id === userId) ?? null;
  const bandMembership = bands.find((b) => b.band_id === data?.event.band_id) ?? null;
  const isAdmin = bandMembership?.role === 'owner' || bandMembership?.role === 'admin';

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

            {isAdmin && data && data.event.status !== 'cancelled' && data.event.status !== 'completed' ? (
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
              {/* 1. Magenta-Bordered Event Header Card (Figma 03.3) */}
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: colors.bgSurface,
                    borderColor: bandMembership?.band.color_hex ?? colors.brandPrimary,
                    borderWidth: 1.25,
                  },
                ]}
              >
                <View style={styles.pillRow}>
                  <View style={[styles.tagPill, { backgroundColor: primitives.magenta900 }]}>
                    <Text style={{ color: primitives.magenta300, fontSize: 11, fontWeight: '700' }}>
                      {bandMembership?.band.name ?? 'Band'}
                    </Text>
                  </View>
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
                </View>

                <Text style={[styles.title, { color: colors.textPrimary }]}>
                  {data.event.title}
                </Text>

                <Text style={{ color: colors.brandSecondary, fontSize: 13, fontWeight: '700' }}>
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
              {myParticipant &&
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
                  { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
                ]}
              >
                <Text style={{ color: colors.brandSecondary, fontSize: 13, fontWeight: '700' }}>
                  Linked band resources
                </Text>

                <Pressable
                  onPress={() =>
                    linkedSetlist
                      ? router.push(`/setlists/${linkedSetlist.id}`)
                      : router.push('/setlists')
                  }
                  style={styles.kvRow}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <View style={{ width: 20, alignItems: 'center', justifyContent: 'center' }}>
                      <BandSongIcon size={16} color={primitives.violet400} />
                    </View>
                    <Text style={{ color: colors.textMuted, fontSize: 13 }}>Setlist</Text>
                  </View>
                  <Text
                    style={{
                      color: linkedSetlist ? colors.textPrimary : colors.textMuted,
                      fontSize: 13,
                      fontWeight: '600',
                    }}
                  >
                    {linkedSetlist ? `${linkedSetlist.name} →` : 'None linked'}
                  </Text>
                </Pressable>

                <View style={styles.kvRow}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <View style={{ width: 20, alignItems: 'center', justifyContent: 'center' }}>
                      <BandFileIcon size={16} color={primitives.yellow500} />
                    </View>
                    <Text style={{ color: colors.textMuted, fontSize: 13 }}>Attached files</Text>
                  </View>
                  <Text
                    style={{
                      color: eventFiles.length > 0 ? colors.textPrimary : colors.textMuted,
                      fontSize: 13,
                      fontWeight: '600',
                    }}
                  >
                    {eventFiles.length > 0
                      ? `${eventFiles.length} file${eventFiles.length === 1 ? '' : 's'}`
                      : 'None attached'}
                  </Text>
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

                <Pressable onPress={() => router.push('/equipment')} style={styles.kvRow}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <View style={{ width: 20, alignItems: 'center', justifyContent: 'center' }}>
                      <BandInstrumentIcon size={16} color={primitives.cyan300} />
                    </View>
                    <Text style={{ color: colors.textMuted, fontSize: 13 }}>Equipment checklist</Text>
                  </View>
                  <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '600' }}>
                    Manage gear →
                  </Text>
                </Pressable>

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
                  { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
                ]}
              >
                <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '700' }}>
                  Participants ({goingCount}/{data.participants.length} going)
                </Text>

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
