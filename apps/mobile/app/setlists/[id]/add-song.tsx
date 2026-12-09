import React, { useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useBandContext, useTheme } from '@/providers/AppProviders';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import {
  addSongToSetlist,
  createBandSong,
  fetchBandSongs,
  fetchSetlistDetail,
} from '@/api/phase4';
import { formatDurationSeconds } from '@/lib/repertoire';
import { DUPLICATE_NAME_MESSAGE, hasDuplicateName } from '@/lib/validation';
import { queryKeys } from '@/lib/queryKeys';
import { primitives, radii, spacing } from '@/theme/tokens';
import type { SetlistSection, Song, SongReferenceLink } from '@/types/database';

const COMMON_KEYS = ['Em', 'Bm', 'G', 'Am', 'C', 'D', 'A', 'Eb minor', 'F#m', 'Dm'] as const;

const LINK_PLATFORMS: ReadonlyArray<{
  id: SongReferenceLink['platform'];
  label: string;
  activeBg: string;
  activeFg: string;
}> = [
  { id: 'spotify', label: 'Spotify', activeBg: primitives.emerald500, activeFg: primitives.neutral950 },
  { id: 'tidal', label: 'Tidal', activeBg: primitives.cyan500, activeFg: primitives.neutral950 },
  { id: 'youtube', label: 'YouTube', activeBg: primitives.coral500, activeFg: primitives.white },
  { id: 'other', label: '+ Link', activeBg: primitives.violet500, activeFg: primitives.white },
];

function parseDurationInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.includes(':')) {
    const [mStr, sStr] = trimmed.split(':');
    const m = parseInt(mStr ?? '0', 10);
    const s = parseInt(sStr ?? '0', 10);
    if (Number.isFinite(m) && Number.isFinite(s) && m >= 0 && s >= 0) {
      return m * 60 + s;
    }
    return null;
  }
  const mins = Number(trimmed);
  return Number.isFinite(mins) && mins > 0 ? Math.round(mins * 60) : null;
}

/**
 * Figma 08.2 Add Song Screen:
 * 1. Name of the song* | 2. Key | 3. Version / arrangement | 4. Author / artist
 * 5. Reference links (Spotify, Tidal, YouTube) | 6. Part of a medley | Duration & Section
 * Plus 1-tap "From library" toggle to insert existing band songs.
 */
export default function AddSongToSetlistScreen() {
  const { id, medley } = useLocalSearchParams<{ id: string; medley?: string }>();
  const { colors } = useTheme();
  const { user } = useBandContext();
  const router = useRouter();
  const queryClient = useQueryClient();
  const userId = user?.id ?? null;

  const [mode, setMode] = useState<'new' | 'library'>('new');
  const [title, setTitle] = useState('');
  const [selectedExistingSong, setSelectedExistingSong] = useState<Song | null>(null);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [author, setAuthor] = useState('');
  const [musicalKey, setMusicalKey] = useState('Em');
  const [version, setVersion] = useState('');
  const [platform, setPlatform] = useState<SongReferenceLink['platform']>('spotify');
  const [linkUrl, setLinkUrl] = useState('');
  const [isMedley, setIsMedley] = useState(medley === '1');
  const [medleyName, setMedleyName] = useState('Funk 70s medley');
  const [durationStr, setDurationStr] = useState('4:30');
  const [section, setSection] = useState<SetlistSection>('main');

  const { data: setlistData } = useQuery({
    queryKey: ['setlist-detail', id],
    queryFn: () => fetchSetlistDetail(id!),
    enabled: Boolean(id && userId),
  });

  const bandId = setlistData?.setlist.band_id ?? null;

  const { data: librarySongs = [] } = useQuery({
    queryKey: userId && bandId ? queryKeys.bandSongs(userId, bandId) : ['anon', 'songs'],
    queryFn: () => fetchBandSongs(bandId!),
    enabled: Boolean(userId && bandId),
  });

  // Live autocomplete suggestions as soon as user types in the Song Name field (prefix matches first)
  const matchingSongs = useMemo(() => {
    const q = title.trim().toLowerCase();
    if (!q) return [];
    const startsWith: Song[] = [];
    const contains: Song[] = [];
    for (const s of librarySongs) {
      const t = s.title.toLowerCase();
      if (t.startsWith(q)) startsWith.push(s);
      else if (t.includes(q)) contains.push(s);
    }
    return [...startsWith, ...contains].slice(0, 6);
  }, [librarySongs, title]);

  const applySuggestion = (song: Song) => {
    setSelectedExistingSong(song);
    setTitle(song.title);
    setAuthor(song.artist ?? '');
    setMusicalKey(song.musical_key ?? 'Em');
    setVersion(song.version_arrangement ?? '');
    if (song.duration_seconds != null) {
      setDurationStr(formatDurationSeconds(song.duration_seconds));
    }
    const firstLink = song.reference_links?.[0];
    if (firstLink) {
      setPlatform(firstLink.platform);
      setLinkUrl(firstLink.url);
    }
    setShowSuggestions(false);
  };

  const getMedleyGroupForAppend = () => {
    const existing = setlistData?.items ?? [];
    const last = existing[existing.length - 1];
    return isMedley && last?.is_medley ? last.medley_group_id : null;
  };

  const addNewSongMutation = useMutation({
    mutationFn: async () => {
      if (!userId || !bandId || !id) throw new Error('Setlist not ready');
      if (!title.trim()) throw new Error('Song name is required');

      const durationSeconds = parseDurationInput(durationStr);

      // Reuse existing library song if user picked one from autocomplete and didn't rename it
      if (
        selectedExistingSong &&
        selectedExistingSong.title.trim().toLowerCase() === title.trim().toLowerCase()
      ) {
        await addSongToSetlist({
          bandId,
          setlistId: id,
          songId: selectedExistingSong.id,
          position: setlistData?.items.length ?? 0,
          section,
          isMedley,
          medleyGroupId: getMedleyGroupForAppend(),
          medleyName: isMedley ? medleyName : null,
          transitionNote: isMedley ? 'No pause →' : null,
          durationSeconds,
        });
        return;
      }

      if (
        hasDuplicateName(
          title,
          librarySongs.map((s) => ({ id: s.id, name: s.title }))
        )
      ) {
        throw new Error(DUPLICATE_NAME_MESSAGE);
      }

      const links: SongReferenceLink[] = linkUrl.trim()
        ? [{ platform, url: linkUrl.trim() }]
        : [];

      const createdSong = await createBandSong({
        bandId,
        createdBy: userId,
        title,
        artist: author,
        musicalKey,
        versionArrangement: version,
        durationSeconds,
        referenceLinks: links,
      });

      await addSongToSetlist({
        bandId,
        setlistId: id,
        songId: createdSong.id,
        position: setlistData?.items.length ?? 0,
        section,
        isMedley,
        medleyGroupId: getMedleyGroupForAppend(),
        medleyName: isMedley ? medleyName : null,
        transitionNote: isMedley ? 'No pause →' : null,
        durationSeconds,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['setlist-detail', id] });
      if (userId && bandId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.bandSongs(userId, bandId) });
      }
      router.back();
    },
    onError: (err: Error) => Alert.alert('Could not add song', err.message),
  });

  const addFromLibraryMutation = useMutation({
    mutationFn: async (songId: string) => {
      if (!bandId || !id) throw new Error('Setlist not ready');
      await addSongToSetlist({
        bandId,
        setlistId: id,
        songId,
        position: setlistData?.items.length ?? 0,
        section,
        isMedley,
        medleyGroupId: getMedleyGroupForAppend(),
        medleyName: isMedley ? medleyName : null,
        transitionNote: isMedley ? 'No pause →' : null,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['setlist-detail', id] });
      router.back();
    },
    onError: (err: Error) => Alert.alert('Could not add song', err.message),
  });

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <KeyboardAwareScrollView contentContainerStyle={styles.content}>
          {/* Header matching Figma 08.2: Cancel | Add song | From library */}
          <View style={styles.header}>
            <Pressable onPress={() => router.back()} hitSlop={8}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Text style={styles.headerTitle}>Add song</Text>
            <Pressable
              onPress={() => setMode((m) => (m === 'new' ? 'library' : 'new'))}
              style={styles.libraryPill}
            >
              <Text style={styles.libraryPillText}>
                {mode === 'new' ? 'From library' : 'Create new'}
              </Text>
            </Pressable>
          </View>

          {mode === 'library' ? (
            <View style={{ gap: 10 }}>
              <Text style={styles.sectionHint}>
                Tap any song from your band library to append it to this setlist.
              </Text>
              {librarySongs.map((song) => (
                <Pressable
                  key={song.id}
                  onPress={() => addFromLibraryMutation.mutate(song.id)}
                  style={styles.libraryRow}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.librarySongTitle}>{song.title}</Text>
                    <Text style={styles.librarySongMeta}>
                      {[song.artist, song.version_arrangement].filter(Boolean).join(' • ') ||
                        'Band song'}
                    </Text>
                  </View>
                  {song.musical_key ? (
                    <View style={styles.keyBadge}>
                      <Text style={styles.keyBadgeText}>{song.musical_key}</Text>
                    </View>
                  ) : null}
                  <Text style={{ color: primitives.emerald500, fontSize: 12, fontWeight: '700' }}>
                    + Add
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <>
              {/* 1. Name of the song* with live Band Library autocomplete dropdown */}
              <View style={styles.field}>
                <View style={styles.labelRow}>
                  <Text style={styles.label}>1. Name of the song*</Text>
                  <Text style={styles.hint}>
                    {selectedExistingSong ? 'From saved library' : 'Type to search or create'}
                  </Text>
                </View>
                <TextInput
                  value={title}
                  onFocus={() => setShowSuggestions(true)}
                  onChangeText={(val) => {
                    setTitle(val);
                    setShowSuggestions(true);
                    if (
                      selectedExistingSong &&
                      val.trim().toLowerCase() !== selectedExistingSong.title.trim().toLowerCase()
                    ) {
                      setSelectedExistingSong(null);
                    }
                  }}
                  placeholder="Start typing song name..."
                  placeholderTextColor={primitives.neutral400}
                  style={styles.input}
                />

                {showSuggestions && matchingSongs.length > 0 ? (
                  <View style={styles.autocompleteDropdown}>
                    <Text style={styles.autocompleteHeader}>
                      Saved in band library ({matchingSongs.length})
                    </Text>
                    {matchingSongs.map((song) => (
                      <View key={song.id} style={styles.autocompleteRow}>
                        <TouchableOpacity
                          activeOpacity={0.8}
                          onPress={() => applySuggestion(song)}
                          style={{ flex: 1, gap: 2 }}
                        >
                          <Text numberOfLines={1} style={styles.librarySongTitle}>
                            {song.title}
                          </Text>
                          <Text numberOfLines={1} style={styles.librarySongMeta}>
                            {[
                              song.artist,
                              song.musical_key,
                              song.duration_seconds != null
                                ? formatDurationSeconds(song.duration_seconds)
                                : null,
                            ]
                              .filter(Boolean)
                              .join(' • ') || 'Saved song'}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          activeOpacity={0.8}
                          onPress={() => addFromLibraryMutation.mutate(song.id)}
                          disabled={addFromLibraryMutation.isPending}
                          style={styles.quickAddChip}
                        >
                          <Text style={styles.quickAddChipText}>+ Add</Text>
                        </TouchableOpacity>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>

              {/* 4. Author / artist & 2. Key */}
              <View style={styles.row}>
                <View style={[styles.field, { flex: 1.35 }]}>
                  <Text style={styles.label}>4. Author / artist</Text>
                  <TextInput
                    value={author}
                    onChangeText={setAuthor}
                    placeholder="Jimi Hendrix"
                    placeholderTextColor={primitives.neutral400}
                    style={styles.input}
                  />
                </View>
                <View style={[styles.field, { flex: 0.9 }]}>
                  <Text style={styles.label}>2. Key</Text>
                  <TextInput
                    value={musicalKey}
                    onChangeText={setMusicalKey}
                    placeholder="Eb minor"
                    placeholderTextColor={primitives.neutral400}
                    style={styles.input}
                  />
                </View>
              </View>

              {/* Quick Key Chips */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.keyChipRow}>
                {COMMON_KEYS.map((k) => {
                  const active = musicalKey === k;
                  return (
                    <Pressable
                      key={k}
                      onPress={() => setMusicalKey(k)}
                      style={[
                        styles.quickKeyChip,
                        active && styles.quickKeyChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.quickKeyText,
                          active && { color: primitives.yellow500 },
                        ]}
                      >
                        {k}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              {/* 3. Version / arrangement */}
              <View style={styles.field}>
                <View style={styles.labelRow}>
                  <Text style={styles.label}>3. Version / arrangement</Text>
                  <Text style={styles.hint}>Optional</Text>
                </View>
                <TextInput
                  value={version}
                  onChangeText={setVersion}
                  placeholder="Live from Woodstock 1969"
                  placeholderTextColor={primitives.neutral400}
                  style={styles.input}
                />
              </View>

              {/* 5. Reference links card */}
              <View style={styles.linksBox}>
                <Text style={styles.label}>5. Reference links</Text>
                <View style={styles.platformRow}>
                  {LINK_PLATFORMS.map((p) => {
                    const active = platform === p.id;
                    return (
                      <Pressable
                        key={p.id}
                        onPress={() => setPlatform(p.id)}
                        style={[
                          styles.platformPill,
                          {
                            backgroundColor: active ? p.activeBg : primitives.neutral800,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.platformPillText,
                            { color: active ? p.activeFg : primitives.neutral200 },
                          ]}
                        >
                          {p.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <TextInput
                  value={linkUrl}
                  onChangeText={setLinkUrl}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  placeholder="https://open.spotify.com/track/..."
                  placeholderTextColor={primitives.neutral400}
                  style={styles.input}
                />
              </View>

              {/* 6. Part of a medley Violet card */}
              <View style={styles.medleyCard}>
                <View style={styles.medleyTop}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.medleyTitle}>6. Part of a medley</Text>
                    <Text style={styles.medleySub}>Chains smoothly into the next song</Text>
                  </View>
                  <Switch
                    value={isMedley}
                    onValueChange={setIsMedley}
                    trackColor={{ false: primitives.neutral800, true: primitives.emerald500 }}
                    thumbColor={primitives.white}
                  />
                </View>
                {isMedley ? (
                  <View style={styles.row}>
                    <TextInput
                      value={medleyName}
                      onChangeText={setMedleyName}
                      placeholder="Funk 70s medley"
                      placeholderTextColor={primitives.neutral400}
                      style={[styles.input, { flex: 1, backgroundColor: primitives.neutral900 }]}
                    />
                    <View style={styles.noPauseBadge}>
                      <Text style={styles.noPauseText}>No pause →</Text>
                    </View>
                  </View>
                ) : null}
              </View>

              {/* Duration & Section */}
              <View style={styles.row}>
                <View style={[styles.field, { flex: 1 }]}>
                  <Text style={styles.label}>Duration</Text>
                  <TextInput
                    value={durationStr}
                    onChangeText={setDurationStr}
                    placeholder="5:12"
                    placeholderTextColor={primitives.neutral400}
                    style={styles.input}
                  />
                </View>
                <View style={[styles.field, { flex: 1.2 }]}>
                  <Text style={styles.label}>Section</Text>
                  <View style={styles.sectionToggle}>
                    {(['main', 'encore'] as const).map((sec) => {
                      const active = section === sec;
                      return (
                        <Pressable
                          key={sec}
                          onPress={() => setSection(sec)}
                          style={[styles.secBtn, active && styles.secBtnActive]}
                        >
                          <Text
                            style={[
                              styles.secBtnText,
                              active && { color: primitives.neutral50 },
                            ]}
                          >
                            {sec === 'main' ? 'Main set' : 'Encore'}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              </View>

              {/* Bottom Glowing Emerald CTA */}
              <Pressable
                onPress={() => addNewSongMutation.mutate()}
                disabled={addNewSongMutation.isPending}
                style={({ pressed }) => [styles.submitBtn, { opacity: pressed ? 0.9 : 1 }]}
              >
                <Text style={styles.submitBtnText}>
                  {addNewSongMutation.isPending ? 'Adding...' : 'Add song to setlist'}
                </Text>
              </Pressable>
            </>
          )}
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: 48, gap: 14 },

  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cancelText: { color: primitives.neutral400, fontSize: 14, fontWeight: '600' },
  headerTitle: { color: primitives.neutral50, fontSize: 17, fontWeight: '800' },
  libraryPill: {
    backgroundColor: primitives.cyan900,
    borderColor: primitives.cyan500,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: radii.full,
  },
  libraryPillText: { color: primitives.cyan400, fontSize: 11, fontWeight: '700' },

  field: { gap: 6 },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { color: primitives.neutral200, fontSize: 12, fontWeight: '700' },
  hint: { color: primitives.neutral400, fontSize: 11 },
  input: {
    height: 44,
    backgroundColor: primitives.neutral800,
    borderColor: primitives.neutral700,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    color: primitives.neutral50,
    fontSize: 14,
  },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center' },

  keyChipRow: { gap: 6, paddingVertical: 2 },
  quickKeyChip: {
    backgroundColor: primitives.neutral900,
    borderColor: primitives.neutral700,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.full,
  },
  quickKeyChipActive: {
    backgroundColor: primitives.yellow900,
    borderColor: primitives.yellow500,
  },
  quickKeyText: { color: primitives.neutral200, fontSize: 11, fontWeight: '700' },

  linksBox: {
    backgroundColor: primitives.neutral900,
    borderColor: primitives.neutral800,
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    gap: 10,
  },
  platformRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  platformPill: { paddingHorizontal: 11, paddingVertical: 5, borderRadius: radii.full },
  platformPillText: { fontSize: 11, fontWeight: '700' },

  medleyCard: {
    backgroundColor: primitives.violet900,
    borderColor: primitives.violet500,
    borderWidth: 1.5,
    borderRadius: 18,
    padding: 14,
    gap: 10,
  },
  medleyTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  medleyTitle: { color: primitives.neutral50, fontSize: 14, fontWeight: '700' },
  medleySub: { color: primitives.violet300, fontSize: 11 },
  noPauseBadge: {
    backgroundColor: primitives.yellow900,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: radii.md,
  },
  noPauseText: { color: primitives.yellow500, fontSize: 11, fontWeight: '800' },

  sectionToggle: {
    flexDirection: 'row',
    backgroundColor: primitives.neutral800,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: primitives.neutral700,
    padding: 3,
    height: 44,
  },
  secBtn: { flex: 1, borderRadius: radii.sm, alignItems: 'center', justifyContent: 'center' },
  secBtnActive: { backgroundColor: primitives.violet500 },
  secBtnText: { color: primitives.neutral400, fontSize: 12, fontWeight: '700' },

  submitBtn: {
    backgroundColor: primitives.emerald500,
    minHeight: 48,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    shadowColor: primitives.emerald500,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 5,
  },
  submitBtnText: { color: primitives.neutral950, fontSize: 14, fontWeight: '800' },

  sectionHint: { color: primitives.neutral400, fontSize: 12 },
  libraryRow: {
    backgroundColor: primitives.neutral900,
    borderColor: primitives.neutral800,
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  librarySongTitle: { color: primitives.neutral50, fontSize: 15, fontWeight: '700' },
  librarySongMeta: { color: primitives.neutral400, fontSize: 12 },
  keyBadge: {
    backgroundColor: primitives.yellow900,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radii.sm,
  },
  keyBadgeText: { color: primitives.yellow500, fontSize: 11, fontWeight: '800' },
  autocompleteDropdown: {
    marginTop: 6,
    backgroundColor: '#2B2640',
    borderColor: 'rgba(70, 187, 202, 0.65)',
    borderWidth: 1.25,
    borderRadius: 16,
    padding: 10,
    gap: 8,
  },
  autocompleteHeader: {
    color: primitives.cyan300,
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 4,
  },
  autocompleteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: primitives.neutral900,
    borderColor: primitives.neutral800,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  quickAddChip: {
    backgroundColor: primitives.emerald900,
    borderColor: primitives.emerald500,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.full,
  },
  quickAddChipText: {
    color: primitives.emerald400,
    fontSize: 12,
    fontWeight: '800',
  },
});
