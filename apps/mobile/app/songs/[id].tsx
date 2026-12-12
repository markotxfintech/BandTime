// SuBeato chord chart for a BandTime song: editor (owner / band admin) or stage view (everyone else).
// Chart edits autosave to songs.chart; the song key also updates songs.musical_key for setlists.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as SecureStore from 'expo-secure-store';
import { fetchSong, saveSongChart } from '@/api/songs';
import { useBandContext } from '@/providers/AppProviders';
import { Editor } from '@/subeato/screens/Editor';
import { Stage } from '@/subeato/screens/Stage';
import { formatMusicalKey, rowToSong, songToChart } from '@/subeato/songChart';
import type { Song as ChartSong } from '@/subeato/model';
import { C } from '@/subeato/theme';

const FLIP_KEY = 'subeato.flipped';
const SAVE_DELAY_MS = 800;

export default function SongChartScreen() {
  const { id, mode } = useLocalSearchParams<{ id: string; mode?: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, bands } = useBandContext();

  const { data: row, isLoading, error } = useQuery({
    queryKey: ['song-chart', id],
    queryFn: () => fetchSong(id!),
    enabled: !!id,
  });

  const canEdit =
    !!row &&
    !!user &&
    ((row.ownership_type === 'personal' && row.owner_user_id === user.id) ||
      (!!row.band_id &&
        bands.some((b) => b.band_id === row.band_id && (b.role === 'owner' || b.role === 'admin'))));

  const [song, setSong] = useState<ChartSong | null>(null);
  const [view, setView] = useState<'edit' | 'stage'>(mode === 'stage' ? 'stage' : 'edit');
  const [flipped, setFlipped] = useState(false);
  const pending = useRef<ChartSong | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (row && !song) setSong(rowToSong(row));
  }, [row, song]);

  useEffect(() => {
    SecureStore.getItemAsync(FLIP_KEY)
      .then((v) => setFlipped(v === '1'))
      .catch(() => {});
  }, []);

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const s = pending.current;
    if (!s || !id) return;
    pending.current = null;
    try {
      await saveSongChart(id, { title: s.title, musicalKey: formatMusicalKey(s.key), chart: songToChart(s) });
      queryClient.invalidateQueries({ queryKey: ['user'] });
    } catch (e) {
      Alert.alert('Could not save chart', (e as Error).message);
    }
  }, [id, queryClient]);

  // Save whatever is pending when leaving the screen.
  useEffect(() => () => void flush(), [flush]);

  const onChange = (next: ChartSong) => {
    setSong(next);
    if (!canEdit) return; // viewers can transpose / zoom locally, nothing is saved
    pending.current = next;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS);
  };

  const close = async () => {
    await flush();
    if (router.canGoBack()) router.back();
    else router.replace('/songs');
  };

  if (isLoading || (!song && !error)) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={C.amber} />
      </View>
    );
  }

  if (error || !song) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', gap: 16 }}>
        <Text style={{ color: C.text }}>{(error as Error | null)?.message ?? 'Song not found'}</Text>
        <Pressable onPress={() => router.back()}>
          <Text style={{ color: C.amber, fontWeight: '700' }}>‹ Back</Text>
        </Pressable>
      </View>
    );
  }

  if (view === 'stage' || !canEdit) {
    return (
      <Stage
        song={song}
        onChange={onChange}
        onClose={() => (canEdit ? setView('edit') : void close())}
      />
    );
  }

  return (
    <Editor
      song={song}
      flipped={flipped}
      onFlip={() => {
        const v = !flipped;
        setFlipped(v);
        SecureStore.setItemAsync(FLIP_KEY, v ? '1' : '0').catch(() => {});
      }}
      onChange={onChange}
      onBack={() => void close()}
      onStage={() => setView('stage')}
      onSave={async () => {
        pending.current = pending.current ?? song;
        await flush();
      }}
    />
  );
}
