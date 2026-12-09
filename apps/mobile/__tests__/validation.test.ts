import { describe, expect, it } from 'vitest';
import {
  PRESET_INSTRUMENTS,
  createBandSchema,
  emailInvitationSchema,
  hasDuplicateName,
  normalizeInstrumentEntries,
  profileSchema,
} from '@/lib/validation';
import { darkColors, primitives, radii } from '@/theme/tokens';
import { en } from '@/i18n/en';

describe('BandTime Phase 1 validation, instrument picker & design token invariants', () => {
  it('orders preset instruments by band frequency with Other pinned last', () => {
    expect(PRESET_INSTRUMENTS.slice(0, 5)).toEqual([
      'Vocals',
      'Guitar',
      'Bass',
      'Drums',
      'Keys / Piano',
    ]);
    expect(PRESET_INSTRUMENTS[PRESET_INSTRUMENTS.length - 1]).toBe('Other');
  });

  it('normalizes preset + Other custom instruments cleanly and deduplicates case-insensitively', () => {
    const resolved = normalizeInstrumentEntries([
      { selected: 'Bass' },
      { selected: 'Synth' },
      { selected: 'Other', customValue: '  Accordion  ' },
      { selected: 'bass' },
      { selected: 'Other', customValue: '   ' },
    ]);
    expect(resolved).toEqual(['Bass', 'Synth', 'Accordion']);
  });

  it('validates band creation hex color and required fields', () => {
    expect(
      createBandSchema.safeParse({
        name: 'The Velvet Groove',
        colorHex: '#E9609B',
        defaultTimeZone: 'Europe/Belgrade',
      }).success
    ).toBe(true);

    expect(
      createBandSchema.safeParse({
        name: 'Bad Color Band',
        colorHex: 'magenta',
        defaultTimeZone: 'UTC',
      }).success
    ).toBe(false);
  });

  it('enforces required profile names & valid invitation expiry bounds', () => {
    expect(
      profileSchema.safeParse({
        firstName: '',
        lastName: 'Cvetkovic',
        timeZone: 'Europe/Belgrade',
      }).success
    ).toBe(false);

    expect(
      emailInvitationSchema.safeParse({ email: 'drummer@bandtime.app', expiresInDays: 7 }).success
    ).toBe(true);
    expect(
      emailInvitationSchema.safeParse({ email: 'drummer@bandtime.app', expiresInDays: 90 }).success
    ).toBe(false);
  });

  it('keeps BandTime brand design invariants locked (dark violet-gray, 12px buttons, sentence-case taglines)', () => {
    expect(darkColors.bgCanvas).toBe('#161421');
    expect(darkColors.bgCanvas).not.toBe('#000000');
    expect(primitives.magenta500).toBe('#E9609B');
    expect(primitives.cyan500).toBe('#46BBCA');
    expect(primitives.yellow500).toBe('#E8E138');
    expect(radii.md).toBe(12);
    expect(radii.xl).toBe(24);
    expect(en.brand.heroSubheadline).toBe('Plan less. Play more.');
    expect(en.brand.pollSubheadline).toBe('Less talk. More tones.');
  });

  it('detects duplicate names case-insensitively and ignores the item being edited', () => {
    const items = [
      { id: '1', name: 'Summer Festival Set' },
      { id: '2', name: 'Fender Jazz Bass' },
    ];
    expect(hasDuplicateName('  summer festival set  ', items)).toBe(true);
    expect(hasDuplicateName('Summer Festival Set', items, '1')).toBe(false);
    expect(hasDuplicateName('Fender Jazz Bass', items, '1')).toBe(true);
    expect(hasDuplicateName('Club Encore Set', items)).toBe(false);
    expect(hasDuplicateName('   ', items)).toBe(false);
  });
});
