// My songs — personal song library with SuBeato chord charts.
// Like personal equipment: songs belong to the user; the owner chooses which bands can see each one.
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useBandContext, useI18n, useTheme } from '@/providers/AppProviders';
import {
  createPersonalSong,
  deletePersonalSong,
  fetchMyPersonalSongs,
  revokeSongBandAccess,
  shareSongWithBand,
  type PersonalSong,
} from '@/api/songs';
import { queryKeys } from '@/lib/queryKeys';
import { KeyPicker } from '@/subeato/KeyPicker';
import { newSong, type SongKey } from '@/subeato/model';
import { formatMusicalKey, hasChart, songToChart } from '@/subeato/songChart';
import { primitives, radii, spacing } from '@/theme/tokens';

export default function MySongsScreen() {
  const { colors } = useTheme();
  const { tr } = useI18n();
  const { user, bands } = useBandContext();
  const router = useRouter();
  const queryClient = useQueryClient();
  const userId = user?.id ?? null;

  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newKey, setNewKey] = useState<SongKey | null>(null);
  const [pickingKey, setPickingKey] = useState(false);
  const [sharing, setSharing] = useState<PersonalSong | null>(null);

  const activeBands = useMemo(() => bands.filter((b) => b.status === 'active'), [bands]);

  const { data: songs = [], isLoading } = useQuery({
    queryKey: userId ? queryKeys.personalSongs(userId) : ['anon', 'personal-songs'],
    queryFn: () => fetchMyPersonalSongs(userId!),
    enabled: Boolean(userId),
  });

  const refresh = () => {
    if (userId) queryClient.invalidateQueries({ queryKey: queryKeys.userRoot(userId) });
  };

  const createMutation = useMutation({
    mutationFn: () => {
      const draft = newSong(newKey);
      return createPersonalSong({
        userId: userId!,
        title: newTitle.trim() || tr('New song', 'Nova pesma'),
        musicalKey: formatMusicalKey(newKey),
        chart: songToChart(draft),
      });
    },
    onSuccess: (song) => {
      setCreating(false);
      setNewTitle('');
      setNewKey(null);
      refresh();
      router.push(`/songs/${song.id}` as never);
    },
    onError: (e: Error) => Alert.alert(tr('Could not create song', 'Pesma nije napravljena'), e.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deletePersonalSong(id),
    onSuccess: refresh,
    onError: (e: Error) => Alert.alert(tr('Could not delete song', 'Pesma nije obrisana'), e.message),
  });

  const shareMutation = useMutation({
    mutationFn: async ({ song, bandId, on }: { song: PersonalSong; bandId: string; on: boolean }) => {
      const active = song.band_access.find((a) => a.band_id === bandId && !a.revoked_at);
      if (on && !active) await shareSongWithBand({ songId: song.id, bandId, grantedBy: userId! });
      if (!on && active) await revokeSongBandAccess(active.id);
    },
    onSuccess: refresh,
    onError: (e: Error) => Alert.alert(tr('Could not update sharing', 'Deljenje nije promenjeno'), e.message),
  });

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? songs.filter((s) => s.title.toLowerCase().includes(q) || s.artist?.toLowerCase().includes(q)) : songs;
  }, [songs, query]);

  // Keep the share sheet in sync with fresh data after each toggle.
  const sharingSong = sharing ? songs.find((s) => s.id === sharing.id) ?? sharing : null;

  const sharedBandNames = (song: PersonalSong) =>
    song.band_access
      .filter((a) => !a.revoked_at)
      .map((a) => activeBands.find((b) => b.band_id === a.band_id)?.band.name)
      .filter(Boolean)
      .join(', ');

  const confirmDelete = (song: PersonalSong) =>
    Alert.alert(
      tr('Delete song?', 'Obrisati pesmu?'),
      tr(
        `"${song.title}" will be removed from your library. Copies bands already took stay with them.`,
        `"${song.title}" će biti obrisana iz tvoje biblioteke. Kopije koje su bendovi već uzeli ostaju njima.`
      ),
      [
        { text: tr('Cancel', 'Otkaži'), style: 'cancel' },
        { text: tr('Delete', 'Obriši'), style: 'destructive', onPress: () => deleteMutation.mutate(song.id) },
      ]
    );

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.headerRow}>
          <Pressable onPress={() => router.back()} hitSlop={8}>
            <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '600' }}>
              ‹ {tr('Back', 'Nazad')}
            </Text>
          </Pressable>
          <Pressable onPress={() => setCreating(true)} style={[styles.pill, { backgroundColor: colors.brandPrimary }]}>
            <Text style={styles.pillText}>+ {tr('New song', 'Nova pesma')}</Text>
          </Pressable>
        </View>

        <Text style={[styles.title, { color: colors.textPrimary }]}>{tr('My songs', 'Moje pesme')}</Text>
        <Text style={{ color: colors.textMuted, fontSize: 13 }}>
          {tr(
            'Your songs and chord charts. Choose which bands can see each song.',
            'Tvoje pesme i akordi. Ti biraš koji bend vidi koju pesmu.'
          )}
        </Text>

        {songs.length > 5 ? (
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={tr('Search', 'Pretraga')}
            placeholderTextColor={colors.textMuted}
            style={[styles.input, { color: colors.textPrimary, backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}
          />
        ) : null}

        {isLoading ? (
          <ActivityIndicator color={colors.brandSecondary} style={{ marginTop: 24 }} />
        ) : visible.length === 0 ? (
          <View style={[styles.card, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}>
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>
              {tr('No songs yet. Write your first chord chart.', 'Još nema pesama. Napiši prvi chart.')}
            </Text>
          </View>
        ) : (
          visible.map((song) => {
            const shared = sharedBandNames(song);
            return (
              <Pressable
                key={song.id}
                onPress={() => router.push(`/songs/${song.id}` as never)}
                onLongPress={() => confirmDelete(song)}
                style={({ pressed }) => [
                  styles.card,
                  { backgroundColor: pressed ? colors.bgElevated : colors.bgSurface, borderColor: colors.borderSubtle },
                ]}
              >
                <Text
                  style={{
                    color: colors.textMuted,
                    fontSize: 9.5,
                    fontWeight: '600',
                    opacity: 0.72,
                    alignSelf: 'flex-end',
                    marginBottom: -4,
                  }}
                >
                  Powered by SuBeato
                </Text>
                <View style={styles.rowBetween}>
                  <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: '700', flex: 1 }} numberOfLines={1}>
                    {song.title}
                  </Text>
                  {song.musical_key ? (
                    <View style={[styles.keyBadge, { backgroundColor: primitives.yellow900 }]}>
                      <Text style={{ color: primitives.yellow300, fontSize: 11, fontWeight: '700' }}>{song.musical_key}</Text>
                    </View>
                  ) : null}
                </View>
                <View style={styles.rowBetween}>
                  <Text style={{ color: colors.textMuted, fontSize: 12, flex: 1 }} numberOfLines={1}>
                    {shared
                      ? `${tr('Shared with', 'Deljeno sa')} ${shared}`
                      : tr('Private', 'Samo ti')}
                    {hasChart(song) ? '' : ` • ${tr('no chords yet', 'bez akorda')}`}
                  </Text>
                  {activeBands.length ? (
                    <Pressable
                      onPress={() => setSharing(song)}
                      hitSlop={8}
                      style={[styles.smallPill, { backgroundColor: colors.brandSecondarySubtle }]}
                    >
                      <Text style={{ color: primitives.cyan300, fontSize: 11, fontWeight: '700' }}>
                        {tr('Share', 'Podeli')}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              </Pressable>
            );
          })
        )}
      </ScrollView>

      {/* New song */}
      <Modal visible={creating} transparent animationType="fade" onRequestClose={() => setCreating(false)}>
        <Pressable style={styles.backdrop} onPress={() => setCreating(false)}>
          <Pressable style={[styles.sheet, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}>
            <Text style={[styles.sheetTitle, { color: colors.textPrimary }]}>{tr('New song', 'Nova pesma')}</Text>
            <TextInput
              value={newTitle}
              onChangeText={setNewTitle}
              placeholder={tr('Song title', 'Naziv pesme')}
              placeholderTextColor={colors.textMuted}
              autoFocus
              style={[styles.input, { color: colors.textPrimary, backgroundColor: colors.bgElevated, borderColor: colors.borderSubtle }]}
            />
            <Pressable
              onPress={() => setPickingKey(true)}
              style={[styles.input, styles.rowBetween, { backgroundColor: colors.bgElevated, borderColor: colors.borderSubtle }]}
            >
              <Text style={{ color: colors.textMuted }}>{tr('Key', 'Tonalitet')}</Text>
              <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>
                {formatMusicalKey(newKey) ?? tr('None', 'Bez')}
              </Text>
            </Pressable>
            <Pressable
              disabled={createMutation.isPending}
              onPress={() => createMutation.mutate()}
              style={[styles.cta, { backgroundColor: colors.statusSuccess, opacity: createMutation.isPending ? 0.6 : 1 }]}
            >
              <Text style={{ color: primitives.neutral950, fontWeight: '800', fontSize: 15 }}>
                {tr('Write chords', 'Piši akorde')}
              </Text>
            </Pressable>
          </Pressable>
        </Pressable>
        <KeyPicker
          visible={pickingKey}
          notation="US"
          initial={newKey}
          onPick={(k) => {
            setNewKey(k);
            setPickingKey(false);
          }}
          onCancel={() => setPickingKey(false)}
        />
      </Modal>

      {/* Share with bands */}
      <Modal visible={!!sharingSong} transparent animationType="fade" onRequestClose={() => setSharing(null)}>
        <Pressable style={styles.backdrop} onPress={() => setSharing(null)}>
          <Pressable style={[styles.sheet, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}>
            <Text style={[styles.sheetTitle, { color: colors.textPrimary }]}>
              {tr('Share', 'Podeli')} "{sharingSong?.title}"
            </Text>
            <Text style={{ color: colors.textMuted, fontSize: 12 }}>
              {tr(
                'Band members can see the song. Admins can take a copy for the band; their edits never change your original.',
                'Članovi benda vide pesmu. Admin može da uzme kopiju za bend; njegove izmene nikad ne menjaju tvoj original.'
              )}
            </Text>
            {activeBands.map((b) => {
              const on = !!sharingSong?.band_access.some((a) => a.band_id === b.band_id && !a.revoked_at);
              return (
                <View key={b.band_id} style={[styles.rowBetween, { paddingVertical: spacing.sm }]}>
                  <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '600' }}>{b.band.name}</Text>
                  <Switch
                    value={on}
                    disabled={shareMutation.isPending}
                    trackColor={{ true: colors.statusSuccess, false: colors.bgInteractive }}
                    onValueChange={(v) => {
                      if (sharingSong) shareMutation.mutate({ song: sharingSong, bandId: b.band_id, on: v });
                    }}
                  />
                </View>
              );
            })}
            <Pressable onPress={() => setSharing(null)} style={[styles.cta, { backgroundColor: colors.bgInteractive }]}>
              <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>{tr('Done', 'Gotovo')}</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: 120 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 28, fontWeight: '800', marginTop: spacing.sm },
  pill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radii.full },
  pillText: { color: primitives.white, fontWeight: '700', fontSize: 12 },
  smallPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radii.full },
  card: { borderWidth: 1, borderRadius: radii.lg, padding: spacing.lg, gap: spacing.sm },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  keyBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radii.full },
  input: { borderWidth: 1, borderRadius: radii.md, paddingHorizontal: spacing.md, paddingVertical: 12, fontSize: 15 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: spacing.lg },
  sheet: { borderWidth: 1, borderRadius: radii.xl, padding: spacing.lg, gap: spacing.md },
  sheetTitle: { fontSize: 18, fontWeight: '800' },
  cta: { borderRadius: radii.md, paddingVertical: 14, alignItems: 'center' },
});
