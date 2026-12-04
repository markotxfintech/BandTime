import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { fetchSetlistDetail } from '@/api/phase4';
import { Button } from '@/components/Button';
import { formatDurationSeconds, getStageWindow } from '@/lib/repertoire';
import { en } from '@/i18n/en';
import { primitives, radii, spacing } from '@/theme/tokens';

/**
 * Active Live Stage — Now Playing Mode (Figma 08.4 & user specification):
 * - Always dark stage backdrop (#161421) for maximum legibility on stage
 * - Previous song: dimmed dark violet-gray card with light lavender text (Name + Key)
 * - Current song (Now playing): vivid BandTime Yellow (#E8E138) card with dark #161421 Name + Key + countdown timer
 * - Next 2 upcoming songs: dimmed complementary dark teal/indigo readable cards (Name + Key)
 */
export default function LiveStageModeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const { data, isLoading } = useQuery({
    queryKey: ['setlist-detail', id],
    queryFn: () => fetchSetlistDetail(id!),
    enabled: Boolean(id),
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

  const remainingSeconds =
    currentDuration !== null ? Math.max(currentDuration - elapsedSeconds, 0) : null;

  return (
    <SafeAreaView style={styles.stageSafe}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()}>
            <Text style={{ color: primitives.cyan300, fontSize: 14, fontWeight: '700' }}>
              ‹ Exit stage
            </Text>
          </Pressable>
          <Text numberOfLines={1} style={styles.setlistTitle}>
            {data?.setlist.name ?? 'Live stage'} • {currentIndex + 1}/{songItems.length}
          </Text>
          <View style={{ width: 64 }} />
        </View>

        {isLoading ? (
          <ActivityIndicator color={primitives.yellow500} size="large" />
        ) : !stage.current ? (
          <Text style={{ color: primitives.neutral200, textAlign: 'center', marginTop: 32 }}>
            Add songs to this setlist to start Live stage mode.
          </Text>
        ) : (
          <>
            {/* 1. PREVIOUS SONG (Dimmed dark card with light lavender readable typography) */}
            {stage.previous ? (
              <Pressable
                onPress={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                style={styles.previousCard}
              >
                <Text style={styles.dimLabel}>{en.setlists.previousSong}</Text>
                <View style={styles.cardRow}>
                  <Text numberOfLines={1} style={styles.dimSongTitle}>
                    {stage.previous.song?.title ?? stage.previous.label ?? 'Previous'}
                  </Text>
                  <Text style={styles.dimKey}>
                    {stage.previous.song?.musical_key ?? '—'}
                  </Text>
                </View>
              </Pressable>
            ) : (
              <View style={styles.previousEmpty}>
                <Text style={styles.dimLabel}>Opening song</Text>
              </View>
            )}

            {/* 2. NOW PLAYING SONG (Vivid Yellow #E8E138 card with dark high-contrast text) */}
            <View style={styles.nowPlayingCard}>
              <View style={styles.nowHeader}>
                <Text style={styles.nowBadge}>
                  {en.setlists.nowPlaying}
                  {stage.current.is_medley ? ' • MEDLEY' : ''}
                </Text>
                <Text style={styles.nowTimer}>
                  {remainingSeconds !== null
                    ? `${formatDurationSeconds(remainingSeconds)} left`
                    : formatDurationSeconds(elapsedSeconds)}
                </Text>
              </View>

              <View style={styles.nowMainRow}>
                <Text style={styles.nowSongTitle}>
                  {stage.current.song?.title ?? stage.current.label ?? 'Untitled'}
                </Text>
                <View style={styles.nowKeyBox}>
                  <Text style={styles.nowKeyText}>
                    {stage.current.song?.musical_key ?? '—'}
                  </Text>
                </View>
              </View>

              {stage.current.song?.version_arrangement || stage.current.song?.artist ? (
                <Text style={styles.nowMeta}>
                  {[stage.current.song?.artist, stage.current.song?.version_arrangement]
                    .filter(Boolean)
                    .join(' • ')}
                </Text>
              ) : null}
              {stage.current.transition_note ? (
                <Text style={styles.nowTransition}>↳ {stage.current.transition_note}</Text>
              ) : null}
            </View>

            {/* 3. NEXT 2 UPCOMING SONGS (Dimmed complementary dark cards with Cyan/Lavender accents) */}
            <View style={styles.nextSection}>
              <Text style={styles.upNextHeading}>{en.setlists.upNext}</Text>
              {stage.nextTwo.length === 0 ? (
                <View style={styles.nextCardOne}>
                  <Text style={styles.dimSongTitle}>End of setlist</Text>
                </View>
              ) : (
                stage.nextTwo.map((nextItem, idx) => (
                  <Pressable
                    key={nextItem.id}
                    onPress={() => setCurrentIndex((i) => i + idx + 1)}
                    style={idx === 0 ? styles.nextCardOne : styles.nextCardTwo}
                  >
                    <Text style={idx === 0 ? styles.nextLabelOne : styles.nextLabelTwo}>
                      {idx === 0 ? 'Next' : 'After that'}
                      {nextItem.is_medley ? ' • Medley' : ''}
                    </Text>
                    <View style={styles.cardRow}>
                      <Text numberOfLines={1} style={styles.nextSongTitle}>
                        {nextItem.song?.title ?? nextItem.label ?? 'Untitled'}
                      </Text>
                      <Text style={idx === 0 ? styles.nextKeyOne : styles.nextKeyTwo}>
                        {nextItem.song?.musical_key ?? '—'}
                      </Text>
                    </View>
                  </Pressable>
                ))
              )}
            </View>

            {/* Stage Transport Controls */}
            <View style={styles.controlsRow}>
              <Button
                label="Previous"
                variant="secondary"
                disabled={currentIndex === 0}
                onPress={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                style={{ flex: 1 }}
              />
              <Button
                label={isPlaying ? 'Pause' : 'Play'}
                variant="primary"
                onPress={() => setIsPlaying((p) => !p)}
                style={{ flex: 1 }}
              />
              <Button
                label="Next"
                variant="success"
                disabled={currentIndex >= songItems.length - 1}
                onPress={() => setCurrentIndex((i) => Math.min(songItems.length - 1, i + 1))}
                style={{ flex: 1 }}
              />
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  stageSafe: { flex: 1, backgroundColor: primitives.neutral950 },
  content: { padding: spacing.lg, paddingBottom: 40, gap: spacing.lg },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  setlistTitle: { color: primitives.neutral200, fontSize: 13, fontWeight: '700', flex: 1, textAlign: 'center' },

  // Dimmed Previous card (dark violet-gray + muted lavender text)
  previousCard: {
    backgroundColor: primitives.neutral900,
    borderColor: primitives.neutral700,
    borderWidth: 1,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: 6,
    opacity: 0.78,
  },
  previousEmpty: {
    borderRadius: radii.xl,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    backgroundColor: primitives.neutral900,
    opacity: 0.5,
  },
  dimLabel: { color: primitives.neutral400, fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  dimSongTitle: { color: primitives.neutral200, fontSize: 20, fontWeight: '700', flex: 1 },
  dimKey: { color: primitives.violet300, fontSize: 20, fontWeight: '800' },

  // Vivid Yellow NOW PLAYING card (#E8E138 with dark #161421 ink)
  nowPlayingCard: {
    backgroundColor: primitives.yellow500,
    borderRadius: radii.xl,
    padding: spacing.xl,
    gap: spacing.md,
  },
  nowHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  nowBadge: {
    color: primitives.neutral950,
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  nowTimer: {
    color: primitives.neutral950,
    fontSize: 15,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  nowMainRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.md,
  },
  nowSongTitle: {
    color: primitives.neutral950,
    fontSize: 32,
    fontWeight: '800',
    flex: 1,
  },
  nowKeyBox: {
    backgroundColor: primitives.neutral950,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: radii.lg,
  },
  nowKeyText: {
    color: primitives.yellow500,
    fontSize: 28,
    fontWeight: '800',
  },
  nowMeta: { color: primitives.neutral900, fontSize: 14, fontWeight: '600' },
  nowTransition: { color: primitives.neutral950, fontSize: 13, fontWeight: '700' },

  // Dimmed Complementary Upcoming Cards (Dark Indigo-Cyan & Dark Violet-Magenta readable cards)
  nextSection: { gap: spacing.sm },
  upNextHeading: {
    color: primitives.neutral400,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  nextCardOne: {
    backgroundColor: primitives.cyan900,
    borderColor: primitives.cyan600,
    borderWidth: 1,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: 6,
  },
  nextCardTwo: {
    backgroundColor: primitives.violet900,
    borderColor: primitives.violet600,
    borderWidth: 1,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: 6,
  },
  nextLabelOne: { color: primitives.cyan300, fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  nextLabelTwo: { color: primitives.violet300, fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  nextSongTitle: { color: primitives.neutral100, fontSize: 22, fontWeight: '700', flex: 1 },
  nextKeyOne: { color: primitives.cyan300, fontSize: 22, fontWeight: '800' },
  nextKeyTwo: { color: primitives.magenta300, fontSize: 22, fontWeight: '800' },

  cardRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md },
  controlsRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
});
