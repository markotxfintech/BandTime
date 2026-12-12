// Bridge between BandTime `songs` rows and the SuBeato chart model.
// songs.chart (jsonb) stores { version, notation, key, display, sections }.
// songs.musical_key (text, e.g. "Em", "Bb", "F#m") stays the source for setlists / Live Stage.
import { keyName, newSection, Section, Song, SongKey } from './model';

export type SongChart = {
  version: 1;
  notation: Song['notation'];
  key: SongKey | null;
  display: 'abc' | 'roman';
  sections: Section[];
};

export type ChartSongRow = {
  id: string;
  title: string;
  musical_key: string | null;
  chart?: unknown;
  updated_at?: string | null;
  created_at?: string | null;
};

const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11, H: 11 };

/** Parses BandTime key strings: "Em", "Bb", "F#m", "Eb minor", "C major", "Hm", "Bbm". */
export function parseMusicalKey(raw: string | null | undefined): SongKey | null {
  if (!raw) return null;
  const s = raw.trim();
  const m = /^([A-Ha-h])\s*(#|b|♯|♭|is|es|s)?\s*(.*)$/.exec(s);
  if (!m) return null;
  const letter = (m[1] ?? '').toUpperCase();
  let root = LETTERS[letter];
  if (root === undefined) return null;
  const acc = m[2];
  if (acc === '#' || acc === '♯' || acc === 'is') root += 1;
  else if (acc === 'b' || acc === '♭' || acc === 'es' || acc === 's') root -= 1;
  const rest = (m[3] ?? '').trim().toLowerCase();
  const minor = rest === 'm' || rest.startsWith('min') || rest.startsWith('mol') || rest === '-';
  return { root: ((root % 12) + 12) % 12, minor };
}

/** BandTime-wide key label (US spelling, like the existing data: "Em", "Bb", "F#m"). */
export const formatMusicalKey = (key: SongKey | null): string | null => (key ? keyName(key, 'US') : null);

function isChart(v: unknown): v is SongChart {
  return !!v && typeof v === 'object' && Array.isArray((v as SongChart).sections);
}

export function rowToSong(row: ChartSongRow): Song {
  const chart = isChart(row.chart) ? row.chart : null;
  const sections = chart?.sections?.length ? chart.sections : [newSection('Ver')];
  return {
    id: row.id,
    title: row.title,
    notation: chart?.notation ?? 'EU',
    key: chart ? chart.key : parseMusicalKey(row.musical_key),
    display: chart?.display ?? 'abc',
    transposeOffset: 0,
    updatedAt: row.updated_at ?? row.created_at ?? new Date().toISOString(),
    sections,
  };
}

export function songToChart(song: Song): SongChart {
  return {
    version: 1,
    notation: song.notation,
    key: song.key,
    display: song.display ?? 'abc',
    sections: song.sections,
  };
}

export function hasChart(row: { chart?: unknown }): boolean {
  return isChart(row.chart) && row.chart.sections.some((s) => s.rows.some((r) => r.some((b) => b.tokens.length)));
}
