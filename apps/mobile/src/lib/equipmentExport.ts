function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatCategoryLabel(category: string): string {
  const map: Record<string, string> = {
    instruments: 'Instruments',
    amplifiers: 'Amplifiers',
    audio_equipment: 'Audio Equipment',
    effects: 'Effects',
    accessories: 'Accessories',
    lighting: 'Lighting',
  };
  return map[category] ?? category.replace(/_/g, ' ');
}

function formatConditionLabel(condition?: string | null): string {
  if (!condition) return '—';
  return condition
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export interface ExportableEquipmentItem {
  name: string;
  category: string;
  ownershipLabel?: string | null;
  color?: string | null;
  quantity?: number | null;
  condition?: string | null;
  weightKg?: number | null;
  serialNumber?: string | null;
  estimatedValue?: number | null;
  currency?: string | null;
  notes?: string | null;
}

export interface ExportableEquipmentGroup {
  name: string;
  bandName?: string | null;
  eventTitle?: string | null;
  notes?: string | null;
}

const SHARED_STYLES = `
  * { box-sizing: border-box; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    color: #161522;
    margin: 0;
    padding: 32px;
    background: #ffffff;
  }
  .header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    border-bottom: 2px solid #161522;
    padding-bottom: 16px;
    margin-bottom: 24px;
  }
  .brand {
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: #0e7490;
    margin-bottom: 6px;
  }
  h1 {
    font-size: 24px;
    font-weight: 800;
    margin: 0 0 6px 0;
    color: #11101d;
  }
  .subtitle {
    font-size: 13px;
    color: #525066;
    margin: 0;
  }
  .badge-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 10px;
  }
  .badge {
    display: inline-block;
    padding: 4px 10px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 700;
    background: #f1f0f7;
    color: #2b2940;
    border: 1px solid #d7d5e4;
  }
  .meta-date {
    font-size: 11px;
    color: #6b6880;
    text-align: right;
  }
  .summary-grid {
    display: flex;
    gap: 12px;
    margin-bottom: 22px;
  }
  .summary-card {
    flex: 1;
    border: 1px solid #d7d5e4;
    border-radius: 10px;
    padding: 12px 14px;
    background: #f8f8fc;
  }
  .summary-label {
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: #6b6880;
    margin-bottom: 4px;
  }
  .summary-value {
    font-size: 18px;
    font-weight: 800;
    color: #11101d;
  }
  .spec-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
    margin-bottom: 22px;
  }
  .spec-box {
    border: 1px solid #e1dfec;
    border-radius: 10px;
    padding: 12px 14px;
    background: #fbfbfe;
  }
  .spec-label {
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: #6b6880;
    margin-bottom: 4px;
  }
  .spec-val {
    font-size: 15px;
    font-weight: 700;
    color: #161522;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 20px;
    font-size: 12px;
  }
  th {
    text-align: left;
    padding: 9px 10px;
    background: #161522;
    color: #ffffff;
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }
  td {
    padding: 9px 10px;
    border-bottom: 1px solid #e4e2ef;
    vertical-align: top;
    color: #1f1e2e;
  }
  tr:nth-child(even) td {
    background: #faf9fd;
  }
  .num { text-align: right; white-space: nowrap; }
  .notes-box {
    border: 1px solid #e1dfec;
    border-radius: 10px;
    padding: 14px;
    background: #fbfbfe;
    margin-top: 12px;
  }
  .notes-title {
    font-size: 11px;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: #525066;
    margin: 0 0 6px 0;
  }
  .notes-body {
    font-size: 13px;
    line-height: 1.5;
    color: #1f1e2e;
    margin: 0;
    white-space: pre-wrap;
  }
  .footer {
    margin-top: 28px;
    padding-top: 12px;
    border-top: 1px solid #e4e2ef;
    font-size: 10px;
    color: #7c7991;
    display: flex;
    justify-content: space-between;
  }
`;

/**
 * Generates a print-ready HTML sheet for a single equipment item (suitable for ATA Carnet / insurance / load-in).
 */
export function buildSingleEquipmentPdfHtml(
  item: ExportableEquipmentItem,
  exportedDate = new Date().toISOString().slice(0, 10)
): string {
  const qty = Math.max(1, item.quantity ?? 1);
  const weightText =
    item.weightKg != null && Number.isFinite(Number(item.weightKg))
      ? `${Number(item.weightKg).toFixed(1)} kg${qty > 1 ? ` (${(Number(item.weightKg) * qty).toFixed(1)} kg total)` : ''}`
      : '—';
  const valueText =
    item.estimatedValue != null && Number.isFinite(Number(item.estimatedValue))
      ? `${escapeHtml(item.currency || 'EUR')} ${Number(item.estimatedValue).toLocaleString()}`
      : '—';
  const serialText = item.serialNumber?.trim() ? escapeHtml(item.serialNumber.trim()) : '—';
  const colorText = item.color?.trim() ? escapeHtml(item.color.trim()) : '—';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(item.name)} — BandTime Equipment Sheet</title>
  <style>${SHARED_STYLES}</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">BandTime • Equipment Sheet</div>
      <h1>${escapeHtml(item.name)}</h1>
      <div class="badge-row">
        <span class="badge">${escapeHtml(formatCategoryLabel(item.category))}</span>
        ${item.ownershipLabel ? `<span class="badge">${escapeHtml(item.ownershipLabel)}</span>` : ''}
        <span class="badge">Condition: ${escapeHtml(formatConditionLabel(item.condition))}</span>
      </div>
    </div>
    <div class="meta-date">
      Exported ${escapeHtml(exportedDate)}
    </div>
  </div>

  <div class="spec-grid">
    <div class="spec-box">
      <div class="spec-label">Quantity</div>
      <div class="spec-val">${qty}</div>
    </div>
    <div class="spec-box">
      <div class="spec-label">Weight</div>
      <div class="spec-val">${weightText}</div>
    </div>
    <div class="spec-box">
      <div class="spec-label">Serial Number</div>
      <div class="spec-val">${serialText}</div>
    </div>
    <div class="spec-box">
      <div class="spec-label">Estimated Value</div>
      <div class="spec-val">${valueText}</div>
    </div>
    <div class="spec-box">
      <div class="spec-label">Color / Finish</div>
      <div class="spec-val">${colorText}</div>
    </div>
    <div class="spec-box">
      <div class="spec-label">Condition</div>
      <div class="spec-val">${escapeHtml(formatConditionLabel(item.condition))}</div>
    </div>
  </div>

  ${
    item.notes?.trim()
      ? `<div class="notes-box">
           <div class="notes-title">Notes</div>
           <p class="notes-body">${escapeHtml(item.notes.trim())}</p>
         </div>`
      : ''
  }

  <div class="footer">
    <span>Generated by BandTime</span>
    <span>${escapeHtml(item.name)}</span>
  </div>
</body>
</html>`;
}

/**
 * Generates a print-ready HTML manifest for an Equipment Group (rig combo / ATA Carnet / load-in list).
 */
export function buildEquipmentGroupPdfHtml(
  group: ExportableEquipmentGroup,
  items: ExportableEquipmentItem[],
  exportedDate = new Date().toISOString().slice(0, 10)
): string {
  let totalUnits = 0;
  let totalWeight = 0;
  const totalsByCurrency = new Map<string, number>();

  for (const item of items) {
    const qty = Math.max(1, item.quantity ?? 1);
    totalUnits += qty;
    if (item.weightKg != null && Number.isFinite(Number(item.weightKg))) {
      totalWeight += Number(item.weightKg) * qty;
    }
    if (item.estimatedValue != null && Number.isFinite(Number(item.estimatedValue))) {
      const cur = (item.currency || 'EUR').toUpperCase();
      totalsByCurrency.set(cur, (totalsByCurrency.get(cur) ?? 0) + Number(item.estimatedValue));
    }
  }

  const valueSummary =
    totalsByCurrency.size > 0
      ? Array.from(totalsByCurrency.entries())
          .map(([cur, val]) => `${escapeHtml(cur)} ${val.toLocaleString()}`)
          .join(' + ')
      : '—';

  const rowsHtml =
    items.length === 0
      ? `<tr><td colspan="7" style="text-align:center;color:#6b6880;">No equipment items in this group.</td></tr>`
      : items
          .map((item, idx) => {
            const qty = Math.max(1, item.quantity ?? 1);
            const wt =
              item.weightKg != null && Number.isFinite(Number(item.weightKg))
                ? `${(Number(item.weightKg) * qty).toFixed(1)} kg`
                : '—';
            const val =
              item.estimatedValue != null && Number.isFinite(Number(item.estimatedValue))
                ? `${escapeHtml(item.currency || 'EUR')} ${Number(item.estimatedValue).toLocaleString()}`
                : '—';
            return `<tr>
              <td>${idx + 1}</td>
              <td>
                <strong>${escapeHtml(item.name)}</strong>
                ${item.color?.trim() ? `<div style="font-size:11px;color:#6b6880;">${escapeHtml(item.color.trim())}</div>` : ''}
                ${item.notes?.trim() ? `<div style="font-size:11px;color:#525066;margin-top:2px;">${escapeHtml(item.notes.trim())}</div>` : ''}
              </td>
              <td>${escapeHtml(formatCategoryLabel(item.category))}</td>
              <td class="num">${qty}</td>
              <td>${item.serialNumber?.trim() ? escapeHtml(item.serialNumber.trim()) : '—'}</td>
              <td class="num">${wt}</td>
              <td class="num">${val}</td>
            </tr>`;
          })
          .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(group.name)} — BandTime Equipment Manifest</title>
  <style>${SHARED_STYLES}</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">BandTime • Equipment Group Manifest</div>
      <h1>${escapeHtml(group.name)}</h1>
      <div class="badge-row">
        ${group.bandName ? `<span class="badge">Band: ${escapeHtml(group.bandName)}</span>` : '<span class="badge">Personal Rig</span>'}
        ${group.eventTitle ? `<span class="badge">Event: ${escapeHtml(group.eventTitle)}</span>` : ''}
      </div>
    </div>
    <div class="meta-date">
      Exported ${escapeHtml(exportedDate)}
    </div>
  </div>

  <div class="summary-grid">
    <div class="summary-card">
      <div class="summary-label">Items</div>
      <div class="summary-value">${items.length} (${totalUnits} unit${totalUnits === 1 ? '' : 's'})</div>
    </div>
    <div class="summary-card">
      <div class="summary-label">Total Weight</div>
      <div class="summary-value">${totalWeight.toFixed(1)} kg</div>
    </div>
    <div class="summary-card">
      <div class="summary-label">Total Value</div>
      <div class="summary-value">${valueSummary}</div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width:32px;">#</th>
        <th>Equipment</th>
        <th>Category</th>
        <th class="num">Qty</th>
        <th>Serial #</th>
        <th class="num">Weight</th>
        <th class="num">Value</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>

  ${
    group.notes?.trim()
      ? `<div class="notes-box">
           <div class="notes-title">Group Notes</div>
           <p class="notes-body">${escapeHtml(group.notes.trim())}</p>
         </div>`
      : ''
  }

  <div class="footer">
    <span>Generated by BandTime</span>
    <span>${escapeHtml(group.name)} • ${items.length} item${items.length === 1 ? '' : 's'}</span>
  </div>
</body>
</html>`;
}
