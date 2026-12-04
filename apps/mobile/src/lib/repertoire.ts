// Phase 4 Repertoire, Live Stage Mode Windowing, PDF HTML Builder & Weight Helpers (Unit-Tested)
import type { Setlist, SetlistItemWithSong, WeightUnitPref } from '@/types/database';

export interface StageWindow {
  previous: SetlistItemWithSong | null;
  current: SetlistItemWithSong | null;
  nextTwo: SetlistItemWithSong[];
}

/**
 * Returns the Live Stage Now Playing window:
 * - previous: 1 song before currentIndex (dimmed readable card)
 * - current: song at currentIndex (vivid Yellow #E8E138 card)
 * - nextTwo: next 2 upcoming items (dimmed complementary readable cards)
 */
export function getStageWindow(
  items: SetlistItemWithSong[],
  currentIndex: number
): StageWindow {
  if (items.length === 0) {
    return { previous: null, current: null, nextTwo: [] };
  }
  const safeIdx = Math.max(0, Math.min(currentIndex, items.length - 1));
  return {
    previous: safeIdx > 0 ? items[safeIdx - 1] ?? null : null,
    current: items[safeIdx] ?? null,
    nextTwo: items.slice(safeIdx + 1, safeIdx + 3),
  };
}

export function formatDurationSeconds(seconds: number | null | undefined): string {
  if (!seconds || seconds <= 0) return '--:--';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function summarizeSetlistDuration(items: SetlistItemWithSong[]): {
  knownSeconds: number;
  unknownCount: number;
  formattedTotal: string;
} {
  let knownSeconds = 0;
  let unknownCount = 0;
  for (const item of items) {
    const dur = item.duration_seconds ?? item.song?.duration_seconds ?? null;
    if (dur && dur > 0) {
      knownSeconds += dur;
    } else {
      unknownCount++;
    }
  }
  const totalMins = Math.floor(knownSeconds / 60);
  const hours = Math.floor(totalMins / 60);
  const remMins = totalMins % 60;
  const formattedTotal = hours > 0 ? `${hours}h ${remMins}m` : `${totalMins} min`;
  return { knownSeconds, unknownCount, formattedTotal };
}

export function formatWeight(weightKg: number | null | undefined, unit: WeightUnitPref = 'kg'): string {
  if (weightKg === null || weightKg === undefined) return '—';
  if (unit === 'lb') {
    return `${(weightKg * 2.20462).toFixed(1)} lb`;
  }
  return `${Number(weightKg).toFixed(1)} kg`;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generates clean, high-contrast printable PDF HTML for a BandTime setlist (for expo-print).
 */
export function buildSetlistPdfHtml(
  bandName: string,
  setlist: Pick<Setlist, 'name' | 'description' | 'setlist_type'>,
  items: SetlistItemWithSong[]
): string {
  const { formattedTotal, unknownCount } = summarizeSetlistDuration(items);
  let songNum = 0;

  const rowsHtml = items
    .map((item) => {
      if (item.item_type === 'break') {
        return `<tr class="break-row"><td colspan="5">— ${escapeHtml(item.label ?? 'Break')} (${formatDurationSeconds(item.duration_seconds)}) —</td></tr>`;
      }
      songNum++;
      const title = item.song?.title ?? item.label ?? 'Untitled';
      const key = item.song?.musical_key ?? '—';
      const author = item.song?.artist ?? '—';
      const version = item.song?.version_arrangement ?? '';
      const dur = formatDurationSeconds(item.duration_seconds ?? item.song?.duration_seconds);
      const medleyBadge = item.is_medley
        ? `<span class="badge">MEDLEY${item.medley_name ? `: ${escapeHtml(item.medley_name)}` : ''}</span>`
        : '';
      const encoreBadge = item.section === 'encore' ? `<span class="badge encore">ENCORE</span>` : '';

      return `
        <tr>
          <td class="num">${songNum}</td>
          <td>
            <strong>${escapeHtml(title)}</strong> ${medleyBadge} ${encoreBadge}
            ${version ? `<div class="sub">${escapeHtml(version)}</div>` : ''}
            ${item.transition_note ? `<div class="sub">↳ ${escapeHtml(item.transition_note)}</div>` : ''}
          </td>
          <td class="key">${escapeHtml(key)}</td>
          <td>${escapeHtml(author)}</td>
          <td class="dur">${dur}</td>
        </tr>
      `;
    })
    .join('');

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    body { font-family: -apple-system, Helvetica, Arial, sans-serif; padding: 28px; color: #161421; }
    header { border-bottom: 3px solid #161421; padding-bottom: 12px; margin-bottom: 18px; }
    .band { font-size: 13px; text-transform: uppercase; letter-spacing: 1px; color: #5B5478; font-weight: 700; }
    h1 { margin: 4px 0; font-size: 28px; }
    .meta { font-size: 13px; color: #423C5C; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; }
    th { text-align: left; border-bottom: 2px solid #161421; padding: 8px 6px; font-size: 12px; text-transform: uppercase; }
    td { padding: 10px 6px; border-bottom: 1px solid #D2CEE3; font-size: 15px; vertical-align: top; }
    .num { font-weight: 700; width: 32px; }
    .key { font-weight: 800; font-size: 17px; width: 70px; }
    .dur { text-align: right; width: 64px; font-variant-numeric: tabular-nums; }
    .sub { font-size: 12px; color: #5B5478; margin-top: 2px; }
    .badge { display: inline-block; font-size: 10px; font-weight: 700; padding: 2px 6px; border-radius: 6px; background: #EEEBF7; color: #6F22D6; margin-left: 6px; }
    .encore { background: #161421; color: #E8E138; }
    .break-row td { text-align: center; font-weight: 700; background: #F7F5FC; color: #5B5478; }
    footer { margin-top: 20px; font-size: 11px; color: #5B5478; text-align: right; }
  </style>
</head>
<body>
  <header>
    <div class="band">${escapeHtml(bandName)} • BandTime Setlist</div>
    <h1>${escapeHtml(setlist.name)}</h1>
    <div class="meta">
      ${items.filter((i) => i.item_type === 'song').length} songs • Total known runtime: ${escapeHtml(formattedTotal)}${unknownCount > 0 ? ` (${unknownCount} without duration)` : ''}
    </div>
  </header>
  <table>
    <thead>
      <tr><th>#</th><th>Song</th><th>Key</th><th>Author</th><th class="dur">Time</th></tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <footer>Generated with BandTime — Plan less. Play more.</footer>
</body>
</html>`;
}
