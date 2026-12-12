// Personal songs, band sharing & frozen band copies (SuBeato charts).
// Mirrors the equipment API: personal items + *_band_access grants chosen by the owner.
import { supabase } from '@/lib/supabase';
import type { Song } from '@/types/database';
import type { SongChart } from '@/subeato/songChart';

export interface SongBandAccess {
  id: string;
  band_id: string;
  revoked_at: string | null;
}

export interface PersonalSong extends Song {
  band_access: SongBandAccess[];
}

export interface SharedBandSong {
  access_id: string;
  song: Song;
  owner_name: string;
  /** Id of the band's frozen copy, if the band already took it. */
  band_copy_id: string | null;
}

export async function fetchMyPersonalSongs(userId: string): Promise<PersonalSong[]> {
  const { data, error } = await supabase
    .from('songs')
    .select('*, band_access:song_band_access(id, band_id, revoked_at)')
    .eq('ownership_type', 'personal')
    .eq('owner_user_id', userId)
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as PersonalSong[];
}

export async function fetchSong(songId: string): Promise<Song> {
  const { data, error } = await supabase.from('songs').select('*').eq('id', songId).single();
  if (error) throw error;
  return data as unknown as Song;
}

export async function createPersonalSong(params: {
  userId: string;
  title: string;
  musicalKey?: string | null;
  artist?: string | null;
  chart?: SongChart | null;
}): Promise<Song> {
  const { data, error } = await supabase
    .from('songs')
    .insert({
      ownership_type: 'personal',
      owner_user_id: params.userId,
      band_id: null,
      created_by: params.userId,
      title: params.title.trim(),
      musical_key: params.musicalKey?.trim() || null,
      artist: params.artist?.trim() || null,
      chart: (params.chart ?? null) as unknown as never,
    })
    .select('*')
    .single();
  if (error) throw error;
  return data as unknown as Song;
}

/** Saves chart + title + key. Works for personal songs (owner) and band songs (admin), via RLS. */
export async function saveSongChart(
  songId: string,
  params: { title: string; musicalKey: string | null; chart: SongChart }
): Promise<void> {
  const { error } = await supabase
    .from('songs')
    .update({
      title: params.title.trim() || 'Untitled',
      musical_key: params.musicalKey,
      chart: params.chart as unknown as never,
    })
    .eq('id', songId);
  if (error) throw error;
}

export async function deletePersonalSong(songId: string): Promise<void> {
  const { error } = await supabase.from('songs').delete().eq('id', songId);
  if (error) throw error;
}

export async function shareSongWithBand(params: {
  songId: string;
  bandId: string;
  grantedBy: string;
}): Promise<void> {
  const { error } = await supabase.from('song_band_access').insert({
    song_id: params.songId,
    band_id: params.bandId,
    granted_by: params.grantedBy,
  });
  if (error) throw error;
}

export async function revokeSongBandAccess(accessId: string): Promise<void> {
  const { error } = await supabase
    .from('song_band_access')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', accessId);
  if (error) throw error;
}

/** Personal songs bandmates shared with this band, plus whether the band already has a copy. */
export async function fetchSongsSharedWithBand(bandId: string): Promise<SharedBandSong[]> {
  const { data: access, error } = await supabase
    .from('song_band_access')
    .select('id, song:songs(*)')
    .eq('band_id', bandId)
    .is('revoked_at', null);
  if (error) throw error;

  const rows = ((access ?? []) as unknown as { id: string; song: (Song & { owner_user_id: string }) | null }[]).filter(
    (r) => r.song
  );
  if (!rows.length) return [];

  const songIds = rows.map((r) => r.song!.id);
  const ownerIds = [...new Set(rows.map((r) => r.song!.owner_user_id))];

  const [{ data: copies, error: cErr }, { data: owners, error: oErr }] = await Promise.all([
    supabase.from('songs').select('id, source_song_id').eq('band_id', bandId).in('source_song_id', songIds),
    supabase.from('profiles').select('id, first_name, last_name').in('id', ownerIds),
  ]);
  if (cErr) throw cErr;
  if (oErr) throw oErr;

  const copyBySource = new Map((copies ?? []).map((c) => [c.source_song_id as string, c.id as string]));
  const nameById = new Map(
    (owners ?? []).map((p) => [
      p.id as string,
      `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim() || 'Bandmate',
    ])
  );

  return rows
    .map((r) => ({
      access_id: r.id,
      song: r.song as Song,
      owner_name: nameById.get(r.song!.owner_user_id) ?? 'Bandmate',
      band_copy_id: copyBySource.get(r.song!.id) ?? null,
    }))
    .sort((a, b) => a.song.title.localeCompare(b.song.title));
}

/** Band admin: take a shared personal song into the band as a frozen copy. Returns the copy id. */
export async function copySongToBand(songId: string, bandId: string): Promise<string> {
  const { data, error } = await supabase.rpc('copy_song_to_band', {
    p_song_id: songId,
    p_band_id: bandId,
  });
  if (error) throw error;
  return data as string;
}
