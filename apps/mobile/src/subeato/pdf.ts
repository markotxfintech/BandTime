import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { barSegments, keyName, SECTION_LABELS, Song } from './model';

// A4 at 72 PPI.
const A4 = { width: 595, height: 842 };

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Printable A4 chart: same proportional bars as on screen, light theme for paper. */
export function songToHtml(song: Song): string {
  const t = song.display === 'roman' ? 0 : song.transposeOffset;
  const key = song.key
    ? song.display === 'roman'
      ? `Tonalitet: ${keyName(song.key, song.notation)} (I–VII)`
      : `Tonalitet: ${keyName({ ...song.key, root: song.key.root + t }, song.notation)}`
    : '';
  const sections = song.sections
    .map((sec) => {
      const rows = sec.rows
        .map(
          (row) =>
            `<div class="row">${row
              .map((bar) => {
                const segs = barSegments(bar, song, t)
                  .map((s) => `<div class="seg" style="flex:${s.weight}">${esc(s.label)}</div>`)
                  .join('');
                return `<div class="bar">${segs}</div>`;
              })
              .join('')}</div>`,
        )
        .join('');
      return `<section><h2>${SECTION_LABELS[sec.type]}${sec.repeat > 1 ? ` <span>x${sec.repeat}</span>` : ''}</h2>${rows}</section>`;
    })
    .join('');

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
  @page { size: A4; margin: 14mm; }
  body { font-family: -apple-system, Helvetica, sans-serif; color: #0B0E14; margin: 0; }
  h1 { font-size: 24px; margin: 0 0 2px; }
  .meta { color: #555; font-size: 12px; margin-bottom: 14px; }
  section { border-left: 3px solid #0284C7; padding-left: 8px; margin-bottom: 12px; break-inside: avoid; }
  h2 { font-size: 13px; color: #0284C7; margin: 0 0 4px; letter-spacing: .5px; }
  h2 span { color: #777; font-weight: 600; }
  .row { display: flex; flex-wrap: wrap; }
  .bar { width: calc(25% - 6px); margin: 3px; height: 38px; display: flex; border: 1px solid #9AA3B2; border-radius: 4px; overflow: hidden; }
  .seg { display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 16px; white-space: nowrap; }
  .seg + .seg { border-left: 1px solid #D97706; }
  footer { margin-top: 18px; font-size: 9px; color: #999; }
  </style></head><body>
  <h1>${esc(song.title)}</h1>
  <div class="meta">${esc(key)}</div>
  ${sections}
  <footer>SuBeato</footer>
  </body></html>`;
}

/** Renders the chart to an A4 PDF named after the song and opens the share sheet (Save to Files, AirDrop…). */
export async function exportPdf(song: Song) {
  const { uri } = await Print.printToFileAsync({
    html: songToHtml(song),
    ...A4,
    margins: { left: 40, right: 40, top: 40, bottom: 40 },
  });
  const name = (song.title.trim() || 'SuBeato').replace(/[\\/:*?"<>|]/g, '-');
  const share = (u: string) =>
    Sharing.shareAsync(u, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: name });

  // Try a copy named after the song; if iOS refuses access to it (seen on TestFlight builds),
  // fall back to the file expo-print created, which always passes the sharing permission check.
  let named: File | null = null;
  try {
    named = new File(Paths.cache, `${name}.pdf`);
    if (named.exists) named.delete();
    new File(uri).copy(named);
  } catch {
    named = null;
  }
  if (named) {
    try {
      await share(named.uri);
      return;
    } catch (e) {
      console.warn('[SuBeato] sharing named PDF failed, using original file', e);
    }
  }
  await share(uri);
}
