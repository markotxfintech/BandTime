import { describe, expect, it } from 'vitest';
import { formatMusicalKey, hasChart, parseMusicalKey, rowToSong, songToChart } from '@/subeato/songChart';
import { addTone, changeKey, chordName, newSong, setQuality } from '@/subeato/model';

describe('parseMusicalKey', () => {
  it('reads BandTime key strings', () => {
    expect(parseMusicalKey('Em')).toEqual({ root: 4, minor: true });
    expect(parseMusicalKey('Bb')).toEqual({ root: 10, minor: false });
    expect(parseMusicalKey('Bm')).toEqual({ root: 11, minor: true });
    expect(parseMusicalKey('F#m')).toEqual({ root: 6, minor: true });
    expect(parseMusicalKey('Eb minor')).toEqual({ root: 3, minor: true });
    expect(parseMusicalKey('H')).toEqual({ root: 11, minor: false });
    expect(parseMusicalKey('')).toBeNull();
    expect(parseMusicalKey('xyz')).toBeNull();
  });

  it('formats keys in the same US style', () => {
    expect(formatMusicalKey({ root: 10, minor: false })).toBe('Bb');
    expect(formatMusicalKey({ root: 0, minor: true })).toBe('Cm');
    expect(formatMusicalKey(null)).toBeNull();
  });
});

describe('chart round trip', () => {
  it('uses musical_key when a song has no chart yet', () => {
    const song = rowToSong({ id: 's1', title: 'Chameleon', musical_key: 'Bm', chart: null });
    expect(song.key).toEqual({ root: 11, minor: true });
    expect(song.sections).toHaveLength(1);
    expect(hasChart({ chart: null })).toBe(false);
  });

  it('keeps chords, key and spelling through songs.chart', () => {
    let song = newSong({ root: 0, minor: true });
    const c = { s: 0, r: 0, b: 0 };
    song = addTone(song, c, 8, false).song; // Ab in Cm
    song = setQuality(song, c, '7').song;
    const chart = songToChart(song);
    expect(hasChart({ chart })).toBe(true);

    const back = rowToSong({ id: song.id, title: 'x', musical_key: 'Cm', chart: JSON.parse(JSON.stringify(chart)) });
    const tok = back.sections[0]!.rows[0]![0]!.tokens[0]!;
    expect(tok.type === 'chord' && chordName(tok, back)).toBe('Ab7');

    const inDm = changeKey(back, { root: 2, minor: true });
    const moved = inDm.sections[0]!.rows[0]![0]!.tokens[0]!;
    expect(moved.type === 'chord' && chordName(moved, inDm)).toBe('B7'); // EU: Bb is written B
  });
});
