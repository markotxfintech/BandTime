import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  LayoutAnimation,
  Linking,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  UIManager,
  View,
} from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react-native';
import { useBandContext, useI18n, useTheme } from '@/providers/AppProviders';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { ModalBackdrop, modalSurfaceColors } from '@/components/ModalBackdrop';
import { SwipeSetlistCard } from '@/components/SwipeSetlistCard';
import { SwipeSongCard } from '@/components/SwipeSongCard';
import { copySongToBand, fetchSongsSharedWithBand } from '@/api/songs';
import { hasChart } from '@/subeato/songChart';
import {
  archiveSetlist,
  createBandSetlist,
  createBandSong,
  createSongSuggestion,
  deleteBandSong,
  deleteSetlist,
  fetchBandSetlists,
  fetchBandSongSuggestions,
  fetchBandSongs,
  updateBandSong,
} from '@/api/phase4';
import { formatDurationSeconds } from '@/lib/repertoire';
import { DUPLICATE_NAME_MESSAGE, hasDuplicateName } from '@/lib/validation';
import { queryKeys } from '@/lib/queryKeys';
import { primitives, radii, spacing } from '@/theme/tokens';
import type { Setlist, SetlistType, Song, SongReferenceLink } from '@/types/database';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

function platformStyle(platform: SongReferenceLink['platform']) {
  if (platform === 'spotify') return { bg: primitives.emerald900, fg: primitives.emerald500, label: 'Spotify' };
  if (platform === 'tidal') return { bg: primitives.cyan900, fg: primitives.cyan400, label: 'Tidal' };
  if (platform === 'youtube') return { bg: primitives.coral900, fg: primitives.coral400, label: 'YouTube' };
  return { bg: primitives.neutral800, fg: primitives.neutral200, label: 'Link' };
}

export default function SetlistsIndexScreen() {
  const { create } = useLocalSearchParams<{ create?: string }>();
  const { colors } = useTheme();
  const { t, tr } = useI18n();
  const { user, activeBand, activeBandId } = useBandContext();
  const router = useRouter();
  const queryClient = useQueryClient();
  const userId = user?.id ?? null;
  const isAdmin = activeBand?.role === 'owner' || activeBand?.role === 'admin';

  const [tab, setTab] = useState<'setlists' | 'songs'>('setlists');
  const [setlistFilter, setSetlistFilter] = useState<'active' | 'archived'>('active');
  const [showCreate, setShowCreate] = useState(create === '1' && isAdmin);
  const [showSuggestForm, setShowSuggestForm] = useState(false);

  // Song suggestion form (for Members)
  const [suggestTitle, setSuggestTitle] = useState('');
  const [suggestArtist, setSuggestArtist] = useState('');
  const [suggestNotes, setSuggestNotes] = useState('');
  const [suggestLink, setSuggestLink] = useState('');

  // Setlist form
  const [setlistName, setSetlistName] = useState('');
  const [setlistDesc, setSetlistDesc] = useState('');
  const [setlistType, setSetlistType] = useState<SetlistType>('concert');

  // Song form (create)
  const [songTitle, setSongTitle] = useState('');
  const [songKey, setSongKey] = useState('');
  const [songVersion, setSongVersion] = useState('');
  const [songAuthor, setSongAuthor] = useState('');
  const [songDurationMin, setSongDurationMin] = useState('');
  const [songLinkUrl, setSongLinkUrl] = useState('');

  // Song edit modal state
  const [editingSong, setEditingSong] = useState<Song | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editAuthor, setEditAuthor] = useState('');
  const [editKey, setEditKey] = useState('');
  const [editVersion, setEditVersion] = useState('');
  const [editDuration, setEditDuration] = useState('');
  const [editLinkUrl, setEditLinkUrl] = useState('');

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

  const { data: suggestions = [] } = useQuery({
    queryKey:
      userId && activeBandId
        ? [...queryKeys.bandSongs(userId, activeBandId), 'suggestions']
        : ['anon', 'suggestions'],
    queryFn: () => fetchBandSongSuggestions(activeBandId!),
    enabled: Boolean(userId && activeBandId),
  });

  // Personal songs bandmates shared with this band (SuBeato charts)
  const { data: sharedSongs = [] } = useQuery({
    queryKey:
      userId && activeBandId ? queryKeys.bandSharedSongs(userId, activeBandId) : ['anon', 'shared-songs'],
    queryFn: () => fetchSongsSharedWithBand(activeBandId!),
    enabled: Boolean(userId && activeBandId),
  });

  const copySongMutation = useMutation({
    mutationFn: (songId: string) => copySongToBand(songId, activeBandId!),
    onSuccess: () => {
      if (userId && activeBandId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.bandSongs(userId, activeBandId) });
      }
    },
    onError: (err: Error) => Alert.alert(tr('Could not add song', 'Pesma nije dodata'), err.message),
  });

  const suggestSongMutation = useMutation({
    mutationFn: async () => {
      if (!suggestTitle.trim()) throw new Error('Song name is required');
      const links: SongReferenceLink[] = [];
      if (suggestLink.trim()) {
        const lower = suggestLink.toLowerCase();
        const platform: SongReferenceLink['platform'] = lower.includes('spotify')
          ? 'spotify'
          : lower.includes('tidal')
          ? 'tidal'
          : lower.includes('youtu')
          ? 'youtube'
          : 'other';
        links.push({ platform, url: suggestLink.trim() });
      }
      return createSongSuggestion({
        bandId: activeBandId!,
        suggestedBy: userId!,
        title: suggestTitle,
        artist: suggestArtist,
        notes: suggestNotes,
        referenceLinks: links,
      });
    },
    onSuccess: () => {
      setSuggestTitle('');
      setSuggestArtist('');
      setSuggestNotes('');
      setSuggestLink('');
      setShowSuggestForm(false);
      setTab('songs');
      if (userId && activeBandId) {
        queryClient.invalidateQueries({
          queryKey: [...queryKeys.bandSongs(userId, activeBandId), 'suggestions'],
        });
      }
      Alert.alert('Song suggested', 'Your song suggestion was sent to the band.');
    },
    onError: (err: Error) => Alert.alert('Could not suggest song', err.message),
  });

  const activeSetlists = useMemo(
    () => setlists.filter((sl) => !sl.archived_at),
    [setlists]
  );
  const archivedSetlists = useMemo(
    () => setlists.filter((sl) => Boolean(sl.archived_at)),
    [setlists]
  );
  const visibleSetlists = setlistFilter === 'active' ? activeSetlists : archivedSetlists;

  const invalidateSetlists = () => {
    if (userId && activeBandId) {
      queryClient.invalidateQueries({ queryKey: queryKeys.bandSetlists(userId, activeBandId) });
    }
  };

  const createSetlistMutation = useMutation({
    mutationFn: () => {
      if (!setlistName.trim()) throw new Error('Setlist name is required');
      if (hasDuplicateName(setlistName, setlists)) {
        throw new Error(DUPLICATE_NAME_MESSAGE);
      }
      return createBandSetlist({
        bandId: activeBandId!,
        createdBy: userId!,
        name: setlistName,
        description: setlistDesc,
        setlistType,
      });
    },
    onSuccess: (created) => {
      setSetlistName('');
      setSetlistDesc('');
      setShowCreate(false);
      setSetlistFilter('active');
      invalidateSetlists();
      router.push(`/setlists/${created.id}`);
    },
    onError: (err: Error) => Alert.alert('Could not create setlist', err.message),
  });

  const archiveMutation = useMutation({
    mutationFn: ({ setlistId, archived }: { setlistId: string; archived: boolean }) =>
      archiveSetlist(setlistId, archived),
    onMutate: () => {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    },
    onSuccess: () => invalidateSetlists(),
    onError: (err: Error) => Alert.alert('Could not update setlist', err.message),
  });

  const deleteSetlistMutation = useMutation({
    mutationFn: (setlistId: string) => deleteSetlist(setlistId),
    onMutate: () => {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    },
    onSuccess: () => invalidateSetlists(),
    onError: (err: Error) => Alert.alert('Could not delete setlist', err.message),
  });

  const confirmDeleteSetlist = (sl: Setlist) => {
    Alert.alert(
      'Delete setlist',
      `Permanently delete "${sl.name}" and its song order? Your band song library stays intact.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => deleteSetlistMutation.mutate(sl.id),
        },
      ]
    );
  };

  const createSongMutation = useMutation({
    mutationFn: async () => {
      if (!songTitle.trim()) throw new Error('Song name is required');
      if (
        hasDuplicateName(
          songTitle,
          songs.map((s) => ({ id: s.id, name: s.title }))
        )
      ) {
        throw new Error(DUPLICATE_NAME_MESSAGE);
      }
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

  const openEditSong = (song: Song) => {
    setEditingSong(song);
    setEditTitle(song.title);
    setEditAuthor(song.artist ?? '');
    setEditKey(song.musical_key ?? '');
    setEditVersion(song.version_arrangement ?? '');
    if (song.duration_seconds) {
      const m = Math.floor(song.duration_seconds / 60);
      const s = song.duration_seconds % 60;
      setEditDuration(`${m}:${String(s).padStart(2, '0')}`);
    } else {
      setEditDuration('');
    }
    setEditLinkUrl(song.reference_links?.[0]?.url ?? '');
  };

  const parseDurationInput = (raw: string): number | null => {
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
  };

  const updateSongMutation = useMutation({
    mutationFn: async () => {
      if (!editingSong) throw new Error('No song selected');
      if (!editTitle.trim()) throw new Error('Song name is required');
      if (
        hasDuplicateName(
          editTitle,
          songs.map((s) => ({ id: s.id, name: s.title })),
          editingSong.id
        )
      ) {
        throw new Error(DUPLICATE_NAME_MESSAGE);
      }
      const links: SongReferenceLink[] = [];
      if (editLinkUrl.trim()) {
        const lower = editLinkUrl.toLowerCase();
        const platform: SongReferenceLink['platform'] = lower.includes('spotify')
          ? 'spotify'
          : lower.includes('tidal')
          ? 'tidal'
          : lower.includes('youtu')
          ? 'youtube'
          : 'other';
        links.push({ platform, url: editLinkUrl.trim() });
      }
      return updateBandSong(editingSong.id, {
        title: editTitle,
        artist: editAuthor,
        musicalKey: editKey,
        versionArrangement: editVersion,
        durationSeconds: parseDurationInput(editDuration),
        referenceLinks: links,
      });
    },
    onSuccess: () => {
      setEditingSong(null);
      if (userId && activeBandId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.bandSongs(userId, activeBandId) });
        queryClient.invalidateQueries({ queryKey: ['setlist-detail'] });
      }
    },
    onError: (err: Error) => Alert.alert('Could not update song', err.message),
  });

  const deleteSongMutation = useMutation({
    mutationFn: (songId: string) => deleteBandSong(songId),
    onMutate: () => {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    },
    onSuccess: () => {
      if (userId && activeBandId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.bandSongs(userId, activeBandId) });
      }
    },
    onError: (err: Error) => Alert.alert('Could not delete song', err.message),
  });

  const confirmDeleteSong = (song: Song) => {
    Alert.alert(
      'Delete song',
      `Delete "${song.title}" from ${activeBand?.band.name ?? 'the band'} song library?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => deleteSongMutation.mutate(song.id),
        },
      ]
    );
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Fixed Header outside ScrollView */}
        <View style={styles.fixedHeader}>
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => router.back()}
            hitSlop={{ top: 10, bottom: 12, left: 12, right: 16 }}
          >
            <Text style={{ color: colors.brandSecondary, fontSize: 15, fontWeight: '700' }}>
              ← {tr('Back', 'Nazad')}
            </Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          automaticallyAdjustKeyboardInsets
        >
          {/* Title + Upper-Right Action Pill (exact same position as Equipment "+ Add gear") */}
          <View style={styles.titleActionRow}>
            <View style={{ gap: 2, flex: 1 }}>
              <Text style={[styles.h1, { color: colors.textPrimary }]}>
                {tab === 'setlists' ? t.setlists.title : t.setlists.songsTitle}
              </Text>
              {activeBand ? (
                <Text style={{ color: colors.brandSecondary, fontSize: 12, fontWeight: '600' }}>
                  {activeBand.band.name} • {activeSetlists.length} {tr('active', 'aktivnih')} • {songs.length} {tr('songs', 'pesama')}
                </Text>
              ) : null}
            </View>
            {activeBand ? (
              isAdmin ? (
                <TouchableOpacity
                  activeOpacity={0.8}
                  hitSlop={{ top: 10, bottom: 10, left: 12, right: 12 }}
                  onPress={() => setShowCreate((v) => !v)}
                  style={[
                    styles.addPill,
                    { backgroundColor: showCreate ? colors.bgElevated : colors.brandPrimary },
                  ]}
                >
                  <Text
                    style={{
                      color: showCreate ? colors.textSecondary : primitives.white,
                      fontSize: 13,
                      fontWeight: '700',
                    }}
                  >
                    {showCreate
                      ? tr('Close', 'Zatvori')
                      : tab === 'setlists'
                      ? `+ ${tr('New setlist', 'Nova setlista')}`
                      : `+ ${tr('Add song', 'Dodaj pesmu')}`}
                  </Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  activeOpacity={0.8}
                  hitSlop={{ top: 10, bottom: 10, left: 12, right: 12 }}
                  onPress={() => setShowSuggestForm((v) => !v)}
                  style={[
                    styles.addPill,
                    { backgroundColor: showSuggestForm ? colors.bgElevated : primitives.cyan400 },
                  ]}
                >
                  <Text
                    style={{
                      color: showSuggestForm ? colors.textSecondary : primitives.neutral950,
                      fontSize: 13,
                      fontWeight: '800',
                    }}
                  >
                    {showSuggestForm ? tr('Close', 'Zatvori') : `+ ${tr('Suggest song', 'Predloži pesmu')}`}
                  </Text>
                </TouchableOpacity>
              )
            ) : null}
          </View>

          {/* Primary Segmented Toggle: Setlists | Song library */}
          <View
            style={[
              styles.segmentBar,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
            ]}
          >
            <Pressable
              onPress={() => {
                setTab('setlists');
                setShowCreate(false);
              }}
              style={[
                styles.segmentBtn,
                tab === 'setlists' && { backgroundColor: colors.brandPrimary },
              ]}
            >
              <Text
                style={{
                  color: tab === 'setlists' ? primitives.white : colors.textMuted,
                  fontSize: 13,
                  fontWeight: '700',
                }}
              >
                Setlists ({activeSetlists.length})
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setTab('songs');
                setShowCreate(false);
              }}
              style={[
                styles.segmentBtn,
                tab === 'songs' && { backgroundColor: colors.brandPrimary },
              ]}
            >
              <Text
                style={{
                  color: tab === 'songs' ? primitives.white : colors.textMuted,
                  fontSize: 13,
                  fontWeight: '700',
                }}
              >
                Song library ({songs.length})
              </Text>
            </Pressable>
          </View>

          {/* Active / Archived filter + gesture hint on Setlists tab */}
          {tab === 'setlists' && activeBand ? (
            <View style={styles.subFilterRow}>
              <View style={styles.pillGroup}>
                <Pressable
                  onPress={() => setSetlistFilter('active')}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor:
                        setlistFilter === 'active' ? primitives.cyan900 : colors.bgSurface,
                      borderColor:
                        setlistFilter === 'active' ? primitives.cyan500 : colors.borderSubtle,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color:
                        setlistFilter === 'active' ? primitives.cyan300 : colors.textSecondary,
                      fontSize: 12,
                      fontWeight: '700',
                    }}
                  >
                    Active ({activeSetlists.length})
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setSetlistFilter('archived')}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor:
                        setlistFilter === 'archived' ? primitives.violet900 : colors.bgSurface,
                      borderColor:
                        setlistFilter === 'archived' ? primitives.violet400 : colors.borderSubtle,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color:
                        setlistFilter === 'archived' ? primitives.violet300 : colors.textSecondary,
                      fontSize: 12,
                      fontWeight: '700',
                    }}
                  >
                    Archived ({archivedSetlists.length})
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {/* Large prominent My Songs CTA below filters (matches New event button scale) */}
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => router.push('/songs' as never)}
            style={{
              minHeight: 46,
              borderRadius: radii.md,
              backgroundColor: primitives.violet500,
              borderWidth: 1,
              borderColor: primitives.violet400,
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: 16,
              flexDirection: 'row',
              gap: 8,
            }}
          >
            <Text style={{ color: primitives.white, fontSize: 14, fontWeight: '800' }}>
              ♪ {tr('My songs', 'Moje pesme')}
            </Text>
          </TouchableOpacity>

          {tab === 'setlists' && isAdmin && visibleSetlists.length > 0 ? (
            <Text style={{ color: colors.textMuted, fontSize: 11, fontWeight: '600', marginTop: -4 }}>
              Swipe right to {setlistFilter === 'archived' ? 'restore' : 'archive'} • Swipe left to
              delete
            </Text>
          ) : null}

          {tab === 'songs' && isAdmin && songs.length > 0 ? (
            <Text style={{ color: colors.textMuted, fontSize: 11, fontWeight: '600', marginTop: -4 }}>
              {tr('Swipe right to edit • Swipe left to delete', 'Prevuci udesno za izmenu • Prevuci ulevo za brisanje')}
            </Text>
          ) : null}

          {/* Member Song Suggestion Form */}
          {showSuggestForm && !isAdmin && activeBand ? (
            <View
              style={[
                styles.card,
                { backgroundColor: colors.bgSurface, borderColor: primitives.cyan500 },
              ]}
            >
              <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '700' }}>
                Suggest a song for {activeBand.band.name}
              </Text>
              <TextInput
                value={suggestTitle}
                onChangeText={setSuggestTitle}
                placeholder="Song name *"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.bgElevated,
                    borderColor: colors.borderDefault,
                    color: colors.textPrimary,
                  },
                ]}
              />
              <TextInput
                value={suggestArtist}
                onChangeText={setSuggestArtist}
                placeholder="Artist / band"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.bgElevated,
                    borderColor: colors.borderDefault,
                    color: colors.textPrimary,
                  },
                ]}
              />
              <TextInput
                value={suggestLink}
                onChangeText={setSuggestLink}
                autoCapitalize="none"
                placeholder="Spotify / Tidal / YouTube link (optional)"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.bgElevated,
                    borderColor: colors.borderDefault,
                    color: colors.textPrimary,
                  },
                ]}
              />
              <TextInput
                value={suggestNotes}
                onChangeText={setSuggestNotes}
                placeholder="Why this song fits the set (optional)"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.bgElevated,
                    borderColor: colors.borderDefault,
                    color: colors.textPrimary,
                  },
                ]}
              />
              <Pressable
                onPress={() => suggestSongMutation.mutate()}
                disabled={suggestSongMutation.isPending}
                style={styles.emeraldCta}
              >
                <Text style={styles.emeraldCtaText}>
                  {suggestSongMutation.isPending ? 'Sending...' : 'Send song suggestion'}
                </Text>
              </Pressable>
            </View>
          ) : null}

          {/* Create Form */}
          {showCreate && tab === 'setlists' ? (
            <View
              style={[
                styles.card,
                { backgroundColor: colors.bgSurface, borderColor: primitives.violet500 },
              ]}
            >
              <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '700' }}>
                Create setlist
              </Text>
              <TextInput
                value={setlistName}
                onChangeText={setSetlistName}
                placeholder="Setlist name (e.g. Winter tour 2026)"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.bgElevated,
                    borderColor: colors.borderDefault,
                    color: colors.textPrimary,
                  },
                ]}
              />
              <TextInput
                value={setlistDesc}
                onChangeText={setSetlistDesc}
                placeholder="Optional gig or rehearsal notes"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.bgElevated,
                    borderColor: colors.borderDefault,
                    color: colors.textPrimary,
                  },
                ]}
              />
              <View style={styles.row}>
                {(['concert', 'rehearsal'] as const).map((t) => {
                  const active = setlistType === t;
                  return (
                    <Pressable
                      key={t}
                      onPress={() => setSetlistType(t)}
                      style={[
                        styles.typeBtn,
                        {
                          backgroundColor: active ? primitives.violet900 : colors.bgElevated,
                          borderColor: active ? primitives.violet400 : colors.borderSubtle,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: active ? primitives.violet300 : colors.textSecondary,
                          fontSize: 12,
                          fontWeight: '700',
                        }}
                      >
                        {t === 'concert' ? 'Concert' : 'Rehearsal'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Pressable
                onPress={() => createSetlistMutation.mutate()}
                disabled={createSetlistMutation.isPending}
                style={styles.emeraldCta}
              >
                <Text style={styles.emeraldCtaText}>
                  {createSetlistMutation.isPending ? 'Creating...' : 'Create and open builder'}
                </Text>
              </Pressable>
            </View>
          ) : null}

          {showCreate && tab === 'songs' ? (
            <View
              style={[
                styles.card,
                { backgroundColor: colors.bgSurface, borderColor: colors.brandSecondary },
              ]}
            >
              <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '700' }}>
                Add song to band library
              </Text>
              <TextInput
                value={songTitle}
                onChangeText={setSongTitle}
                placeholder="1. Name of the song *"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.bgElevated,
                    borderColor: colors.borderDefault,
                    color: colors.textPrimary,
                  },
                ]}
              />
              <View style={styles.row}>
                <TextInput
                  value={songAuthor}
                  onChangeText={setSongAuthor}
                  placeholder="Author / artist"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.input,
                    {
                      flex: 1.4,
                      backgroundColor: colors.bgElevated,
                      borderColor: colors.borderDefault,
                      color: colors.textPrimary,
                    },
                  ]}
                />
                <TextInput
                  value={songKey}
                  onChangeText={setSongKey}
                  placeholder="Key (Eb m)"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.input,
                    {
                      flex: 0.9,
                      backgroundColor: colors.bgElevated,
                      borderColor: colors.borderDefault,
                      color: colors.textPrimary,
                    },
                  ]}
                />
              </View>
              <View style={styles.row}>
                <TextInput
                  value={songVersion}
                  onChangeText={setSongVersion}
                  placeholder="Version (e.g. Live 1969)"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.input,
                    {
                      flex: 1.5,
                      backgroundColor: colors.bgElevated,
                      borderColor: colors.borderDefault,
                      color: colors.textPrimary,
                    },
                  ]}
                />
                <TextInput
                  value={songDurationMin}
                  onChangeText={setSongDurationMin}
                  keyboardType="decimal-pad"
                  placeholder="Min (4.5)"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.input,
                    {
                      flex: 0.8,
                      backgroundColor: colors.bgElevated,
                      borderColor: colors.borderDefault,
                      color: colors.textPrimary,
                    },
                  ]}
                />
              </View>
              <TextInput
                value={songLinkUrl}
                onChangeText={setSongLinkUrl}
                autoCapitalize="none"
                placeholder="Spotify / Tidal / YouTube URL"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.bgElevated,
                    borderColor: colors.borderDefault,
                    color: colors.textPrimary,
                  },
                ]}
              />
              <Pressable
                onPress={() => createSongMutation.mutate()}
                disabled={createSongMutation.isPending}
                style={styles.emeraldCta}
              >
                <Text style={styles.emeraldCtaText}>
                  {createSongMutation.isPending ? 'Saving...' : 'Save song to library'}
                </Text>
              </Pressable>
            </View>
          ) : null}

          {/* List Content */}
          {!activeBand ? (
            <View
              style={[
                styles.card,
                { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
              ]}
            >
              <Text style={{ color: colors.textMuted, fontSize: 13 }}>
                Select a band to view its setlists and song library.
              </Text>
            </View>
          ) : tab === 'setlists' ? (
            setlistsLoading ? (
              <ActivityIndicator color={colors.brandSecondary} style={{ marginTop: 24 }} />
            ) : visibleSetlists.length === 0 ? (
              <View
                style={[
                  styles.card,
                  { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
                ]}
              >
                <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '700' }}>
                  {setlistFilter === 'archived'
                    ? 'No archived setlists'
                    : `No setlists in ${activeBand.band.name} yet`}
                </Text>
                <Text style={{ color: colors.textMuted, fontSize: 13, lineHeight: 19 }}>
                  {setlistFilter === 'archived'
                    ? 'Swipe right on an active setlist to archive it.'
                    : isAdmin
                    ? 'Create your first setlist to organize songs, medleys, and live stage mode.'
                    : `Your role in ${activeBand.band.name} is Member. Ask a band owner or admin to create a setlist, or suggest songs for the band below.`}
                </Text>
                {setlistFilter === 'active' ? (
                  isAdmin ? (
                    <Pressable
                      onPress={() => setShowCreate(true)}
                      style={[styles.emeraldCta, { marginTop: 4 }]}
                    >
                      <Text style={styles.emeraldCtaText}>+ Create first setlist</Text>
                    </Pressable>
                  ) : (
                    <Pressable
                      onPress={() => setShowSuggestForm(true)}
                      style={[styles.cyanEmptyBtn, { marginTop: 4 }]}
                    >
                      <Text style={{ color: primitives.neutral950, fontSize: 14, fontWeight: '800' }}>
                        + Suggest a song for {activeBand.band.name}
                      </Text>
                    </Pressable>
                  )
                ) : null}
              </View>
            ) : (
              visibleSetlists.map((sl) => {
                const isArchived = Boolean(sl.archived_at);
                return (
                  <SwipeSetlistCard
                    key={sl.id}
                    enabled={isAdmin}
                    isArchived={isArchived}
                    onArchive={() =>
                      archiveMutation.mutate({ setlistId: sl.id, archived: !isArchived })
                    }
                    onDelete={() => confirmDeleteSetlist(sl)}
                  >
                    <Pressable
                      onPress={() => router.push(`/setlists/${sl.id}`)}
                      style={[
                        styles.card,
                        {
                          backgroundColor: colors.bgSurface,
                          borderColor: isArchived
                            ? primitives.violet500
                            : colors.borderSubtle,
                        },
                      ]}
                    >
                      <View style={styles.rowBetween}>
                        <Text
                          style={{
                            color: colors.textPrimary,
                            fontSize: 17,
                            fontWeight: '700',
                            flex: 1,
                          }}
                          numberOfLines={1}
                        >
                          {sl.name}
                        </Text>
                        <View
                          style={[
                            styles.badge,
                            {
                              backgroundColor: isArchived
                                ? primitives.neutral800
                                : sl.setlist_type === 'concert'
                                ? primitives.violet900
                                : primitives.cyan900,
                            },
                          ]}
                        >
                          <Text
                            style={{
                              color: isArchived
                                ? colors.textMuted
                                : sl.setlist_type === 'concert'
                                ? primitives.violet300
                                : primitives.cyan300,
                              fontSize: 11,
                              fontWeight: '700',
                            }}
                          >
                            {isArchived
                              ? 'Archived'
                              : sl.setlist_type === 'concert'
                              ? 'Concert'
                              : 'Rehearsal'}
                          </Text>
                        </View>
                      </View>
                      {sl.description ? (
                        <Text style={{ color: colors.textMuted, fontSize: 12 }} numberOfLines={2}>
                          {sl.description}
                        </Text>
                      ) : null}
                      <Text
                        style={{ color: colors.brandSecondary, fontSize: 12, fontWeight: '600' }}
                      >
                        Open builder & live stage →
                      </Text>
                    </Pressable>
                  </SwipeSetlistCard>
                );
              })
            )
          ) : songsLoading ? (
            <ActivityIndicator color={colors.brandSecondary} style={{ marginTop: 24 }} />
          ) : (
            <>
              {songs.length === 0 ? (
                <View
                  style={[
                    styles.card,
                    { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
                  ]}
                >
                  <Text style={{ color: colors.textMuted, fontSize: 13 }}>
                    No songs in {activeBand.band.name} library yet.
                  </Text>
                  {isAdmin ? (
                    <Pressable
                      onPress={() => setShowCreate(true)}
                      style={[styles.emeraldCta, { marginTop: 4 }]}
                    >
                      <Text style={styles.emeraldCtaText}>+ Add first song</Text>
                    </Pressable>
                  ) : (
                    <Pressable
                      onPress={() => setShowSuggestForm(true)}
                      style={[styles.cyanEmptyBtn, { marginTop: 4 }]}
                    >
                      <Text style={{ color: primitives.neutral950, fontSize: 14, fontWeight: '800' }}>
                        + Suggest a song
                      </Text>
                    </Pressable>
                  )}
                </View>
              ) : (
                songs.map((song) => (
                  <SwipeSongCard
                    key={song.id}
                    enabled={isAdmin}
                    onEdit={() => openEditSong(song)}
                    onDelete={() => confirmDeleteSong(song)}
                  >
                    <View
                      style={[
                        styles.card,
                        { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
                      ]}
                    >
                      {hasChart(song) || song.source_song_id ? (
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
                      ) : null}
                      <View style={styles.rowBetween}>
                        <Text
                          style={{ color: colors.textPrimary, fontSize: 16, fontWeight: '700', flex: 1 }}
                          numberOfLines={1}
                        >
                          {song.title}
                          {song.source_song_id ? (
                            <Text style={{ color: colors.textMuted, fontWeight: '600' }}>
                              {' · '}
                              {activeBand.band.name}
                            </Text>
                          ) : null}
                        </Text>
                        {song.musical_key ? (
                          <View style={[styles.keyBadge, { backgroundColor: primitives.yellow900 }]}>
                            <Text
                              style={{ color: primitives.yellow300, fontSize: 11, fontWeight: '700' }}
                            >
                              {song.musical_key}
                            </Text>
                          </View>
                        ) : null}
                      </View>

                      <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                        {[
                          song.artist,
                          song.version_arrangement,
                          formatDurationSeconds(song.duration_seconds),
                        ]
                          .filter(Boolean)
                          .join(' • ')}
                      </Text>

                      {hasChart(song) || isAdmin ? (
                        <Pressable
                          onPress={() =>
                            router.push(
                              `/songs/${song.id}${hasChart(song) && !isAdmin ? '?mode=stage' : ''}` as never
                            )
                          }
                          style={[styles.platformPill, { backgroundColor: primitives.yellow900, alignSelf: 'flex-start' }]}
                        >
                          <Text style={{ color: primitives.yellow300, fontSize: 11, fontWeight: '700' }}>
                            {hasChart(song) ? tr('Chords', 'Akordi') : tr('+ Chords', '+ Akordi')}
                          </Text>
                        </Pressable>
                      ) : null}

                      {song.reference_links && song.reference_links.length > 0 ? (
                        <View style={styles.linksRow}>
                          {song.reference_links.map((link, idx) => {
                            const ps = platformStyle(link.platform);
                            return (
                              <Pressable
                                key={`${song.id}-lnk-${idx}`}
                                onPress={() => void Linking.openURL(link.url)}
                                style={[styles.platformPill, { backgroundColor: ps.bg }]}
                              >
                                <Text style={{ color: ps.fg, fontSize: 11, fontWeight: '700' }}>
                                  {ps.label}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      ) : null}
                    </View>
                  </SwipeSongCard>
                ))
              )}

              {sharedSongs.length > 0 ? (
                <View style={{ gap: 10, marginTop: 6 }}>
                  <Text style={{ color: primitives.violet300, fontSize: 13, fontWeight: '700' }}>
                    {tr('Shared by members', 'Podelili članovi')} ({sharedSongs.length})
                  </Text>
                  {sharedSongs.map((sh) => (
                    <Pressable
                      key={sh.access_id}
                      onPress={() => router.push(`/songs/${sh.song.id}?mode=stage` as never)}
                      style={[
                        styles.card,
                        { backgroundColor: colors.bgSurface, borderColor: colors.brandVioletSubtle },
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
                        <Text
                          style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '700', flex: 1 }}
                          numberOfLines={1}
                        >
                          {sh.song.title}
                        </Text>
                        {sh.song.musical_key ? (
                          <View style={[styles.keyBadge, { backgroundColor: primitives.yellow900 }]}>
                            <Text style={{ color: primitives.yellow300, fontSize: 11, fontWeight: '700' }}>
                              {sh.song.musical_key}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      <View style={styles.rowBetween}>
                        <Text style={{ color: colors.textMuted, fontSize: 12, flex: 1 }} numberOfLines={1}>
                          {sh.owner_name}
                          {hasChart(sh.song) ? ` • ${tr('chords', 'akordi')}` : ''}
                        </Text>
                        {sh.band_copy_id ? (
                          <Text style={{ color: colors.statusSuccess, fontSize: 11, fontWeight: '700' }}>
                            ✓ {tr('In band library', 'U biblioteci benda')}
                          </Text>
                        ) : isAdmin ? (
                          <Pressable
                            disabled={copySongMutation.isPending}
                            onPress={() => copySongMutation.mutate(sh.song.id)}
                            style={[styles.platformPill, { backgroundColor: colors.statusSuccessBg }]}
                          >
                            <Text style={{ color: colors.statusSuccess, fontSize: 11, fontWeight: '700' }}>
                              + {tr('Add to band', 'Dodaj u bend')}
                            </Text>
                          </Pressable>
                        ) : null}
                      </View>
                    </Pressable>
                  ))}
                </View>
              ) : null}

              {suggestions.length > 0 ? (
                <View style={{ gap: 10, marginTop: 6 }}>
                  <Text style={{ color: colors.brandSecondary, fontSize: 13, fontWeight: '700' }}>
                    Suggested songs ({suggestions.length})
                  </Text>
                  {suggestions.map((sg) => (
                    <View
                      key={sg.id}
                      style={[
                        styles.card,
                        { backgroundColor: colors.bgSurface, borderColor: primitives.cyan900 },
                      ]}
                    >
                      <View style={styles.rowBetween}>
                        <Text
                          style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '700', flex: 1 }}
                          numberOfLines={1}
                        >
                          {sg.title}
                        </Text>
                        <View style={[styles.badge, { backgroundColor: primitives.cyan900 }]}>
                          <Text style={{ color: primitives.cyan300, fontSize: 11, fontWeight: '700' }}>
                            {sg.status}
                          </Text>
                        </View>
                      </View>
                      {sg.artist ? (
                        <Text style={{ color: colors.textMuted, fontSize: 12 }}>{sg.artist}</Text>
                      ) : null}
                      {sg.notes ? (
                        <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{sg.notes}</Text>
                      ) : null}
                    </View>
                  ))}
                </View>
              ) : null}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Edit Song Modal */}
      <Modal
        visible={editingSong !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setEditingSong(null)}
      >
        <ModalBackdrop align="bottom" onPress={() => setEditingSong(null)}>
          <View
            style={[
              styles.modalSheet,
              {
                backgroundColor: modalSurfaceColors.background,
                borderColor: modalSurfaceColors.border,
              },
            ]}
          >
            <View style={styles.rowBetween}>
              <Text style={{ color: colors.textPrimary, fontSize: 18, fontWeight: '800' }}>
                Edit song
              </Text>
              <Pressable onPress={() => setEditingSong(null)} hitSlop={10}>
                <X size={20} color={colors.textMuted} />
              </Pressable>
            </View>

            <KeyboardAwareScrollView contentContainerStyle={{ gap: 12 }}>
              <View style={{ gap: 5 }}>
                <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                  Song name*
                </Text>
                <TextInput
                  value={editTitle}
                  onChangeText={setEditTitle}
                  placeholder="Song title"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.bgElevated,
                      borderColor: colors.borderDefault,
                      color: colors.textPrimary,
                    },
                  ]}
                />
              </View>

              <View style={styles.row}>
                <View style={{ flex: 1.4, gap: 5 }}>
                  <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                    Author / artist
                  </Text>
                  <TextInput
                    value={editAuthor}
                    onChangeText={setEditAuthor}
                    placeholder="Artist"
                    placeholderTextColor={colors.textMuted}
                    style={[
                      styles.input,
                      {
                        backgroundColor: colors.bgElevated,
                        borderColor: colors.borderDefault,
                        color: colors.textPrimary,
                      },
                    ]}
                  />
                </View>
                <View style={{ flex: 0.9, gap: 5 }}>
                  <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                    Key
                  </Text>
                  <TextInput
                    value={editKey}
                    onChangeText={setEditKey}
                    placeholder="Eb minor"
                    placeholderTextColor={colors.textMuted}
                    style={[
                      styles.input,
                      {
                        backgroundColor: colors.bgElevated,
                        borderColor: colors.borderDefault,
                        color: colors.textPrimary,
                      },
                    ]}
                  />
                </View>
              </View>

              <View style={styles.row}>
                <View style={{ flex: 1.4, gap: 5 }}>
                  <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                    Version / arrangement
                  </Text>
                  <TextInput
                    value={editVersion}
                    onChangeText={setEditVersion}
                    placeholder="Add song title"
                    placeholderTextColor={colors.textMuted}
                    style={[
                      styles.input,
                      {
                        backgroundColor: colors.bgElevated,
                        borderColor: colors.borderDefault,
                        color: colors.textPrimary,
                      },
                    ]}
                  />
                </View>
                <View style={{ flex: 0.9, gap: 5 }}>
                  <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                    Duration
                  </Text>
                  <TextInput
                    value={editDuration}
                    onChangeText={setEditDuration}
                    placeholder="4:30"
                    placeholderTextColor={colors.textMuted}
                    style={[
                      styles.input,
                      {
                        backgroundColor: colors.bgElevated,
                        borderColor: colors.borderDefault,
                        color: colors.textPrimary,
                      },
                    ]}
                  />
                </View>
              </View>

              <View style={{ gap: 5 }}>
                <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                  Reference link (Spotify / Tidal / YouTube)
                </Text>
                <TextInput
                  value={editLinkUrl}
                  onChangeText={setEditLinkUrl}
                  autoCapitalize="none"
                  placeholder="https://..."
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.bgElevated,
                      borderColor: colors.borderDefault,
                      color: colors.textPrimary,
                    },
                  ]}
                />
              </View>

              <Pressable
                onPress={() => updateSongMutation.mutate()}
                disabled={updateSongMutation.isPending}
                style={[styles.emeraldCta, { marginTop: 4 }]}
              >
                <Text style={styles.emeraldCtaText}>
                  {updateSongMutation.isPending ? 'Saving...' : 'Save song changes'}
                </Text>
              </Pressable>
            </KeyboardAwareScrollView>
          </View>
        </ModalBackdrop>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  fixedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: 24,
    paddingBottom: 8,
    zIndex: 20,
  },
  content: { paddingHorizontal: spacing.lg, paddingTop: 4, paddingBottom: 48, gap: 14 },
  titleActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  addPill: {
    paddingHorizontal: 15,
    paddingVertical: 9,
    borderRadius: radii.full,
  },
  h1: { fontSize: 24, fontWeight: '800', letterSpacing: -0.4 },
  segmentBar: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: radii.full,
    alignItems: 'center',
  },
  subFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pillGroup: { flexDirection: 'row', gap: 8 },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 15,
    gap: 8,
  },
  row: { flexDirection: 'row', gap: 8 },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  input: {
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  typeBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
  },
  emeraldCta: {
    backgroundColor: primitives.emerald500,
    minHeight: 46,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emeraldCtaText: {
    color: primitives.neutral950,
    fontSize: 14,
    fontWeight: '800',
  },
  cyanEmptyBtn: {
    backgroundColor: primitives.cyan400,
    minHeight: 46,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  keyBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radii.sm,
  },
  linksRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  platformPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radii.sm,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(10, 8, 23, 0.78)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    padding: 20,
    gap: 14,
    maxHeight: '84%',
  },
});
