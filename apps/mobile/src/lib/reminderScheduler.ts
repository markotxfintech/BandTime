// Pure, deterministic local reminder calculator for BandTime (unit-tested in Node)

export interface UnansweredPollReminderInput {
  pollId: string;
  bandId: string;
  title: string;
  bandName?: string | null;
}

export interface ConflictReminderInput {
  conflictId: string;
  overlapStartAt: string;
  severity: 'high' | 'medium' | 'low';
}

export interface ScheduledReminderSpec {
  id: string;
  category: 'poll_reminder' | 'conflict_reminder';
  fireAtMs: number;
  title: string;
  body: string;
  deepLink: string;
  bandId: string | null;
}

export const POLL_REMINDER_INTERVAL_MS = 3 * 60 * 60 * 1000; // 3 hours
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const MAX_LOCAL_REMINDERS = 56; // Safely under iOS 64 scheduled local notification limit

/**
 * Schedules reminders every 3 hours for unanswered open polls (next 8 slots = 24h window,
 * refreshed whenever app opens or polls update).
 */
export function buildUnansweredPollReminders(
  polls: UnansweredPollReminderInput[],
  nowMs = Date.now(),
  slotsPerPoll = 8
): ScheduledReminderSpec[] {
  const out: ScheduledReminderSpec[] = [];
  for (const poll of polls) {
    const prefix = poll.bandName ? `${poll.bandName} • ` : '';
    for (let i = 1; i <= slotsPerPoll; i++) {
      const fireAtMs = nowMs + i * POLL_REMINDER_INTERVAL_MS;
      out.push({
        id: `poll:${poll.pollId}:${i}`,
        category: 'poll_reminder',
        fireAtMs,
        title: `${prefix}Poll waiting for your vote`,
        body: `Don't forget to vote in "${poll.title}".`,
        deepLink: `/poll/${poll.pollId}`,
        bandId: poll.bandId,
      });
    }
  }
  return out;
}

/**
 * Schedules conflict reminders:
 * - 7 days before (at 10:00 local time)
 * - 3 days before (at 10:00 local time)
 * - 1 day before (at 10:00 local time)
 * - Every hour on the day of the conflict (08:00 up to conflict start hour, or 22:00 if late/all-day)
 */
export function buildConflictReminders(
  conflicts: ConflictReminderInput[],
  nowMs = Date.now()
): ScheduledReminderSpec[] {
  const out: ScheduledReminderSpec[] = [];
  // Deduplicate by calendar day of overlap_start_at so multiple overlaps on the same day don't spam
  const seenDayKeys = new Set<string>();

  for (const c of conflicts) {
    const startDate = new Date(c.overlapStartAt);
    if (Number.isNaN(startDate.getTime())) continue;
    const dayKey = `${startDate.getFullYear()}-${String(startDate.getMonth() + 1).padStart(2, '0')}-${String(startDate.getDate()).padStart(2, '0')}`;
    if (seenDayKeys.has(dayKey)) continue;
    seenDayKeys.add(dayKey);

    const dateLabel = startDate.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });

    // 7 days, 3 days, and 1 day before at 10:00 local time
    const leadDays = [
      { days: 7, label: 'in 7 days' },
      { days: 3, label: 'in 3 days' },
      { days: 1, label: 'tomorrow' },
    ] as const;

    for (const lead of leadDays) {
      const target = new Date(
        startDate.getFullYear(),
        startDate.getMonth(),
        startDate.getDate() - lead.days,
        10,
        0,
        0,
        0
      );
      if (target.getTime() > nowMs + 60_000) {
        out.push({
          id: `conflict:${dayKey}:d-${lead.days}`,
          category: 'conflict_reminder',
          fireAtMs: target.getTime(),
          title: 'Schedule conflict reminder',
          body: `You have an unresolved schedule conflict ${lead.label} (${dateLabel}). Open Calendar to resolve it.`,
          deepLink: '/(tabs)/calendar',
          bandId: null,
        });
      }
    }

    // Every hour on the day of conflict (from 08:00 up to conflict start hour, or 20:00 max)
    const startHour = startDate.getHours();
    const lastReminderHour = Math.max(8, Math.min(22, startHour > 8 ? startHour : 20));
    for (let hour = 8; hour <= lastReminderHour; hour++) {
      const target = new Date(
        startDate.getFullYear(),
        startDate.getMonth(),
        startDate.getDate(),
        hour,
        0,
        0,
        0
      );
      const tMs = target.getTime();
      if (tMs > nowMs + 60_000 && tMs <= startDate.getTime() + DAY_MS) {
        out.push({
          id: `conflict:${dayKey}:h-${hour}`,
          category: 'conflict_reminder',
          fireAtMs: tMs,
          title: 'Schedule conflict today',
          body: `Unresolved schedule conflict on ${dateLabel}. Open BandTime Calendar to choose your event.`,
          deepLink: '/(tabs)/calendar',
          bandId: null,
        });
      }
    }
  }

  return out;
}

/**
 * Combines poll & conflict reminders, sorts chronologically (soonest first),
 * and caps to iOS-safe maximum.
 */
export function buildAllScheduledReminders(params: {
  unansweredPolls: UnansweredPollReminderInput[];
  conflicts: ConflictReminderInput[];
  nowMs?: number;
  maxCount?: number;
}): ScheduledReminderSpec[] {
  const nowMs = params.nowMs ?? Date.now();
  const maxCount = params.maxCount ?? MAX_LOCAL_REMINDERS;

  const combined = [
    ...buildUnansweredPollReminders(params.unansweredPolls, nowMs),
    ...buildConflictReminders(params.conflicts, nowMs),
  ].filter((r) => r.fireAtMs > nowMs + 15_000);

  combined.sort((a, b) => a.fireAtMs - b.fireAtMs);
  return combined.slice(0, maxCount);
}

export { HOUR_MS, DAY_MS };
