import type { BandFile, BandFileCategory } from '@/types/database';

export interface ClassifiedBandFile {
  category: BandFileCategory;
  extension: string;
  mimeType: string;
}

const EXTENSION_MAP = {
  // Document: PDF, DOCX
  pdf: { category: 'document', extension: 'PDF', mimeType: 'application/pdf' },
  docx: {
    category: 'document',
    extension: 'DOCX',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  },
  // Photo: JPEG, PNG, HEIC
  jpg: { category: 'photo', extension: 'JPEG', mimeType: 'image/jpeg' },
  jpeg: { category: 'photo', extension: 'JPEG', mimeType: 'image/jpeg' },
  png: { category: 'photo', extension: 'PNG', mimeType: 'image/png' },
  heic: { category: 'photo', extension: 'HEIC', mimeType: 'image/heic' },
  heif: { category: 'photo', extension: 'HEIC', mimeType: 'image/heif' },
  // Audio: MP3, WAV, FLAC
  mp3: { category: 'audio', extension: 'MP3', mimeType: 'audio/mpeg' },
  wav: { category: 'audio', extension: 'WAV', mimeType: 'audio/wav' },
  flac: { category: 'audio', extension: 'FLAC', mimeType: 'audio/flac' },
  // Video: MPEG, MOV (plus MP4/MPG aliases)
  mpeg: { category: 'video', extension: 'MPEG', mimeType: 'video/mpeg' },
  mpg: { category: 'video', extension: 'MPEG', mimeType: 'video/mpeg' },
  mp4: { category: 'video', extension: 'MP4', mimeType: 'video/mp4' },
  mov: { category: 'video', extension: 'MOV', mimeType: 'video/quicktime' },
} as const satisfies Record<string, ClassifiedBandFile>;

const EXTENSION_LOOKUP: Record<string, ClassifiedBandFile> = EXTENSION_MAP;

const MIME_FALLBACK_MAP: Record<string, ClassifiedBandFile> = {
  'application/pdf': EXTENSION_MAP.pdf,
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': EXTENSION_MAP.docx,
  'image/jpeg': EXTENSION_MAP.jpeg,
  'image/png': EXTENSION_MAP.png,
  'image/heic': EXTENSION_MAP.heic,
  'image/heif': EXTENSION_MAP.heif,
  'audio/mpeg': EXTENSION_MAP.mp3,
  'audio/mp3': EXTENSION_MAP.mp3,
  'audio/wav': EXTENSION_MAP.wav,
  'audio/x-wav': EXTENSION_MAP.wav,
  'audio/flac': EXTENSION_MAP.flac,
  'audio/x-flac': EXTENSION_MAP.flac,
  'video/mpeg': EXTENSION_MAP.mpeg,
  'video/mp4': EXTENSION_MAP.mp4,
  'video/quicktime': EXTENSION_MAP.mov,
};

export const FILE_CATEGORY_META: Record<
  BandFileCategory,
  { label: string; shortLabel: string; formatsHint: string }
> = {
  document: { label: 'Document', shortLabel: 'Docs', formatsHint: 'PDF, DOCX' },
  photo: { label: 'Photo', shortLabel: 'Photo', formatsHint: 'JPEG, PNG, HEIC' },
  audio: { label: 'Audio', shortLabel: 'Audio', formatsHint: 'MP3, WAV, FLAC' },
  video: { label: 'Video', shortLabel: 'Video', formatsHint: 'MPEG, MP4, MOV' },
};

export const DOCUMENT_PICKER_MIME_TYPES: string[] = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg',
  'image/png',
  'image/heic',
  'image/heif',
  'audio/mpeg',
  'audio/wav',
  'audio/x-wav',
  'audio/flac',
  'audio/x-flac',
  'video/mpeg',
  'video/mp4',
  'video/quicktime',
];

/**
 * Classifies a file by extension (preferred) or MIME type into one of the 4 allowed
 * BandTime categories. Returns null if the file type is not supported.
 */
export function classifyBandFile(
  filename: string,
  mimeType?: string | null
): ClassifiedBandFile | null {
  const cleanName = filename.trim();
  const dotIdx = cleanName.lastIndexOf('.');
  if (dotIdx > 0 && dotIdx < cleanName.length - 1) {
    const ext = cleanName.slice(dotIdx + 1).toLowerCase();
    const byExt = EXTENSION_LOOKUP[ext];
    if (byExt) {
      return byExt;
    }
  }
  if (mimeType) {
    const normMime = (mimeType.split(';')[0] ?? '').trim().toLowerCase();
    const byMime = MIME_FALLBACK_MAP[normMime];
    if (byMime) {
      return byMime;
    }
  }
  return null;
}

/**
 * Finds an existing active (non-rejected) band file with the same name (case-insensitive).
 */
export function findDuplicateBandFile<
  T extends Pick<BandFile, 'id' | 'name' | 'approval_status' | 'version' | 'storage_path'>,
>(existingFiles: T[], candidateName: string): T | null {
  const norm = candidateName.trim().toLowerCase();
  if (!norm) return null;
  return (
    existingFiles.find(
      (f) => f.approval_status !== 'rejected' && f.name.trim().toLowerCase() === norm
    ) ?? null
  );
}

/**
 * Splits a filename into base stem + extension (including leading dot, or empty string).
 */
export function splitFileName(fileName: string): { stem: string; ext: string } {
  const trimmed = fileName.trim();
  const dotIdx = trimmed.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx === trimmed.length - 1) {
    return { stem: trimmed, ext: '' };
  }
  return {
    stem: trimmed.slice(0, dotIdx),
    ext: trimmed.slice(dotIdx),
  };
}

/**
 * Generates the next available incremental version filename that does not collide with `existingNames`.
 * Examples:
 * - "Stage_Plot.pdf" -> "Stage_Plot v2.pdf"
 * - If "Stage_Plot v2.pdf" exists -> "Stage_Plot v3.pdf"
 * - "Stage_Plot v2.pdf" -> "Stage_Plot v3.pdf" (never "v2 v2")
 */
export function buildIncrementalFileName(
  originalName: string,
  existingNames: string[]
): { name: string; version: number } {
  const taken = new Set(existingNames.map((n) => n.trim().toLowerCase()));
  const { stem, ext } = splitFileName(originalName);
  const baseStem = stem.replace(/\s+v\d+$/i, '').trim() || stem;

  let version = 2;
  while (version < 1000) {
    const candidate = `${baseStem} v${version}${ext}`;
    if (!taken.has(candidate.toLowerCase())) {
      return { name: candidate, version };
    }
    version += 1;
  }
  return { name: `${baseStem} v${Date.now()}${ext}`, version: 2 };
}

export function formatFileDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function formatFileSize(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function sanitizeStorageFileName(fileName: string): string {
  return fileName
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 120) || 'file';
}

const POLL_FILES_MARKER_RE = /\n?\[\[bandtime_files:([^\]]*)\]\]/g;

export function encodePollAttachments(
  description: string | undefined,
  fileIds: string[]
): string | undefined {
  const clean = (description ?? '').replace(POLL_FILES_MARKER_RE, '').trim();
  const uniqueIds = Array.from(new Set(fileIds.map((id) => id.trim()).filter(Boolean)));
  if (uniqueIds.length === 0) return clean || undefined;
  const marker = `[[bandtime_files:${uniqueIds.join(',')}]]`;
  return clean ? `${clean}\n${marker}` : marker;
}

export function decodePollAttachments(description: string | null | undefined): {
  cleanDescription: string | null;
  fileIds: string[];
} {
  if (!description) return { cleanDescription: null, fileIds: [] };
  const ids: string[] = [];
  const clean = description
    .replace(POLL_FILES_MARKER_RE, (_match, raw: string) => {
      for (const part of raw.split(',')) {
        const trimmed = part.trim();
        if (trimmed && !ids.includes(trimmed)) ids.push(trimmed);
      }
      return '';
    })
    .trim();
  return {
    cleanDescription: clean || null,
    fileIds: ids,
  };
}
