// Pure domain logic, validation, formatting, manifests & print HTML for Event Itinerary & Transport
import type {
  BandEvent,
  EventDriver,
  EventItineraryActivity,
  EventParticipant,
  EventType,
  EventVehicle,
  EventVehicleType,
  ItineraryActivityType,
  ItineraryTimeType,
  TravelArrangementMode,
  TravelDirection,
} from '@/types/database';

export const DEFAULT_EVENT_TIME_ZONE = 'Europe/Belgrade';

/** Itinerary & Transport module is enabled for Concerts/Gigs and Travel events */
export function supportsEventItinerary(eventType: EventType): boolean {
  return eventType === 'concert_gig' || eventType === 'travel';
}

export const ACTIVITY_TYPE_META: ReadonlyArray<{
  id: ItineraryActivityType;
  label: string;
  suggestedTitle: string;
  addressOptional: boolean;
}> = [
  { id: 'assembly', label: 'Meeting Point / Assembly', suggestedTitle: 'Band Assembly', addressOptional: false },
  { id: 'departure', label: 'Departure', suggestedTitle: 'Departure', addressOptional: false },
  { id: 'travel', label: 'Travel', suggestedTitle: 'Travel', addressOptional: true },
  { id: 'accommodation', label: 'Accommodation / Hotel', suggestedTitle: 'Hotel Check-in', addressOptional: false },
  { id: 'soundcheck', label: 'Soundcheck', suggestedTitle: 'Soundcheck', addressOptional: false },
  { id: 'meal', label: 'Meal', suggestedTitle: 'Dinner', addressOptional: false },
  { id: 'concert', label: 'Concert', suggestedTitle: 'Concert', addressOptional: false },
  { id: 'return_departure', label: 'Return Departure', suggestedTitle: 'Return Departure', addressOptional: false },
  { id: 'arrival', label: 'Arrival', suggestedTitle: 'Arrival', addressOptional: false },
  { id: 'other', label: 'Other', suggestedTitle: 'Activity', addressOptional: true },
];

export const VEHICLE_TYPE_LABELS: Record<EventVehicleType, string> = {
  car: 'Car',
  van: 'Van',
  minibus: 'Minibus',
  bus: 'Bus',
  truck: 'Truck',
  other: 'Other',
};

export const TRAVEL_MODE_LABELS: Record<TravelArrangementMode, string> = {
  vehicle: 'Assigned Vehicle',
  own: 'Own Transport',
  other: 'Other Transport',
  unassigned: 'Not Assigned',
};

export const COMMON_EVENT_TIME_ZONES: ReadonlyArray<string> = [
  'Europe/Belgrade',
  'Europe/Zagreb',
  'Europe/Ljubljana',
  'Europe/Sarajevo',
  'Europe/Skopje',
  'Europe/Vienna',
  'Europe/Berlin',
  'Europe/London',
  'Europe/Paris',
  'Europe/Rome',
  'Europe/Amsterdam',
  'Europe/Athens',
  'America/New_York',
  'America/Los_Angeles',
  'UTC',
];

const TIME_24H_REGEX = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const DATE_ISO_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/** Format YYYY-MM-DD as DD/MM/YYYY */
export function formatDateDDMMYYYY(isoDate: string): string {
  if (!DATE_ISO_REGEX.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

/** Extract YYYY-MM-DD from an ISO timestamp in the given IANA time zone */
export function extractDateInTimeZone(isoTimestamp: string, timeZone: string): string {
  const dt = new Date(isoTimestamp);
  if (Number.isNaN(dt.getTime())) return isoTimestamp.slice(0, 10);
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || DEFAULT_EVENT_TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(dt);
    const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
    const m = parts.find((p) => p.type === 'month')?.value ?? '01';
    const d = parts.find((p) => p.type === 'day')?.value ?? '01';
    return `${y}-${m}-${d}`;
  } catch {
    return isoTimestamp.slice(0, 10);
  }
}

/** Validate HTTPS Google Maps pin / place / shortlink URLs */
export function isValidGoogleMapsUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    return (
      host === 'maps.app.goo.gl' ||
      host === 'goo.gl' ||
      host === 'maps.google.com' ||
      host.endsWith('.google.com') ||
      host === 'google.com' ||
      /^www\.google\.[a-z.]+$/.test(host) ||
      /^maps\.google\.[a-z.]+$/.test(host)
    );
  } catch {
    return false;
  }
}

/** Return verified pin link if present, otherwise generated address search link */
export function resolveActivityMapLink(activity: {
  google_maps_url?: string | null;
  address?: string | null;
}): { url: string; isVerifiedPin: boolean } | null {
  const pin = activity.google_maps_url?.trim();
  if (pin && isValidGoogleMapsUrl(pin)) {
    return { url: pin, isVerifiedPin: true };
  }
  const addr = activity.address?.trim();
  if (addr) {
    return {
      url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}`,
      isVerifiedPin: false,
    };
  }
  return null;
}

/** Normalize international phone string into a dialable tel: URI */
export function normalizeTelHref(phone: string): string | null {
  const trimmed = phone.trim();
  if (!trimmed) return null;
  const hasLeadingPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 3) return null;
  return `tel:${hasLeadingPlus ? '+' : ''}${digits}`;
}

export interface ActivityFormInput {
  activityType: ItineraryActivityType;
  name: string;
  locationName?: string;
  address?: string;
  googleMapsUrl?: string;
  date: string; // YYYY-MM-DD
  timeType: ItineraryTimeType;
  fixedTime?: string;
  windowFrom?: string;
  windowTo?: string;
  endDate?: string;
  notes?: string;
  participationScope: 'all' | 'selected';
  participantIds: string[];
}

export interface ActivityValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export function validateActivityInput(input: ActivityFormInput): ActivityValidationResult {
  const errors: Record<string, string> = {};
  const meta = ACTIVITY_TYPE_META.find((m) => m.id === input.activityType);

  if (!input.name.trim()) {
    errors.name = 'Activity name is required.';
  }
  if (!meta?.addressOptional && !input.address?.trim()) {
    errors.address = 'Address is required for this activity type.';
  }
  if (input.googleMapsUrl?.trim() && !isValidGoogleMapsUrl(input.googleMapsUrl)) {
    errors.googleMapsUrl = 'Enter a valid HTTPS Google Maps link (e.g. maps.app.goo.gl or google.com/maps).';
  }
  if (!DATE_ISO_REGEX.test(input.date)) {
    errors.date = 'Enter a valid date.';
  }

  if (input.timeType === 'fixed') {
    if (!input.fixedTime || !TIME_24H_REGEX.test(input.fixedTime)) {
      errors.fixedTime = 'Enter a valid 24-hour time (HH:mm).';
    }
  } else {
    const effectiveEndDate = input.endDate?.trim() || input.date;
    if (!input.windowFrom || !TIME_24H_REGEX.test(input.windowFrom)) {
      errors.windowFrom = 'Enter a valid start time (HH:mm).';
    }
    if (!input.windowTo || !TIME_24H_REGEX.test(input.windowTo)) {
      errors.windowTo = 'Enter a valid end time (HH:mm).';
    }
    if (!DATE_ISO_REGEX.test(effectiveEndDate)) {
      errors.endDate = 'Enter a valid end date.';
    }
    if (!errors.date && !errors.endDate && !errors.windowFrom && !errors.windowTo) {
      if (effectiveEndDate < input.date) {
        errors.endDate = 'End date cannot be earlier than start date.';
      } else if (effectiveEndDate === input.date && input.windowTo! <= input.windowFrom!) {
        errors.windowTo = 'End time must be later than start time (or set End date to the next day).';
      }
    }
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

/** Display string for activity time (24h, showing end date if overnight) */
export function formatActivitySchedule(activity: EventItineraryActivity): string {
  if (activity.time_type === 'fixed') {
    return activity.fixed_time ?? '';
  }
  const range = `${activity.window_from ?? ''}–${activity.window_to ?? ''}`;
  if (activity.end_date && activity.end_date > activity.activity_date) {
    return `${range} (until ${formatDateDDMMYYYY(activity.end_date)})`;
  }
  return range;
}

export interface ActivityDayGroup {
  date: string; // YYYY-MM-DD
  formattedDate: string; // DD/MM/YYYY
  activities: EventItineraryActivity[];
}

/** Group activities by starting calendar date ascending, sorted by start time then created_at */
export function groupAndSortActivities(activities: EventItineraryActivity[]): ActivityDayGroup[] {
  const sorted = [...activities].sort((a, b) => {
    if (a.activity_date !== b.activity_date) {
      return a.activity_date.localeCompare(b.activity_date);
    }
    const startA = a.time_type === 'fixed' ? (a.fixed_time ?? '') : (a.window_from ?? '');
    const startB = b.time_type === 'fixed' ? (b.fixed_time ?? '') : (b.window_from ?? '');
    if (startA !== startB) return startA.localeCompare(startB);
    return a.created_at.localeCompare(b.created_at);
  });

  const groups = new Map<string, EventItineraryActivity[]>();
  for (const act of sorted) {
    const list = groups.get(act.activity_date) ?? [];
    list.push(act);
    groups.set(act.activity_date, list);
  }

  return Array.from(groups.entries()).map(([date, list]) => ({
    date,
    formattedDate: formatDateDDMMYYYY(date),
    activities: list,
  }));
}

/** Distinguishes all-participants activities from selected-participants activities left with 0 members */
export function hasEmptySelectedScope(activity: EventItineraryActivity): boolean {
  return activity.participation_scope === 'selected' && (activity.participant_ids?.length ?? 0) === 0;
}

export function getParticipantDisplayName(p: EventParticipant): string {
  if (p.guest_full_name?.trim()) return p.guest_full_name.trim();
  if (p.profile) {
    const full = `${p.profile.first_name} ${p.profile.last_name}`.trim();
    return full || p.profile.nickname || 'Band member';
  }
  return 'Participant';
}

export function getParticipantDisplayRole(p: EventParticipant): string | null {
  if (p.event_role?.trim()) return p.event_role.trim();
  if (p.profile?.instruments && p.profile.instruments.length > 0) {
    return p.profile.instruments.join(', ');
  }
  return null;
}

export interface DirectionSummaryCounts {
  total: number;
  vehicle: number;
  own: number;
  other: number;
  unassigned: number;
}

export function computeDirectionCounts(
  participants: EventParticipant[],
  direction: TravelDirection
): DirectionSummaryCounts {
  const counts: DirectionSummaryCounts = {
    total: participants.length,
    vehicle: 0,
    own: 0,
    other: 0,
    unassigned: 0,
  };
  for (const p of participants) {
    const mode: TravelArrangementMode =
      direction === 'outbound'
        ? (p.outbound_mode ?? 'unassigned')
        : (p.return_mode ?? 'unassigned');
    counts[mode] += 1;
  }
  return counts;
}

export interface VehicleManifest {
  vehicle: EventVehicle;
  drivers: EventDriver[];
  outboundPassengers: EventParticipant[];
  returnPassengers: EventParticipant[];
}

/**
 * Derive vehicle manifests directly from participant directional assignments (single source of truth).
 * If a driver is linked to a participantId AND assigned to this vehicle, exclude them from
 * passenger manifests so they are never double-counted (shown under Assigned drivers instead).
 */
export function deriveVehicleManifests(
  vehicles: EventVehicle[],
  drivers: EventDriver[],
  participants: EventParticipant[]
): VehicleManifest[] {
  const driverById = new Map(drivers.map((d) => [d.id, d]));

  return vehicles.map((vehicle) => {
    const assignedDrivers = (vehicle.driver_ids ?? [])
      .map((id) => driverById.get(id))
      .filter((d): d is EventDriver => Boolean(d));

    const driverParticipantIds = new Set(
      assignedDrivers
        .map((d) => d.participant_id)
        .filter((pid): pid is string => Boolean(pid))
    );

    const outboundPassengers = participants.filter(
      (p) =>
        (p.outbound_mode ?? 'unassigned') === 'vehicle' &&
        p.outbound_vehicle_id === vehicle.id &&
        !driverParticipantIds.has(p.id)
    );

    const returnPassengers = participants.filter(
      (p) =>
        (p.return_mode ?? 'unassigned') === 'vehicle' &&
        p.return_vehicle_id === vehicle.id &&
        !driverParticipantIds.has(p.id)
    );

    return {
      vehicle,
      drivers: assignedDrivers,
      outboundPassengers,
      returnPassengers,
    };
  });
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Build print-friendly HTML for expo-print PDF export (shows map URLs as text, hides edit chrome) */
export function buildItineraryPrintHtml(params: {
  bandName: string;
  event: BandEvent;
  activities: EventItineraryActivity[];
  participants: EventParticipant[];
  drivers: EventDriver[];
  vehicles: EventVehicle[];
}): string {
  const { bandName, event, activities, participants, drivers, vehicles } = params;
  const tz = event.time_zone || DEFAULT_EVENT_TIME_ZONE;
  const concertDate = formatDateDDMMYYYY(extractDateInTimeZone(event.start_at, tz));
  const route = [event.departure_city, event.destination_city].filter(Boolean).join(' → ');
  const groups = groupAndSortActivities(activities);
  const manifests = deriveVehicleManifests(vehicles, drivers, participants);
  const participantById = new Map(participants.map((p) => [p.id, p]));
  const vehicleById = new Map(vehicles.map((v) => [v.id, v]));

  const formatVehicleShort = (vehicleId: string | null | undefined) => {
    if (!vehicleId) return 'Assigned Vehicle';
    const v = vehicleById.get(vehicleId);
    if (!v) return 'Assigned Vehicle';
    return `${VEHICLE_TYPE_LABELS[v.vehicle_type]} · ${v.registration}`;
  };

  const formatAssignment = (mode: TravelArrangementMode | undefined, vehicleId: string | null | undefined) => {
    const m = mode ?? 'unassigned';
    return m === 'vehicle' ? formatVehicleShort(vehicleId) : TRAVEL_MODE_LABELS[m];
  };

  const notesBanner = event.logistics_notes?.trim()
    ? `<div class="notice"><strong>Trip Notes & Reminders:</strong><br/>${escapeHtml(event.logistics_notes.trim()).replace(/\n/g, '<br/>')}</div>`
    : '';

  const itineraryHtml =
    groups.length === 0
      ? '<p class="muted">No activities scheduled.</p>'
      : groups
          .map(
            (g) => `
            <h3>${escapeHtml(g.formattedDate)}</h3>
            ${g.activities
              .map((act) => {
                const mapInfo = resolveActivityMapLink(act);
                const scopedNames =
                  act.participation_scope === 'selected'
                    ? (act.participant_ids ?? [])
                        .map((pid) => participantById.get(pid))
                        .filter((p): p is EventParticipant => Boolean(p))
                        .map(getParticipantDisplayName)
                        .join(', ') || 'No participants assigned (review needed)'
                    : null;
                return `
                  <div class="card">
                    <div class="row"><strong>${escapeHtml(formatActivitySchedule(act))}</strong> — <strong>${escapeHtml(act.name)}</strong></div>
                    ${act.location_name ? `<div>${escapeHtml(act.location_name)}</div>` : ''}
                    ${act.address ? `<div class="muted">${escapeHtml(act.address)}</div>` : ''}
                    ${mapInfo ? `<div class="url">${mapInfo.isVerifiedPin ? 'Google Maps Pin' : 'Maps Search'}: ${escapeHtml(mapInfo.url)}</div>` : ''}
                    ${scopedNames ? `<div class="muted">Participants: ${escapeHtml(scopedNames)}</div>` : ''}
                    ${act.notes ? `<div class="notes">${escapeHtml(act.notes)}</div>` : ''}
                  </div>
                `;
              })
              .join('')}
          `
          )
          .join('');

  const driversHtml =
    drivers.length === 0
      ? '<p class="muted">No drivers added.</p>'
      : drivers
          .map(
            (d) => `<div class="card"><strong>${escapeHtml(d.full_name)}</strong> · ${escapeHtml(d.phone)}</div>`
          )
          .join('');

  const vehiclesHtml =
    manifests.length === 0
      ? '<p class="muted">No vehicles added.</p>'
      : manifests
          .map(
            (m) => `
            <div class="card">
              <div><strong>${escapeHtml(VEHICLE_TYPE_LABELS[m.vehicle.vehicle_type])}</strong> · ${escapeHtml(m.vehicle.registration)}${m.vehicle.make_model ? ` (${escapeHtml(m.vehicle.make_model)})` : ''}</div>
              ${m.drivers.length > 0 ? `<div class="muted">Drivers: ${escapeHtml(m.drivers.map((d) => d.full_name).join(', '))}</div>` : ''}
              <div>Outbound (${m.outboundPassengers.length}): ${escapeHtml(m.outboundPassengers.map(getParticipantDisplayName).join(', ') || 'None')}</div>
              <div>Return (${m.returnPassengers.length}): ${escapeHtml(m.returnPassengers.map(getParticipantDisplayName).join(', ') || 'None')}</div>
            </div>
          `
          )
          .join('');

  const rosterHtml =
    participants.length === 0
      ? '<p class="muted">No participants in roster.</p>'
      : `<table>
          <thead><tr><th>Participant</th><th>Role</th><th>Outbound</th><th>Return</th></tr></thead>
          <tbody>
            ${participants
              .map(
                (p) => `<tr>
                  <td>${escapeHtml(getParticipantDisplayName(p))}</td>
                  <td>${escapeHtml(getParticipantDisplayRole(p) ?? '—')}</td>
                  <td>${escapeHtml(formatAssignment(p.outbound_mode, p.outbound_vehicle_id))}</td>
                  <td>${escapeHtml(formatAssignment(p.return_mode, p.return_vehicle_id))}</td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>`;

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, 'Helvetica Neue', sans-serif; color: #18181b; padding: 24px; font-size: 12px; line-height: 1.45; }
  h1 { font-size: 20px; margin: 0 0 4px 0; }
  h2 { font-size: 14px; margin: 18px 0 8px 0; border-bottom: 1px solid #d4d4d8; padding-bottom: 4px; text-transform: uppercase; letter-spacing: 0.4px; }
  h3 { font-size: 13px; margin: 12px 0 6px 0; color: #3f3f46; }
  .meta { color: #52525b; margin-bottom: 12px; }
  .notice { background: #fef9c3; border: 1px solid #eab308; border-radius: 8px; padding: 10px 12px; margin: 12px 0; }
  .card { border: 1px solid #e4e4e7; border-radius: 8px; padding: 8px 10px; margin-bottom: 8px; page-break-inside: avoid; }
  .muted { color: #52525b; }
  .url { color: #0e7490; font-size: 10px; word-break: break-all; margin-top: 2px; }
  .notes { margin-top: 4px; font-style: italic; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; }
  th, td { border: 1px solid #e4e4e7; padding: 6px 8px; text-align: left; }
  th { background: #f4f4f5; font-weight: 700; }
</style>
</head>
<body>
  <h1>${escapeHtml(event.title)}</h1>
  <div class="meta">${escapeHtml(bandName)} · ${escapeHtml(concertDate)}${route ? ` · ${escapeHtml(route)}` : ''} · Time zone: ${escapeHtml(tz)}</div>
  ${notesBanner}
  <h2>Itinerary</h2>
  ${itineraryHtml}
  <h2>Transport — Drivers</h2>
  ${driversHtml}
  <h2>Transport — Vehicles & Manifests</h2>
  ${vehiclesHtml}
  <h2>Participants & Travel Assignments</h2>
  ${rosterHtml}
</body>
</html>`;
}
