import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  Vibration,
  View,
} from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Equal, Pencil, X } from 'lucide-react-native';
import { useBandContext, useTheme } from '@/providers/AppProviders';
import { EditSongModal } from '@/components/EditSongModal';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { ModalBackdrop, modalSurfaceColors } from '@/components/ModalBackdrop';
import { SwipeRightDeleteRow, type RowDragController } from '@/components/SwipeRightDeleteRow';
import {
  addBreakToSetlist,
  deleteSetlistItem,
  duplicateSetlist,
  fetchBandSetlists,
  fetchBandSongs,
  fetchSetlistDetail,
  reorderSetlistItems,
  updateBandSetlist,
} from '@/api/phase4';
import {
  buildSetlistPdfHtml,
  formatDurationSeconds,
  summarizeSetlistDuration,
} from '@/lib/repertoire';
import { DUPLICATE_NAME_MESSAGE, hasDuplicateName } from '@/lib/validation';
import { queryKeys } from '@/lib/queryKeys';
import { en } from '@/i18n/en';
import { primitives, radii, spacing } from '@/theme/tokens';
import type { SetlistItemWithSong, SetlistType, Song, SongReferenceLink } from '@/types/database';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

type DisplayBlock =
  | { kind: 'single'; item: SetlistItemWithSong; index: number; songNumber: number }
  | {
      kind: 'medley';
      groupId: string;
      medleyName: string;
      entries: Array<{ item: SetlistItemWithSong; index: number; songNumber: number }>;
      totalSeconds: number;
    };

function platformColors(platform: SongReferenceLink['platform']) {
  if (platform === 'spotify') return { bg: primitives.emerald900, fg: primitives.emerald500, label: 'Spotify' };
  if (platform === 'tidal') return { bg: primitives.cyan900, fg: primitives.cyan400, label: 'Tidal' };
  if (platform === 'youtube') return { bg: primitives.coral900, fg: primitives.coral400, label: 'YouTube' };
  return { bg: primitives.neutral800, fg: primitives.neutral200, label: 'Link' };
}

export default function SetlistDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const { user, bands } = useBandContext();
  const router = useRouter();
  const queryClient = useQueryClient();
  const userId = user?.id ?? null;

  const [exporting, setExporting] = useState(false);
  const [editingSong, setEditingSong] = useState<Song | null>(null);
  const [showEditSetlist, setShowEditSetlist] = useState(false);
  const [editSetlistName, setEditSetlistName] = useState('');
  const [editSetlistType, setEditSetlistType] = useState<SetlistType>('concert');
  const [editSetlistDesc, setEditSetlistDesc] = useState('');
  const [editSetlistError, setEditSetlistError] = useState<string | null>(null);
  const [localItems, setLocalItems] = useState<SetlistItemWithSong[]>([]);
  const [elevatedMedleyGroupId, setElevatedMedleyGroupId] = useState<string | null>(null);
  const localItemsRef = useRef<SetlistItemWithSong[]>([]);
  const rowControllersRef = useRef<Map<number, RowDragController>>(new Map());
  const activeDragRef = useRef<{
    fromIndex: number;
    hoverIndex: number;
    draggedHeight: number;
  } | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['setlist-detail', id],
    queryFn: () => fetchSetlistDetail(id!),
    enabled: Boolean(id && userId),
  });

  // Sync server items into optimistic localItems whenever not actively dragging
  useEffect(() => {
    if (data?.items && !activeDragRef.current) {
      setLocalItems(data.items);
      localItemsRef.current = data.items;
    }
  }, [data?.items]);

  const bandId = data?.setlist.band_id ?? null;
  const bandMembership = bands.find((b) => b.band_id === bandId) ?? null;
  const isAdmin = bandMembership?.role === 'owner' || bandMembership?.role === 'admin';

  const { data: bandSetlists = [] } = useQuery({
    queryKey: userId && bandId ? queryKeys.bandSetlists(userId, bandId) : ['anon', 'setlists'],
    queryFn: () => fetchBandSetlists(bandId!),
    enabled: Boolean(userId && bandId),
  });

  const { data: bandSongs = [] } = useQuery({
    queryKey: userId && bandId ? queryKeys.bandSongs(userId, bandId) : ['anon', 'songs'],
    queryFn: () => fetchBandSongs(bandId!),
    enabled: Boolean(userId && bandId),
  });

  const openEditSetlistModal = () => {
    if (!data?.setlist) return;
    setEditSetlistName(data.setlist.name);
    setEditSetlistType(data.setlist.setlist_type ?? 'concert');
    setEditSetlistDesc(data.setlist.description ?? '');
    setEditSetlistError(null);
    setShowEditSetlist(true);
  };

  const updateSetlistMutation = useMutation({
    mutationFn: async () => {
      if (!data?.setlist || !userId) throw new Error('Setlist not loaded');
      if (!editSetlistName.trim()) throw new Error('Setlist name is required');
      if (hasDuplicateName(editSetlistName, bandSetlists, data.setlist.id)) {
        throw new Error(DUPLICATE_NAME_MESSAGE);
      }
      return updateBandSetlist({
        setlistId: data.setlist.id,
        updatedBy: userId,
        name: editSetlistName,
        setlistType: editSetlistType,
        description: editSetlistDesc,
      });
    },
    onSuccess: () => {
      setEditSetlistError(null);
      setShowEditSetlist(false);
      refetch();
      if (userId && bandId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.bandSetlists(userId, bandId) });
      }
    },
    onError: (err: Error) => setEditSetlistError(err.message),
  });

  const reorderMutation = useMutation({
    mutationFn: (orderedIds: string[]) => reorderSetlistItems(id!, orderedIds),
    onSuccess: () => refetch(),
    onError: (err: Error) => {
      Alert.alert('Could not save order', err.message);
      refetch();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (itemId: string) => deleteSetlistItem(itemId),
    onMutate: (itemId) => {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      setLocalItems((prev) => {
        const next = prev.filter((i) => i.id !== itemId);
        localItemsRef.current = next;
        return next;
      });
    },
    onSuccess: () => refetch(),
    onError: (err: Error) => {
      Alert.alert('Could not delete item', err.message);
      refetch();
    },
  });

  const breakMutation = useMutation({
    mutationFn: () =>
      addBreakToSetlist({
        bandId: bandId!,
        setlistId: id!,
        position: localItemsRef.current.length,
        label: 'Intermission break',
        durationSeconds: 900,
      }),
    onSuccess: () => refetch(),
    onError: (err: Error) => Alert.alert('Could not add break', err.message),
  });

  const dupMutation = useMutation({
    mutationFn: () => duplicateSetlist(id!, `${data?.setlist.name ?? 'Setlist'} (Copy)`),
    onSuccess: (cloned) => {
      if (userId && bandId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.bandSetlists(userId, bandId) });
      }
      router.push(`/setlists/${cloned.id}`);
    },
    onError: (err: Error) => Alert.alert('Could not duplicate setlist', err.message),
  });

  const handleRegisterController = useCallback(
    (idx: number, controller: RowDragController | null) => {
      if (controller) {
        rowControllersRef.current.set(idx, controller);
      } else {
        rowControllersRef.current.delete(idx);
      }
    },
    []
  );

  const handleDragStart = useCallback((fromIndex: number, rowHeight: number) => {
    activeDragRef.current = {
      fromIndex,
      hoverIndex: fromIndex,
      draggedHeight: rowHeight || 96,
    };
  }, []);

  const handleDragMove = useCallback((fromIndex: number, dy: number) => {
    const drag = activeDragRef.current;
    if (!drag || drag.fromIndex !== fromIndex) return;

    const total = localItemsRef.current.length;
    let nextHover = fromIndex;

    if (dy > 0) {
      let acc = 0;
      for (let i = fromIndex + 1; i < total; i++) {
        const h = rowControllersRef.current.get(i)?.getHeight() ?? drag.draggedHeight;
        if (dy > acc + h * 0.45) {
          nextHover = i;
        } else {
          break;
        }
        acc += h;
      }
    } else if (dy < 0) {
      let acc = 0;
      for (let i = fromIndex - 1; i >= 0; i--) {
        const h = rowControllersRef.current.get(i)?.getHeight() ?? drag.draggedHeight;
        if (-dy > acc + h * 0.45) {
          nextHover = i;
        } else {
          break;
        }
        acc += h;
      }
    }

    if (nextHover !== drag.hoverIndex) {
      drag.hoverIndex = nextHover;
      Vibration.vibrate(8);

      for (let idx = 0; idx < total; idx++) {
        if (idx === fromIndex) continue;
        let shift = 0;
        if (fromIndex < nextHover && idx > fromIndex && idx <= nextHover) {
          shift = -drag.draggedHeight;
        } else if (fromIndex > nextHover && idx >= nextHover && idx < fromIndex) {
          shift = drag.draggedHeight;
        }
        rowControllersRef.current.get(idx)?.setShiftY(shift);
      }
    }
  }, []);

  const handleDragEnd = useCallback(
    (fromIndex: number) => {
      const drag = activeDragRef.current;
      activeDragRef.current = null;
      const toIndex = drag ? drag.hoverIndex : fromIndex;

      // Reset all sibling shifts synchronously so reordered DOM slots land with zero visual jump
      rowControllersRef.current.forEach((ctrl) => ctrl.setShiftY(0, true));

      if (fromIndex === toIndex) return;
      const current = localItemsRef.current;
      if (fromIndex < 0 || fromIndex >= current.length || toIndex < 0 || toIndex >= current.length) {
        return;
      }
      const next = [...current];
      const [moved] = next.splice(fromIndex, 1);
      if (!moved) return;
      next.splice(toIndex, 0, moved);
      localItemsRef.current = next;
      setLocalItems(next);
      reorderMutation.mutate(next.map((i) => i.id));
    },
    [reorderMutation]
  );

  const confirmDeleteItem = (item: SetlistItemWithSong) => {
    const label = item.song?.title ?? item.label ?? 'this item';
    Alert.alert('Remove from setlist', `Remove "${label}" from this setlist?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => deleteMutation.mutate(item.id),
      },
    ]);
  };

  const handleExportPdf = async () => {
    if (!data) return;
    setExporting(true);
    try {
      const html = buildSetlistPdfHtml(
        bandMembership?.band.name ?? 'BandTime',
        data.setlist,
        localItems
      );
      const { uri } = await Print.printToFileAsync({ html });
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(uri, {
          mimeType: 'application/pdf',
          dialogTitle: `Export ${data.setlist.name}`,
          UTI: 'com.adobe.pdf',
        });
      } else {
        Alert.alert('PDF created', `Saved to ${uri}`);
      }
    } catch (err) {
      Alert.alert('PDF export failed', err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setExporting(false);
    }
  };

  // Group consecutive medley items into glowing Violet medley boxes (matching Figma 08.1)
  const blocks = useMemo<DisplayBlock[]>(() => {
    const items = localItems;
    const result: DisplayBlock[] = [];
    let songNum = 0;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (!item) continue;
      if (item.item_type === 'song') songNum++;

      if (item.is_medley && item.medley_group_id) {
        const prev = result[result.length - 1];
        const dur = item.duration_seconds ?? item.song?.duration_seconds ?? 0;
        if (prev && prev.kind === 'medley' && prev.groupId === item.medley_group_id) {
          prev.entries.push({ item, index: i, songNumber: songNum });
          prev.totalSeconds += dur;
        } else {
          result.push({
            kind: 'medley',
            groupId: item.medley_group_id,
            medleyName: item.medley_name || 'Medley',
            entries: [{ item, index: i, songNumber: songNum }],
            totalSeconds: dur,
          });
        }
      } else {
        result.push({ kind: 'single', item, index: i, songNumber: songNum });
      }
    }
    return result;
  }, [localItems]);

  const summary = summarizeSetlistDuration(localItems);
  const songCount = localItems.filter((i) => i.item_type === 'song').length;

  const renderSongCard = (
    item: SetlistItemWithSong,
    index: number,
    songNumber: number,
    insideMedley: boolean,
    medleyGroupId?: string
  ) => {
    if (item.item_type === 'break') {
      return (
        <SwipeRightDeleteRow
          key={item.id}
          enabled={isAdmin}
          index={index}
          onRegisterController={handleRegisterController}
          onDelete={() => confirmDeleteItem(item)}
          onDragStart={handleDragStart}
          onDragMove={handleDragMove}
          onDragEnd={handleDragEnd}
        >
          <View style={styles.breakCard}>
            <View style={styles.breakLeft}>
              <Equal size={14} color={primitives.yellow300} />
              <Text style={styles.breakLabel}>{item.label ?? 'Intermission break'}</Text>
            </View>
            <Text style={styles.breakTime}>{formatDurationSeconds(item.duration_seconds)}</Text>
          </View>
        </SwipeRightDeleteRow>
      );
    }

    const paddedNum = String(songNumber).padStart(2, '0');
    const dur = formatDurationSeconds(item.duration_seconds ?? item.song?.duration_seconds);
    const subtitle = [item.song?.artist, item.song?.version_arrangement].filter(Boolean).join(' • ');

    return (
      <SwipeRightDeleteRow
        key={item.id}
        enabled={isAdmin}
        index={index}
        onRegisterController={handleRegisterController}
        onElevateChange={
          insideMedley && medleyGroupId
            ? (elevated) => setElevatedMedleyGroupId(elevated ? medleyGroupId : null)
            : undefined
        }
        onEdit={item.song ? () => setEditingSong(item.song!) : undefined}
        onDelete={() => confirmDeleteItem(item)}
        onDragStart={handleDragStart}
        onDragMove={handleDragMove}
        onDragEnd={handleDragEnd}
      >
        <View
          style={[
            styles.songCard,
            insideMedley ? styles.songCardMedley : styles.songCardStandalone,
          ]}
        >
          <View style={styles.songTopRow}>
            <View style={styles.songTitleWrap}>
              <Equal size={15} color={primitives.neutral400} />
              <Text numberOfLines={1} style={styles.songTitle}>
                {paddedNum} {item.song?.title ?? item.label ?? 'Untitled'}
              </Text>
            </View>

            {item.song?.musical_key ? (
              <View style={styles.keyPill}>
                <Text style={styles.keyPillText}>{item.song.musical_key}</Text>
              </View>
            ) : null}
          </View>

          {subtitle ? (
            <Text numberOfLines={1} style={styles.songSubtitle}>
              {subtitle}
            </Text>
          ) : null}

          <View style={styles.metaChipRow}>
            {insideMedley ? (
              <View style={styles.inMedleyPill}>
                <Text style={styles.inMedleyText}>In medley</Text>
              </View>
            ) : null}
            {item.section === 'encore' ? (
              <View style={styles.encorePill}>
                <Text style={styles.encoreText}>Encore</Text>
              </View>
            ) : null}
            {(item.song?.reference_links ?? []).map((link, lIdx) => {
              const p = platformColors(link.platform);
              return (
                <Pressable
                  key={lIdx}
                  onPress={() => void Linking.openURL(link.url)}
                  style={[styles.streamPill, { backgroundColor: p.bg }]}
                >
                  <Text style={[styles.streamPillText, { color: p.fg }]}>{p.label}</Text>
                </Pressable>
              );
            })}
            <Text style={styles.durationText}>{dur}</Text>
          </View>
        </View>
      </SwipeRightDeleteRow>
    );
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      {/* Fixed Back Header outside ScrollView */}
      <View style={styles.fixedHeader}>
        <TouchableOpacity
          activeOpacity={0.75}
          onPress={() => router.back()}
          hitSlop={{ top: 10, bottom: 12, left: 12, right: 16 }}
        >
          <Text style={styles.backText}>← Back</Text>
        </TouchableOpacity>

        {isAdmin && data?.setlist ? (
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={openEditSetlistModal}
            style={styles.editHeaderBtn}
          >
            <Pencil size={13} color={primitives.violet300} />
            <Text style={styles.editHeaderBtnText}>Edit setlist</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {/* RNGH ScrollView — never toggle scrollEnabled mid-gesture; active UILongPressGestureRecognizer natively locks scroll */}
      <ScrollView
        alwaysBounceVertical
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >

        {isLoading ? (
          <ActivityIndicator color={primitives.yellow500} style={{ marginTop: 32 }} />
        ) : error || !data ? (
          <View style={styles.emptyBox}>
            <Text style={{ color: primitives.coral500 }}>Could not load setlist.</Text>
          </View>
        ) : (
          <>
            {/* Title & Known Runtime */}
            <View style={styles.titleBlock}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Text style={styles.title}>{data.setlist.name}</Text>
                <View style={styles.typeBadge}>
                  <Text style={styles.typeBadgeText}>
                    {(data.setlist.setlist_type ?? 'concert').charAt(0).toUpperCase() +
                      (data.setlist.setlist_type ?? 'concert').slice(1)}
                  </Text>
                </View>
              </View>
              <Text style={styles.metaLine}>
                {summary.formattedTotal} known • {songCount} song{songCount === 1 ? '' : 's'}
                {bandMembership ? ` • ${bandMembership.band.name}` : ''}
              </Text>
            </View>

            {/* Primary Stage & PDF Action Row (easy thumb reach, zero top-corner bezel conflict) */}
            <View style={styles.stageActionRow}>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => {
                  const setlistId = Array.isArray(id) ? id[0] : id;
                  if (!setlistId) return;
                  router.push({ pathname: '/setlists/[id]/stage', params: { id: setlistId } });
                }}
                disabled={localItems.length === 0}
                style={[
                  styles.liveActionBtn,
                  { opacity: localItems.length === 0 ? 0.45 : 1 },
                ]}
              >
                <Text style={styles.liveActionBtnText}>Start live</Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={handleExportPdf}
                disabled={exporting}
                style={styles.pdfActionBtn}
              >
                <Text style={styles.pdfActionBtnText}>
                  {exporting ? 'Exporting...' : en.setlists.exportPdf}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Quick Action Pills matching Figma 08.1: [+ Add song] [+ Break] [Group medley] */}
            {isAdmin ? (
              <View style={styles.quickActionRow}>
                <Pressable
                  onPress={() => router.push(`/setlists/${id}/add-song`)}
                  style={({ pressed }) => [styles.addSongChip, { opacity: pressed ? 0.85 : 1 }]}
                >
                  <Text style={styles.addSongChipText}>+ Add song</Text>
                </Pressable>

                <Pressable
                  onPress={() => breakMutation.mutate()}
                  disabled={breakMutation.isPending}
                  style={({ pressed }) => [styles.breakChip, { opacity: pressed ? 0.85 : 1 }]}
                >
                  <Text style={styles.breakChipText}>+ Break</Text>
                </Pressable>

                <Pressable
                  onPress={() => router.push(`/setlists/${id}/add-song?medley=1`)}
                  style={({ pressed }) => [styles.medleyChip, { opacity: pressed ? 0.85 : 1 }]}
                >
                  <Text style={styles.medleyChipText}>Group medley</Text>
                </Pressable>
              </View>
            ) : null}

            {isAdmin && localItems.length > 0 ? (
              <Text style={styles.gestureHint}>
                Hold & drag to reorder • Swipe right to edit • Swipe left to delete
              </Text>
            ) : null}

            {/* Song & Medley Blocks */}
            {blocks.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={{ color: primitives.neutral400, fontSize: 14 }}>
                  No songs in this setlist yet. Tap + Add song to start building.
                </Text>
              </View>
            ) : (
              <View style={styles.listGap}>
                {blocks.map((block) => {
                  if (block.kind === 'single') {
                    return renderSongCard(block.item, block.index, block.songNumber, false);
                  }
                  const isMedleyElevated = elevatedMedleyGroupId === block.groupId;
                  return (
                    <View
                      key={block.groupId}
                      style={[
                        styles.medleyContainer,
                        isMedleyElevated && styles.medleyContainerElevated,
                      ]}
                    >
                      <View style={styles.medleyHeader}>
                        <View style={styles.medleyHeaderBadge}>
                          <Text style={styles.medleyHeaderBadgeText}>
                            {block.medleyName} • {block.entries.length} song
                            {block.entries.length === 1 ? '' : 's'} • No pause
                          </Text>
                        </View>
                        <Text style={styles.medleyTotalTime}>
                          {formatDurationSeconds(block.totalSeconds)}
                        </Text>
                      </View>
                      <View style={styles.medleyInnerList}>
                        {block.entries.map((entry) =>
                          renderSongCard(
                            entry.item,
                            entry.index,
                            entry.songNumber,
                            true,
                            block.groupId
                          )
                        )}
                      </View>
                    </View>
                  );
                })}
              </View>
            )}

            {/* Primary Glowing Emerald CTA matching Figma 08.1 */}
            {isAdmin ? (
              <View style={styles.bottomActions}>
                <Pressable
                  onPress={() =>
                    Alert.alert(
                      'Setlist saved',
                      `"${data.setlist.name}" is synced and your bandmates can view it now.`
                    )
                  }
                  style={({ pressed }) => [styles.saveNotifyBtn, { opacity: pressed ? 0.88 : 1 }]}
                >
                  <Text style={styles.saveNotifyText}>Save setlist and notify band</Text>
                </Pressable>

                <Pressable
                  onPress={() => dupMutation.mutate()}
                  disabled={dupMutation.isPending}
                  style={styles.duplicateLink}
                >
                  <Text style={styles.duplicateLinkText}>
                    {dupMutation.isPending ? 'Duplicating...' : 'Duplicate setlist'}
                  </Text>
                </Pressable>
              </View>
            ) : null}
          </>
        )}
      </ScrollView>

      <EditSongModal
        song={editingSong}
        existingSongs={bandSongs}
        onClose={() => setEditingSong(null)}
        onSaved={() => {
          refetch();
          if (userId && bandId) {
            queryClient.invalidateQueries({ queryKey: queryKeys.bandSongs(userId, bandId) });
          }
        }}
      />

      {/* Edit Setlist Name & Type Modal */}
      <Modal
        visible={showEditSetlist}
        transparent
        animationType="slide"
        onRequestClose={() => setShowEditSetlist(false)}
      >
        <ModalBackdrop align="bottom" onPress={() => setShowEditSetlist(false)}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={{ width: '100%' }}
          >
            <View
              style={[
                styles.editSheet,
                {
                  backgroundColor: modalSurfaceColors.background,
                  borderColor: modalSurfaceColors.border,
                },
              ]}
            >
              <View style={styles.editSheetHeader}>
                <Text style={{ color: colors.textPrimary, fontSize: 18, fontWeight: '800' }}>
                  Edit setlist
                </Text>
                <Pressable onPress={() => setShowEditSetlist(false)} hitSlop={10}>
                  <X size={20} color={colors.textMuted} />
                </Pressable>
              </View>

              <KeyboardAwareScrollView contentContainerStyle={{ gap: 12 }}>
                {editSetlistError ? (
                  <View style={styles.errorBanner}>
                    <Text style={{ color: primitives.coral400, fontSize: 13, fontWeight: '600' }}>
                      {editSetlistError}
                    </Text>
                  </View>
                ) : null}

                <View style={{ gap: 5 }}>
                  <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                    Setlist name*
                  </Text>
                  <TextInput
                    value={editSetlistName}
                    onChangeText={(t) => {
                      setEditSetlistName(t);
                      if (editSetlistError) setEditSetlistError(null);
                    }}
                    placeholder="e.g. Summer Festival Main Set"
                    placeholderTextColor={colors.textMuted}
                    style={[
                      styles.modalInput,
                      {
                        backgroundColor: colors.bgElevated,
                        borderColor: colors.borderDefault,
                        color: colors.textPrimary,
                      },
                    ]}
                  />
                </View>

                <View style={{ gap: 6 }}>
                  <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                    Setlist type
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    {(['concert', 'rehearsal', 'other'] as SetlistType[]).map((t) => {
                      const active = editSetlistType === t;
                      return (
                        <Pressable
                          key={t}
                          onPress={() => setEditSetlistType(t)}
                          style={{
                            flex: 1,
                            paddingVertical: 10,
                            borderRadius: radii.md,
                            borderWidth: 1,
                            borderColor: active ? primitives.violet400 : colors.borderDefault,
                            backgroundColor: active
                              ? 'rgba(139, 92, 246, 0.22)'
                              : colors.bgElevated,
                            alignItems: 'center',
                          }}
                        >
                          <Text
                            style={{
                              color: active ? primitives.violet300 : colors.textSecondary,
                              fontWeight: '700',
                              fontSize: 13,
                              textTransform: 'capitalize',
                            }}
                          >
                            {t}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                <View style={{ gap: 5 }}>
                  <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                    Description (optional)
                  </Text>
                  <TextInput
                    value={editSetlistDesc}
                    onChangeText={setEditSetlistDesc}
                    placeholder="Notes about this setlist..."
                    placeholderTextColor={colors.textMuted}
                    style={[
                      styles.modalInput,
                      {
                        backgroundColor: colors.bgElevated,
                        borderColor: colors.borderDefault,
                        color: colors.textPrimary,
                      },
                    ]}
                  />
                </View>

                <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
                  <Pressable
                    onPress={() => setShowEditSetlist(false)}
                    style={[
                      styles.modalBtn,
                      {
                        flex: 1,
                        backgroundColor: colors.bgElevated,
                        borderWidth: 1,
                        borderColor: colors.borderDefault,
                      },
                    ]}
                  >
                    <Text style={{ color: colors.textSecondary, fontWeight: '700', fontSize: 14 }}>
                      Cancel
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => updateSetlistMutation.mutate()}
                    disabled={updateSetlistMutation.isPending}
                    style={[
                      styles.modalBtn,
                      {
                        flex: 1.4,
                        backgroundColor: primitives.violet500,
                        opacity: updateSetlistMutation.isPending ? 0.6 : 1,
                      },
                    ]}
                  >
                    <Text style={{ color: primitives.white, fontWeight: '800', fontSize: 14 }}>
                      {updateSetlistMutation.isPending ? 'Saving...' : 'Save changes'}
                    </Text>
                  </Pressable>
                </View>
              </KeyboardAwareScrollView>
            </View>
          </KeyboardAvoidingView>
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
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: 4,
    paddingBottom: 48,
    gap: 14,
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 36,
  },
  backText: {
    color: primitives.cyan500,
    fontSize: 14,
    fontWeight: '600',
  },
  editHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.full,
    backgroundColor: 'rgba(139, 92, 246, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.4)',
  },
  editHeaderBtnText: {
    color: primitives.violet300,
    fontSize: 12,
    fontWeight: '700',
  },
  typeBadge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: radii.full,
    backgroundColor: 'rgba(139, 92, 246, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.45)',
  },
  typeBadgeText: {
    color: primitives.violet300,
    fontSize: 11,
    fontWeight: '700',
  },
  editSheet: {
    width: '100%',
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    borderWidth: 1,
    borderBottomWidth: 0,
    padding: spacing.lg,
    paddingBottom: 32,
    gap: 14,
  },
  editSheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  errorBanner: {
    backgroundColor: 'rgba(255, 86, 86, 0.14)',
    borderColor: primitives.coral500,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  modalInput: {
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 15,
  },
  modalBtn: {
    minHeight: 46,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pdfPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.full,
    backgroundColor: 'rgba(23, 59, 70, 0.9)',
    borderWidth: 1,
    borderColor: primitives.cyan500,
  },
  pdfPillText: {
    color: primitives.cyan300,
    fontSize: 12,
    fontWeight: '700',
  },
  livePill: {
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: radii.full,
    backgroundColor: primitives.yellow500,
  },
  livePillText: {
    color: primitives.neutral950,
    fontSize: 12,
    fontWeight: '800',
  },
  titleBlock: {
    gap: 3,
    marginTop: 2,
  },
  stageActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  liveActionBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: radii.md,
    backgroundColor: primitives.yellow500,
    alignItems: 'center',
    justifyContent: 'center',
  },
  liveActionBtnText: {
    color: primitives.neutral950,
    fontSize: 14,
    fontWeight: '800',
  },
  pdfActionBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: radii.md,
    backgroundColor: 'rgba(23, 59, 70, 0.9)',
    borderWidth: 1,
    borderColor: primitives.cyan500,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pdfActionBtnText: {
    color: primitives.cyan300,
    fontSize: 14,
    fontWeight: '700',
  },
  title: {
    color: primitives.neutral50,
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  metaLine: {
    color: primitives.cyan400,
    fontSize: 13,
    fontWeight: '600',
  },
  quickActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  addSongChip: {
    backgroundColor: primitives.magenta500,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radii.full,
  },
  addSongChipText: {
    color: primitives.white,
    fontSize: 12,
    fontWeight: '700',
  },
  breakChip: {
    backgroundColor: primitives.neutral850,
    borderWidth: 1,
    borderColor: primitives.neutral700,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: radii.full,
  },
  breakChipText: {
    color: primitives.neutral200,
    fontSize: 12,
    fontWeight: '700',
  },
  medleyChip: {
    backgroundColor: primitives.violet900,
    borderWidth: 1,
    borderColor: primitives.violet400,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: radii.full,
  },
  medleyChipText: {
    color: primitives.violet300,
    fontSize: 12,
    fontWeight: '700',
  },
  gestureHint: {
    color: primitives.neutral400,
    fontSize: 11,
    fontWeight: '600',
    marginTop: -4,
  },
  listGap: {
    gap: 10,
  },
  songCard: {
    borderRadius: radii.lg,
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 6,
  },
  songCardStandalone: {
    backgroundColor: primitives.neutral900,
    borderWidth: 1,
    borderColor: primitives.neutral800,
  },
  songCardMedley: {
    backgroundColor: 'rgba(30, 27, 46, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(138, 56, 245, 0.25)',
  },
  cardActiveBorder: {
    borderColor: primitives.cyan400,
    borderWidth: 1.5,
  },
  songTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  songTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  songTitle: {
    color: primitives.neutral50,
    fontSize: 15,
    fontWeight: '700',
    flexShrink: 1,
  },
  keyPill: {
    backgroundColor: primitives.yellow900,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radii.sm,
  },
  keyPillText: {
    color: primitives.yellow500,
    fontSize: 11,
    fontWeight: '700',
  },
  songSubtitle: {
    color: primitives.neutral400,
    fontSize: 12,
    paddingLeft: 23,
  },
  metaChipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    paddingLeft: 23,
    marginTop: 2,
  },
  inMedleyPill: {
    backgroundColor: primitives.magenta900,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.sm,
  },
  inMedleyText: {
    color: primitives.magenta300,
    fontSize: 11,
    fontWeight: '700',
  },
  encorePill: {
    backgroundColor: primitives.violet900,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.sm,
  },
  encoreText: {
    color: primitives.violet300,
    fontSize: 11,
    fontWeight: '700',
  },
  streamPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.sm,
  },
  streamPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  durationText: {
    color: primitives.neutral400,
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 2,
  },
  medleyContainer: {
    backgroundColor: 'rgba(46, 28, 79, 0.55)',
    borderWidth: 1.5,
    borderColor: primitives.violet500,
    borderRadius: 20,
    padding: 12,
    gap: 10,
  },
  medleyContainerElevated: {
    zIndex: 999,
    elevation: 24,
  },
  medleyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  medleyHeaderBadge: {
    backgroundColor: primitives.violet500,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  medleyHeaderBadgeText: {
    color: primitives.white,
    fontSize: 11,
    fontWeight: '700',
  },
  medleyTotalTime: {
    color: primitives.violet300,
    fontSize: 12,
    fontWeight: '700',
  },
  medleyInnerList: {
    gap: 8,
  },
  breakCard: {
    backgroundColor: primitives.neutral850,
    borderWidth: 1,
    borderColor: primitives.neutral800,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  breakLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  breakLabel: {
    color: primitives.yellow500,
    fontSize: 13,
    fontWeight: '700',
  },
  breakTime: {
    color: primitives.neutral200,
    fontSize: 12,
    fontWeight: '600',
  },
  emptyBox: {
    backgroundColor: primitives.neutral900,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: primitives.neutral800,
    padding: spacing.xl,
    alignItems: 'center',
  },
  bottomActions: {
    gap: 10,
    marginTop: 6,
  },
  saveNotifyBtn: {
    backgroundColor: primitives.emerald500,
    minHeight: 50,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: primitives.emerald500,
    shadowOpacity: 0.35,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  saveNotifyText: {
    color: primitives.neutral950,
    fontSize: 15,
    fontWeight: '800',
  },
  duplicateLink: {
    alignItems: 'center',
    paddingVertical: 6,
  },
  duplicateLinkText: {
    color: primitives.neutral400,
    fontSize: 13,
    fontWeight: '600',
  },
});
