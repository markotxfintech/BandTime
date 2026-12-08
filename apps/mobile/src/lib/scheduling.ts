// Pure Phase 2 Calendar, Formatting & Poll Presentation Utilities (Unit-Tested)
import type { AvailabilityVote, EventType, TimeFormatPref, UnifiedCalendarItem } from '@/types/database';

export interface CalendarDayCell {
  dateKey: string; // YYYY-MM-DD (local)
  date: Date;
  dayOfMonth: number;
  inCurrentMonth: boolean;
  isToday: boolean;
}

export const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function startOfIsoWeek(date: Date): Date {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = copy.getDay(); // 0=Sun..6=Sat
  const diff = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diff);
  return copy;
}

/**
 * Builds the 7-day Monday..Sunday strip containing `anchorDate`.
 */
export function buildWeekStrip(anchorDate: Date, today: Date = new Date()): CalendarDayCell[] {
  const monday = startOfIsoWeek(anchorDate);
  const todayKey = toDateKey(today);
  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    const key = toDateKey(d);
    cells.push({
      dateKey: key,
      date: d,
      dayOfMonth: d.getDate(),
      inCurrentMonth: d.getMonth() === anchorDate.getMonth(),
      isToday: key === todayKey,
    });
  }
  return cells;
}

/**
 * Builds a complete 6-week (42-cell) Monday-start month calendar grid for `year`/`monthIndex`.
 */
export function buildMonthGrid(
  year: number,
  monthIndex: number,
  today: Date = new Date()
): CalendarDayCell[] {
  const firstOfMonth = new Date(year, monthIndex, 1);
  const gridStart = startOfIsoWeek(firstOfMonth);
  const todayKey = toDateKey(today);
  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
    const key = toDateKey(d);
    cells.push({
      dateKey: key,
      date: d,
      dayOfMonth: d.getDate(),
      inCurrentMonth: d.getMonth() === monthIndex,
      isToday: key === todayKey,
    });
  }
  return cells;
}

/**
 * Returns true if the calendar item spans 2 or more local calendar days.
 */
export function isMultiDayCalendarItem(item: UnifiedCalendarItem): boolean {
  const startKey = toDateKey(new Date(item.start_at));
  const endKey = toDateKey(new Date(item.end_at));
  return endKey > startKey;
}

export interface WeekMultiDaySpan {
  item: UnifiedCalendarItem;
  startCol: number; // 0..6
  endCol: number; // 0..6
  continuesLeft: boolean;
  continuesRight: boolean;
  lane: number; // 0..maxLanes-1
}

/**
 * Computes non-overlapping horizontal bar lanes for multi-day events touching a 7-day calendar row.
 */
export function computeWeekMultiDaySpans(
  row: CalendarDayCell[],
  items: UnifiedCalendarItem[],
  maxLanes = 2
): WeekMultiDaySpan[] {
  const firstCell = row[0];
  const lastCell = row[row.length - 1];
  if (!firstCell || !lastCell) return [];
  const rowStartKey = firstCell.dateKey;
  const rowEndKey = lastCell.dateKey;

  const raw: Array<{
    item: UnifiedCalendarItem;
    startCol: number;
    endCol: number;
    continuesLeft: boolean;
    continuesRight: boolean;
  }> = [];

  for (const item of items) {
    const startKey = toDateKey(new Date(item.start_at));
    const endKey = toDateKey(new Date(item.end_at));
    if (endKey <= startKey) continue; // single-day item
    if (endKey < rowStartKey || startKey > rowEndKey) continue; // outside this week

    const continuesLeft = startKey < rowStartKey;
    const continuesRight = endKey > rowEndKey;

    let startCol = 0;
    if (!continuesLeft) {
      const idx = row.findIndex((c) => c.dateKey === startKey);
      if (idx === -1) continue;
      startCol = idx;
    }

    let endCol = row.length - 1;
    if (!continuesRight) {
      const idx = row.findIndex((c) => c.dateKey === endKey);
      if (idx === -1) continue;
      endCol = idx;
    }

    if (endCol >= startCol) {
      raw.push({ item, startCol, endCol, continuesLeft, continuesRight });
    }
  }

  // Sort longer / earlier spans first so lanes stay visually stable across rows
  raw.sort((a, b) => {
    if (a.startCol !== b.startCol) return a.startCol - b.startCol;
    return b.endCol - a.endCol;
  });

  // Greedy interval packing into lanes (0..maxLanes-1)
  const laneOccupiedUntil: number[] = [];
  const placed: WeekMultiDaySpan[] = [];

  for (const seg of raw) {
    let assignedLane = -1;
    for (let l = 0; l < laneOccupiedUntil.length; l++) {
      const occupiedUntil = laneOccupiedUntil[l];
      if (occupiedUntil !== undefined && seg.startCol > occupiedUntil) {
        assignedLane = l;
        laneOccupiedUntil[l] = seg.endCol;
        break;
      }
    }
    if (assignedLane === -1) {
      if (laneOccupiedUntil.length >= maxLanes) continue;
      assignedLane = laneOccupiedUntil.length;
      laneOccupiedUntil.push(seg.endCol);
    }
    placed.push({ ...seg, lane: assignedLane });
  }

  return placed;
}

/**
 * Groups calendar items by every local YYYY-MM-DD day they touch.
 */
export function groupCalendarItemsByDay(
  items: UnifiedCalendarItem[]
): Record<string, UnifiedCalendarItem[]> {
  const grouped: Record<string, UnifiedCalendarItem[]> = {};
  for (const item of items) {
    const start = new Date(item.start_at);
    const end = new Date(item.end_at);
    const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    const lastDay = new Date(end.getFullYear(), end.getMonth(), end.getDate());
    // Cap at 60 days to guard against runaway spans
    let guard = 0;
    do {
      const key = toDateKey(cursor);
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push(item);
      cursor.setDate(cursor.getDate() + 1);
      guard++;
    } while (cursor.getTime() <= lastDay.getTime() && guard < 60);
  }
  return grouped;
}

export function formatTimeRange(
  startIso: string,
  endIso: string,
  format: TimeFormatPref = '24h'
): string {
  const s = new Date(startIso);
  const e = new Date(endIso);
  const opts: Intl.DateTimeFormatOptions = {
    hour: '2-digit',
    minute: '2-digit',
    hour12: format === '12h',
  };
  return `${s.toLocaleTimeString([], opts)} – ${e.toLocaleTimeString([], opts)}`;
}

export function formatShortDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}

export function formatEventTypeLabel(type: EventType | string): string {
  const map: Record<string, string> = {
    rehearsal: 'Rehearsal',
    concert_gig: 'Concert / gig',
    soundcheck: 'Soundcheck',
    meeting: 'Meeting',
    recording_session: 'Recording session',
    travel: 'Travel',
    other: 'Other',
    work: 'Work',
    holiday: 'Holiday',
    personal: 'Personal',
    date_time: 'Date & time poll',
    event_option: 'Event option poll',
  };
  return map[type] ?? type;
}

export const AVAILABILITY_OPTIONS: ReadonlyArray<{
  value: AvailabilityVote;
  label: string;
  weight: number;
}> = [
  { value: 'preferred', label: 'Preferred', weight: 3 },
  { value: 'available', label: 'Available', weight: 2 },
  { value: 'maybe', label: 'Maybe', weight: 1 },
  { value: 'unavailable', label: 'Unavailable', weight: 0 },
];
