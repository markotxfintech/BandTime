import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { useBandContext, useTheme } from '@/providers/AppProviders';
import { BentoCard } from '@/components/BentoCard';
import { Button } from '@/components/Button';
import {
  addSongToSetlist,
  duplicateSetlist,
  fetchBandSongs,
  fetchSetlistDetail,
  reorderSetlistItems,
} from '@/api/phase4';
import {
  buildSetlistPdfHtml,
  formatDurationSeconds,
  summarizeSetlistDuration,
} from '@/lib/repertoire';
import { queryKeys } from '@/lib/queryKeys';
import { en } from '@/i18n/en';
import { radii, spacing } from '@/theme/tokens';

export default function SetlistDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const { user, bands } = useBandContext();
  const router = useRouter();
  const queryClient = useQueryClient();
  const userId = user?.id ?? null;

  const [showPicker, setShowPicker] = useState(false);
  const [isMedley, setIsMedley] = useState(false);
  const [medleyName, setMedleyName] = useState('');
  const [exporting, setExporting] = useState(false);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['setlist-detail', id],
    queryFn: () => fetchSetlistDetail(id!),
    enabled: Boolean(id && userId),
  });

  const bandId = data?.setlist.band_id ?? null;
  const bandMembership = bands.find((b) => b.band_id === bandId) ?? null;
  const isAdmin = bandMembership?.role === 'owner' || bandMembership?.role === 'admin';

  const { data: bandSongs = [] } = useQuery({
    queryKey: userId && bandId ? queryKeys.bandSongs(userId, bandId) : ['anon', 'songs'],
    queryFn: () => fetchBandSongs(bandId!),
    enabled: Boolean(userId && bandId && showPicker),
  });

  const addMutation = useMutation({
    mutationFn: (songId: string) => {
      const existing = data?.items ?? [];
      const lastItem = existing[existing.length - 1];
      const reuseMedleyGroup =
        isMedley && lastItem?.is_medley ? lastItem.medley_group_id : null;
      return addSongToSetlist({
        bandId: bandId!,
        setlistId: id!,
        songId,
        position: existing.length,
        isMedley,
        medleyGroupId: reuseMedleyGroup,
        medleyName: medleyName || lastItem?.medley_name || 'Medley',
      });
    },
    onSuccess: () => {
      setShowPicker(false);
      refetch();
    },
    onError: (err: Error) => Alert.alert('Could not add song', err.message),
  });

  const reorderMutation = useMutation({
    mutationFn: (orderedIds: string[]) => reorderSetlistItems(id!, orderedIds),
    onSuccess: () => refetch(),
    onError: (err: Error) => Alert.alert('Could not reorder', err.message),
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

  const moveItem = (index: number, delta: -1 | 1) => {
    if (!data) return;
    const target = index + delta;
    if (target < 0 || target >= data.items.length) return;
    const ids = data.items.map((i) => i.id);
    const a = ids[index];
    const b = ids[target];
    if (!a || !b) return;
    ids[index] = b;
    ids[target] = a;
    reorderMutation.mutate(ids);
  };

  const handleExportPdf = async () => {
    if (!data) return;
    setExporting(true);
    try {
      const html = buildSetlistPdfHtml(
        bandMembership?.band.name ?? 'BandTime',
        data.setlist,
        data.items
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

  const summary = summarizeSetlistDuration(data?.items ?? []);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable onPress={() => router.back()}>
          <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '600' }}>
            ‹ Back
          </Text>
        </Pressable>

        {isLoading ? (
          <ActivityIndicator color={colors.brandAccent} />
        ) : error || !data ? (
          <BentoCard>
            <Text style={{ color: colors.statusDanger }}>Could not load setlist.</Text>
          </BentoCard>
        ) : (
          <>
            <BentoCard borderColor={colors.brandAccent}>
              <Text style={{ color: colors.brandAccent, fontSize: 11, fontWeight: '700' }}>
                {bandMembership?.band.name ?? 'Band'} • {data.setlist.setlist_type.toUpperCase()}
              </Text>
              <Text style={[styles.h1, { color: colors.textPrimary }]}>{data.setlist.name}</Text>
              <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
                {data.items.filter((i) => i.item_type === 'song').length} songs •{' '}
                {summary.formattedTotal}
                {summary.unknownCount > 0 ? ` (${summary.unknownCount} unknown duration)` : ''}
              </Text>

              <View style={styles.row}>
                <Button
                  label={en.setlists.startLiveStage}
                  variant="gradient"
                  disabled={data.items.length === 0}
                  onPress={() => router.push(`/setlists/${id}/stage`)}
                  style={{ flex: 1.2 }}
                />
                <Button
                  label={en.setlists.exportPdf}
                  variant="secondary"
                  loading={exporting}
                  onPress={handleExportPdf}
                  style={{ flex: 1 }}
                />
              </View>
            </BentoCard>

            {isAdmin ? (
              <View style={styles.row}>
                <Button
                  label={showPicker ? 'Close picker' : '+ Add song'}
                  variant="success"
                  onPress={() => setShowPicker((v) => !v)}
                  style={{ flex: 1 }}
                />
                <Button
                  label="Duplicate"
                  variant="ghost"
                  onPress={() => dupMutation.mutate()}
                  loading={dupMutation.isPending}
                  style={{ flex: 1 }}
                />
              </View>
            ) : null}

            {showPicker ? (
              <BentoCard borderColor={colors.brandViolet}>
                <Text style={[styles.h2, { color: colors.textPrimary }]}>Add from song library</Text>
                <View style={styles.medleyRow}>
                  <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '600' }}>
                    Part of a medley
                  </Text>
                  <Switch
                    value={isMedley}
                    onValueChange={setIsMedley}
                    trackColor={{ false: colors.bgInteractive, true: colors.brandViolet }}
                  />
                </View>
                {isMedley ? (
                  <TextInput
                    value={medleyName}
                    onChangeText={setMedleyName}
                    placeholder="Medley name (optional)"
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
                ) : null}
                {bandSongs.map((song) => (
                  <Pressable
                    key={song.id}
                    onPress={() => addMutation.mutate(song.id)}
                    style={[
                      styles.pickRow,
                      { backgroundColor: colors.bgElevated, borderColor: colors.borderSubtle },
                    ]}
                  >
                    <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '600' }}>
                      {song.title} {song.musical_key ? `(${song.musical_key})` : ''}
                    </Text>
                    <Text style={{ color: colors.brandSecondary, fontSize: 12, fontWeight: '700' }}>
                      + Add
                    </Text>
                  </Pressable>
                ))}
              </BentoCard>
            ) : null}

            {data.items.map((item, idx) => (
              <BentoCard
                key={item.id}
                borderColor={item.is_medley ? colors.brandViolet : undefined}
              >
                <View style={styles.headerRow}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={styles.badgeRow}>
                      <Text style={{ color: colors.textMuted, fontSize: 12, fontWeight: '700' }}>
                        {idx + 1}.
                      </Text>
                      {item.is_medley ? (
                        <View style={[styles.badge, { backgroundColor: colors.brandVioletSubtle }]}>
                          <Text style={{ color: colors.brandViolet, fontSize: 10, fontWeight: '700' }}>
                            {en.setlists.medleyBadge}
                            {item.medley_name ? ` • ${item.medley_name}` : ''}
                          </Text>
                        </View>
                      ) : null}
                      {item.section === 'encore' ? (
                        <View style={[styles.badge, { backgroundColor: colors.brandAccentSubtle }]}>
                          <Text style={{ color: colors.brandAccent, fontSize: 10, fontWeight: '700' }}>
                            Encore
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={[styles.h2, { color: colors.textPrimary }]}>
                      {item.song?.title ?? item.label ?? 'Untitled'}
                    </Text>
                    <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                      {[
                        item.song?.artist,
                        item.song?.version_arrangement,
                        formatDurationSeconds(item.duration_seconds ?? item.song?.duration_seconds),
                      ]
                        .filter(Boolean)
                        .join(' • ')}
                    </Text>
                    {item.transition_note ? (
                      <Text style={{ color: colors.brandSecondary, fontSize: 11 }}>
                        ↳ {item.transition_note}
                      </Text>
                    ) : null}
                  </View>

                  <View style={{ alignItems: 'flex-end', gap: 6 }}>
                    {item.song?.musical_key ? (
                      <View style={[styles.keyPill, { backgroundColor: colors.brandAccentSubtle }]}>
                        <Text style={{ color: colors.brandAccent, fontSize: 14, fontWeight: '800' }}>
                          {item.song.musical_key}
                        </Text>
                      </View>
                    ) : null}
                    {isAdmin ? (
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        <Pressable
                          disabled={idx === 0}
                          onPress={() => moveItem(idx, -1)}
                          style={[styles.moveBtn, { backgroundColor: colors.bgInteractive }]}
                        >
                          <Text style={{ color: colors.textPrimary, fontSize: 12 }}>↑</Text>
                        </Pressable>
                        <Pressable
                          disabled={idx === data.items.length - 1}
                          onPress={() => moveItem(idx, 1)}
                          style={[styles.moveBtn, { backgroundColor: colors.bgInteractive }]}
                        >
                          <Text style={{ color: colors.textPrimary, fontSize: 12 }}>↓</Text>
                        </Pressable>
                      </View>
                    ) : null}
                  </View>
                </View>

                {item.song?.reference_links?.length ? (
                  <View style={styles.badgeRow}>
                    {item.song.reference_links.map((link, lIdx) => (
                      <Pressable
                        key={lIdx}
                        onPress={() => Linking.openURL(link.url)}
                        style={[
                          styles.badge,
                          { backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.brandSecondary },
                        ]}
                      >
                        <Text style={{ color: colors.brandSecondary, fontSize: 11, fontWeight: '600' }}>
                          Listen on {link.platform}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </BentoCard>
            ))}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: 48, gap: spacing.md },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm },
  h1: { fontSize: 22, fontWeight: '700' },
  h2: { fontSize: 16, fontWeight: '700' },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radii.full },
  keyPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radii.md },
  moveBtn: { width: 28, height: 28, borderRadius: radii.sm, alignItems: 'center', justifyContent: 'center' },
  medleyRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  input: {
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    fontSize: 14,
  },
  pickRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
  },
});
