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
  photoPath?: string | null;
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
      condition: params.condition ?? 'excellent',
      photo_path: params.photoPath ?? null,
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

export async function updateEquipmentItem(
  equipmentId: string,
  params: {
    name: string;
    category: EquipmentCategory;
    quantity?: number;
    color?: string;
    weightKg?: number | null;
    condition?: EquipmentCondition;
    photoPath?: string | null;
    notes?: string;
    serialNumber?: string;
    estimatedValue?: number | null;
    currency?: string;
  }
): Promise<void> {
  const { error: eqErr } = await supabase
    .from('equipment')
    .update({
      name: params.name.trim(),
      category: params.category,
      quantity: params.quantity ?? 1,
      color: params.color?.trim() || null,
      weight_kg: params.weightKg ?? null,
      ...(params.condition ? { condition: params.condition } : {}),
      ...(params.photoPath !== undefined ? { photo_path: params.photoPath } : {}),
      notes: params.notes?.trim() || null,
    })
    .eq('id', equipmentId);
  if (eqErr) throw eqErr;

  const hasPrivate =
    Boolean(params.serialNumber?.trim()) ||
    (params.estimatedValue !== null && params.estimatedValue !== undefined);

  if (hasPrivate) {
    const { error: privErr } = await supabase.from('equipment_private_details').upsert(
      {
        equipment_id: equipmentId,
        serial_number: params.serialNumber?.trim() || null,
        estimated_value: params.estimatedValue ?? null,
        currency:
          params.estimatedValue !== null && params.estimatedValue !== undefined
            ? (params.currency || 'EUR').toUpperCase()
            : null,
      },
      { onConflict: 'equipment_id' }
    );
    if (privErr) throw privErr;
  }
}

export async function deleteEquipmentItem(equipmentId: string): Promise<void> {
  const { error } = await supabase.from('equipment').delete().eq('id', equipmentId);
  if (error) throw error;
}

export interface EquipmentGroupItemSummary {
  equipment_id: string;
  equipment: {
    id: string;
    name: string;
    category: EquipmentCategory;
    ownership_type: 'personal' | 'band';
    color: string | null;
    condition: EquipmentCondition | null;
    notes: string | null;
    quantity: number;
    weight_kg: number | null;
    owner_user_id: string | null;
    private_details?:
      | { estimated_value?: number | string | null; currency?: string | null; serial_number?: string | null }
      | Array<{ estimated_value?: number | string | null; currency?: string | null; serial_number?: string | null }>
      | null;
  } | null;
}

export interface EquipmentGroupWithItems {
  id: string;
  owner_user_id: string;
  band_id: string | null;
  event_id: string | null;
  name: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
  band?: { id: string; name: string; color_hex: string } | null;
  event?: { id: string; title: string; start_at: string } | null;
  items: EquipmentGroupItemSummary[];
}

export async function fetchEquipmentGroups(): Promise<EquipmentGroupWithItems[]> {
  const { data, error } = await supabase
    .from('equipment_groups')
    .select(
      `*,
      band:bands(id, name, color_hex),
      event:events(id, title, start_at),
      items:equipment_group_items(
        equipment_id,
        equipment:equipment(
          id,
          name,
          category,
          ownership_type,
          color,
          condition,
          notes,
          quantity,
          weight_kg,
          owner_user_id,
          private_details:equipment_private_details(estimated_value, currency, serial_number)
        )
      )`
    )
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as EquipmentGroupWithItems[];
}

export async function saveEquipmentGroup(params: {
  groupId?: string | null;
  ownerUserId: string;
  name: string;
  bandId: string | null;
  eventId: string | null;
  notes?: string | null;
  equipmentIds: string[];
}): Promise<string> {
  let groupId = params.groupId ?? null;
  if (groupId) {
    const { error: updErr } = await supabase
      .from('equipment_groups')
      .update({
        name: params.name.trim(),
        band_id: params.bandId,
        event_id: params.eventId,
        notes: params.notes?.trim() || null,
      })
      .eq('id', groupId);
    if (updErr) throw updErr;

    const { error: delItemsErr } = await supabase
      .from('equipment_group_items')
      .delete()
      .eq('group_id', groupId);
    if (delItemsErr) throw delItemsErr;
  } else {
    const { data, error: insErr } = await supabase
      .from('equipment_groups')
      .insert({
        owner_user_id: params.ownerUserId,
        name: params.name.trim(),
        band_id: params.bandId,
        event_id: params.eventId,
        notes: params.notes?.trim() || null,
      })
      .select('id')
      .single();
    if (insErr) throw insErr;
    groupId = (data as { id: string }).id;
  }

  if (params.equipmentIds.length > 0 && groupId) {
    const rows = params.equipmentIds.map((equipment_id) => ({
      group_id: groupId!,
      equipment_id,
    }));
    const { error: itemsErr } = await supabase.from('equipment_group_items').insert(rows);
    if (itemsErr) throw itemsErr;
  }

  return groupId!;
}

export async function deleteEquipmentGroup(groupId: string): Promise<void> {
  const { error } = await supabase.from('equipment_groups').delete().eq('id', groupId);
  if (error) throw error;
}

export async function fetchUpcomingBandEventsForPicker(
  bandId: string
): Promise<Array<{ id: string; title: string; start_at: string }>> {
  const { data, error } = await supabase
    .from('events')
    .select('id, title, start_at')
    .eq('band_id', bandId)
    .in('status', ['confirmed', 'tentative'])
    .gte('end_at', new Date().toISOString())
    .order('start_at', { ascending: true })
    .limit(15);
  if (error) throw error;
  return (data ?? []) as Array<{ id: string; title: string; start_at: string }>;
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

export async function updateBandSong(
  songId: string,
  params: {
    title: string;
    musicalKey?: string;
    versionArrangement?: string;
    artist?: string;
    durationSeconds?: number | null;
    referenceLinks?: SongReferenceLink[];
  }
): Promise<Song> {
  const { data, error } = await supabase
    .from('songs')
    .update({
      title: params.title.trim(),
      musical_key: params.musicalKey?.trim() || null,
      version_arrangement: params.versionArrangement?.trim() || null,
      artist: params.artist?.trim() || null,
      duration_seconds: params.durationSeconds ?? null,
      reference_links: (params.referenceLinks ?? []) as unknown as never,
    })
    .eq('id', songId)
    .select('*')
    .single();
  if (error) throw error;
  return data as unknown as Song;
}

export async function deleteBandSong(songId: string): Promise<void> {
  const { error } = await supabase.from('songs').delete().eq('id', songId);
  if (error) {
    if (error.code === '23503') {
      throw new Error(
        'This song is currently used in a setlist. Remove it from your setlist(s) first before deleting it from the library.'
      );
    }
    throw error;
  }
}

export interface SongSuggestion {
  id: string;
  band_id: string;
  suggested_by: string;
  title: string;
  artist: string | null;
  notes: string | null;
  reference_links: SongReferenceLink[];
  status: string;
  created_at: string;
}

export async function fetchBandSongSuggestions(bandId: string): Promise<SongSuggestion[]> {
  const { data, error } = await supabase
    .from('song_suggestions')
    .select('*')
    .eq('band_id', bandId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as SongSuggestion[];
}

export async function createSongSuggestion(params: {
  bandId: string;
  suggestedBy: string;
  title: string;
  artist?: string;
  notes?: string;
  referenceLinks?: SongReferenceLink[];
}): Promise<SongSuggestion> {
  const { data, error } = await supabase
    .from('song_suggestions')
    .insert({
      band_id: params.bandId,
      suggested_by: params.suggestedBy,
      title: params.title.trim(),
      artist: params.artist?.trim() || null,
      notes: params.notes?.trim() || null,
      reference_links: (params.referenceLinks ?? []) as unknown as never,
    })
    .select('*')
    .single();
  if (error) throw error;
  return data as unknown as SongSuggestion;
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

export async function fetchEventSetlists(eventId: string): Promise<Setlist[]> {
  const { data, error } = await supabase
    .from('event_setlists')
    .select('sort_order, setlist:setlists!inner(*)')
    .eq('event_id', eventId)
    .order('sort_order', { ascending: true });
  if (error) throw error;
  return (data ?? [])
    .map((row) => {
      const s = Array.isArray(row.setlist) ? row.setlist[0] : row.setlist;
      return s as Setlist | undefined;
    })
    .filter((s): s is Setlist => Boolean(s));
}

export async function setEventLinkedSetlist(params: {
  bandId: string;
  eventId: string;
  setlistId: string | null;
  linkedBy: string;
}): Promise<void> {
  const { error: delErr } = await supabase
    .from('event_setlists')
    .delete()
    .eq('event_id', params.eventId);
  if (delErr) throw delErr;

  if (!params.setlistId) return;

  const { error: insErr } = await supabase.from('event_setlists').insert({
    band_id: params.bandId,
    event_id: params.eventId,
    setlist_id: params.setlistId,
    sort_order: 0,
    linked_by: params.linkedBy,
  });
  if (insErr) throw insErr;
}

export interface EventEquipmentItem {
  id: string;
  band_id: string;
  event_id: string;
  equipment_id: string | null;
  equipment_name_snapshot: string;
  category_snapshot: EquipmentCategory;
  quantity_assigned: number;
  is_packed: boolean;
  packed_at: string | null;
  notes: string | null;
}

export async function fetchEventEquipment(eventId: string): Promise<EventEquipmentItem[]> {
  const { data, error } = await supabase
    .from('event_equipment')
    .select(
      'id, band_id, event_id, equipment_id, equipment_name_snapshot, category_snapshot, quantity_assigned, is_packed, packed_at, notes'
    )
    .eq('event_id', eventId)
    .is('revoked_at', null)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []) as EventEquipmentItem[];
}

export async function setEventLinkedEquipment(params: {
  bandId: string;
  eventId: string;
  userId?: string;
  items: Array<{
    id: string;
    name: string;
    category: EquipmentCategory;
    needsBandShare?: boolean;
  }>;
}): Promise<void> {
  // Auto-share any of the current user's personal items with this band so trg_validate_event_equipment passes
  if (params.userId) {
    const toShare = params.items.filter((it) => it.needsBandShare);
    for (const item of toShare) {
      const { error: shareErr } = await supabase.from('equipment_band_access').insert({
        equipment_id: item.id,
        band_id: params.bandId,
        granted_by: params.userId,
        share_serial_number: false,
        share_financials: false,
        share_invoices: false,
      });
      // Ignore unique violation (already actively shared with this band)
      if (shareErr && shareErr.code !== '23505') {
        throw shareErr;
      }
    }
  }

  const existing = await fetchEventEquipment(params.eventId);
  const existingByEqId = new Map(
    existing
      .filter((row) => Boolean(row.equipment_id))
      .map((row) => [row.equipment_id as string, row])
  );
  const desiredIds = new Set(params.items.map((it) => it.id));

  // Delete deselected items
  const toDeleteIds = existing
    .filter((row) => !row.equipment_id || !desiredIds.has(row.equipment_id))
    .map((row) => row.id);

  if (toDeleteIds.length > 0) {
    const { error: delErr } = await supabase
      .from('event_equipment')
      .delete()
      .in('id', toDeleteIds);
    if (delErr) throw delErr;
  }

  // Insert newly selected items (keeping existing rows + their is_packed state untouched)
  const toInsert = params.items
    .filter((it) => !existingByEqId.has(it.id))
    .map((it) => ({
      band_id: params.bandId,
      event_id: params.eventId,
      equipment_id: it.id,
      equipment_name_snapshot: it.name,
      category_snapshot: it.category,
      quantity_assigned: 1,
      is_packed: false,
    }));

  if (toInsert.length > 0) {
    const { error: insErr } = await supabase.from('event_equipment').insert(toInsert);
    if (insErr) throw insErr;
  }
}

export async function toggleEventEquipmentPacked(
  eventEquipmentId: string,
  isPacked: boolean
): Promise<void> {
  const { error } = await supabase
    .from('event_equipment')
    .update({ is_packed: isPacked })
    .eq('id', eventEquipmentId);
  if (error) throw error;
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

export async function updateBandSetlist(params: {
  setlistId: string;
  updatedBy: string;
  name: string;
  setlistType: SetlistType;
  description?: string;
}): Promise<Setlist> {
  const { data, error } = await supabase
    .from('setlists')
    .update({
      name: params.name.trim(),
      setlist_type: params.setlistType,
      description: params.description !== undefined ? params.description.trim() || null : undefined,
      updated_by: params.updatedBy,
    })
    .eq('id', params.setlistId)
    .select('*')
    .single();
  if (error) throw error;
  return data as Setlist;
}

function generateUuidV4(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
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
    medley_group_id: params.isMedley ? params.medleyGroupId ?? generateUuidV4() : null,
    medley_name: params.isMedley ? params.medleyName?.trim() || 'Medley' : null,
    transition_note: params.transitionNote?.trim() || null,
    duration_seconds: params.durationSeconds ?? null,
  });
  if (error) throw error;
}

export async function addBreakToSetlist(params: {
  bandId: string;
  setlistId: string;
  position: number;
  label?: string;
  durationSeconds?: number;
}): Promise<void> {
  const { error } = await supabase.from('setlist_items').insert({
    band_id: params.bandId,
    setlist_id: params.setlistId,
    position: params.position,
    item_type: 'break',
    section: 'main',
    song_id: null,
    is_medley: false,
    medley_group_id: null,
    label: params.label?.trim() || 'Intermission break',
    duration_seconds: params.durationSeconds ?? 900,
  });
  if (error) throw error;
}

export async function deleteSetlistItem(itemId: string): Promise<void> {
  const { error } = await supabase.from('setlist_items').delete().eq('id', itemId);
  if (error) throw error;
}

export async function archiveSetlist(setlistId: string, archived: boolean): Promise<void> {
  const { error } = await supabase
    .from('setlists')
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq('id', setlistId);
  if (error) throw error;
}

export async function deleteSetlist(setlistId: string): Promise<void> {
  const { error } = await supabase.from('setlists').delete().eq('id', setlistId);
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
