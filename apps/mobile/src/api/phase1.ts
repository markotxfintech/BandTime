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
