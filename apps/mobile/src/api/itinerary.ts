// Typed Supabase API Layer for Event Itinerary, Transport & Logistics Roster
import { supabase } from '@/lib/supabase';
import type {
  BandEvent,
  EventDriver,
  EventItineraryActivity,
  EventParticipant,
  EventVehicle,
  EventVehicleType,
  ItineraryActivityType,
  ItineraryParticipationScope,
  ItineraryTimeType,
  TravelArrangementMode,
  TravelDirection,
} from '@/types/database';

export interface EventLogisticsWorkspaceData {
  event: BandEvent;
  participants: EventParticipant[];
  activities: EventItineraryActivity[];
  drivers: EventDriver[];
  vehicles: EventVehicle[];
}

export async function fetchEventLogisticsWorkspace(
  eventId: string
): Promise<EventLogisticsWorkspaceData> {
  const [evRes, partRes, actRes, actPartRes, drvRes, vehRes, vehDrvRes] = await Promise.all([
    supabase.from('events').select('*').eq('id', eventId).single(),
    supabase
      .from('event_participants')
      .select(
        '*, profile:profiles!event_participants_user_id_fkey(first_name, last_name, nickname, instruments)'
      )
      .eq('event_id', eventId)
      .order('created_at', { ascending: true }),
    supabase
      .from('event_itinerary_activities')
      .select('*')
      .eq('event_id', eventId)
      .order('activity_date', { ascending: true })
      .order('created_at', { ascending: true }),
    supabase
      .from('event_activity_participants')
      .select('activity_id, participant_id')
      .eq('event_id', eventId),
    supabase
      .from('event_drivers')
      .select('*')
      .eq('event_id', eventId)
      .order('created_at', { ascending: true }),
    supabase
      .from('event_vehicles')
      .select('*')
      .eq('event_id', eventId)
      .order('created_at', { ascending: true }),
    supabase
      .from('event_vehicle_drivers')
      .select('vehicle_id, driver_id')
      .eq('event_id', eventId),
  ]);

  if (evRes.error) throw evRes.error;
  if (partRes.error) throw partRes.error;
  if (actRes.error) throw actRes.error;
  if (actPartRes.error) throw actPartRes.error;
  if (drvRes.error) throw drvRes.error;
  if (vehRes.error) throw vehRes.error;
  if (vehDrvRes.error) throw vehDrvRes.error;

  const actPartMap = new Map<string, string[]>();
  for (const row of actPartRes.data ?? []) {
    const list = actPartMap.get(row.activity_id) ?? [];
    list.push(row.participant_id);
    actPartMap.set(row.activity_id, list);
  }

  const vehDrvMap = new Map<string, string[]>();
  for (const row of vehDrvRes.data ?? []) {
    const list = vehDrvMap.get(row.vehicle_id) ?? [];
    list.push(row.driver_id);
    vehDrvMap.set(row.vehicle_id, list);
  }

  const activities = ((actRes.data ?? []) as EventItineraryActivity[]).map((act) => ({
    ...act,
    participant_ids: actPartMap.get(act.id) ?? [],
  }));

  const vehicles = ((vehRes.data ?? []) as EventVehicle[]).map((veh) => ({
    ...veh,
    driver_ids: vehDrvMap.get(veh.id) ?? [],
  }));

  return {
    event: evRes.data as BandEvent,
    participants: (partRes.data ?? []) as unknown as EventParticipant[],
    activities,
    drivers: (drvRes.data ?? []) as EventDriver[],
    vehicles,
  };
}

// =========================================================================
// Event Logistics Header / Edit Event
// =========================================================================

export async function updateEventLogisticsDetails(
  eventId: string,
  params: {
    title?: string;
    startAt?: string;
    endAt?: string;
    timeZone?: string;
    departureCity?: string | null;
    destinationCity?: string | null;
    logisticsNotes?: string | null;
    locationName?: string | null;
    locationAddress?: string | null;
  }
): Promise<BandEvent> {
  const payload: Record<string, unknown> = {};
  if (params.title !== undefined) payload.title = params.title.trim();
  if (params.startAt !== undefined) payload.start_at = params.startAt;
  if (params.endAt !== undefined) payload.end_at = params.endAt;
  if (params.timeZone !== undefined) payload.time_zone = params.timeZone.trim() || 'Europe/Belgrade';
  if (params.departureCity !== undefined) payload.departure_city = params.departureCity?.trim() || null;
  if (params.destinationCity !== undefined) payload.destination_city = params.destinationCity?.trim() || null;
  if (params.logisticsNotes !== undefined) payload.logistics_notes = params.logisticsNotes?.trim() || null;
  if (params.locationName !== undefined) payload.location_name = params.locationName?.trim() || null;
  if (params.locationAddress !== undefined) payload.location_address = params.locationAddress?.trim() || null;

  const { data, error } = await supabase
    .from('events')
    .update(payload)
    .eq('id', eventId)
    .select('*')
    .single();
  if (error) throw error;
  return data as BandEvent;
}

// =========================================================================
// Itinerary Activities
// =========================================================================

export interface UpsertActivityPayload {
  bandId: string;
  eventId: string;
  activityType: ItineraryActivityType;
  name: string;
  locationName?: string | null;
  address?: string | null;
  googleMapsUrl?: string | null;
  activityDate: string; // YYYY-MM-DD
  timeType: ItineraryTimeType;
  fixedTime?: string | null;
  windowFrom?: string | null;
  windowTo?: string | null;
  endDate?: string | null;
  notes?: string | null;
  participationScope: ItineraryParticipationScope;
  participantIds: string[];
}

function buildActivityDbRow(p: UpsertActivityPayload) {
  const isFixed = p.timeType === 'fixed';
  return {
    band_id: p.bandId,
    event_id: p.eventId,
    activity_type: p.activityType,
    name: p.name.trim(),
    location_name: p.locationName?.trim() || null,
    address: p.address?.trim() || null,
    google_maps_url: p.googleMapsUrl?.trim() || null,
    activity_date: p.activityDate,
    time_type: p.timeType,
    fixed_time: isFixed ? (p.fixedTime?.trim() || null) : null,
    window_from: isFixed ? null : (p.windowFrom?.trim() || null),
    window_to: isFixed ? null : (p.windowTo?.trim() || null),
    end_date: isFixed ? null : (p.endDate?.trim() || p.activityDate),
    notes: p.notes?.trim() || null,
    participation_scope: p.participationScope,
  };
}

async function syncActivityParticipants(
  bandId: string,
  eventId: string,
  activityId: string,
  scope: ItineraryParticipationScope,
  participantIds: string[]
): Promise<void> {
  const { error: delErr } = await supabase
    .from('event_activity_participants')
    .delete()
    .eq('activity_id', activityId);
  if (delErr) throw delErr;

  if (scope === 'selected' && participantIds.length > 0) {
    const uniqueIds = Array.from(new Set(participantIds));
    const rows = uniqueIds.map((participant_id) => ({
      band_id: bandId,
      event_id: eventId,
      activity_id: activityId,
      participant_id,
    }));
    const { error: insErr } = await supabase.from('event_activity_participants').insert(rows);
    if (insErr) throw insErr;
  }
}

export async function createItineraryActivity(
  params: UpsertActivityPayload
): Promise<EventItineraryActivity> {
  const { data, error } = await supabase
    .from('event_itinerary_activities')
    .insert(buildActivityDbRow(params))
    .select('*')
    .single();
  if (error) throw error;

  const created = data as EventItineraryActivity;
  await syncActivityParticipants(
    params.bandId,
    params.eventId,
    created.id,
    params.participationScope,
    params.participantIds
  );
  return {
    ...created,
    participant_ids: params.participationScope === 'selected' ? params.participantIds : [],
  };
}

export async function updateItineraryActivity(
  activityId: string,
  params: UpsertActivityPayload
): Promise<EventItineraryActivity> {
  const { data, error } = await supabase
    .from('event_itinerary_activities')
    .update(buildActivityDbRow(params))
    .eq('id', activityId)
    .select('*')
    .single();
  if (error) throw error;

  await syncActivityParticipants(
    params.bandId,
    params.eventId,
    activityId,
    params.participationScope,
    params.participantIds
  );
  return {
    ...(data as EventItineraryActivity),
    participant_ids: params.participationScope === 'selected' ? params.participantIds : [],
  };
}

export async function deleteItineraryActivity(activityId: string): Promise<void> {
  const { error } = await supabase
    .from('event_itinerary_activities')
    .delete()
    .eq('id', activityId);
  if (error) throw error;
}

// =========================================================================
// Drivers
// =========================================================================

export async function createEventDriver(params: {
  bandId: string;
  eventId: string;
  fullName: string;
  phone: string;
  participantId?: string | null;
}): Promise<EventDriver> {
  const { data, error } = await supabase
    .from('event_drivers')
    .insert({
      band_id: params.bandId,
      event_id: params.eventId,
      full_name: params.fullName.trim(),
      phone: params.phone.trim(),
      participant_id: params.participantId || null,
    })
    .select('*')
    .single();
  if (error) throw error;
  return data as EventDriver;
}

export async function updateEventDriver(
  driverId: string,
  params: {
    fullName: string;
    phone: string;
    participantId?: string | null;
  }
): Promise<EventDriver> {
  const { data, error } = await supabase
    .from('event_drivers')
    .update({
      full_name: params.fullName.trim(),
      phone: params.phone.trim(),
      participant_id: params.participantId || null,
    })
    .eq('id', driverId)
    .select('*')
    .single();
  if (error) throw error;
  return data as EventDriver;
}

export async function deleteEventDriver(driverId: string): Promise<void> {
  const { error } = await supabase.from('event_drivers').delete().eq('id', driverId);
  if (error) throw error;
}

// =========================================================================
// Vehicles & Vehicle-Driver Links
// =========================================================================

async function syncVehicleDrivers(
  bandId: string,
  eventId: string,
  vehicleId: string,
  driverIds: string[]
): Promise<void> {
  const { error: delErr } = await supabase
    .from('event_vehicle_drivers')
    .delete()
    .eq('vehicle_id', vehicleId);
  if (delErr) throw delErr;

  if (driverIds.length > 0) {
    const uniqueIds = Array.from(new Set(driverIds));
    const rows = uniqueIds.map((driver_id) => ({
      band_id: bandId,
      event_id: eventId,
      vehicle_id: vehicleId,
      driver_id,
    }));
    const { error: insErr } = await supabase.from('event_vehicle_drivers').insert(rows);
    if (insErr) throw insErr;
  }
}

export async function createEventVehicle(params: {
  bandId: string;
  eventId: string;
  vehicleType: EventVehicleType;
  registration: string;
  makeModel?: string | null;
  driverIds: string[];
}): Promise<EventVehicle> {
  const { data, error } = await supabase
    .from('event_vehicles')
    .insert({
      band_id: params.bandId,
      event_id: params.eventId,
      vehicle_type: params.vehicleType,
      registration: params.registration.trim(),
      make_model: params.makeModel?.trim() || null,
    })
    .select('*')
    .single();
  if (error) throw error;

  const created = data as EventVehicle;
  await syncVehicleDrivers(params.bandId, params.eventId, created.id, params.driverIds);
  return { ...created, driver_ids: params.driverIds };
}

export async function updateEventVehicle(
  vehicleId: string,
  params: {
    bandId: string;
    eventId: string;
    vehicleType: EventVehicleType;
    registration: string;
    makeModel?: string | null;
    driverIds: string[];
  }
): Promise<EventVehicle> {
  const { data, error } = await supabase
    .from('event_vehicles')
    .update({
      vehicle_type: params.vehicleType,
      registration: params.registration.trim(),
      make_model: params.makeModel?.trim() || null,
    })
    .eq('id', vehicleId)
    .select('*')
    .single();
  if (error) throw error;

  await syncVehicleDrivers(params.bandId, params.eventId, vehicleId, params.driverIds);
  return { ...(data as EventVehicle), driver_ids: params.driverIds };
}

export async function deleteEventVehicle(vehicleId: string): Promise<void> {
  const { error } = await supabase.from('event_vehicles').delete().eq('id', vehicleId);
  if (error) throw error;
}

// =========================================================================
// Event Roster & Directional Travel Assignments
// =========================================================================

export async function importBandMembersToEvent(
  eventId: string,
  userIds: string[]
): Promise<number> {
  const { data, error } = await supabase.rpc('import_band_members_to_event', {
    p_event_id: eventId,
    p_user_ids: userIds,
  });
  if (error) throw error;
  return (data ?? 0) as number;
}

export async function addGuestParticipantToEvent(params: {
  bandId: string;
  eventId: string;
  fullName: string;
  role?: string | null;
  phone?: string | null;
  outboundMode?: TravelArrangementMode;
  outboundVehicleId?: string | null;
  outboundNotes?: string | null;
  returnMode?: TravelArrangementMode;
  returnVehicleId?: string | null;
  returnNotes?: string | null;
}): Promise<EventParticipant> {
  const outMode = params.outboundMode ?? 'unassigned';
  const retMode = params.returnMode ?? 'unassigned';

  const { data, error } = await supabase
    .from('event_participants')
    .insert({
      band_id: params.bandId,
      event_id: params.eventId,
      user_id: null,
      guest_full_name: params.fullName.trim(),
      event_role: params.role?.trim() || null,
      event_phone: params.phone?.trim() || null,
      outbound_mode: outMode,
      outbound_vehicle_id: outMode === 'vehicle' ? (params.outboundVehicleId ?? null) : null,
      outbound_notes: params.outboundNotes?.trim() || null,
      return_mode: retMode,
      return_vehicle_id: retMode === 'vehicle' ? (params.returnVehicleId ?? null) : null,
      return_notes: params.returnNotes?.trim() || null,
    })
    .select('*')
    .single();
  if (error) throw error;
  return data as EventParticipant;
}

export async function updateEventParticipantLogistics(
  participantId: string,
  params: {
    guestFullName?: string | null;
    eventRole?: string | null;
    eventPhone?: string | null;
    outboundMode: TravelArrangementMode;
    outboundVehicleId?: string | null;
    outboundNotes?: string | null;
    returnMode: TravelArrangementMode;
    returnVehicleId?: string | null;
    returnNotes?: string | null;
  }
): Promise<EventParticipant> {
  const payload: Record<string, unknown> = {
    event_role: params.eventRole?.trim() || null,
    event_phone: params.eventPhone?.trim() || null,
    outbound_mode: params.outboundMode,
    outbound_vehicle_id:
      params.outboundMode === 'vehicle' ? (params.outboundVehicleId ?? null) : null,
    outbound_notes: params.outboundNotes?.trim() || null,
    return_mode: params.returnMode,
    return_vehicle_id:
      params.returnMode === 'vehicle' ? (params.returnVehicleId ?? null) : null,
    return_notes: params.returnNotes?.trim() || null,
  };
  if (params.guestFullName !== undefined) {
    payload.guest_full_name = params.guestFullName?.trim() || null;
  }

  const { data, error } = await supabase
    .from('event_participants')
    .update(payload)
    .eq('id', participantId)
    .select('*')
    .single();
  if (error) throw error;
  return data as EventParticipant;
}

export async function bulkAssignParticipantsToVehicle(params: {
  participantIds: string[];
  direction: TravelDirection;
  vehicleId: string | null;
  mode?: TravelArrangementMode;
}): Promise<void> {
  if (params.participantIds.length === 0) return;
  const effectiveMode: TravelArrangementMode =
    params.mode ?? (params.vehicleId ? 'vehicle' : 'unassigned');
  const effectiveVehicleId = effectiveMode === 'vehicle' ? params.vehicleId : null;

  const updateFields =
    params.direction === 'outbound'
      ? { outbound_mode: effectiveMode, outbound_vehicle_id: effectiveVehicleId }
      : { return_mode: effectiveMode, return_vehicle_id: effectiveVehicleId };

  const { error } = await supabase
    .from('event_participants')
    .update(updateFields)
    .in('id', params.participantIds);
  if (error) throw error;
}

export async function removeEventParticipant(participantId: string): Promise<void> {
  const { error } = await supabase.from('event_participants').delete().eq('id', participantId);
  if (error) throw error;
}
