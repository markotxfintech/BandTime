// Pure Minimalist BandTime App Intro Slide Definitions (Unit-Tested)
import { primitives } from '@/theme/tokens';

export type IntroIconKey =
  | 'event'
  | 'poll'
  | 'setlist'
  | 'equipment'
  | 'files'
  | 'messages';

export interface IntroSlide {
  id: string;
  eyebrow: string;
  headline: string;
  body: string;
  actionLabel: string;
  route:
    | '/event/new'
    | '/(tabs)/polls'
    | '/setlists'
    | '/equipment'
    | '/files'
    | '/(tabs)/messages';
  icon: IntroIconKey;
  bgColor: string;
  inkColor: string;
  mutedInkColor: string;
  accentColor: string;
  chipBg: string;
}

export const INTRO_SLIDES: ReadonlyArray<IntroSlide> = [
  {
    id: 'events',
    eyebrow: '01 • SCHEDULE',
    headline: 'Events & Calendar',
    body: 'Create rehearsals, gigs, and multi-day trips in one tap. Each band stays isolated while your personal calendar privately flags overlaps across projects.',
    actionLabel: 'Create an event',
    route: '/event/new',
    icon: 'event',
    bgColor: primitives.yellow500,
    inkColor: primitives.neutral950,
    mutedInkColor: 'rgba(22, 20, 33, 0.72)',
    accentColor: primitives.neutral950,
    chipBg: 'rgba(22, 20, 33, 0.12)',
  },
  {
    id: 'polls',
    eyebrow: '02 • VOTING',
    headline: 'Availability Polls',
    body: 'Skip endless group chats. Propose single or multiple dates, mark required members like your drummer, and confirm the winning slot in one tap.',
    actionLabel: 'Open polls',
    route: '/(tabs)/polls',
    icon: 'poll',
    bgColor: primitives.magenta500,
    inkColor: primitives.white,
    mutedInkColor: 'rgba(255, 255, 255, 0.84)',
    accentColor: primitives.white,
    chipBg: 'rgba(22, 20, 33, 0.22)',
  },
  {
    id: 'setlists',
    eyebrow: '03 • REPERTOIRE',
    headline: 'Setlists & Songs',
    body: 'Keep every song with keys, BPM, and arrangement notes. Drag to reorder sets, track total runtime, and switch to distraction-free Live Stage Mode on gig night.',
    actionLabel: 'Open setlists',
    route: '/setlists',
    icon: 'setlist',
    bgColor: primitives.violet500,
    inkColor: primitives.white,
    mutedInkColor: 'rgba(255, 255, 255, 0.84)',
    accentColor: primitives.yellow500,
    chipBg: 'rgba(22, 20, 33, 0.24)',
  },
  {
    id: 'equipment',
    eyebrow: '04 • GEAR & PDF',
    headline: 'Equipment & Gear',
    body: 'Track personal and band-owned gear with serial numbers, weights, and values. Link gear checklists directly to gigs and export a print-ready PDF for any item or rig.',
    actionLabel: 'Open equipment',
    route: '/equipment',
    icon: 'equipment',
    bgColor: primitives.cyan500,
    inkColor: primitives.neutral950,
    mutedInkColor: 'rgba(22, 20, 33, 0.74)',
    accentColor: primitives.neutral950,
    chipBg: 'rgba(22, 20, 33, 0.12)',
  },
  {
    id: 'files',
    eyebrow: '05 • LIBRARY & VAULT',
    headline: 'Band Files & Docs',
    body: 'Store stage plots, riders, photos, audio stems, and videos with version history—and attach them straight to events. Keep personal travel IDs safely vaulted.',
    actionLabel: 'Open band files',
    route: '/files',
    icon: 'files',
    bgColor: primitives.neutral900,
    inkColor: primitives.neutral50,
    mutedInkColor: primitives.neutral200,
    accentColor: primitives.yellow500,
    chipBg: 'rgba(232, 225, 56, 0.14)',
  },
  {
    id: 'messages',
    eyebrow: '06 • COMMUNICATION',
    headline: 'Band Board & Chat',
    body: 'Keep official admin announcements, load-in times, and gig discussions separate from daily banter so critical updates never get buried.',
    actionLabel: 'Open messages',
    route: '/(tabs)/messages',
    icon: 'messages',
    bgColor: primitives.emerald500,
    inkColor: primitives.neutral950,
    mutedInkColor: 'rgba(22, 20, 33, 0.76)',
    accentColor: primitives.neutral950,
    chipBg: 'rgba(22, 20, 33, 0.12)',
  },
];

export function introStorageKey(userId: string): string {
  // SecureStore keys allow alphanumeric, '.', '-', '_'
  const safe = userId.replace(/[^a-zA-Z0-9._-]/g, '_');
  return `bandtime_intro_hide_${safe}`;
}
