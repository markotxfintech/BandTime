// Pure input auto-formatting & DD/MM/YYYY <-> YYYY-MM-DD conversion helpers (unit-tested in Node)

/**
 * Auto-formats typed time digits into HH:MM as the user types.
 * Example: "1923" -> "19:23", "093" -> "09:3", "19" -> "19"
 */
export function formatTimeInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}:${digits.slice(2)}`;
}

/**
 * Auto-formats typed date digits into DD/MM/YYYY as the user types.
 * Example: "12122026" -> "12/12/2026", "0503" -> "05/03"
 */
export function formatDateInputDMY(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/**
 * Converts ISO date "YYYY-MM-DD" to display format "DD/MM/YYYY".
 * Returns input unchanged if not a standard ISO date.
 */
export function isoToDisplayDMY(iso: string): string {
  const m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

/**
 * Converts display date "DD/MM/YYYY" (or already-ISO "YYYY-MM-DD") to ISO "YYYY-MM-DD".
 * Returns null if incomplete or invalid.
 */
export function displayDMYToIso(input: string): string | null {
  const trimmed = input.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const m = trimmed.match(/^(\d{2})[/.\-\s](\d{2})[/.\-\s](\d{4})$/);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1900 || year > 2100) {
    return null;
  }
  return `${m[3]}-${m[2]}-${m[1]}`;
}
