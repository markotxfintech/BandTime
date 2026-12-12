import { Platform } from 'react-native';
import * as Calendar from 'expo-calendar/legacy';
import * as SecureStore from 'expo-secure-store';

const AUTO_SYNC_PREFIX = 'bandtime.cal_autosync.';
const SYNCED_EVENT_PREFIX = 'bandtime.cal_event.';

function safeKey(prefix: string, id: string): string {
  return `${prefix}${id.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
}

export async function getAutoSyncCalendarEnabled(userId: string): Promise<boolean> {
  try {
    const val = await SecureStore.getItemAsync(safeKey(AUTO_SYNC_PREFIX, userId));
    // Enabled by default once user grants permission
    return val !== 'false';
  } catch {
    return true;
  }
}

export async function setAutoSyncCalendarEnabled(userId: string, enabled: boolean): Promise<void> {
  try {
    await SecureStore.setItemAsync(safeKey(AUTO_SYNC_PREFIX, userId), enabled ? 'true' : 'false');
  } catch {
    // Non-fatal
  }
}

export interface CalendarSyncEventInput {
  eventId: string;
  title: string;
  startAt: string;
  endAt: string;
  location?: string | null;
  notes?: string | null;
}

/**
 * Formats an ISO timestamp into Google Calendar's compact UTC format (YYYYMMDDTHHMMSSZ).
 */
function toGCalDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

/**
 * Builds a 1-tap "Add to Google Calendar" URL (works on both iOS & Android).
 */
export function buildGoogleCalendarUrl(input: CalendarSyncEventInput): string {
  const dates = `${toGCalDate(input.startAt)}/${toGCalDate(input.endAt)}`;
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: input.title,
    dates,
  });
  if (input.location) params.set('location', input.location);
  if (input.notes) params.set('details', input.notes);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

async function resolveWritableCalendarId(): Promise<string | null> {
  if (Platform.OS === 'ios') {
    const defaultCal = await Calendar.getDefaultCalendarAsync();
    if (defaultCal?.id) return defaultCal.id;
  }
  const calendars = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
  const writable =
    calendars.find((c) => c.allowsModifications && c.isPrimary) ??
    calendars.find((c) => c.allowsModifications);
  return writable?.id ?? null;
}

/**
 * Adds or updates an accepted BandTime event in the user's native Apple Calendar (iOS)
 * or Google / device Calendar (Android). Deduplicates by storing the native event ID.
 */
export async function isEventSyncedToCalendar(eventId: string): Promise<boolean> {
  try {
    const val = await SecureStore.getItemAsync(safeKey(SYNCED_EVENT_PREFIX, eventId));
    return Boolean(val);
  } catch {
    return false;
  }
}

export async function markEventSyncedToCalendar(eventId: string, marker = 'external'): Promise<void> {
  try {
    await SecureStore.setItemAsync(safeKey(SYNCED_EVENT_PREFIX, eventId), marker);
  } catch {
    // Non-fatal
  }
}

export async function syncEventToDeviceCalendar(
  input: CalendarSyncEventInput
): Promise<{ synced: boolean; reason?: string }> {
  const { status: existing } = await Calendar.getCalendarPermissionsAsync();
  let finalStatus = existing;
  if (existing !== 'granted') {
    const req = await Calendar.requestCalendarPermissionsAsync();
    finalStatus = req.status;
  }
  if (finalStatus !== 'granted') return { synced: false, reason: 'denied' };

  const calendarId = await resolveWritableCalendarId();
  if (!calendarId) return { synced: false, reason: 'no_calendar' };

  const startDate = new Date(input.startAt);
  const endDate = new Date(input.endAt);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
    return { synced: false, reason: 'invalid_dates' };
  }

  const eventPayload = {
    title: input.title,
    startDate,
    endDate,
    location: input.location ?? undefined,
    notes: input.notes ?? 'Synced from BandTime',
  };

  const storeKey = safeKey(SYNCED_EVENT_PREFIX, input.eventId);
  try {
    const existingNativeId = await SecureStore.getItemAsync(storeKey);
    if (existingNativeId) {
      try {
        await Calendar.updateEventAsync(existingNativeId, eventPayload);
        return { synced: true };
      } catch {
        // Event may have been deleted manually in Apple/Google Calendar — recreate below
      }
    }
    const createdId = await Calendar.createEventAsync(calendarId, eventPayload);
    await SecureStore.setItemAsync(storeKey, createdId);
    return { synced: true };
  } catch (err) {
    return { synced: false, reason: err instanceof Error ? err.message : 'sync_error' };
  }
}
