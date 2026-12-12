import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { supabase } from '@/lib/supabase';
import type {
  Band,
  BandDirectoryMember,
  BandInvitation,
  BandMembershipSummary,
  BandRole,
  InvitationType,
  Profile,
  UserPreferences,
  UserPrivacySettings,
  UserPrivateContacts,
} from '@/types/database';

export async function fetchUserProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw error;
  return data as Profile | null;
}

export async function fetchUserPrivateContacts(userId: string): Promise<UserPrivateContacts | null> {
  const { data, error } = await supabase
    .from('user_private_contacts')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return data as UserPrivateContacts | null;
}

export async function fetchUserPreferences(userId: string): Promise<UserPreferences | null> {
  const { data, error } = await supabase
    .from('user_preferences')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return data as UserPreferences | null;
}

export async function fetchUserPrivacySettings(userId: string): Promise<UserPrivacySettings | null> {
  const { data, error } = await supabase
    .from('user_privacy_settings')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return data as UserPrivacySettings | null;
}

export async function fetchMyActiveBands(userId: string): Promise<BandMembershipSummary[]> {
  const { data, error } = await supabase
    .from('band_members')
    .select('id, band_id, role, status, musical_roles, band:bands!inner(*)')
    .eq('user_id', userId)
    .eq('status', 'active')
    .is('band.deleted_at', null);

  if (error) throw error;

  return (data ?? []).map((row) => ({
    member_id: row.id as string,
    band_id: row.band_id as string,
    role: row.role as BandRole,
    status: row.status as BandMembershipSummary['status'],
    musical_roles: (row.musical_roles as string[]) ?? [],
    band: (Array.isArray(row.band) ? row.band[0] : row.band) as Band,
  }));
}

export async function createBandRpc(input: {
  name: string;
  colorHex: string;
  defaultTimeZone: string;
  genres?: string[];
  description?: string;
  homeCity?: string;
  homeCountry?: string;
  defaultRehearsalLocation?: string;
}): Promise<Band> {
  const { data, error } = await supabase.rpc('create_band', {
    p_name: input.name,
    p_color_hex: input.colorHex,
    p_default_time_zone: input.defaultTimeZone,
    p_genres: input.genres ?? [],
    p_description: input.description || null,
    p_home_city: input.homeCity || null,
    p_home_country: input.homeCountry || null,
    p_default_rehearsal_location: input.defaultRehearsalLocation || null,
  });
  if (error) throw error;
  return data as Band;
}

export async function fetchBandDirectory(bandId: string): Promise<BandDirectoryMember[]> {
  const { data, error } = await supabase.rpc('get_band_member_directory', {
    p_band_id: bandId,
  });
  if (error) throw error;
  return (data ?? []) as BandDirectoryMember[];
}

export async function fetchBandInvitations(bandId: string): Promise<BandInvitation[]> {
  const { data, error } = await supabase
    .from('band_invitations')
    .select('id, band_id, invitation_type, invited_email, status, max_uses, use_count, expires_at, invited_by, created_at')
    .eq('band_id', bandId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as BandInvitation[];
}

export async function createBandInvitationRpc(input: {
  bandId: string;
  type: InvitationType;
  email?: string;
  maxUses?: number | null;
  expiresInDays?: number;
}): Promise<{ invitation_id: string; raw_token: string; expires_at: string }> {
  const { data, error } = await supabase.rpc('create_band_invitation', {
    p_band_id: input.bandId,
    p_type: input.type,
    p_email: input.email ?? null,
    p_max_uses: input.maxUses ?? null,
    p_expires_in_days: input.expiresInDays ?? 7,
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return row as { invitation_id: string; raw_token: string; expires_at: string };
}

export async function acceptBandInvitationRpc(
  rawToken: string
): Promise<{ band_id: string; member_id: string; already_member: boolean }> {
  const { data, error } = await supabase.rpc('accept_band_invitation', {
    p_raw_token: rawToken,
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return row as { band_id: string; member_id: string; already_member: boolean };
}

export async function revokeBandInvitationRpc(invitationId: string): Promise<void> {
  const { error } = await supabase.rpc('revoke_band_invitation', {
    p_invitation_id: invitationId,
  });
  if (error) throw error;
}

export async function updateMemberRoleRpc(
  bandId: string,
  targetUserId: string,
  newRole: Exclude<BandRole, 'owner'>
): Promise<void> {
  const { error } = await supabase.rpc('update_member_role', {
    p_band_id: bandId,
    p_target_user_id: targetUserId,
    p_new_role: newRole,
  });
  if (error) throw error;
}

export async function updateBandMemberAdminRpc(params: {
  bandId: string;
  targetUserId: string;
  memberTier?: 'permanent' | 'reserve' | null;
  status?: 'active' | 'inactive' | null;
  musicalRoles?: string[] | null;
  bandInstruments?: string[] | null;
}): Promise<void> {
  const { error } = await (supabase.rpc as unknown as (
    fn: string,
    args: Record<string, unknown>
  ) => Promise<{ error: Error | null }>)('update_band_member_admin', {
    p_band_id: params.bandId,
    p_target_user_id: params.targetUserId,
    p_member_tier: params.memberTier ?? null,
    p_status: params.status ?? null,
    p_musical_roles: params.musicalRoles ?? null,
    p_band_instruments: params.bandInstruments ?? null,
  });
  if (error) throw error;
}

export async function transferBandOwnershipRpc(
  bandId: string,
  newOwnerUserId: string,
  formerOwnerRole: Exclude<BandRole, 'owner'> = 'admin'
): Promise<void> {
  const { error } = await supabase.rpc('transfer_band_ownership', {
    p_band_id: bandId,
    p_new_owner_user_id: newOwnerUserId,
    p_former_owner_role: formerOwnerRole,
  });
  if (error) throw error;
}

export async function removeBandMemberRpc(bandId: string, targetUserId: string): Promise<void> {
  const { error } = await supabase.rpc('remove_band_member', {
    p_band_id: bandId,
    p_target_user_id: targetUserId,
  });
  if (error) throw error;
}

export async function leaveBandRpc(bandId: string): Promise<void> {
  const { error } = await supabase.rpc('leave_band', { p_band_id: bandId });
  if (error) throw error;
}

export async function deleteBandRpc(bandId: string): Promise<void> {
  const { error } = await supabase.rpc('delete_band', { p_band_id: bandId });
  if (error) throw error;
}

export async function updateBandProfile(
  bandId: string,
  patch: {
    instagram_url?: string | null;
    website_url?: string | null;
    google_drive_url?: string | null;
    avatar_url?: string | null;
    gallery_urls?: string[];
  }
): Promise<Band> {
  const { data, error } = await supabase
    .from('bands')
    .update(patch)
    .eq('id', bandId)
    .select('*')
    .single();
  if (error) throw error;
  return data as Band;
}

export const MAX_BAND_PHOTO_BYTES = 8 * 1024 * 1024; // 8 MB upper limit per photo

export async function uploadBandMediaImage(params: {
  bandId: string;
  uri: string;
  mimeType?: string | null;
  slot: string;
}): Promise<string> {
  const response = await fetch(params.uri);
  const arrayBuffer = await response.arrayBuffer();
  if (arrayBuffer.byteLength > MAX_BAND_PHOTO_BYTES) {
    const mb = (arrayBuffer.byteLength / (1024 * 1024)).toFixed(1);
    throw new Error(`Photo is ${mb} MB. Maximum allowed size per photo is 8 MB.`);
  }
  const contentType = params.mimeType || 'image/jpeg';
  const ext = contentType.includes('png') ? 'png' : contentType.includes('webp') ? 'webp' : 'jpg';
  const path = `${params.bandId}/${params.slot}_${Date.now()}.${ext}`;

  const { error } = await supabase.storage.from('band-media').upload(path, arrayBuffer, {
    contentType,
    upsert: true,
  });
  if (error) throw error;

  const { data } = supabase.storage.from('band-media').getPublicUrl(path);
  return data.publicUrl;
}

/**
 * Downloads a full-resolution band photo to a temporary file and opens the native OS share sheet
 * (Instagram, WhatsApp, AirDrop, Email, Files, etc.).
 */
export async function shareBandMediaPhoto(url: string, label = 'band-photo'): Promise<void> {
  const available = await Sharing.isAvailableAsync();
  if (!available) {
    throw new Error('Sharing is not available on this device.');
  }
  const extMatch = url.match(/\.(png|webp|jpe?g)(?:$|\?)/i);
  const ext = extMatch?.[1]?.toLowerCase() ?? 'jpg';
  const safeBase = label.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 60) || 'band-photo';
  const targetUri = `${FileSystem.cacheDirectory ?? ''}${safeBase}_${Date.now()}.${ext}`;
  const downloaded = await FileSystem.downloadAsync(url, targetUri);
  await Sharing.shareAsync(downloaded.uri, {
    mimeType: ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg',
    dialogTitle: 'Share band photo',
  });
}

export async function uploadProfileAvatar(params: {
  userId: string;
  uri: string;
  mimeType?: string | null;
}): Promise<string> {
  const response = await fetch(params.uri);
  const arrayBuffer = await response.arrayBuffer();
  const contentType = params.mimeType || 'image/jpeg';
  const ext = contentType.includes('png') ? 'png' : contentType.includes('webp') ? 'webp' : 'jpg';
  const path = `${params.userId}/avatar_${Date.now()}.${ext}`;

  const { error: uploadErr } = await supabase.storage
    .from('profile-avatars')
    .upload(path, arrayBuffer, { contentType, upsert: true });
  if (uploadErr) throw uploadErr;

  const { data } = supabase.storage.from('profile-avatars').getPublicUrl(path);
  const publicUrl = data.publicUrl;

  const { error: updErr } = await supabase
    .from('profiles')
    .update({ avatar_path: publicUrl })
    .eq('id', params.userId);
  if (updErr) throw updErr;

  return publicUrl;
}

export async function removeProfileAvatar(userId: string): Promise<void> {
  const { error } = await supabase
    .from('profiles')
    .update({ avatar_path: null })
    .eq('id', userId);
  if (error) throw error;
}
