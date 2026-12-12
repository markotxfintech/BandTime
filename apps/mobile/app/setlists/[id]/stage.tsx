import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { fetchSetlistDetail } from '@/api/phase4';
import { hasChart } from '@/subeato/songChart';
import { buildSetlistPdfHtml, formatDurationSeconds, getStageWindow } from '@/lib/repertoire';
import { en } from '@/i18n/en';
import { primitives, radii } from '@/theme/tokens';

/**
 * 08.4 Live Stage — Now Playing (Matched 1:1 with Figma node 37:168):
 * - Top bar: ← Exit live | [Live • X / N] [PDF]
 * - Previous Song card: dimmed dark surface (#1E1B2E, opacity 0.72), vertically centered Key box (#312C47)
 * - Now Playing card: vivid BandTime Yellow (#E8E138), dark ink (#161421), live timer, dark Key box & 8px progress bar
 * - Up Next 1 card: Violet (#2E1C4F, border #8A38F5), dark Key box bordered & colored #C299FF
 * - Up Next 2 card: Cyan (#173B46, border #46BBCA), dark Key box bordered & colored #84DCE6
 * - Bottom transport: [← Prev] [Pause (yellow border)] [Next → (magenta)]
 */
export default function LiveStageModeScreen() {
  const { id } = useLocalSearchParams<{ id: string | string[] }>();
  const setlistId = Array.isArray(id) ? id[0] : id;
  const router = useRouter();

  const { data, isLoading } = useQuery({
    queryKey: ['setlist-detail', setlistId],
    queryFn: () => fetchSetlistDetail(setlistId!),
    enabled: Boolean(setlistId),
  });

  const songItems = useMemo(() => data?.items ?? [], [data?.items]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const stage = useMemo(
    () => getStageWindow(songItems, currentIndex),
    [songItems, currentIndex]
  );

  const currentDuration =
    stage.current?.duration_seconds ?? stage.current?.song?.duration_seconds ?? null;

  useEffect(() => {
    setElapsedSeconds(0);
  }, [currentIndex]);

  useEffect(() => {
    if (!isPlaying || !stage.current) return;
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => {
        const next = prev + 1;
        if (currentDuration && next >= currentDuration && currentIndex < songItems.length - 1) {
          setCurrentIndex((idx) => Math.min(idx + 1, songItems.length - 1));
          return 0;
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [isPlaying, currentDuration, currentIndex, songItems.length, stage.current]);

  const progressPct =
    currentDuration && currentDuration > 0
      ? Math.min(100, Math.round((elapsedSeconds / currentDuration) * 100))
      : 0;

  const handleExportPdf = async () => {
    if (!data) return;
    try {
      const html = buildSetlistPdfHtml('BandTime', data.setlist, data.items);
      const { uri } = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
      }
    } catch (err) {
      Alert.alert('PDF export failed', err instanceof Error ? err.message : 'Unknown error');
    }
  };

  const pad = (n: number) => String(n).padStart(2, '0');

  return (
    <SafeAreaView style={styles.stageSafe}>
      {/* Fixed Top Bar matching Figma 08.4 (37:173) with safe top clearance */}
      <View style={styles.topBar}>
        <TouchableOpacity
          activeOpacity={0.75}
          onPress={() => router.back()}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 16 }}
        >
          <Text style={styles.exitText}>← Exit live</Text>
        </TouchableOpacity>

        <View style={styles.topBadges}>
          <View style={styles.liveCountPill}>
            <Text style={styles.liveCountText}>
              Live • {songItems.length === 0 ? 0 : Math.min(currentIndex + 1, songItems.length)} /{' '}
              {songItems.length}
            </Text>
          </View>
          {stage.current?.song && hasChart(stage.current.song) ? (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => router.push(`/songs/${stage.current!.song!.id}?mode=stage` as never)}
              hitSlop={{ top: 12, bottom: 12, left: 8, right: 4 }}
              style={[styles.pdfBadge, { backgroundColor: primitives.yellow500 }]}
            >
              <Text style={[styles.pdfBadgeText, { color: primitives.neutral950 }]}>Chords</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={handleExportPdf}
            hitSlop={{ top: 12, bottom: 12, left: 8, right: 12 }}
            style={styles.pdfBadge}
          >
            <Text style={styles.pdfBadgeText}>PDF</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {isLoading ? (
          <ActivityIndicator color={primitives.yellow500} size="large" style={{ marginTop: 40 }} />
        ) : !stage.current ? (
          <Text style={styles.emptyText}>
            Add songs to this setlist to start Live stage mode.
          </Text>
        ) : (
          <>
            {/* 1. Card / Previous Song (Figma 37:180) */}
            {stage.previous ? (
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                style={styles.previousCard}
              >
                <View style={styles.cardTextCol}>
                  <Text style={styles.prevLabel}>
                    {en.setlists.previousSong} •{' '}
                    {formatDurationSeconds(
                      stage.previous.duration_seconds ?? stage.previous.song?.duration_seconds
                    )}
                  </Text>
                  <Text numberOfLines={1} style={styles.prevTitle}>
                    {pad(currentIndex)}  {stage.previous.song?.title ?? stage.previous.label ?? 'Previous'}
                  </Text>
                </View>
                <View style={styles.prevKeyBox}>
                  <Text style={styles.prevKeyText}>
                    {stage.previous.song?.musical_key ?? '—'}
                  </Text>
                </View>
              </TouchableOpacity>
            ) : (
              <View style={styles.previousEmpty}>
                <Text style={styles.prevLabel}>Opening track</Text>
              </View>
            )}

            {/* 2. Card / Now Playing — Vivid Yellow (Figma 37:186) */}
            <View style={styles.nowPlayingCard}>
              <View style={styles.nowHeader}>
                <View style={styles.nowBadgePill}>
                  <View style={styles.greenDot} />
                  <Text style={styles.nowBadgeText}>{en.setlists.nowPlaying}</Text>
                </View>
                <Text style={styles.nowTimer}>
                  {formatDurationSeconds(elapsedSeconds)} /{' '}
                  {formatDurationSeconds(currentDuration)}
                </Text>
              </View>

              <View style={styles.nowMainRow}>
                <View style={styles.nowTextCol}>
                  <Text numberOfLines={2} adjustsFontSizeToFit style={styles.nowSongTitle}>
                    {pad(currentIndex + 1)}  {stage.current.song?.title ?? stage.current.label ?? 'Untitled'}
                  </Text>
                  {stage.current.song?.artist || stage.current.song?.version_arrangement ? (
                    <Text numberOfLines={1} style={styles.nowMeta}>
                      {[stage.current.song?.artist, stage.current.song?.version_arrangement]
                        .filter(Boolean)
                        .join(' • ')}
                    </Text>
                  ) : null}
                </View>
                <View style={styles.nowKeyBox}>
                  <Text style={styles.nowKeyText}>
                    {stage.current.song?.musical_key ?? '—'}
                  </Text>
                </View>
              </View>

              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
              </View>
            </View>

            {/* 3. Card / Up Next 1 (Violet 37:200) & Up Next 2 (Cyan 37:206) */}
            {stage.nextTwo.length === 0 ? (
              <View style={styles.nextCardViolet}>
                <View style={styles.cardTextCol}>
                  <Text style={styles.nextLabelViolet}>Finale</Text>
                  <Text style={styles.nextTitle}>End of setlist</Text>
                </View>
              </View>
            ) : (
              stage.nextTwo.map((nextItem, idx) => {
                const isFirst = idx === 0;
                return (
                  <TouchableOpacity
                    key={nextItem.id}
                    activeOpacity={0.85}
                    onPress={() => setCurrentIndex((i) => i + idx + 1)}
                    style={isFirst ? styles.nextCardViolet : styles.nextCardCyan}
                  >
                    <View style={styles.cardTextCol}>
                      <Text style={isFirst ? styles.nextLabelViolet : styles.nextLabelCyan}>
                        {isFirst ? 'Up next' : 'After that'} •{' '}
                        {formatDurationSeconds(
                          nextItem.duration_seconds ?? nextItem.song?.duration_seconds
                        )}
                      </Text>
                      <Text numberOfLines={1} style={styles.nextTitle}>
                        {pad(currentIndex + idx + 2)}  {nextItem.song?.title ?? nextItem.label ?? 'Untitled'}
                      </Text>
                    </View>
                    <View style={isFirst ? styles.nextKeyBoxViolet : styles.nextKeyBoxCyan}>
                      <Text style={isFirst ? styles.nextKeyTextViolet : styles.nextKeyTextCyan}>
                        {nextItem.song?.musical_key ?? '—'}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })
            )}

            {/* 4. Stage Transport Controls (Figma 37:212) */}
            <View style={styles.controlsRow}>
              <TouchableOpacity
                activeOpacity={0.8}
                disabled={currentIndex === 0}
                onPress={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                style={[styles.prevBtn, { opacity: currentIndex === 0 ? 0.4 : 1 }]}
              >
                <Text style={styles.prevBtnText}>← Prev</Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setIsPlaying((p) => !p)}
                style={styles.pauseBtn}
              >
                <Text style={styles.pauseBtnText}>{isPlaying ? 'Pause' : 'Play'}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.8}
                disabled={currentIndex >= songItems.length - 1}
                onPress={() => setCurrentIndex((i) => Math.min(songItems.length - 1, i + 1))}
                style={[
                  styles.nextBtn,
                  { opacity: currentIndex >= songItems.length - 1 ? 0.4 : 1 },
                ]}
              >
                <Text style={styles.nextBtnText}>Next →</Text>
              </TouchableOpacity>
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  stageSafe: { flex: 1, backgroundColor: primitives.neutral950 },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 10,
  },
  exitText: {
    color: primitives.neutral400,
    fontSize: 14,
    fontWeight: '400',
    lineHeight: 20,
  },
  topBadges: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  liveCountPill: {
    backgroundColor: primitives.emerald900,
    borderColor: primitives.emerald500,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  liveCountText: {
    color: primitives.emerald500,
    fontSize: 11,
    fontWeight: '600',
    lineHeight: 15,
  },
  pdfBadge: {
    backgroundColor: primitives.neutral800,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  pdfBadgeText: {
    color: primitives.neutral200,
    fontSize: 11,
    fontWeight: '600',
    lineHeight: 15,
  },
  content: {
    paddingHorizontal: 22,
    paddingTop: 4,
    paddingBottom: 36,
    gap: 14,
  },
  emptyText: {
    color: primitives.neutral200,
    textAlign: 'center',
    marginTop: 32,
    fontSize: 14,
  },
  cardTextCol: {
    flex: 1,
    gap: 3,
  },

  // 1. Previous dimmed card (Figma 37:180)
  previousCard: {
    backgroundColor: primitives.neutral900,
    borderColor: primitives.neutral800,
    borderWidth: 1,
    borderRadius: 20,
    paddingLeft: 18,
    paddingRight: 16,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    opacity: 0.72,
  },
  previousEmpty: {
    backgroundColor: primitives.neutral900,
    borderColor: primitives.neutral800,
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 18,
    paddingVertical: 14,
    opacity: 0.5,
  },
  prevLabel: {
    color: primitives.neutral400,
    fontSize: 11,
    fontWeight: '500',
    lineHeight: 15,
  },
  prevTitle: {
    color: primitives.neutral200,
    fontSize: 18,
    fontWeight: '700',
    lineHeight: 24,
    letterSpacing: -0.18,
  },
  prevKeyBox: {
    backgroundColor: primitives.neutral800,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  prevKeyText: {
    color: primitives.neutral200,
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 20,
  },

  // 2. Vivid Yellow NOW PLAYING card (Figma 37:186)
  nowPlayingCard: {
    backgroundColor: primitives.yellow500,
    borderRadius: 26,
    paddingHorizontal: 20,
    paddingVertical: 22,
    gap: 14,
  },
  nowHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  nowBadgePill: {
    backgroundColor: primitives.neutral950,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  greenDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: primitives.emerald500,
  },
  nowBadgeText: {
    color: primitives.yellow500,
    fontSize: 11,
    fontWeight: '500',
    lineHeight: 15,
  },
  nowTimer: {
    color: primitives.neutral950,
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 18,
    fontVariant: ['tabular-nums'],
  },
  nowMainRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  nowTextCol: {
    flex: 1,
    gap: 2,
  },
  nowSongTitle: {
    color: primitives.neutral950,
    fontSize: 32,
    fontWeight: '800',
    lineHeight: 38,
    letterSpacing: -0.64,
  },
  nowMeta: {
    color: primitives.neutral900,
    fontSize: 12,
    fontWeight: '400',
    lineHeight: 16,
  },
  nowKeyBox: {
    backgroundColor: primitives.neutral950,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nowKeyText: {
    color: primitives.yellow500,
    fontSize: 22,
    fontWeight: '700',
    lineHeight: 28,
    letterSpacing: -0.33,
  },
  progressTrack: {
    height: 8,
    borderRadius: radii.full,
    backgroundColor: 'rgba(22, 20, 33, 0.2)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radii.full,
    backgroundColor: primitives.neutral950,
  },

  // 3. Up Next 1 (Violet 37:200) & Up Next 2 (Cyan 37:206)
  nextCardViolet: {
    backgroundColor: primitives.violet900,
    borderColor: primitives.violet500,
    borderWidth: 1.2,
    borderRadius: 22,
    paddingLeft: 18,
    paddingRight: 16,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  nextCardCyan: {
    backgroundColor: primitives.cyan900,
    borderColor: primitives.cyan500,
    borderWidth: 1,
    borderRadius: 22,
    paddingLeft: 18,
    paddingRight: 16,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  nextLabelViolet: {
    color: primitives.violet300,
    fontSize: 11,
    fontWeight: '500',
    lineHeight: 15,
  },
  nextLabelCyan: {
    color: primitives.cyan300,
    fontSize: 11,
    fontWeight: '500',
    lineHeight: 15,
  },
  nextTitle: {
    color: primitives.neutral100,
    fontSize: 22,
    fontWeight: '700',
    lineHeight: 28,
    letterSpacing: -0.33,
  },
  nextKeyBoxViolet: {
    backgroundColor: primitives.neutral900,
    borderColor: primitives.violet300,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
  },
  nextKeyTextViolet: {
    color: primitives.violet300,
    fontSize: 18,
    fontWeight: '700',
    lineHeight: 24,
  },
  nextKeyBoxCyan: {
    backgroundColor: primitives.neutral900,
    borderColor: primitives.cyan300,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
  },
  nextKeyTextCyan: {
    color: primitives.cyan300,
    fontSize: 18,
    fontWeight: '700',
    lineHeight: 24,
  },

  // 4. Stage Transport Controls (Figma 37:212)
  controlsRow: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 6,
  },
  prevBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: primitives.neutral850,
    borderColor: primitives.neutral700,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  prevBtnText: {
    color: primitives.neutral200,
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 18,
  },
  pauseBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: primitives.neutral800,
    borderColor: primitives.yellow500,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pauseBtnText: {
    color: primitives.yellow500,
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 18,
  },
  nextBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: primitives.magenta500,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextBtnText: {
    color: primitives.white,
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 18,
  },
});
