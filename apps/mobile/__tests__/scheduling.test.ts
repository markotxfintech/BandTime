import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import {
  AVAILABILITY_OPTIONS,
  buildMonthGrid,
  buildWeekStrip,
  groupCalendarItemsByDay,
  toDateKey,
} from '@/lib/scheduling';
import { purgeBandCache, queryKeys } from '@/lib/queryKeys';
import type { UnifiedCalendarItem } from '@/types/database';

describe('Phase 2 Calendar grid & scheduling helpers', () => {
  it('builds a 7-day Monday-to-Sunday week strip containing the anchor date', () => {
    const anchor = new Date(2026, 11, 4); // Friday, Dec 4, 2026
    const strip = buildWeekStrip(anchor, anchor);
    expect(strip).toHaveLength(7);
    expect(strip[0]?.dateKey).toBe('2026-11-30'); // Monday
    expect(strip[6]?.dateKey).toBe('2026-12-06'); // Sunday
    expect(strip[4]?.isToday).toBe(true);
  });

  it('builds a 42-cell (6-week) Monday-start month grid with current-month flags', () => {
    const grid = buildMonthGrid(2026, 11, new Date(2026, 11, 4));
    expect(grid).toHaveLength(42);
    expect(grid[0]?.dateKey).toBe('2026-11-30');
    const inDecember = grid.filter((c) => c.inCurrentMonth);
    expect(inDecember).toHaveLength(31);
    expect(inDecember[0]?.dateKey).toBe('2026-12-01');
    expect(inDecember[30]?.dateKey).toBe('2026-12-31');
  });

  it('groups unified calendar items by local date key', () => {
    const dayStart = new Date(2026, 11, 10, 19, 0, 0);
    const dayEnd = new Date(2026, 11, 10, 21, 0, 0);
    const items: UnifiedCalendarItem[] = [
      {
        item_type: 'event',
        item_id: 'ev-1',
        band_id: 'band-a',
        band_name: 'The Velvet Groove',
        band_color_hex: '#E9609B',
        title: 'Funk Rehearsal',
        subtitle: 'Studio 5B',
        status: 'confirmed',
        event_type: 'rehearsal',
        rsvp_status: 'going',
        rsvp_note: null,
        start_at: dayStart.toISOString(),
        end_at: dayEnd.toISOString(),
        time_zone: 'Europe/Belgrade',
        location_name: 'Studio 5B',
        is_busy: true,
        poll_id: null,
        has_conflict: true,
        highest_conflict_severity: 'high',
      },
    ];
    const grouped = groupCalendarItemsByDay(items);
    const key = toDateKey(dayStart);
    expect(grouped[key]).toHaveLength(1);
    expect(grouped[key]?.[0]?.has_conflict).toBe(true);
  });

  it('matches PRD §6 availability scoring weights (3/2/1/0)', () => {
    expect(AVAILABILITY_OPTIONS.map((o) => [o.value, o.weight])).toEqual([
      ['preferred', 3],
      ['available', 2],
      ['maybe', 1],
      ['unavailable', 0],
    ]);
  });

  it('purges Phase 2 band events & polls caches cleanly on band revocation without affecting other bands', () => {
    const qc = new QueryClient();
    const uid = 'user-a';
    qc.setQueryData(queryKeys.bandEvents(uid, 'band-a'), [{ id: 'ea' }]);
    qc.setQueryData(queryKeys.bandPolls(uid, 'band-a'), [{ id: 'pa' }]);
    qc.setQueryData(queryKeys.bandEvents(uid, 'band-b'), [{ id: 'eb' }]);
    qc.setQueryData(queryKeys.bandPolls(uid, 'band-b'), [{ id: 'pb' }]);

    purgeBandCache(qc, uid, 'band-b');

    expect(qc.getQueryData(queryKeys.bandEvents(uid, 'band-b'))).toBeUndefined();
    expect(qc.getQueryData(queryKeys.bandPolls(uid, 'band-b'))).toBeUndefined();
    expect(qc.getQueryData(queryKeys.bandEvents(uid, 'band-a'))).toEqual([{ id: 'ea' }]);
    expect(qc.getQueryData(queryKeys.bandPolls(uid, 'band-a'))).toEqual([{ id: 'pa' }]);
  });
});
