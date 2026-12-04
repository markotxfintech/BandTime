// BandTime Phase 4 Typed Supabase API Layer
// Equipment Inventory & Multi-Band Sharing, Song Library, Setlists with Medleys & Rehearsal Studios
import { supabase } from '@/lib/supabase';
import type {
  BandEquipmentItem,
  EquipmentCategory,
  EquipmentCondition,
  EquipmentOwnershipType,
  EquipmentValuationRow,
  RehearsalStudio,
  Setlist,
  SetlistItemWithSong,
  SetlistSection,
  SetlistType,
  Song,
  SongReferenceLink,
  SongRehearsalStatus,
} from '@/types/database';

// =========================================================================
// Equipment Inventory & Multi-Band Sharing
// =========================================================================

export async function fetchBandEquipmentInventory(bandId: string): Promise<BandEquipmentItem[]> {
  const { data, error } = await supabase.rpc('get_band_equipment_inventory', {
    p_band_id: bandId,
  });
  if (error) throw error;
  return (data ?? []) as BandEquipmentItem[];
}

export async function fetchBandEquipmentValuation(bandId: string): Promise<EquipmentValuationRow[]> {
  const { data, error } = await supabase.rpc('get_band_equipment_valuation_summary', {
    p_band_id: bandId,
  });
  if (error) throw error;
  return (data ?? []) as EquipmentValuationRow[];
}

export async function fetchMyPersonalEquipment(userId: string) {
  const { data, error } = await supabase
    .from('equipment')
    .select(
      '*, private_details:equipment_private_details(*), band_access:equipment_band_access(id, band_id, share_serial_number, share_financials, share_invoices, revoked_at)'
    )
    .eq('ownership_type', 'personal')
    .eq('owner_user_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function createEquipmentItem(params: {
  ownershipType: EquipmentOwnershipType;
  ownerUserId?: string | null;
  ownerBandId?: string | null;
  createdBy: string;
  name: string;
  category: EquipmentCategory;
  quantity?: number;
  brand?: string;
  model?: string;
  color?: string;
  weightKg?: number | null;
  condition?: EquipmentCondition;
  notes?: string;
  serialNumber?: string;
  estimatedValue?: number | null;
  currency?: string;
  shareBandIds?: string[];
}) {
  const { data: eq, error: eqErr } = await supabase
    .from('equipment')
    .insert({
      ownership_type: params.ownershipType,
      owner_user_id: params.ownershipType === 'personal' ? params.ownerUserId : null,
      owner_band_id: params.ownershipType === 'band' ? params.ownerBandId : null,
      created_by: params.createdBy,
      name: params.name.trim(),
      category: params.category,
      quantity: params.quantity ?? 1,
      brand: params.brand?.trim() || null,
      model: params.model?.trim() || null,
      color: params.color?.trim() || null,
      weight_kg: params.weightKg ?? null,
      condition: params.condition ?? 'good',
      notes: params.notes?.trim() || null,
    })
    .select('*')
    .single();
  if (eqErr) throw eqErr;

  const hasPrivate =
    Boolean(params.serialNumber?.trim()) ||
    (params.estimatedValue !== null && params.estimatedValue !== undefined);

  if (hasPrivate) {
    const { error: privErr } = await supabase.from('equipment_private_details').insert({
      equipment_id: eq.id,
      serial_number: params.serialNumber?.trim() || null,
      estimated_value: params.estimatedValue ?? null,
      currency:
        params.estimatedValue !== null && params.estimatedValue !== undefined
          ? (params.currency || 'EUR').toUpperCase()
          : null,
    });
    if (privErr) throw privErr;
  }

  if (params.ownershipType === 'personal' && params.shareBandIds?.length) {
    for (const bandId of params.shareBandIds) {
      const { error: shareErr } = await supabase.from('equipment_band_access').insert({
        equipment_id: eq.id,
        band_id: bandId,
        granted_by: params.createdBy,
        share_serial_number: false,
        share_financials: false,
        share_invoices: false,
      });
      if (shareErr) throw shareErr;
    }
  }

  return eq;
}

export async function revokeEquipmentBandAccess(accessId: string): Promise<void> {
  const { error } = await supabase
    .from('equipment_band_access')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', accessId);
  if (error) throw error;
}

export async function shareEquipmentWithBand(params: {
  equipmentId: string;
  bandId: string;
  grantedBy: string;
}): Promise<void> {
  const { error } = await supabase.from('equipment_band_access').insert({
    equipment_id: params.equipmentId,
    band_id: params.bandId,
    granted_by: params.grantedBy,
    share_serial_number: false,
    share_financials: false,
    share_invoices: false,
  });
  if (error) throw error;
}

// =========================================================================
// Songs & Setlists (with Medley Chaining)
// =========================================================================

export async function fetchBandSongs(bandId: string): Promise<Song[]> {
  const { data, error } = await supabase
    .from('songs')
    .select('*')
    .eq('band_id', bandId)
    .order('title', { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as Song[];
}

export async function createBandSong(params: {
  bandId: string;
  createdBy: string;
  title: string;
  musicalKey?: string;
  versionArrangement?: string;
  artist?: string;
  durationSeconds?: number | null;
  rehearsalStatus?: SongRehearsalStatus;
  referenceLinks?: SongReferenceLink[];
}): Promise<Song> {
  const { data, error } = await supabase
    .from('songs')
    .insert({
      band_id: params.bandId,
      created_by: params.createdBy,
      title: params.title.trim(),
      musical_key: params.musicalKey?.trim() || null,
      version_arrangement: params.versionArrangement?.trim() || null,
      artist: params.artist?.trim() || null,
      duration_seconds: params.durationSeconds ?? null,
      rehearsal_status: params.rehearsalStatus ?? 'new',
      reference_links: (params.referenceLinks ?? []) as unknown as never,
    })
    .select('*')
    .single();
  if (error) throw error;
  return data as unknown as Song;
}

export async function fetchBandSetlists(bandId: string): Promise<Setlist[]> {
  const { data, error } = await supabase
    .from('setlists')
    .select('*')
    .eq('band_id', bandId)
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Setlist[];
}

export async function fetchSetlistDetail(setlistId: string): Promise<{
  setlist: Setlist;
  items: SetlistItemWithSong[];
}> {
  const { data: setlist, error: sErr } = await supabase
    .from('setlists')
    .select('*')
    .eq('id', setlistId)
    .single();
  if (sErr) throw sErr;

  const { data: items, error: iErr } = await supabase
    .from('setlist_items')
    .select('*, song:songs(*)')
    .eq('setlist_id', setlistId)
    .order('position', { ascending: true });
  if (iErr) throw iErr;

  return {
    setlist: setlist as Setlist,
    items: (items ?? []) as unknown as SetlistItemWithSong[],
  };
}

export async function createBandSetlist(params: {
  bandId: string;
  createdBy: string;
  name: string;
  description?: string;
  setlistType?: SetlistType;
}): Promise<Setlist> {
  const { data, error } = await supabase
    .from('setlists')
    .insert({
      band_id: params.bandId,
      created_by: params.createdBy,
      updated_by: params.createdBy,
      name: params.name.trim(),
      description: params.description?.trim() || null,
      setlist_type: params.setlistType ?? 'concert',
    })
    .select('*')
    .single();
  if (error) throw error;
  return data as Setlist;
}

export async function addSongToSetlist(params: {
  bandId: string;
  setlistId: string;
  songId: string;
  position: number;
  section?: SetlistSection;
  isMedley?: boolean;
  medleyGroupId?: string | null;
  medleyName?: string | null;
  transitionNote?: string | null;
  durationSeconds?: number | null;
}): Promise<void> {
  const { error } = await supabase.from('setlist_items').insert({
    band_id: params.bandId,
    setlist_id: params.setlistId,
    position: params.position,
    item_type: 'song',
    section: params.section ?? 'main',
    song_id: params.songId,
    is_medley: params.isMedley ?? false,
    medley_group_id: params.isMedley ? params.medleyGroupId ?? crypto.randomUUID() : null,
    medley_name: params.isMedley ? params.medleyName?.trim() || 'Medley' : null,
    transition_note: params.transitionNote?.trim() || null,
    duration_seconds: params.durationSeconds ?? null,
  });
  if (error) throw error;
}

export async function reorderSetlistItems(
  setlistId: string,
  orderedItemIds: string[]
): Promise<void> {
  const { error } = await supabase.rpc('reorder_setlist_items', {
    p_setlist_id: setlistId,
    p_ordered_item_ids: orderedItemIds,
  });
  if (error) throw error;
}

export async function duplicateSetlist(sourceId: string, newName: string): Promise<Setlist> {
  const { data, error } = await supabase.rpc('duplicate_setlist', {
    p_source_setlist_id: sourceId,
    p_new_name: newName,
  });
  if (error) throw error;
  return data as Setlist;
}

// =========================================================================
// Shared Rehearsal Studios Directory (OpenStreetMap/Overture + Community)
// =========================================================================

export async function searchRehearsalStudios(params: {
  countryRegion?: string;
  city?: string;
  neighborhood?: string;
  query?: string;
}): Promise<RehearsalStudio[]> {
  const { data, error } = await supabase.rpc('search_rehearsal_studios', {
    p_country_region: params.countryRegion?.trim() || null,
    p_city: params.city?.trim() || null,
    p_neighborhood: params.neighborhood?.trim() || null,
    p_query: params.query?.trim() || null,
  });
  if (error) throw error;
  return (data ?? []) as RehearsalStudio[];
}

export async function createCommunityStudio(params: {
  createdBy: string;
  name: string;
  countryRegion: string;
  city: string;
  neighborhood?: string;
  address?: string;
  phone?: string;
  websiteUrl?: string;
  hourlyRate?: number | null;
  currency?: string;
  backlineNotes?: string;
}): Promise<RehearsalStudio> {
  const { data, error } = await supabase
    .from('rehearsal_studios')
    .insert({
      source: 'community',
      status: 'active',
      created_by: params.createdBy,
      name: params.name.trim(),
      country_region: params.countryRegion.trim(),
      city: params.city.trim(),
      neighborhood: params.neighborhood?.trim() || null,
      address: params.address?.trim() || null,
      phone: params.phone?.trim() || null,
      website_url: params.websiteUrl?.trim() || null,
      hourly_rate: params.hourlyRate ?? null,
      currency:
        params.hourlyRate !== null && params.hourlyRate !== undefined
          ? (params.currency || 'EUR').toUpperCase()
          : null,
      backline_notes: params.backlineNotes?.trim() || null,
    })
    .select('*')
    .single();
  if (error) throw error;
  return data as RehearsalStudio;
}
