// SuBeato data model + pure editing operations (PRD §4).
// root/bass are chromatic indices 0–11 so transpose and EU/US are just lookups.

export type Notation = 'EU' | 'US';

export type ChordToken = {
  type: 'chord';
  root: number;
  quality: string;
  bass: number | null;
  rootAcc?: Acc; // manual enharmonic override (long press)
  bassAcc?: Acc;
};
export type SongKey = { root: number; minor: boolean };
export type Token = ChordToken | { type: 'dot' } | { type: 'repeat_prev' };
export type Bar = { tokens: Token[] };
export type SectionType = 'In' | 'Ver' | 'Pre' | 'Ch' | 'Br' | 'Solo' | 'Out';
export type Section = { id: string; type: SectionType; repeat: number; rows: Bar[][] };

export type Song = {
  id: string;
  title: string;
  notation: Notation;
  key: SongKey | null;
  /** 'roman' = Nashville-style degrees (I, bIII, V7…) relative to the key. */
  display?: 'abc' | 'roman';
  transposeOffset: number;
  updatedAt: string;
  sections: Section[];
};

/** Position of the bar currently being edited. */
export type Cursor = { s: number; r: number; b: number };

export const SECTION_TYPES: SectionType[] = ['In', 'Ver', 'Pre', 'Ch', 'Br', 'Solo', 'Out'];
export const SECTION_LABELS: Record<SectionType, string> = {
  In: 'Intro',
  Ver: 'Verse',
  Pre: 'Pre-Chorus',
  Ch: 'Chorus',
  Br: 'Bridge',
  Solo: 'Solo',
  Out: 'Outro',
};

export const QUALITIES = ['m', '7', 'm7', 'maj7', 'm-5', 'dim', 'aug', 'sus4', 'sus2', '6', 'add9'];

// ---------- Note spelling (enharmonics) ----------
// Black keys can be spelled as sharp or flat. Default comes from the song key
// (Cm → flats, so G# shows as Ab); a long press on a black key flips one chord.

export type Acc = '#' | 'b';
const BLACK = new Set([1, 3, 6, 8, 10]);
export const isBlack = (n: number) => BLACK.has(mod12(n));
const DEFAULT_ACC: Record<number, Acc> = { 1: '#', 3: 'b', 6: '#', 8: '#', 10: 'b' };
const NATURALS: Record<Notation, Record<number, string>> = {
  EU: { 0: 'C', 2: 'D', 4: 'E', 5: 'F', 7: 'G', 9: 'A', 11: 'H' },
  US: { 0: 'C', 2: 'D', 4: 'E', 5: 'F', 7: 'G', 9: 'A', 11: 'B' },
};
const SHARPS: Record<number, string> = { 1: 'C#', 3: 'D#', 6: 'F#', 8: 'G#', 10: 'A#' };
const FLATS: Record<Notation, Record<number, string>> = {
  EU: { 1: 'Db', 3: 'Eb', 6: 'Gb', 8: 'Ab', 10: 'B' },
  US: { 1: 'Db', 3: 'Eb', 6: 'Gb', 8: 'Ab', 10: 'Bb' },
};

export function mod12(n: number) {
  return ((n % 12) + 12) % 12;
}

/** Which accidental a key prefers (by its key signature); null = no preference (C / Am). */
export function keyAcc(key: SongKey | null, transpose = 0): Acc | null {
  if (!key) return null;
  const major = mod12(key.root + (key.minor ? 3 : 0) + transpose);
  if (major === 0) return null;
  return [5, 10, 3, 8, 1].includes(major) ? 'b' : '#';
}

export function noteName(n: number, notation: Notation, acc: Acc | null = null): string {
  const pc = mod12(n);
  if (!isBlack(pc)) return NATURALS[notation][pc]!;
  return ((acc ?? DEFAULT_ACC[pc]) === '#' ? SHARPS[pc] : FLATS[notation][pc])!;
}

export const keyName = (key: SongKey, notation: Notation) =>
  noteName(key.root, notation, keyAcc(key)) + (key.minor ? 'm' : '');

/** Effective accidental for a note, honoring a per-chord override only when not transposed. */
function accFor(note: number, override: Acc | undefined, song: Song, transpose: number): Acc | null {
  if (transpose === 0 && override) return override;
  // Minor keys: the raised 7th (leading tone) is always a sharp, e.g. C# in Dm, F# in Gm.
  if (song.key?.minor && mod12(note - song.key.root) === 11) return '#';
  return keyAcc(song.key, transpose);
}

// ---------- Roman numerals (Nashville) ----------
const ROMAN_NAT: Record<number, string> = { 0: 'I', 2: 'II', 4: 'III', 5: 'IV', 7: 'V', 9: 'VI', 11: 'VII' };
const ROMAN_FLAT: Record<number, string> = { 1: 'bII', 3: 'bIII', 6: 'bV', 8: 'bVI', 10: 'bVII' };
const ROMAN_SHARP: Record<number, string> = { 1: '#I', 3: '#II', 6: '#IV', 8: '#V', 10: '#VI' };
/** Default for chromatic degrees: flats, except #IV. */
const romanDefaultAcc = (deg: number): Acc => (deg === 6 ? '#' : 'b');

export const tonic = (song: Song) => song.key?.root ?? 0;

/** Degree name of a scale step 0–11 above the tonic. */
export function romanName(deg: number, acc: Acc | null = null): string {
  const d = mod12(deg);
  if (!isBlack(d)) return ROMAN_NAT[d]!;
  return ((acc ?? romanDefaultAcc(d)) === '#' ? ROMAN_SHARP[d] : ROMAN_FLAT[d])!;
}

/** Accidental currently shown for a note (used by the long-press flip). */
function shownAcc(note: number, override: Acc | undefined, song: Song): Acc {
  if (song.display === 'roman') return override ?? romanDefaultAcc(mod12(note - tonic(song)));
  return accFor(note, override, song, 0) ?? DEFAULT_ACC[mod12(note)]!;
}

export function chordName(c: ChordToken, song: Song, transpose = 0) {
  if (song.display === 'roman') {
    // Degrees don't change with transposition — that's the point.
    const t = tonic(song);
    return (
      romanName(c.root - t, c.rootAcc) + c.quality + (c.bass === null ? '' : '/' + romanName(c.bass - t, c.bassAcc))
    );
  }
  const n = song.notation;
  return (
    noteName(c.root + transpose, n, accFor(c.root, c.rootAcc, song, transpose)) +
    c.quality +
    (c.bass === null ? '' : '/' + noteName(c.bass + transpose, n, accFor(c.bass, c.bassAcc, song, transpose)))
  );
}

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

const emptyBar = (): Bar => ({ tokens: [] });

export const newSection = (type: SectionType = 'Ver'): Section => ({
  id: uid(),
  type,
  repeat: 1,
  rows: [[emptyBar()]],
});

export const newSong = (key: SongKey | null = null): Song => ({
  id: uid(),
  title: 'Nova pesma',
  notation: 'EU',
  key,
  transposeOffset: 0,
  updatedAt: new Date().toISOString(),
  sections: [newSection('Ver')],
});

export const lastCursor = (song: Song): Cursor => {
  const s = song.sections.length - 1;
  const r = song.sections[s]!.rows.length - 1;
  return { s, r, b: song.sections[s]!.rows[r]!.length - 1 };
};

/** Segments of a bar with proportional weights: weight = 1 + following dots. */
export function barSegments(bar: Bar, song: Song, transpose = 0) {
  const out: { label: string; weight: number }[] = [];
  for (const t of bar.tokens) {
    if (t.type === 'chord') out.push({ label: chordName(t, song, transpose), weight: 1 });
    else if (t.type === 'dot' && out.length) out[out.length - 1]!.weight += 1;
    else if (t.type === 'repeat_prev') out.push({ label: '%', weight: 1 });
  }
  return out;
}

export function songKey(song: Song): string {
  if (song.key) return keyName(song.key, song.notation);
  for (const sec of song.sections)
    for (const row of sec.rows)
      for (const bar of row)
        for (const t of bar.tokens)
          if (t.type === 'chord') return chordName({ ...t, quality: t.quality === 'm' ? 'm' : '', bass: null }, song);
  return '—';
}

export function songToText(song: Song): string {
  const lines = [song.title, ''];
  for (const sec of song.sections) {
    lines.push(`[${SECTION_LABELS[sec.type]}]${sec.repeat > 1 ? ' x' + sec.repeat : ''}`);
    for (const row of sec.rows) {
      const bars = row.map((bar) => {
        const parts: string[] = [];
        for (const t of bar.tokens) {
          if (t.type === 'chord') parts.push(chordName(t, song, song.transposeOffset));
          else if (t.type === 'dot') parts.push('_');
          else parts.push('%');
        }
        return ' ' + (parts.join(' ') || ' ') + ' ';
      });
      lines.push('|' + bars.join('|') + '|');
    }
    lines.push('');
  }
  return lines.join('\n').trim() + '\n';
}

// ---------- Editing ops: (song, cursor, ...) -> [song, cursor] ----------
// Songs are small, so we deep-clone on every edit to keep things dead simple.

type Result = { song: Song; cursor: Cursor };
const clone = (song: Song): Song => JSON.parse(JSON.stringify(song));
const barAt = (song: Song, c: Cursor): Bar => song.sections[c.s]!.rows[c.r]![c.b]!;
const lastChord = (bar: Bar): ChordToken | null => {
  for (let i = bar.tokens.length - 1; i >= 0; i--) {
    const t = bar.tokens[i]!;
    if (t.type === 'chord') return t;
  }
  return null;
};

export function addTone(song: Song, c: Cursor, root: number, asBass: boolean): Result {
  const next = clone(song);
  const bar = barAt(next, c);
  const last = lastChord(bar);
  if (asBass && last) {
    last.bass = root;
    delete last.bassAcc;
  } else {
    bar.tokens = bar.tokens.filter((t) => t.type !== 'repeat_prev');
    bar.tokens.push({ type: 'chord', root, quality: '', bass: null });
  }
  return { song: next, cursor: c };
}

/** Sets quality on the last chord; tapping the same quality again clears it. */
export function setQuality(song: Song, c: Cursor, q: string): Result {
  const next = clone(song);
  const last = lastChord(barAt(next, c));
  if (last) last.quality = last.quality === q ? '' : q;
  return { song: next, cursor: c };
}

export function addDot(song: Song, c: Cursor): Result {
  const next = clone(song);
  const bar = barAt(next, c);
  if (lastChord(bar)) bar.tokens.push({ type: 'dot' });
  return { song: next, cursor: c };
}

/** "| Takt": close current bar and open a new empty one right after it. */
export function addBar(song: Song, c: Cursor): Result {
  const next = clone(song);
  next.sections[c.s]!.rows[c.r]!.splice(c.b + 1, 0, emptyBar());
  return { song: next, cursor: { ...c, b: c.b + 1 } };
}

/** "%": current bar (if empty) or a new bar becomes repeat-previous, then a fresh bar opens. */
export function addRepeatBar(song: Song, c: Cursor): Result {
  let cur = c;
  let next = clone(song);
  if (barAt(next, cur).tokens.length) ({ song: next, cursor: cur } = addBar(next, cur));
  barAt(next, cur).tokens = [{ type: 'repeat_prev' }];
  return addBar(next, cur);
}

/** "↵ Novi red": next phrase starts on a new row in the same section. */
export function newRow(song: Song, c: Cursor): Result {
  const next = clone(song);
  const rows = next.sections[c.s]!.rows;
  const row = rows[c.r]!;
  // If we're sitting on an empty bar, move it down instead of leaving it behind.
  const moved = row[c.b]!.tokens.length === 0 && row.length > 1 ? row.splice(c.b, 1) : [emptyBar()];
  rows.splice(c.r + 1, 0, moved);
  return { song: next, cursor: { s: c.s, r: c.r + 1, b: 0 } };
}

/** Section key: retypes an untouched section, otherwise starts a new one after the current. */
export function addSection(song: Song, c: Cursor, type: SectionType): Result {
  const next = clone(song);
  const sec = next.sections[c.s]!;
  const untouched = sec.rows.length === 1 && sec.rows[0]!.length === 1 && sec.rows[0]![0]!.tokens.length === 0;
  if (untouched) {
    sec.type = type;
    return { song: next, cursor: { s: c.s, r: 0, b: 0 } };
  }
  next.sections.splice(c.s + 1, 0, newSection(type));
  return { song: next, cursor: { s: c.s + 1, r: 0, b: 0 } };
}

/** Token backspace: bass → quality → last token → empty bar. */
export function backspace(song: Song, c: Cursor): Result {
  const next = clone(song);
  const bar = barAt(next, c);
  const lastTok = bar.tokens[bar.tokens.length - 1];
  if (lastTok) {
    if (lastTok.type === 'chord' && lastTok.bass !== null) {
      lastTok.bass = null;
      delete lastTok.bassAcc;
    }
    else if (lastTok.type === 'chord' && lastTok.quality) lastTok.quality = '';
    else bar.tokens.pop();
    return { song: next, cursor: c };
  }
  // Empty bar: remove it and step back (never remove the very last bar of the song).
  const before = allCursors(next);
  if (before.length <= 1) return { song: next, cursor: c };
  const idx = before.findIndex((p) => p.s === c.s && p.r === c.r && p.b === c.b);
  const sec = next.sections[c.s]!;
  sec.rows[c.r]!.splice(c.b, 1);
  if (sec.rows[c.r]!.length === 0) sec.rows.splice(c.r, 1);
  if (sec.rows.length === 0) next.sections.splice(c.s, 1);
  const after = allCursors(next);
  return { song: next, cursor: after[Math.max(0, idx - 1)] ?? lastCursor(next) };
}

function allCursors(song: Song): Cursor[] {
  const out: Cursor[] = [];
  song.sections.forEach((sec, s) => sec.rows.forEach((row, r) => row.forEach((_, b) => out.push({ s, r, b }))));
  return out;
}

/** Long press on a black key: flip sharp/flat of the note just entered (bass first). */
export function flipSpelling(song: Song, c: Cursor): Result {
  const next = clone(song);
  const last = lastChord(barAt(next, c));
  if (!last) return { song: next, cursor: c };
  const flip = (n: number, cur: Acc | undefined): Acc => (shownAcc(n, cur, song) === '#' ? 'b' : '#');
  // A note is "black" relative to what's shown: the letter, or the degree in roman mode.
  const black = (n: number) => isBlack(song.display === 'roman' ? n - tonic(song) : n);
  if (last.bass !== null && black(last.bass)) last.bassAcc = flip(last.bass, last.bassAcc);
  else if (black(last.root)) last.rootAcc = flip(last.root, last.rootAcc);
  return { song: next, cursor: c };
}

/**
 * Changing the key rewrites the chart: every chord moves by the same interval
 * (Cm → Dm: Cm Ab G7 → Dm Bb A7). Spelling then follows the new key.
 * Without a previous key we only set it, nothing moves.
 */
export function changeKey(song: Song, key: SongKey | null): Song {
  const next = clone(song);
  next.key = key;
  if (!song.key || !key) return next;
  const d = mod12(key.root - song.key.root);
  if (d === 0) return next;
  for (const sec of next.sections)
    for (const row of sec.rows)
      for (const bar of row)
        for (const t of bar.tokens)
          if (t.type === 'chord') {
            t.root = mod12(t.root + d);
            if (t.bass !== null) t.bass = mod12(t.bass + d);
            delete t.rootAcc;
            delete t.bassAcc;
          }
  return next;
}

export function cycleRepeat(song: Song, s: number): Song {
  const next = clone(song);
  const sec = next.sections[s];
  if (sec) sec.repeat = (sec.repeat % 4) + 1;
  return next;
}
