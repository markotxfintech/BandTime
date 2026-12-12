import { describe, expect, it } from 'vitest';
import {
  displayDMYToIso,
  formatDateInputDMY,
  formatTimeInput,
  isoToDisplayDMY,
} from '../src/lib/inputMasks';

describe('inputMasks', () => {
  it('auto-inserts colon while typing HH:MM', () => {
    expect(formatTimeInput('1')).toBe('1');
    expect(formatTimeInput('19')).toBe('19');
    expect(formatTimeInput('192')).toBe('19:2');
    expect(formatTimeInput('1923')).toBe('19:23');
    expect(formatTimeInput('19:2399')).toBe('19:23');
  });

  it('auto-inserts slashes while typing DD/MM/YYYY', () => {
    expect(formatDateInputDMY('12')).toBe('12');
    expect(formatDateInputDMY('121')).toBe('12/1');
    expect(formatDateInputDMY('1212')).toBe('12/12');
    expect(formatDateInputDMY('12122026')).toBe('12/12/2026');
  });

  it('converts cleanly between ISO YYYY-MM-DD and display DD/MM/YYYY', () => {
    expect(isoToDisplayDMY('2026-12-05')).toBe('05/12/2026');
    expect(displayDMYToIso('05/12/2026')).toBe('2026-12-05');
    expect(displayDMYToIso('2026-12-05')).toBe('2026-12-05');
    expect(displayDMYToIso('99/99/2026')).toBeNull();
  });
});
