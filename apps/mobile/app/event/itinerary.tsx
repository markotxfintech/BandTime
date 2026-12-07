import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import {
  AlertTriangle,
  Car,
  Check,
  Clock,
  ExternalLink,
  Hotel,
  MapPin,
  Mic2,
  Music,
  Navigation,
  Phone,
  Printer,
  Users,
  Utensils,
  X,
} from 'lucide-react-native';
import { useBandContext, useTheme } from '@/providers/AppProviders';
import { ModalBackdrop } from '@/components/ModalBackdrop';
import { SwipeRightDeleteRow } from '@/components/SwipeRightDeleteRow';
import { ActivityModal } from '@/components/itinerary/ActivityModal';
import {
  DriverModal,
  EditEventLogisticsModal,
  ManagePassengersModal,
  ParticipantTravelModal,
  VehicleModal,
} from '@/components/itinerary/RosterAndTransportModals';
import { fetchBandDirectory } from '@/api/phase1';
import {
  addGuestParticipantToEvent,
  bulkAssignParticipantsToVehicle,
  createEventDriver,
  createEventVehicle,
  createItineraryActivity,
  deleteEventDriver,
  deleteEventVehicle,
  deleteItineraryActivity,
  fetchEventLogisticsWorkspace,
  importBandMembersToEvent,
  removeEventParticipant,
  updateEventDriver,
  updateEventLogisticsDetails,
  updateEventParticipantLogistics,
  updateEventVehicle,
  updateItineraryActivity,
} from '@/api/itinerary';
import {
  buildItineraryPrintHtml,
  computeDirectionCounts,
  DEFAULT_EVENT_TIME_ZONE,
  deriveVehicleManifests,
  extractDateInTimeZone,
  formatActivitySchedule,
  formatDateDDMMYYYY,
  getParticipantDisplayName,
  getParticipantDisplayRole,
  groupAndSortActivities,
  hasEmptySelectedScope,
  normalizeTelHref,
  resolveActivityMapLink,
  TRAVEL_MODE_LABELS,
  VEHICLE_TYPE_LABELS,
} from '@/lib/itinerary';
import { queryKeys } from '@/lib/queryKeys';
import { primitives, radii, spacing } from '@/theme/tokens';
import type {
  EventDriver,
  EventItineraryActivity,
  EventParticipant,
  EventVehicle,
  ItineraryActivityType,
  TravelArrangementMode,
  TravelDirection,
} from '@/types/database';

type WorkspaceTab = 'itinerary' | 'roster' | 'transport';
type RosterFilter = 'all' | TravelArrangementMode;

function activityAccent(type: ItineraryActivityType): string {
  switch (type) {
    case 'assembly':
    case 'departure':
    case 'arrival':
      return primitives.cyan400;
    case 'soundcheck':
      return primitives.magenta400;
    case 'concert':
      return primitives.yellow500;
    case 'meal':
    case 'accommodation':
      return primitives.violet400;
    case 'return_departure':
    case 'travel':
      return primitives.emerald400;
    default:
      return primitives.neutral200;
  }
}

function ActivityIcon({ type, color }: { type: ItineraryActivityType; color: string }) {
  switch (type) {
    case 'soundcheck':
      return <Mic2 size={14} color={color} />;
    case 'concert':
      return <Music size={14} color={color} />;
    case 'meal':
      return <Utensils size={14} color={color} />;
    case 'accommodation':
      return <Hotel size={14} color={color} />;
    case 'travel':
    case 'departure':
    case 'return_departure':
      return <Navigation size={14} color={color} />;
    case 'assembly':
    case 'arrival':
      return <MapPin size={14} color={color} />;
    default:
      return <Clock size={14} color={color} />;
  }
}

export default function EventItineraryScreen() {
  const { eventId, autoAdd } = useLocalSearchParams<{ eventId: string; autoAdd?: string }>();
  const { colors } = useTheme();
  const { user, bands } = useBandContext();
  const router = useRouter();
  const queryClient = useQueryClient();
  const autoAddTriggeredRef = useRef(false);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('itinerary');
  const [readOnlyMode, setReadOnlyMode] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  // Roster tab filters & bulk selection
  const [direction, setDirection] = useState<TravelDirection>('outbound');
  const [rosterFilter, setRosterFilter] = useState<RosterFilter>('all');
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkSelectedIds, setBulkSelectedIds] = useState<string[]>([]);

  // Modals
  const [editEventOpen, setEditEventOpen] = useState(false);
  const [activityModalOpen, setActivityModalOpen] = useState(false);
  const [editingActivity, setEditingActivity] = useState<EventItineraryActivity | null>(null);
  const [driverModalOpen, setDriverModalOpen] = useState(false);
  const [editingDriver, setEditingDriver] = useState<EventDriver | null>(null);
  const [vehicleModalOpen, setVehicleModalOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<EventVehicle | null>(null);
  const [participantModalOpen, setParticipantModalOpen] = useState(false);
  const [editingParticipant, setEditingParticipant] = useState<EventParticipant | null>(null);
  const [managePassengersVehicle, setManagePassengersVehicle] = useState<EventVehicle | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importSelectedUserIds, setImportSelectedUserIds] = useState<string[]>([]);

  const { data, isLoading, error } = useQuery({
    queryKey: eventId ? queryKeys.eventItinerary(eventId) : ['event-itinerary', 'none'],
    queryFn: () => fetchEventLogisticsWorkspace(eventId!),
    enabled: Boolean(eventId && user),
  });

  const bandId = data?.event.band_id ?? null;
  const bandMembership = bands.find((b) => b.band_id === bandId) ?? null;
  const isAdmin = bandMembership?.role === 'owner' || bandMembership?.role === 'admin';
  const canEdit = isAdmin && !readOnlyMode;

  const { data: bandDirectory = [] } = useQuery({
    queryKey:
      user && bandId ? queryKeys.bandMembers(user.id, bandId) : ['anon', 'band-dir'],
    queryFn: () => fetchBandDirectory(bandId!),
    enabled: Boolean(user && bandId && isAdmin),
  });

  const invalidate = () => {
    if (eventId) {
      queryClient.invalidateQueries({ queryKey: queryKeys.eventItinerary(eventId) });
      queryClient.invalidateQueries({ queryKey: ['event-detail', eventId] });
    }
    if (user) {
      queryClient.invalidateQueries({ queryKey: queryKeys.userRoot(user.id) });
    }
  };

  // Mutations
  const editEventMut = useMutation({
    mutationFn: (p: {
      title: string;
      departureCity: string;
      destinationCity: string;
      timeZone: string;
      logisticsNotes: string;
    }) => updateEventLogisticsDetails(eventId!, p),
    onSuccess: () => {
      setEditEventOpen(false);
      invalidate();
    },
    onError: (e: Error) => Alert.alert('Could not update event', e.message),
  });

  const saveActivityMut = useMutation({
    mutationFn: async (vars: {
      payload: Parameters<typeof createItineraryActivity>[0];
      addAnother?: boolean;
    }) => {
      const saved = editingActivity
        ? await updateItineraryActivity(editingActivity.id, vars.payload)
        : await createItineraryActivity(vars.payload);
      return { saved, addAnother: Boolean(vars.addAnother) };
    },
    onSuccess: (res) => {
      if (!res.addAnother) {
        setActivityModalOpen(false);
        setEditingActivity(null);
      }
      invalidate();
    },
    onError: (e: Error) => Alert.alert('Could not save activity', e.message),
  });

  const deleteActivityMut = useMutation({
    mutationFn: (id: string) => deleteItineraryActivity(id),
    onSuccess: () => {
      setActivityModalOpen(false);
      setEditingActivity(null);
      invalidate();
    },
    onError: (e: Error) => Alert.alert('Could not delete activity', e.message),
  });

  const saveDriverMut = useMutation({
    mutationFn: async (p: { fullName: string; phone: string; participantId: string | null }) =>
      editingDriver
        ? updateEventDriver(editingDriver.id, p)
        : createEventDriver({ bandId: bandId!, eventId: eventId!, ...p }),
    onSuccess: () => {
      setDriverModalOpen(false);
      setEditingDriver(null);
      invalidate();
    },
    onError: (e: Error) => Alert.alert('Could not save driver', e.message),
  });

  const deleteDriverMut = useMutation({
    mutationFn: (id: string) => deleteEventDriver(id),
    onSuccess: () => {
      setDriverModalOpen(false);
      setEditingDriver(null);
      invalidate();
    },
    onError: (e: Error) => Alert.alert('Could not delete driver', e.message),
  });

  const saveVehicleMut = useMutation({
    mutationFn: async (p: {
      vehicleType: EventVehicle['vehicle_type'];
      registration: string;
      makeModel: string;
      driverIds: string[];
    }) =>
      editingVehicle
        ? updateEventVehicle(editingVehicle.id, { bandId: bandId!, eventId: eventId!, ...p })
        : createEventVehicle({ bandId: bandId!, eventId: eventId!, ...p }),
    onSuccess: () => {
      setVehicleModalOpen(false);
      setEditingVehicle(null);
      invalidate();
    },
    onError: (e: Error) => Alert.alert('Could not save vehicle', e.message),
  });

  const deleteVehicleMut = useMutation({
    mutationFn: (id: string) => deleteEventVehicle(id),
    onSuccess: () => {
      setVehicleModalOpen(false);
      setEditingVehicle(null);
      invalidate();
    },
    onError: (e: Error) => Alert.alert('Could not delete vehicle', e.message),
  });

  const saveParticipantMut = useMutation({
    mutationFn: async (p: {
      guestFullName: string;
      eventRole: string;
      eventPhone: string;
      outboundMode: TravelArrangementMode;
      outboundVehicleId: string | null;
      outboundNotes: string;
      returnMode: TravelArrangementMode;
      returnVehicleId: string | null;
      returnNotes: string;
    }) =>
      editingParticipant
        ? updateEventParticipantLogistics(editingParticipant.id, {
            guestFullName: editingParticipant.user_id ? undefined : p.guestFullName,
            eventRole: p.eventRole,
            eventPhone: p.eventPhone,
            outboundMode: p.outboundMode,
            outboundVehicleId: p.outboundVehicleId,
            outboundNotes: p.outboundNotes,
            returnMode: p.returnMode,
            returnVehicleId: p.returnVehicleId,
            returnNotes: p.returnNotes,
          })
        : addGuestParticipantToEvent({
            bandId: bandId!,
            eventId: eventId!,
            fullName: p.guestFullName,
            role: p.eventRole,
            phone: p.eventPhone,
            outboundMode: p.outboundMode,
            outboundVehicleId: p.outboundVehicleId,
            outboundNotes: p.outboundNotes,
            returnMode: p.returnMode,
            returnVehicleId: p.returnVehicleId,
            returnNotes: p.returnNotes,
          }),
    onSuccess: () => {
      setParticipantModalOpen(false);
      setEditingParticipant(null);
      invalidate();
    },
    onError: (e: Error) => Alert.alert('Could not save participant', e.message),
  });

  const removeParticipantMut = useMutation({
    mutationFn: (id: string) => removeEventParticipant(id),
    onSuccess: () => {
      setParticipantModalOpen(false);
      setEditingParticipant(null);
      invalidate();
    },
    onError: (e: Error) => Alert.alert('Could not remove participant', e.message),
  });

  const importMembersMut = useMutation({
    mutationFn: (userIds: string[]) => importBandMembersToEvent(eventId!, userIds),
    onSuccess: (count) => {
      setImportModalOpen(false);
      setImportSelectedUserIds([]);
      invalidate();
      Alert.alert(
        'Members imported',
        count > 0 ? `Added ${count} band member${count === 1 ? '' : 's'} to this event.` : 'Selected members are already on this event.'
      );
    },
    onError: (e: Error) => Alert.alert('Could not import members', e.message),
  });

  const bulkAssignMut = useMutation({
    mutationFn: (p: { participantIds: string[]; dir: TravelDirection; vehicleId: string | null; mode?: TravelArrangementMode }) =>
      bulkAssignParticipantsToVehicle({
        participantIds: p.participantIds,
        direction: p.dir,
        vehicleId: p.vehicleId,
        mode: p.mode,
      }),
    onSuccess: () => {
      setBulkMode(false);
      setBulkSelectedIds([]);
      invalidate();
    },
    onError: (e: Error) => Alert.alert('Could not assign travel', e.message),
  });

  const managePassengersMut = useMutation({
    mutationFn: async (p: { vehicle: EventVehicle; dir: TravelDirection; selectedIds: string[] }) => {
      const currentAssigned = (data?.participants ?? [])
        .filter((part) =>
          p.dir === 'outbound'
            ? part.outbound_mode === 'vehicle' && part.outbound_vehicle_id === p.vehicle.id
            : part.return_mode === 'vehicle' && part.return_vehicle_id === p.vehicle.id
        )
        .map((part) => part.id);
      const toAssign = p.selectedIds.filter((id) => !currentAssigned.includes(id));
      const toUnassign = currentAssigned.filter((id) => !p.selectedIds.includes(id));

      if (toAssign.length > 0) {
        await bulkAssignParticipantsToVehicle({
          participantIds: toAssign,
          direction: p.dir,
          vehicleId: p.vehicle.id,
          mode: 'vehicle',
        });
      }
      if (toUnassign.length > 0) {
        await bulkAssignParticipantsToVehicle({
          participantIds: toUnassign,
          direction: p.dir,
          vehicleId: null,
          mode: 'unassigned',
        });
      }
    },
    onSuccess: () => {
      setManagePassengersVehicle(null);
      invalidate();
    },
    onError: (e: Error) => Alert.alert('Could not update passengers', e.message),
  });

  // Derived view data
  const event = data?.event;
  const participants = data?.participants ?? [];
  const activities = data?.activities ?? [];
  const drivers = data?.drivers ?? [];
  const vehicles = data?.vehicles ?? [];

  // When arriving from "Continue to itinerary →" on a brand-new event, open Add Activity (Departure) automatically
  useEffect(() => {
    if (
      autoAdd === '1' &&
      !autoAddTriggeredRef.current &&
      event &&
      isAdmin &&
      activities.length === 0
    ) {
      autoAddTriggeredRef.current = true;
      setEditingActivity(null);
      setActivityModalOpen(true);
    }
  }, [autoAdd, event, isAdmin, activities.length]);

  const tz = event?.time_zone || DEFAULT_EVENT_TIME_ZONE;
  const defaultActivityDate = event ? extractDateInTimeZone(event.start_at, tz) : new Date().toISOString().slice(0, 10);
  const dayGroups = useMemo(() => groupAndSortActivities(activities), [activities]);
  const manifests = useMemo(
    () => deriveVehicleManifests(vehicles, drivers, participants),
    [vehicles, drivers, participants]
  );
  const participantById = useMemo(
    () => new Map(participants.map((p) => [p.id, p])),
    [participants]
  );
  const vehicleById = useMemo(
    () => new Map(vehicles.map((v) => [v.id, v])),
    [vehicles]
  );
  const driverByParticipantId = useMemo(() => {
    const map = new Map<string, EventDriver>();
    for (const d of drivers) {
      if (d.participant_id) map.set(d.participant_id, d);
    }
    return map;
  }, [drivers]);

  const directionCounts = useMemo(
    () => computeDirectionCounts(participants, direction),
    [participants, direction]
  );

  const filteredParticipants = useMemo(() => {
    if (rosterFilter === 'all') return participants;
    return participants.filter((p) => {
      const m: TravelArrangementMode =
        direction === 'outbound'
          ? (p.outbound_mode ?? 'unassigned')
          : (p.return_mode ?? 'unassigned');
      return m === rosterFilter;
    });
  }, [participants, direction, rosterFilter]);

  const existingUserIds = useMemo(
    () => new Set(participants.map((p) => p.user_id).filter((u): u is string => Boolean(u))),
    [participants]
  );
  const missingBandMembers = useMemo(
    () => bandDirectory.filter((m) => m.status === 'active' && !existingUserIds.has(m.user_id)),
    [bandDirectory, existingUserIds]
  );

  const handlePrintPdf = async () => {
    if (!event) return;
    setExportingPdf(true);
    try {
      const html = buildItineraryPrintHtml({
        bandName: bandMembership?.band.name ?? 'BandTime',
        event,
        activities,
        participants,
        drivers,
        vehicles,
      });
      const { uri } = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: 'application/pdf',
          dialogTitle: `Itinerary — ${event.title}`,
          UTI: 'com.adobe.pdf',
        });
      } else {
        Alert.alert('Itinerary PDF ready', uri);
      }
    } catch (e) {
      Alert.alert('PDF export failed', e instanceof Error ? e.message : 'Unknown error');
    } finally {
      setExportingPdf(false);
    }
  };

  const confirmRemoveParticipant = (p: EventParticipant) => {
    const impacted = activities.filter(
      (a) =>
        a.participation_scope === 'selected' &&
        (a.participant_ids?.length ?? 0) === 1 &&
        a.participant_ids?.[0] === p.id
    );
    const msg =
      impacted.length > 0
        ? `Remove ${getParticipantDisplayName(p)} from this event? ${impacted.length} scoped activit${impacted.length === 1 ? 'y' : 'ies'} will have 0 participants left and will be flagged for review. Master band roster will not be changed.`
        : `Remove ${getParticipantDisplayName(p)} from this event? Their travel assignments will be cleared, without affecting the master band roster.`;
    Alert.alert('Remove Participant', msg, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => removeParticipantMut.mutate(p.id) },
    ]);
  };

  const formatVehicleTag = (mode: TravelArrangementMode | undefined, vehId: string | null | undefined) => {
    const m = mode ?? 'unassigned';
    if (m !== 'vehicle') return TRAVEL_MODE_LABELS[m];
    const v = vehId ? vehicleById.get(vehId) : null;
    return v ? `${VEHICLE_TYPE_LABELS[v.vehicle_type]} · ${v.registration}` : 'Assigned Vehicle';
  };

  const editingVehicleAffectedCount = useMemo(() => {
    if (!editingVehicle) return 0;
    let count = 0;
    for (const p of participants) {
      if (p.outbound_vehicle_id === editingVehicle.id) count += 1;
      if (p.return_vehicle_id === editingVehicle.id) count += 1;
    }
    return count;
  }, [editingVehicle, participants]);

  const managePassengersDriverPids = useMemo(() => {
    if (!managePassengersVehicle) return new Set<string>();
    const drvIds = new Set(managePassengersVehicle.driver_ids ?? []);
    return new Set(
      drivers
        .filter((d) => drvIds.has(d.id) && d.participant_id)
        .map((d) => d.participant_id!)
    );
  }, [managePassengersVehicle, drivers]);

  const routeSummary = event
    ? [event.departure_city, event.destination_city].filter(Boolean).join(' → ')
    : '';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      {/* Fixed Header */}
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '700' }}>
            ← Back
          </Text>
        </Pressable>
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
          {isAdmin ? (
            <Pressable
              onPress={() => setReadOnlyMode((v) => !v)}
              style={[
                styles.topPill,
                readOnlyMode && { backgroundColor: primitives.amber900, borderColor: primitives.amber500 },
              ]}
            >
              <Text
                style={{
                  color: readOnlyMode ? primitives.amber400 : primitives.neutral200,
                  fontSize: 11,
                  fontWeight: '700',
                }}
              >
                {readOnlyMode ? 'Exit Trip Mode' : 'Trip Mode'}
              </Text>
            </Pressable>
          ) : null}
          <Pressable
            onPress={handlePrintPdf}
            disabled={exportingPdf || !event}
            style={[styles.topPill, { backgroundColor: primitives.cyan900, borderColor: primitives.cyan500 }]}
          >
            <Printer size={12} color={primitives.cyan300} />
            <Text style={{ color: primitives.cyan300, fontSize: 11, fontWeight: '700' }}>
              {exportingPdf ? 'Exporting...' : 'Print PDF'}
            </Text>
          </Pressable>
        </View>
      </View>

      {isLoading ? (
        <ActivityIndicator color={primitives.cyan400} style={{ marginTop: 40 }} />
      ) : error || !event ? (
        <View style={styles.emptyBox}>
          <Text style={{ color: primitives.coral400 }}>Could not load event itinerary.</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {/* Event Header */}
          <View style={styles.headerBlock}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <Text style={styles.title} numberOfLines={2}>
                {event.title}
              </Text>
              {canEdit ? (
                <Pressable onPress={() => setEditEventOpen(true)} style={styles.editInlineBtn}>
                  <Text style={{ color: primitives.cyan300, fontSize: 11, fontWeight: '700' }}>
                    Edit Event
                  </Text>
                </Pressable>
              ) : null}
            </View>
            <Text style={styles.metaLine}>
              {bandMembership?.band.name ?? 'Band'} • {formatDateDDMMYYYY(defaultActivityDate)}
              {routeSummary ? ` • ${routeSummary}` : ''} • {tz}
            </Text>
          </View>

          {/* Pinned Trip Notes / Important Reminders Banner */}
          {event.logistics_notes?.trim() ? (
            <View style={styles.noticeBanner}>
              <Text style={styles.noticeTitle}>TRIP NOTES & REMINDERS</Text>
              <Text style={styles.noticeBody}>{event.logistics_notes.trim()}</Text>
            </View>
          ) : null}

          {/* Segmented Control */}
          <View style={styles.segmentBar}>
            {(
              [
                { id: 'itinerary', label: `Itinerary (${activities.length})` },
                { id: 'roster', label: `Roster (${participants.length})` },
                { id: 'transport', label: `Transport (${vehicles.length})` },
              ] as const
            ).map((t) => {
              const active = activeTab === t.id;
              return (
                <Pressable
                  key={t.id}
                  onPress={() => setActiveTab(t.id)}
                  style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                >
                  <Text
                    style={{
                      color: active ? primitives.white : primitives.neutral400,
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

          {/* ===================== TAB 1: ITINERARY ===================== */}
          {activeTab === 'itinerary' ? (
            <View style={{ gap: 12 }}>
              {canEdit ? (
                <View style={styles.cardTopRow}>
                  <Text style={styles.swipeHint}>Swipe right to edit • Swipe left to delete</Text>
                  <Pressable
                    onPress={() => {
                      setEditingActivity(null);
                      setActivityModalOpen(true);
                    }}
                    style={styles.primaryPillBtn}
                  >
                    <Text style={styles.primaryPillText}>+ Add Activity</Text>
                  </Pressable>
                </View>
              ) : null}

              {dayGroups.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Text style={styles.emptyText}>No activities yet. Add your first activity.</Text>
                </View>
              ) : (
                dayGroups.map((group) => (
                  <View key={group.date} style={{ gap: 8 }}>
                    <Text style={styles.dayHeading}>{group.formattedDate}</Text>
                    {group.activities.map((act) => {
                      const accent = activityAccent(act.activity_type);
                      const mapLink = resolveActivityMapLink(act);
                      const emptyScope = hasEmptySelectedScope(act);
                      const scopedNames =
                        act.participation_scope === 'selected'
                          ? (act.participant_ids ?? [])
                              .map((pid) => participantById.get(pid))
                              .filter((p): p is EventParticipant => Boolean(p))
                              .map(getParticipantDisplayName)
                          : [];

                      return (
                        <SwipeRightDeleteRow
                          key={act.id}
                          enabled={canEdit}
                          onEdit={() => {
                            setEditingActivity(act);
                            setActivityModalOpen(true);
                          }}
                          onDelete={() =>
                            Alert.alert('Delete Activity', `Delete "${act.name}"?`, [
                              { text: 'Cancel', style: 'cancel' },
                              {
                                text: 'Delete',
                                style: 'destructive',
                                onPress: () => deleteActivityMut.mutate(act.id),
                              },
                            ])
                          }
                        >
                          <View style={styles.card}>
                            <View style={styles.cardTopRow}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, flex: 1 }}>
                                <ActivityIcon type={act.activity_type} color={accent} />
                                <Text style={[styles.actTime, { color: accent }]}>
                                  {formatActivitySchedule(act)}
                                </Text>
                                <Text style={styles.actName} numberOfLines={2}>
                                  {act.name}
                                </Text>
                              </View>
                            </View>

                            {act.location_name ? (
                              <Text style={styles.cardSubStrong}>{act.location_name}</Text>
                            ) : null}
                            {act.address ? (
                              <Text style={styles.cardSub}>{act.address}</Text>
                            ) : null}

                            {mapLink ? (
                              <Pressable
                                onPress={() => void Linking.openURL(mapLink.url)}
                                style={styles.mapRow}
                              >
                                <ExternalLink size={12} color={primitives.cyan400} />
                                <Text style={styles.mapLinkText}>
                                  {mapLink.isVerifiedPin
                                    ? 'Open in Google Maps'
                                    : 'Open in Google Maps (address search)'}
                                </Text>
                              </Pressable>
                            ) : null}

                            {emptyScope ? (
                              <View style={styles.warnBadge}>
                                <AlertTriangle size={12} color={primitives.amber400} />
                                <Text style={styles.warnBadgeText}>
                                  Scoped activity has 0 participants — review needed
                                </Text>
                              </View>
                            ) : scopedNames.length > 0 ? (
                              <Text style={styles.scopeText}>
                                Participants: {scopedNames.join(', ')}
                              </Text>
                            ) : null}

                            {act.notes ? <Text style={styles.notesText}>{act.notes}</Text> : null}
                          </View>
                        </SwipeRightDeleteRow>
                      );
                    })}
                  </View>
                ))
              )}
            </View>
          ) : null}

          {/* ===================== TAB 2: ROSTER & TRAVEL ===================== */}
          {activeTab === 'roster' ? (
            <View style={{ gap: 12 }}>
              {canEdit ? (
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <Pressable
                    onPress={() => {
                      setImportSelectedUserIds(missingBandMembers.map((m) => m.user_id));
                      setImportModalOpen(true);
                    }}
                    style={styles.secondaryPillBtn}
                  >
                    <Users size={13} color={primitives.cyan300} />
                    <Text style={styles.secondaryPillText}>Import Band Members</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setEditingParticipant(null);
                      setParticipantModalOpen(true);
                    }}
                    style={styles.primaryPillBtn}
                  >
                    <Text style={styles.primaryPillText}>+ Add Participant</Text>
                  </Pressable>
                </View>
              ) : null}

              {/* Direction Switcher & Summary Counts */}
              <View style={styles.card}>
                <View style={styles.cardTopRow}>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {(['outbound', 'return'] as const).map((d) => {
                      const active = direction === d;
                      return (
                        <Pressable
                          key={d}
                          onPress={() => setDirection(d)}
                          style={[
                            styles.miniPill,
                            active && { backgroundColor: primitives.cyan900, borderColor: primitives.cyan400 },
                          ]}
                        >
                          <Text style={{ color: active ? primitives.cyan300 : primitives.neutral200, fontSize: 11, fontWeight: '700' }}>
                            {d === 'outbound' ? 'Outbound' : 'Return'}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  {canEdit && vehicles.length > 0 ? (
                    <Pressable
                      onPress={() => {
                        setBulkMode((v) => !v);
                        setBulkSelectedIds([]);
                      }}
                      style={[
                        styles.miniPill,
                        bulkMode && { backgroundColor: primitives.violet900, borderColor: primitives.violet400 },
                      ]}
                    >
                      <Text style={{ color: primitives.violet300, fontSize: 11, fontWeight: '700' }}>
                        {bulkMode ? 'Cancel Bulk' : 'Bulk Assign'}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>

                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {(
                    [
                      { id: 'all', label: `All (${directionCounts.total})` },
                      { id: 'vehicle', label: `Vehicle (${directionCounts.vehicle})` },
                      { id: 'own', label: `Own (${directionCounts.own})` },
                      { id: 'other', label: `Other (${directionCounts.other})` },
                      { id: 'unassigned', label: `Not Assigned (${directionCounts.unassigned})` },
                    ] as const
                  ).map((f) => {
                    const active = rosterFilter === f.id;
                    return (
                      <Pressable
                        key={f.id}
                        onPress={() => setRosterFilter(f.id)}
                        style={[
                          styles.miniPill,
                          active && { backgroundColor: primitives.magenta900, borderColor: primitives.magenta500 },
                        ]}
                      >
                        <Text style={{ color: active ? primitives.magenta300 : primitives.neutral200, fontSize: 11, fontWeight: '700' }}>
                          {f.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>

                {bulkMode && bulkSelectedIds.length > 0 ? (
                  <View style={{ gap: 6, paddingTop: 4 }}>
                    <Text style={{ color: primitives.violet300, fontSize: 11, fontWeight: '700' }}>
                      Assign {bulkSelectedIds.length} selected ({direction}) to:
                    </Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                      {vehicles.map((v) => (
                        <Pressable
                          key={v.id}
                          onPress={() =>
                            bulkAssignMut.mutate({
                              participantIds: bulkSelectedIds,
                              dir: direction,
                              vehicleId: v.id,
                              mode: 'vehicle',
                            })
                          }
                          style={[styles.miniPill, { backgroundColor: primitives.violet900, borderColor: primitives.violet400 }]}
                        >
                          <Text style={{ color: primitives.white, fontSize: 11, fontWeight: '700' }}>
                            {VEHICLE_TYPE_LABELS[v.vehicle_type]} · {v.registration}
                          </Text>
                        </Pressable>
                      ))}
                    </ScrollView>
                  </View>
                ) : null}
              </View>

              {filteredParticipants.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Text style={styles.emptyText}>No participants match this filter.</Text>
                </View>
              ) : (
                filteredParticipants.map((p) => {
                  const name = getParticipantDisplayName(p);
                  const role = getParticipantDisplayRole(p);
                  const linkedDriver = driverByParticipantId.get(p.id);
                  const bulkChecked = bulkSelectedIds.includes(p.id);
                  const outText = formatVehicleTag(p.outbound_mode, p.outbound_vehicle_id);
                  const retText = formatVehicleTag(p.return_mode, p.return_vehicle_id);

                  return (
                    <SwipeRightDeleteRow
                      key={p.id}
                      enabled={canEdit && !bulkMode}
                      onEdit={() => {
                        setEditingParticipant(p);
                        setParticipantModalOpen(true);
                      }}
                      onDelete={() => confirmRemoveParticipant(p)}
                    >
                      <Pressable
                        disabled={!bulkMode}
                        onPress={() =>
                          setBulkSelectedIds((prev) =>
                            prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id]
                          )
                        }
                        style={[
                          styles.card,
                          bulkMode && bulkChecked && { borderColor: primitives.violet400 },
                        ]}
                      >
                        <View style={styles.cardTopRow}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.actName}>
                              {name}
                              {linkedDriver ? ' (Driver)' : ''}
                              {!p.user_id ? ' • Guest' : ''}
                            </Text>
                            {role ? <Text style={styles.cardSub}>{role}</Text> : null}
                          </View>
                          {bulkMode ? (
                            <View
                              style={[
                                styles.checkBox,
                                bulkChecked && { backgroundColor: primitives.violet500, borderColor: primitives.violet500 },
                              ]}
                            >
                              {bulkChecked ? <Check size={13} color={primitives.white} strokeWidth={3} /> : null}
                            </View>
                          ) : null}
                        </View>

                        <View style={{ gap: 2 }}>
                          <Text style={{ color: primitives.cyan300, fontSize: 12, fontWeight: '600' }}>
                            Outbound: {outText}
                          </Text>
                          <Text
                            style={{
                              color:
                                (p.return_mode ?? 'unassigned') === 'unassigned'
                                  ? primitives.amber400
                                  : primitives.emerald400,
                              fontSize: 12,
                              fontWeight: '600',
                            }}
                          >
                            Return: {retText}
                          </Text>
                        </View>

                        {p.outbound_notes || p.return_notes ? (
                          <Text style={styles.notesText}>
                            {[
                              p.outbound_notes ? `Out: ${p.outbound_notes}` : null,
                              p.return_notes ? `Ret: ${p.return_notes}` : null,
                            ]
                              .filter(Boolean)
                              .join(' • ')}
                          </Text>
                        ) : null}
                      </Pressable>
                    </SwipeRightDeleteRow>
                  );
                })
              )}
            </View>
          ) : null}

          {/* ===================== TAB 3: TRANSPORT ===================== */}
          {activeTab === 'transport' ? (
            <View style={{ gap: 14 }}>
              {/* Drivers */}
              <View style={{ gap: 8 }}>
                <View style={styles.cardTopRow}>
                  <Text style={styles.sectionLabel}>DRIVERS ({drivers.length})</Text>
                  {canEdit ? (
                    <Pressable
                      onPress={() => {
                        setEditingDriver(null);
                        setDriverModalOpen(true);
                      }}
                      style={styles.secondaryPillBtn}
                    >
                      <Text style={styles.secondaryPillText}>+ Add Driver</Text>
                    </Pressable>
                  ) : null}
                </View>

                {drivers.length === 0 ? (
                  <View style={styles.emptyBox}>
                    <Text style={styles.emptyText}>No drivers added.</Text>
                  </View>
                ) : (
                  drivers.map((d) => {
                    const telHref = normalizeTelHref(d.phone);
                    return (
                      <SwipeRightDeleteRow
                        key={d.id}
                        enabled={canEdit}
                        onEdit={() => {
                          setEditingDriver(d);
                          setDriverModalOpen(true);
                        }}
                        onDelete={() =>
                          Alert.alert(
                            'Delete Driver',
                            `Delete "${d.full_name}"? Vehicles will be kept and driver links removed.`,
                            [
                              { text: 'Cancel', style: 'cancel' },
                              {
                                text: 'Delete',
                                style: 'destructive',
                                onPress: () => deleteDriverMut.mutate(d.id),
                              },
                            ]
                          )
                        }
                      >
                        <View style={styles.driverCard}>
                          <View style={{ flex: 1, gap: 2 }}>
                            <Text style={styles.actName}>{d.full_name}</Text>
                            <Text style={styles.cardSub}>{d.phone}</Text>
                          </View>
                          {telHref ? (
                            <Pressable
                              onPress={() => void Linking.openURL(telHref)}
                              style={styles.callBtn}
                            >
                              <Phone size={12} color={primitives.emerald400} />
                              <Text style={{ color: primitives.emerald400, fontSize: 12, fontWeight: '700' }}>
                                Call
                              </Text>
                            </Pressable>
                          ) : null}
                        </View>
                      </SwipeRightDeleteRow>
                    );
                  })
                )}
              </View>

              {/* Vehicles & Derived Manifests */}
              <View style={{ gap: 8 }}>
                <View style={styles.cardTopRow}>
                  <Text style={styles.sectionLabel}>VEHICLES & MANIFESTS ({vehicles.length})</Text>
                  {canEdit ? (
                    <Pressable
                      onPress={() => {
                        setEditingVehicle(null);
                        setVehicleModalOpen(true);
                      }}
                      style={styles.primaryPillBtn}
                    >
                      <Text style={styles.primaryPillText}>+ Add Vehicle</Text>
                    </Pressable>
                  ) : null}
                </View>

                {manifests.length === 0 ? (
                  <View style={styles.emptyBox}>
                    <Text style={styles.emptyText}>No vehicles added.</Text>
                  </View>
                ) : (
                  manifests.map((m) => {
                    const affected = participants.reduce(
                      (acc, part) =>
                        acc +
                        (part.outbound_vehicle_id === m.vehicle.id ? 1 : 0) +
                        (part.return_vehicle_id === m.vehicle.id ? 1 : 0),
                      0
                    );
                    return (
                      <SwipeRightDeleteRow
                        key={m.vehicle.id}
                        enabled={canEdit}
                        onEdit={() => {
                          setEditingVehicle(m.vehicle);
                          setVehicleModalOpen(true);
                        }}
                        onDelete={() =>
                          Alert.alert(
                            'Delete Vehicle',
                            affected > 0
                              ? `Delete ${m.vehicle.registration}? ${affected} directional assignment(s) will be reset to Not Assigned. Drivers and participants will be kept.`
                              : `Delete ${m.vehicle.registration}? All drivers will be retained.`,
                            [
                              { text: 'Cancel', style: 'cancel' },
                              {
                                text: 'Delete',
                                style: 'destructive',
                                onPress: () => deleteVehicleMut.mutate(m.vehicle.id),
                              },
                            ]
                          )
                        }
                      >
                        <View style={styles.card}>
                          <View style={styles.cardTopRow}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, flex: 1 }}>
                              <Car size={15} color={primitives.cyan400} />
                              <Text style={styles.actName}>
                                {VEHICLE_TYPE_LABELS[m.vehicle.vehicle_type]} • {m.vehicle.registration}
                              </Text>
                            </View>
                          </View>

                          {m.vehicle.make_model ? (
                            <Text style={styles.cardSub}>{m.vehicle.make_model}</Text>
                          ) : null}
                          {m.drivers.length > 0 ? (
                            <Text style={{ color: primitives.cyan300, fontSize: 12, fontWeight: '600' }}>
                              Assigned drivers: {m.drivers.map((d) => d.full_name).join(', ')}
                            </Text>
                          ) : null}

                          <View style={styles.manifestBox}>
                            <Text style={{ color: primitives.cyan300, fontSize: 11, fontWeight: '700' }}>
                              Outbound passengers ({m.outboundPassengers.length})
                            </Text>
                            <Text style={styles.manifestNames}>
                              {m.outboundPassengers.length > 0
                                ? m.outboundPassengers.map(getParticipantDisplayName).join(', ')
                                : 'None assigned'}
                            </Text>
                            <Text style={{ color: primitives.emerald400, fontSize: 11, fontWeight: '700', marginTop: 4 }}>
                              Return passengers ({m.returnPassengers.length})
                            </Text>
                            <Text style={styles.manifestNames}>
                              {m.returnPassengers.length > 0
                                ? m.returnPassengers.map(getParticipantDisplayName).join(', ')
                                : 'None assigned'}
                            </Text>
                          </View>

                          {canEdit ? (
                            <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
                              <Pressable
                                onPress={() => setManagePassengersVehicle(m.vehicle)}
                                style={styles.violetPillBtn}
                              >
                                <Text style={{ color: primitives.violet300, fontSize: 11, fontWeight: '700' }}>
                                  Manage Passengers
                                </Text>
                              </Pressable>
                            </View>
                          ) : null}
                        </View>
                      </SwipeRightDeleteRow>
                    );
                  })
                )}
              </View>
            </View>
          ) : null}
        </ScrollView>
      )}

      {/* Modals */}
      {event ? (
        <EditEventLogisticsModal
          visible={editEventOpen}
          event={event}
          saving={editEventMut.isPending}
          onClose={() => setEditEventOpen(false)}
          onSave={(p) => editEventMut.mutate(p)}
        />
      ) : null}

      <ActivityModal
        visible={activityModalOpen}
        defaultDate={defaultActivityDate}
        initialActivityType={activities.length === 0 ? 'departure' : 'soundcheck'}
        editingActivity={editingActivity}
        participants={participants}
        saving={saveActivityMut.isPending}
        onClose={() => {
          setActivityModalOpen(false);
          setEditingActivity(null);
        }}
        onSave={(p, opts) =>
          saveActivityMut.mutate({
            payload: {
              bandId: bandId!,
              eventId: eventId!,
              ...p,
            },
            addAnother: opts?.addAnother,
          })
        }
        onDelete={(id) => deleteActivityMut.mutate(id)}
      />

      <DriverModal
        visible={driverModalOpen}
        editingDriver={editingDriver}
        participants={participants}
        saving={saveDriverMut.isPending}
        onClose={() => {
          setDriverModalOpen(false);
          setEditingDriver(null);
        }}
        onSave={(p) => saveDriverMut.mutate(p)}
        onDelete={(id) => deleteDriverMut.mutate(id)}
      />

      <VehicleModal
        visible={vehicleModalOpen}
        editingVehicle={editingVehicle}
        drivers={drivers}
        affectedCount={editingVehicleAffectedCount}
        saving={saveVehicleMut.isPending}
        onClose={() => {
          setVehicleModalOpen(false);
          setEditingVehicle(null);
        }}
        onSave={(p) => saveVehicleMut.mutate(p)}
        onDelete={(id) => deleteVehicleMut.mutate(id)}
      />

      <ParticipantTravelModal
        visible={participantModalOpen}
        editingParticipant={editingParticipant}
        vehicles={vehicles}
        saving={saveParticipantMut.isPending}
        onClose={() => {
          setParticipantModalOpen(false);
          setEditingParticipant(null);
        }}
        onSave={(p) => saveParticipantMut.mutate(p)}
        onRemove={confirmRemoveParticipant}
      />

      <ManagePassengersModal
        visible={managePassengersVehicle !== null}
        vehicle={managePassengersVehicle}
        participants={participants}
        driverParticipantIds={managePassengersDriverPids}
        saving={managePassengersMut.isPending}
        onClose={() => setManagePassengersVehicle(null)}
        onApply={(dir, selectedIds) => {
          if (!managePassengersVehicle) return;
          managePassengersMut.mutate({
            vehicle: managePassengersVehicle,
            dir,
            selectedIds,
          });
        }}
      />

      {/* Import Band Members Modal */}
      <Modal
        visible={importModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setImportModalOpen(false)}
      >
        <ModalBackdrop onPress={() => setImportModalOpen(false)}>
          <View style={styles.importSheet}>
            <View style={styles.cardTopRow}>
              <Text style={{ color: primitives.neutral50, fontSize: 17, fontWeight: '800' }}>
                Import Band Members
              </Text>
              <Pressable onPress={() => setImportModalOpen(false)} hitSlop={10}>
                <X size={20} color={primitives.neutral200} />
              </Pressable>
            </View>
            {missingBandMembers.length === 0 ? (
              <Text style={styles.cardSub}>
                All active band members are already in this event roster.
              </Text>
            ) : (
              <ScrollView style={{ maxHeight: 320 }} contentContainerStyle={{ gap: 6 }}>
                {missingBandMembers.map((m) => {
                  const checked = importSelectedUserIds.includes(m.user_id);
                  return (
                    <Pressable
                      key={m.member_id}
                      onPress={() =>
                        setImportSelectedUserIds((prev) =>
                          prev.includes(m.user_id)
                            ? prev.filter((u) => u !== m.user_id)
                            : [...prev, m.user_id]
                        )
                      }
                      style={[
                        styles.driverCard,
                        checked && { borderColor: primitives.cyan400 },
                      ]}
                    >
                      <View>
                        <Text style={styles.actName}>{`${m.first_name} ${m.last_name}`.trim()}</Text>
                        <Text style={styles.cardSub}>
                          {m.member_tier === 'reserve' ? 'Reserve' : 'Permanent'}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.checkBox,
                          checked && { backgroundColor: primitives.emerald500, borderColor: primitives.emerald500 },
                        ]}
                      >
                        {checked ? <Check size={13} color={primitives.neutral950} strokeWidth={3} /> : null}
                      </View>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable
                onPress={() => setImportModalOpen(false)}
                style={[styles.secondaryPillBtn, { flex: 1, justifyContent: 'center', paddingVertical: 11 }]}
              >
                <Text style={styles.secondaryPillText}>Close</Text>
              </Pressable>
              {missingBandMembers.length > 0 ? (
                <Pressable
                  onPress={() => importMembersMut.mutate(importSelectedUserIds)}
                  disabled={importSelectedUserIds.length === 0 || importMembersMut.isPending}
                  style={[
                    styles.primaryPillBtn,
                    {
                      flex: 1.4,
                      alignItems: 'center',
                      paddingVertical: 11,
                      backgroundColor: primitives.emerald500,
                      opacity: importSelectedUserIds.length === 0 ? 0.5 : 1,
                    },
                  ]}
                >
                  <Text style={{ color: primitives.neutral950, fontSize: 13, fontWeight: '800' }}>
                    {importMembersMut.isPending ? 'Importing...' : `Import (${importSelectedUserIds.length})`}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        </ModalBackdrop>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: 18,
    paddingBottom: 10,
  },
  topPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radii.full,
    backgroundColor: primitives.neutral900,
    borderWidth: 1,
    borderColor: primitives.neutral700,
  },
  content: {
    paddingHorizontal: spacing.lg,
    paddingBottom: 48,
    gap: 14,
  },
  headerBlock: { gap: 4 },
  title: { color: primitives.neutral50, fontSize: 24, fontWeight: '800', flex: 1 },
  metaLine: { color: primitives.cyan400, fontSize: 12, fontWeight: '600' },
  editInlineBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.full,
    backgroundColor: primitives.cyan900,
    borderWidth: 1,
    borderColor: primitives.cyan500,
  },
  noticeBanner: {
    backgroundColor: primitives.amber900,
    borderWidth: 1,
    borderColor: primitives.amber500,
    borderRadius: radii.lg,
    padding: 12,
    gap: 4,
  },
  noticeTitle: { color: primitives.amber400, fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  noticeBody: { color: primitives.neutral50, fontSize: 13, lineHeight: 19 },
  segmentBar: {
    flexDirection: 'row',
    padding: 4,
    gap: 4,
    borderRadius: radii.lg,
    backgroundColor: primitives.neutral900,
    borderWidth: 1,
    borderColor: primitives.neutral800,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: radii.md,
    alignItems: 'center',
  },
  segmentBtnActive: { backgroundColor: primitives.magenta500 },
  dayHeading: { color: primitives.yellow500, fontSize: 13, fontWeight: '800', marginTop: 4 },
  sectionLabel: { color: primitives.neutral400, fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  card: {
    backgroundColor: primitives.neutral900,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: primitives.neutral800,
    padding: 13,
    gap: 6,
  },
  driverCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: primitives.neutral900,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: primitives.neutral800,
    padding: 12,
    gap: 8,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  actTime: { fontSize: 13, fontWeight: '800' },
  actName: { color: primitives.neutral50, fontSize: 14, fontWeight: '700', flexShrink: 1 },
  cardSubStrong: { color: primitives.neutral100, fontSize: 12, fontWeight: '600' },
  cardSub: { color: primitives.neutral400, fontSize: 12 },
  swipeHint: { color: primitives.neutral400, fontSize: 11, fontWeight: '600', flex: 1 },
  mapRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  mapLinkText: { color: primitives.cyan400, fontSize: 12, fontWeight: '700' },
  scopeText: { color: primitives.violet300, fontSize: 11, fontWeight: '600' },
  notesText: { color: primitives.neutral200, fontSize: 12, fontStyle: 'italic' },
  warnBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: primitives.amber900,
    borderRadius: radii.sm,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  warnBadgeText: { color: primitives.amber400, fontSize: 11, fontWeight: '700' },
  primaryPillBtn: {
    backgroundColor: primitives.magenta500,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: radii.full,
  },
  primaryPillText: { color: primitives.white, fontSize: 12, fontWeight: '700' },
  secondaryPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: primitives.cyan900,
    borderWidth: 1,
    borderColor: primitives.cyan500,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radii.full,
  },
  secondaryPillText: { color: primitives.cyan300, fontSize: 12, fontWeight: '700' },
  violetPillBtn: {
    backgroundColor: primitives.violet900,
    borderWidth: 1,
    borderColor: primitives.violet500,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.full,
  },
  miniPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.full,
    backgroundColor: primitives.neutral850,
    borderWidth: 1,
    borderColor: primitives.neutral700,
  },
  callBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: primitives.emerald900,
    borderWidth: 1,
    borderColor: primitives.emerald500,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.full,
  },
  manifestBox: {
    backgroundColor: primitives.neutral850,
    borderRadius: radii.md,
    padding: 10,
    gap: 2,
  },
  manifestNames: { color: primitives.neutral100, fontSize: 12 },
  checkBox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: primitives.neutral600,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBox: {
    backgroundColor: primitives.neutral900,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: primitives.neutral800,
    padding: spacing.xl,
    alignItems: 'center',
  },
  emptyText: { color: primitives.neutral400, fontSize: 13, textAlign: 'center' },
  importSheet: {
    width: '92%',
    maxWidth: 420,
    backgroundColor: '#2E2945',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(70,187,202,0.45)',
    padding: 18,
    gap: 12,
  },
});
