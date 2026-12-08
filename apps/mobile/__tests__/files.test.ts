import { describe, expect, it } from 'vitest';
import {
  buildIncrementalFileName,
  classifyBandFile,
  findDuplicateBandFile,
  formatFileDate,
  formatFileSize,
} from '../src/lib/files';

describe('Band File Management domain helpers', () => {
  it('classifies all 4 allowed categories and rejects unsupported formats', () => {
    expect(classifyBandFile('Stage_Plot.pdf')?.category).toBe('document');
    expect(classifyBandFile('Rider.DOCX')?.category).toBe('document');
    expect(classifyBandFile('Promo.JPG')?.category).toBe('photo');
    expect(classifyBandFile('Cover.png')?.category).toBe('photo');
    expect(classifyBandFile('Live.HEIC')?.category).toBe('photo');
    expect(classifyBandFile('Demo.mp3')?.category).toBe('audio');
    expect(classifyBandFile('Master.wav')?.category).toBe('audio');
    expect(classifyBandFile('Stem.flac')?.category).toBe('audio');
    expect(classifyBandFile('Clip.mov')?.category).toBe('video');
    expect(classifyBandFile('Show.mpeg')?.category).toBe('video');
    expect(classifyBandFile('Show.mp4')?.category).toBe('video');

    // Unsupported formats
    expect(classifyBandFile('archive.zip', 'application/zip')).toBeNull();
    expect(classifyBandFile('script.exe', 'application/octet-stream')).toBeNull();
  });

  it('detects duplicate filenames case-insensitively and ignores rejected files', () => {
    const existing = [
      { id: '1', name: 'Stage_Plot.pdf', approval_status: 'approved' as const, version: 1, storage_path: 'a' },
      { id: '2', name: 'Old_Take.mp3', approval_status: 'rejected' as const, version: 1, storage_path: 'b' },
    ];
    expect(findDuplicateBandFile(existing, 'stage_plot.pdf')?.id).toBe('1');
    expect(findDuplicateBandFile(existing, 'Old_Take.mp3')).toBeNull();
    expect(findDuplicateBandFile(existing, 'New_File.pdf')).toBeNull();
  });

  it('generates clean incremental version names preserving extensions', () => {
    const first = buildIncrementalFileName('Stage_Plot.pdf', ['Stage_Plot.pdf']);
    expect(first).toEqual({ name: 'Stage_Plot v2.pdf', version: 2 });

    const second = buildIncrementalFileName('Stage_Plot.pdf', [
      'Stage_Plot.pdf',
      'Stage_Plot v2.pdf',
    ]);
    expect(second).toEqual({ name: 'Stage_Plot v3.pdf', version: 3 });

    const fromVersioned = buildIncrementalFileName('Stage_Plot v2.pdf', [
      'Stage_Plot.pdf',
      'Stage_Plot v2.pdf',
    ]);
    expect(fromVersioned).toEqual({ name: 'Stage_Plot v3.pdf', version: 3 });
  });

  it('formats dates as DD/MM/YYYY and file sizes cleanly', () => {
    expect(formatFileDate('2026-12-07T18:30:00Z')).toMatch(/^\d{2}\/\d{2}\/2026$/);
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(2048)).toBe('2 KB');
    expect(formatFileSize(3.5 * 1024 * 1024)).toBe('3.5 MB');
  });
});
