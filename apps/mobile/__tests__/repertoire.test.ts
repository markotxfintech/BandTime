import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import {
  buildSetlistPdfHtml,
  formatDurationSeconds,
  formatWeight,
  getStageWindow,
  summarizeSetlistDuration,
} from '@/lib/repertoire';
import { purgeBandCache, queryKeys } from '@/lib/queryKeys';
import type { SetlistItemWithSong } from '@/types/database';

const sampleItems: SetlistItemWithSong[] = [
  {
    id: 'i1',
    band_id: 'band-a',
    setlist_id: 's1',
    position: 0,
    item_type: 'song',
    section: 'main',
    song_id: 'song-1',
    is_medley: true,
    medley_group_id: 'm1',
    medley_name: 'Funk Opener',
    transition_note: 'Drum break into Chameleon',
    label: null,
    duration_seconds: 266,
    notes: null,
    song: {
      id: 'song-1',
      band_id: 'band-a',
      title: 'Superstition',
      rehearsal_status: 'ready',
      artist: 'Stevie Wonder',
      version_arrangement: 'Live from Sesame Street',
      duration_seconds: 266,
      musical_key: 'Em',
      tempo_bpm: 100,
      time_signature: '4/4',
      tuning: null,
      lead_vocal: null,
      lyrics_notes: null,
      chord_sheet: null,
      reference_links: [],
      created_at: new Date().toISOString(),
    },
  },
  {
    id: 'i2',
    band_id: 'band-a',
    setlist_id: 's1',
    position: 1,
    item_type: 'song',
    section: 'main',
    song_id: 'song-2',
    is_medley: true,
    medley_group_id: 'm1',
    medley_name: 'Funk Opener',
    transition_note: null,
    label: null,
    duration_seconds: 310,
    notes: null,
    song: {
      id: 'song-2',
      band_id: 'band-a',
      title: 'Chameleon',
      rehearsal_status: 'ready',
      artist: 'Herbie Hancock',
      version_arrangement: null,
      duration_seconds: 310,
      musical_key: 'Bm',
      tempo_bpm: 96,
      time_signature: '4/4',
      tuning: null,
      lead_vocal: null,
      lyrics_notes: null,
      chord_sheet: null,
      reference_links: [],
      created_at: new Date().toISOString(),
    },
  },
  {
    id: 'i3',
    band_id: 'band-a',
    setlist_id: 's1',
    position: 2,
    item_type: 'song',
    section: 'main',
    song_id: 'song-3',
    is_medley: false,
    medley_group_id: null,
    medley_name: null,
    transition_note: null,
    label: null,
    duration_seconds: 215,
    notes: null,
    song: {
      id: 'song-3',
      band_id: 'band-a',
      title: 'Low Rider',
      rehearsal_status: 'in_practice',
      artist: 'War',
      version_arrangement: null,
      duration_seconds: 215,
      musical_key: 'G',
      tempo_bpm: 138,
      time_signature: '4/4',
      tuning: null,
      lead_vocal: null,
      lyrics_notes: null,
      chord_sheet: null,
      reference_links: [],
      created_at: new Date().toISOString(),
    },
  },
  {
    id: 'i4',
    band_id: 'band-a',
    setlist_id: 's1',
    position: 3,
    item_type: 'song',
    section: 'encore',
    song_id: 'song-4',
    is_medley: false,
    medley_group_id: null,
    medley_name: null,
    transition_note: null,
    label: null,
    duration_seconds: null,
    notes: null,
    song: {
      id: 'song-4',
      band_id: 'band-a',
      title: 'Miss You',
      rehearsal_status: 'ready',
      artist: 'The Rolling Stones',
      version_arrangement: null,
      duration_seconds: null,
      musical_key: 'Am',
      tempo_bpm: 110,
      time_signature: '4/4',
      tuning: null,
      lead_vocal: null,
      lyrics_notes: null,
      chord_sheet: null,
      reference_links: [],
      created_at: new Date().toISOString(),
    },
  },
];

describe('Phase 4 Live Stage Mode, Setlist PDF Export & Equipment Helpers', () => {
  it('computes previous, now playing, and next two songs cleanly across setlist positions', () => {
    const atStart = getStageWindow(sampleItems, 0);
    expect(atStart.previous).toBeNull();
    expect(atStart.current?.song?.title).toBe('Superstition');
    expect(atStart.nextTwo.map((i) => i.song?.title)).toEqual(['Chameleon', 'Low Rider']);

    const atSecond = getStageWindow(sampleItems, 1);
    expect(atSecond.previous?.song?.title).toBe('Superstition');
    expect(atSecond.current?.song?.title).toBe('Chameleon');
    expect(atSecond.nextTwo.map((i) => `${i.song?.title} / ${i.song?.musical_key}`)).toEqual([
      'Low Rider / G',
      'Miss You / Am',
    ]);
  });

  it('summarizes known setlist duration and counts unknown-duration songs', () => {
    const summary = summarizeSetlistDuration(sampleItems);
    expect(summary.knownSeconds).toBe(266 + 310 + 215);
    expect(summary.unknownCount).toBe(1);
    expect(summary.formattedTotal).toBe('13 min');
    expect(formatDurationSeconds(266)).toBe('4:26');
  });

  it('generates printable setlist PDF HTML containing titles, keys, medley badges, and encore', () => {
    const html = buildSetlistPdfHtml(
      'The Velvet Groove',
      { name: 'Friday Funk Main Set', description: null, setlist_type: 'concert' },
      sampleItems
    );
    expect(html).toContain('The Velvet Groove');
    expect(html).toContain('Superstition');
    expect(html).toContain('Em');
    expect(html).toContain('MEDLEY: Funk Opener');
    expect(html).toContain('ENCORE');
  });

  it('converts canonical kg weights accurately to kg and lb', () => {
    expect(formatWeight(4.2, 'kg')).toBe('4.2 kg');
    expect(formatWeight(4.2, 'lb')).toBe('9.3 lb');
    expect(formatWeight(null, 'kg')).toBe('—');
  });

  it('purges Phase 4 band equipment, songs & setlists caches cleanly on band revocation', () => {
    const qc = new QueryClient();
    const uid = 'user-a';
    qc.setQueryData(queryKeys.bandEquipment(uid, 'band-b'), [{ equipment_id: 'e1' }]);
    qc.setQueryData(queryKeys.bandSongs(uid, 'band-b'), [{ id: 's1' }]);
    qc.setQueryData(queryKeys.bandSetlists(uid, 'band-b'), [{ id: 'sl1' }]);
    qc.setQueryData(queryKeys.bandSetlists(uid, 'band-a'), [{ id: 'sl-a' }]);

    purgeBandCache(qc, uid, 'band-b');

    expect(qc.getQueryData(queryKeys.bandEquipment(uid, 'band-b'))).toBeUndefined();
    expect(qc.getQueryData(queryKeys.bandSongs(uid, 'band-b'))).toBeUndefined();
    expect(qc.getQueryData(queryKeys.bandSetlists(uid, 'band-b'))).toBeUndefined();
    expect(qc.getQueryData(queryKeys.bandSetlists(uid, 'band-a'))).toEqual([{ id: 'sl-a' }]);
  });
});
