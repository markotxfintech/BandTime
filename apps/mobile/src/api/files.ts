// BandTime Band File Management API — Storage + Metadata + Event Attachments
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { supabase } from '@/lib/supabase';
import { classifyBandFile, sanitizeStorageFileName } from '@/lib/files';
import type { BandFile } from '@/types/database';

const BAND_FILES_BUCKET = 'band-files';

export async function fetchBandFiles(bandId: string): Promise<BandFile[]> {
  const { data, error } = await supabase
    .from('band_files')
    .select('*')
    .eq('band_id', bandId)
    .neq('approval_status', 'rejected')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as BandFile[];
}

export async function setBandMemberFileUploadsAllowed(
  bandId: string,
  allowed: boolean
): Promise<void> {
  const { error } = await supabase
    .from('bands')
    .update({ allow_member_file_uploads: allowed })
    .eq('id', bandId);
  if (error) throw error;
}

export interface UploadBandFileParams {
  bandId: string;
  uploadedBy: string;
  uri: string;
  name: string;
  mimeType?: string | null;
  sizeBytes?: number | null;
  isAdmin: boolean;
  /** When replacing an existing file of the same name, pass the existing BandFile row. */
  replaceExistingFile?: BandFile | null;
  /** Explicit version number when creating an incremental version (e.g. 2, 3...). */
  version?: number;
}

export async function uploadBandFile(params: UploadBandFileParams): Promise<BandFile> {
  const classified = classifyBandFile(params.name, params.mimeType);
  if (!classified) {
    throw new Error(
      'Unsupported file type. Allowed: Document (PDF, DOCX), Photo (JPEG, PNG, HEIC), Audio (MP3, WAV, FLAC), Video (MPEG, MP4, MOV).'
    );
  }

  const response = await fetch(params.uri);
  const arrayBuffer = await response.arrayBuffer();
  const actualSize = params.sizeBytes ?? arrayBuffer.byteLength;

  const uniquePrefix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const safeFile = sanitizeStorageFileName(params.name);
  const storagePath = `${params.bandId}/${uniquePrefix}_${safeFile}`;

  const { error: uploadErr } = await supabase.storage
    .from(BAND_FILES_BUCKET)
    .upload(storagePath, arrayBuffer, {
      contentType: classified.mimeType,
      upsert: false,
    });
  if (uploadErr) throw uploadErr;

  if (params.replaceExistingFile) {
    const oldPath = params.replaceExistingFile.storage_path;
    const nextVersion = (params.replaceExistingFile.version || 1) + 1;

    const { data, error: updErr } = await supabase
      .from('band_files')
      .update({
        name: params.name.trim(),
        file_category: classified.category,
        file_extension: classified.extension,
        mime_type: classified.mimeType,
        file_size_bytes: actualSize,
        storage_path: storagePath,
        version: nextVersion,
        approval_status: 'approved',
        uploaded_by: params.uploadedBy,
        approved_by: params.uploadedBy,
        approved_at: new Date().toISOString(),
      })
      .eq('id', params.replaceExistingFile.id)
      .select('*')
      .single();

    if (updErr) {
      // Best-effort cleanup of newly uploaded object if DB update fails
      await supabase.storage.from(BAND_FILES_BUCKET).remove([storagePath]);
      throw updErr;
    }

    if (oldPath && oldPath !== storagePath) {
      await supabase.storage.from(BAND_FILES_BUCKET).remove([oldPath]);
    }
    return data as BandFile;
  }

  const { data, error: insErr } = await supabase
    .from('band_files')
    .insert({
      band_id: params.bandId,
      name: params.name.trim(),
      file_category: classified.category,
      file_extension: classified.extension,
      mime_type: classified.mimeType,
      file_size_bytes: actualSize,
      storage_path: storagePath,
      version: params.version ?? 1,
      approval_status: params.isAdmin ? 'approved' : 'pending',
      uploaded_by: params.uploadedBy,
      approved_by: params.isAdmin ? params.uploadedBy : null,
      approved_at: params.isAdmin ? new Date().toISOString() : null,
    })
    .select('*')
    .single();

  if (insErr) {
    await supabase.storage.from(BAND_FILES_BUCKET).remove([storagePath]);
    throw insErr;
  }

  return data as BandFile;
}

export async function renameBandFile(fileId: string, newName: string): Promise<BandFile> {
  const trimmed = newName.trim();
  if (!trimmed) throw new Error('File name cannot be empty.');
  const { data, error } = await supabase
    .from('band_files')
    .update({ name: trimmed })
    .eq('id', fileId)
    .select('*')
    .single();
  if (error) throw error;
  return data as BandFile;
}

export async function reviewBandFile(
  fileId: string,
  decision: 'approved' | 'rejected',
  reviewerId: string
): Promise<BandFile> {
  const { data, error } = await supabase
    .from('band_files')
    .update({
      approval_status: decision,
      approved_by: reviewerId,
      approved_at: new Date().toISOString(),
    })
    .eq('id', fileId)
    .select('*')
    .single();
  if (error) throw error;
  return data as BandFile;
}

export async function deleteBandFile(file: BandFile): Promise<void> {
  const { error } = await supabase.from('band_files').delete().eq('id', file.id);
  if (error) throw error;
  if (file.storage_path) {
    await supabase.storage.from(BAND_FILES_BUCKET).remove([file.storage_path]);
  }
}

export async function shareBandFile(file: BandFile): Promise<void> {
  const { data, error } = await supabase.storage
    .from(BAND_FILES_BUCKET)
    .createSignedUrl(file.storage_path, 120);
  if (error || !data?.signedUrl) {
    throw error ?? new Error('Could not generate download link.');
  }

  const safeName = sanitizeStorageFileName(file.name);
  const targetDir = FileSystem.cacheDirectory ?? FileSystem.documentDirectory ?? '';
  const localUri = `${targetDir}${safeName}`;

  const downloaded = await FileSystem.downloadAsync(data.signedUrl, localUri);
  if (downloaded.status < 200 || downloaded.status >= 300) {
    throw new Error(`Could not download file (HTTP ${downloaded.status}).`);
  }

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('Native sharing is not available on this device.');
  }

  await Sharing.shareAsync(downloaded.uri, {
    mimeType: file.mime_type,
    dialogTitle: `Share ${file.name}`,
  });
}

// =========================================================================
// Event <-> File Attachments
// =========================================================================

export async function fetchEventFiles(eventId: string): Promise<BandFile[]> {
  const { data, error } = await supabase
    .from('event_files')
    .select('attached_at, file:band_files!inner(*)')
    .eq('event_id', eventId)
    .order('attached_at', { ascending: true });
  if (error) throw error;
  return (data ?? [])
    .map((row) => {
      const f = Array.isArray(row.file) ? row.file[0] : row.file;
      return f as BandFile | undefined;
    })
    .filter((f): f is BandFile => Boolean(f));
}

export async function fetchEventFileCounts(eventIds: string[]): Promise<Record<string, number>> {
  const uniqueIds = Array.from(new Set(eventIds.filter(Boolean)));
  if (uniqueIds.length === 0) return {};
  const { data, error } = await supabase
    .from('event_files')
    .select('event_id')
    .in('event_id', uniqueIds);
  if (error) throw error;
  const counts: Record<string, number> = {};
  for (const row of (data ?? []) as { event_id: string }[]) {
    counts[row.event_id] = (counts[row.event_id] ?? 0) + 1;
  }
  return counts;
}

export async function setEventAttachedFiles(params: {
  bandId: string;
  eventId: string;
  fileIds: string[];
  attachedBy: string;
}): Promise<void> {
  const { error: delErr } = await supabase
    .from('event_files')
    .delete()
    .eq('event_id', params.eventId);
  if (delErr) throw delErr;

  const uniqueIds = Array.from(new Set(params.fileIds));
  if (uniqueIds.length === 0) return;

  const rows = uniqueIds.map((fileId) => ({
    band_id: params.bandId,
    event_id: params.eventId,
    file_id: fileId,
    attached_by: params.attachedBy,
  }));

  const { error: insErr } = await supabase.from('event_files').insert(rows);
  if (insErr) throw insErr;
}
