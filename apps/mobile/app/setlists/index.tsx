import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useBandContext, useTheme } from '@/providers/AppProviders';
import { BandSwitcherBar } from '@/components/BandSwitcherBar';
import { BentoCard } from '@/components/BentoCard';
import { Button } from '@/components/Button';
import {
  createBandSetlist,
  createBandSong,
  fetchBandSetlists,
  fetchBandSongs,
} from '@/api/phase4';
import { formatDurationSeconds } from '@/lib/repertoire';
import { queryKeys } from '@/lib/queryKeys';
import { en } from '@/i18n/en';
import { radii, spacing } from '@/theme/tokens';
import type { SongReferenceLink } from '@/types/database';

export default function SetlistsIndexScreen() {
  const { colors } = useTheme();
  const { user, activeBand, activeBandId } = useBandContext();
  const router = useRouter();
  const queryClient = useQueryClient();
  const userId = user?.id ?? null;
  const isAdmin = activeBand?.role === 'owner' || activeBand?.role === 'admin';

  const [tab, setTab] = useState<'setlists' | 'songs'>('setlists');
  const [showCreate, setShowCreate] = useState(false);

  // Setlist form
  const [setlistName, setSetlistName] = useState('');
  const [setlistDesc, setSetlistDesc] = useState('');

  // Song form (Name, Key, Version, Author, Link, Duration)
  const [songTitle, setSongTitle] = useState('');
  const [songKey, setSongKey] = useState('');
  const [songVersion, setSongVersion] = useState('');
  const [songAuthor, setSongAuthor] = useState('');
  const [songDurationMin, setSongDurationMin] = useState('');
  const [songLinkUrl, setSongLinkUrl] = useState('');

  const { data: setlists = [], isLoading: setlistsLoading } = useQuery({
    queryKey:
      userId && activeBandId ? queryKeys.bandSetlists(userId, activeBandId) : ['anon', 'setlists'],
    queryFn: () => fetchBandSetlists(activeBandId!),
    enabled: Boolean(userId && activeBandId),
  });

  const { data: songs = [], isLoading: songsLoading } = useQuery({
    queryKey:
      userId && activeBandId ? queryKeys.bandSongs(userId, activeBandId) : ['anon', 'songs'],
    queryFn: () => fetchBandSongs(activeBandId!),
    enabled: Boolean(userId && activeBandId),
  });

  const createSetlistMutation = useMutation({
    mutationFn: () =>
      createBandSetlist({
        bandId: activeBandId!,
        createdBy: userId!,
        name: setlistName,
        description: setlistDesc,
      }),
    onSuccess: (created) => {
      setSetlistName('');
      setSetlistDesc('');
      setShowCreate(false);
      if (userId && activeBandId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.bandSetlists(userId, activeBandId) });
      }
      router.push(`/setlists/${created.id}`);
    },
    onError: (err: Error) => Alert.alert('Could not create setlist', err.message),
  });

  const createSongMutation = useMutation({
    mutationFn: async () => {
      if (!songTitle.trim()) throw new Error('Song name is required');
      const mins = songDurationMin.trim() ? Number(songDurationMin) : null;
      const durationSeconds = mins && Number.isFinite(mins) && mins > 0 ? Math.round(mins * 60) : null;
      const links: SongReferenceLink[] = [];
      if (songLinkUrl.trim()) {
        const lower = songLinkUrl.toLowerCase();
        const platform: SongReferenceLink['platform'] = lower.includes('spotify')
          ? 'spotify'
          : lower.includes('tidal')
          ? 'tidal'
          : lower.includes('youtu')
          ? 'youtube'
          : 'other';
        links.push({ platform, url: songLinkUrl.trim() });
      }
      return createBandSong({
        bandId: activeBandId!,
        createdBy: userId!,
        title: songTitle,
        musicalKey: songKey,
        versionArrangement: songVersion,
        artist: songAuthor,
        durationSeconds,
        referenceLinks: links,
      });
    },
    onSuccess: () => {
      setSongTitle('');
      setSongKey('');
      setSongVersion('');
      setSongAuthor('');
      setSongDurationMin('');
      setSongLinkUrl('');
      setShowCreate(false);
      if (userId && activeBandId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.bandSongs(userId, activeBandId) });
      }
    },
    onError: (err: Error) => Alert.alert('Could not add song', err.message),
  });

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable onPress={() => router.back()}>
          <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '600' }}>
            ‹ Back
          </Text>
        </Pressable>

        <BandSwitcherBar />

        <View style={styles.headerRow}>
          <Text style={[styles.h1, { color: colors.textPrimary }]}>
            {tab === 'setlists' ? en.setlists.title : en.setlists.songsTitle}
          </Text>
          {isAdmin && activeBand ? (
            <Button
              label={
                showCreate
                  ? 'Close'
                  : tab === 'setlists'
                  ? en.setlists.newSetlist
                  : en.setlists.addSong
              }
              variant={showCreate ? 'ghost' : 'gradient'}
              onPress={() => setShowCreate((v) => !v)}
            />
          ) : null}
        </View>

        <View style={styles.tabRow}>
          {(['setlists', 'songs'] as const).map((t) => {
            const active = tab === t;
            return (
              <Pressable
                key={t}
                onPress={() => {
                  setTab(t);
                  setShowCreate(false);
                }}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.brandPrimarySubtle : colors.bgSurface,
                    borderColor: active ? colors.brandPrimary : colors.borderSubtle,
                  },
                ]}
              >
                <Text
                  style={{
                    color: active ? colors.brandPrimary : colors.textSecondary,
                    fontSize: 12,
                    fontWeight: '700',
                  }}
                >
                  {t === 'setlists' ? en.setlists.title : en.setlists.songsTitle}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {showCreate && tab === 'setlists' ? (
          <BentoCard borderColor={colors.brandPrimary}>
            <Text style={[styles.h2, { color: colors.textPrimary }]}>Create setlist</Text>
            <TextInput
              value={setlistName}
              onChangeText={setSetlistName}
              placeholder="Setlist name (e.g. Friday Club Main Set)"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { backgroundColor: colors.bgElevated, borderColor: colors.borderDefault, color: colors.textPrimary }]}
            />
            <TextInput
              value={setlistDesc}
              onChangeText={setSetlistDesc}
              placeholder="Optional description"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { backgroundColor: colors.bgElevated, borderColor: colors.borderDefault, color: colors.textPrimary }]}
            />
            <Button
              label="Save setlist"
              variant="success"
              onPress={() => createSetlistMutation.mutate()}
              loading={createSetlistMutation.isPending}
            />
          </BentoCard>
        ) : null}

        {showCreate && tab === 'songs' ? (
          <BentoCard borderColor={colors.brandSecondary}>
            <Text style={[styles.h2, { color: colors.textPrimary }]}>Add song to library</Text>
            <TextInput
              value={songTitle}
              onChangeText={setSongTitle}
              placeholder="Song name (e.g. Superstition)"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { backgroundColor: colors.bgElevated, borderColor: colors.borderDefault, color: colors.textPrimary }]}
            />
            <View style={styles.row}>
              <TextInput
                value={songKey}
                onChangeText={setSongKey}
                placeholder="Key (e.g. Em)"
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { flex: 1, backgroundColor: colors.bgElevated, borderColor: colors.borderDefault, color: colors.textPrimary }]}
              />
              <TextInput
                value={songDurationMin}
                onChangeText={setSongDurationMin}
                placeholder="Length (min)"
                keyboardType="decimal-pad"
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { flex: 1, backgroundColor: colors.bgElevated, borderColor: colors.borderDefault, color: colors.textPrimary }]}
              />
            </View>
            <TextInput
              value={songAuthor}
              onChangeText={setSongAuthor}
              placeholder="Author / artist (e.g. Stevie Wonder)"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { backgroundColor: colors.bgElevated, borderColor: colors.borderDefault, color: colors.textPrimary }]}
            />
            <TextInput
              value={songVersion}
              onChangeText={setSongVersion}
              placeholder="Version (e.g. Live from Woodstock)"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { backgroundColor: colors.bgElevated, borderColor: colors.borderDefault, color: colors.textPrimary }]}
            />
            <TextInput
              value={songLinkUrl}
              onChangeText={setSongLinkUrl}
              placeholder="Reference link (Spotify, Tidal, YouTube...)"
              autoCapitalize="none"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { backgroundColor: colors.bgElevated, borderColor: colors.borderDefault, color: colors.textPrimary }]}
            />
            <Button
              label="Save song"
              variant="success"
              onPress={() => createSongMutation.mutate()}
              loading={createSongMutation.isPending}
            />
          </BentoCard>
        ) : null}

        {tab === 'setlists' ? (
          setlistsLoading ? (
            <ActivityIndicator color={colors.brandPrimary} />
          ) : setlists.length === 0 ? (
            <BentoCard>
              <Text style={{ color: colors.textMuted, fontSize: 14 }}>
                No setlists created for this band yet.
              </Text>
            </BentoCard>
          ) : (
            setlists.map((sl) => (
              <Pressable key={sl.id} onPress={() => router.push(`/setlists/${sl.id}`)}>
                <BentoCard borderColor={colors.brandAccent}>
                  <Text style={{ color: colors.brandAccent, fontSize: 11, fontWeight: '700' }}>
                    {sl.setlist_type.toUpperCase()} SETLIST
                  </Text>
                  <Text style={[styles.h2, { color: colors.textPrimary }]}>{sl.name}</Text>
                  {sl.description ? (
                    <Text style={{ color: colors.textSecondary, fontSize: 13 }}>{sl.description}</Text>
                  ) : null}
                </BentoCard>
              </Pressable>
            ))
          )
        ) : songsLoading ? (
          <ActivityIndicator color={colors.brandSecondary} />
        ) : songs.length === 0 ? (
          <BentoCard>
            <Text style={{ color: colors.textMuted, fontSize: 14 }}>
              No songs in this band library yet.
            </Text>
          </BentoCard>
        ) : (
          songs.map((song) => (
            <BentoCard key={song.id}>
              <View style={styles.headerRow}>
                <Text style={[styles.h2, { color: colors.textPrimary, flex: 1 }]}>
                  {song.title}
                </Text>
                {song.musical_key ? (
                  <View style={[styles.keyPill, { backgroundColor: colors.brandAccentSubtle }]}>
                    <Text style={{ color: colors.brandAccent, fontSize: 13, fontWeight: '800' }}>
                      {song.musical_key}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
                {[song.artist, song.version_arrangement, formatDurationSeconds(song.duration_seconds)]
                  .filter(Boolean)
                  .join(' • ')}
              </Text>
              {song.reference_links?.length ? (
                <View style={styles.tabRow}>
                  {song.reference_links.map((link, idx) => (
                    <Pressable
                      key={idx}
                      onPress={() => Linking.openURL(link.url)}
                      style={[styles.chip, { backgroundColor: colors.bgElevated, borderColor: colors.brandSecondary }]}
                    >
                      <Text style={{ color: colors.brandSecondary, fontSize: 11, fontWeight: '700' }}>
                        Open {link.platform}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </BentoCard>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: 48, gap: spacing.lg },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  h1: { fontSize: 22, fontWeight: '700' },
  h2: { fontSize: 16, fontWeight: '700' },
  tabRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: radii.full, borderWidth: 1 },
  keyPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radii.md },
  row: { flexDirection: 'row', gap: spacing.sm },
  input: {
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    fontSize: 14,
  },
});
