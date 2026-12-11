import { describe, expect, it } from 'vitest';
import {
  buildAllScheduledReminders,
  buildConflictReminders,
  buildUnansweredPollReminders,
  POLL_REMINDER_INTERVAL_MS,
} from '../src/lib/reminderScheduler';

describe('reminderScheduler', () => {
  it('schedules unanswered poll reminders every 3 hours', () => {
    const now = new Date(2026, 11, 11, 12, 0, 0).getTime();
    const reminders = buildUnansweredPollReminders(
      [{ pollId: 'p1', bandId: 'b1', title: 'Rehearsal date', bandName: 'Flow' }],
      now,
      4
    );

    expect(reminders).toHaveLength(4);
    expect(reminders[0]!.fireAtMs - now).toBe(POLL_REMINDER_INTERVAL_MS);
    expect(reminders[1]!.fireAtMs - now).toBe(2 * POLL_REMINDER_INTERVAL_MS);
    expect(reminders[3]!.fireAtMs - now).toBe(4 * POLL_REMINDER_INTERVAL_MS);
    expect(reminders[0]!.deepLink).toBe('/poll/p1');
  });

  it('schedules conflict reminders at 7d, 3d, 1d before and hourly on the day of conflict', () => {
    // Conflict on Dec 20 at 14:00, now is Dec 10 at 09:00
    const now = new Date(2026, 11, 10, 9, 0, 0).getTime();
    const conflictDate = new Date(2026, 11, 20, 14, 0, 0).toISOString();

    const reminders = buildConflictReminders(
      [{ conflictId: 'c1', overlapStartAt: conflictDate, severity: 'high' }],
      now
    );

    const ids = reminders.map((r) => r.id);
    expect(ids).toContain('conflict:2026-12-20:d-7');
    expect(ids).toContain('conflict:2026-12-20:d-3');
    expect(ids).toContain('conflict:2026-12-20:d-1');
    // Hourly on Dec 20 from 08:00 through 14:00 = 7 hourly reminders
    expect(ids).toContain('conflict:2026-12-20:h-8');
    expect(ids).toContain('conflict:2026-12-20:h-14');
    expect(reminders).toHaveLength(10);
  });

  it('caps combined reminders safely under iOS 64 limit and sorts soonest first', () => {
    const now = new Date(2026, 11, 10, 9, 0, 0).getTime();
    const polls = Array.from({ length: 10 }, (_, i) => ({
      pollId: `p${i}`,
      bandId: 'b1',
      title: `Poll ${i}`,
    }));
    const all = buildAllScheduledReminders({ unansweredPolls: polls, conflicts: [], nowMs: now });
    expect(all.length).toBeLessThanOrEqual(56);
    for (let i = 1; i < all.length; i++) {
      expect(all[i]!.fireAtMs).toBeGreaterThanOrEqual(all[i - 1]!.fireAtMs);
    }
  });
});
