import { z } from 'zod';

/**
 * Frequency-ordered preset band instruments (most-used band roles first,
 * with 'Other' always pinned last to reveal a custom type-in input).
 */
export const PRESET_INSTRUMENTS = [
  'Vocals',
  'Guitar',
  'Bass',
  'Drums',
  'Keys / Piano',
  'Synth',
  'Percussion',
  'Saxophone',
  'Trumpet',
  'Trombone',
  'Violin / Strings',
  'DJ / Electronics',
  'Other',
] as const;

export type PresetInstrument = (typeof PRESET_INSTRUMENTS)[number];

export interface InstrumentEntry {
  selected: string;
  customValue?: string;
}

/**
 * Resolves dropdown + optional custom 'Other' entries into a clean,
 * deduplicated list of instrument names for persistence.
 */
export function normalizeInstrumentEntries(entries: InstrumentEntry[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const entry of entries) {
    const raw =
      entry.selected === 'Other'
        ? (entry.customValue ?? '').trim()
        : entry.selected.trim();
    if (!raw) continue;
    const key = raw.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(raw);
    }
  }
  return result;
}

export const signInSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

export const registerSchema = signInSchema.extend({
  firstName: z.string().trim().min(1, 'First name is required').max(80),
  lastName: z.string().trim().min(1, 'Last name is required').max(80),
});

export const profileSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(80),
  lastName: z.string().trim().min(1, 'Last name is required').max(80),
  nickname: z.string().trim().max(60).optional().or(z.literal('')),
  timeZone: z.string().trim().min(1, 'Time zone is required'),
  phone: z.string().trim().max(40).optional().or(z.literal('')),
  address: z.string().trim().max(300).optional().or(z.literal('')),
  city: z.string().trim().max(100).optional().or(z.literal('')),
  country: z.string().trim().max(100).optional().or(z.literal('')),
  instruments: z.array(z.string().trim().min(1).max(80)).default([]),
});

export const createBandSchema = z.object({
  name: z.string().trim().min(1, 'Band name is required').max(120),
  colorHex: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, 'Select a valid hex band color'),
  defaultTimeZone: z.string().trim().min(1, 'Time zone is required'),
  genres: z.array(z.string().trim().min(1).max(40)).default([]),
  description: z.string().trim().max(2000).optional().or(z.literal('')),
  homeCity: z.string().trim().max(100).optional().or(z.literal('')),
  homeCountry: z.string().trim().max(100).optional().or(z.literal('')),
  defaultRehearsalLocation: z.string().trim().max(250).optional().or(z.literal('')),
});

export const emailInvitationSchema = z.object({
  email: z.string().trim().email('Enter a valid musician email'),
  expiresInDays: z.number().int().min(1).max(30).default(7),
});

export const DUPLICATE_NAME_MESSAGE =
  'This name is already in the list. Please choose another name.';

/**
 * Case-insensitive, whitespace-normalized duplicate name check for setlists, songs,
 * equipment items, and gear groups.
 */
export function hasDuplicateName(
  candidate: string,
  items: ReadonlyArray<{ id?: string; equipment_id?: string; name: string }>,
  excludeId?: string | null
): boolean {
  const normalized = candidate.trim().toLowerCase();
  if (!normalized) return false;
  return items.some((item) => {
    const itemId = item.id ?? item.equipment_id ?? null;
    if (excludeId && itemId === excludeId) return false;
    return item.name.trim().toLowerCase() === normalized;
  });
}

export const linkInvitationSchema = z.object({
  maxUses: z.number().int().min(1).max(100).nullable().default(null),
  expiresInDays: z.number().int().min(1).max(30).default(7),
});
