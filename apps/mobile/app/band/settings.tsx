import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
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
import { useQueryClient } from '@tanstack/react-query';
import { Camera, ExternalLink, Pencil, Plus, Share2, X } from 'lucide-react-native';
import {
  deleteBandRpc,
  leaveBandRpc,
  shareBandMediaPhoto,
  updateBandProfile,
  uploadBandMediaImage,
} from '@/api/phase1';
import { pickPhotoWithSourceChoice } from '@/lib/pickBandFile';
import { queryKeys } from '@/lib/queryKeys';
import { useBandContext, useI18n, useTheme } from '@/providers/AppProviders';
import { Button } from '@/components/Button';
import { primitives, radii, spacing } from '@/theme/tokens';

const PHOTO_SLOTS = [0, 1, 2, 3, 4] as const;

function normalizeExternalUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('@')) return `https://instagram.com/${trimmed.slice(1)}`;
  return `https://${trimmed}`;
}

export default function BandSettingsScreen() {
  const { colors } = useTheme();
  const { t, tr } = useI18n();
  const { user, activeBand, handleBandRevoked } = useBandContext();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [instagramUrl, setInstagramUrl] = useState(activeBand?.band.instagram_url ?? '');
  const [websiteUrl, setWebsiteUrl] = useState(activeBand?.band.website_url ?? '');
  const [googleDriveUrl, setGoogleDriveUrl] = useState(activeBand?.band.google_drive_url ?? '');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(activeBand?.band.avatar_url ?? null);
  const [galleryUrls, setGalleryUrls] = useState<string[]>(activeBand?.band.gallery_urls ?? []);
  const [savingLinks, setSavingLinks] = useState(false);
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const [sharingIdx, setSharingIdx] = useState<number | null>(null);

  const handleShareGalleryPhoto = async (url: string, slotIdx: number) => {
    setSharingIdx(slotIdx);
    try {
      await shareBandMediaPhoto(url, `${activeBand?.band.name ?? 'band'}_photo_${slotIdx + 1}`);
    } catch (err) {
      Alert.alert('Could not share photo', err instanceof Error ? err.message : 'Error');
    } finally {
      setSharingIdx(null);
    }
  };

  useEffect(() => {
    if (!activeBand) return;
    setInstagramUrl(activeBand.band.instagram_url ?? '');
    setWebsiteUrl(activeBand.band.website_url ?? '');
    setGoogleDriveUrl(activeBand.band.google_drive_url ?? '');
    setAvatarUrl(activeBand.band.avatar_url ?? null);
    setGalleryUrls(activeBand.band.gallery_urls ?? []);
  }, [activeBand?.band_id, activeBand?.band.updated_at]);

  if (!activeBand) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
        <ScrollView contentContainerStyle={styles.content}>
          <Pressable onPress={() => router.back()}>
            <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '700' }}>
              ← {tr('Back', 'Nazad')}
            </Text>
          </Pressable>
          <Text style={{ color: colors.textMuted }}>{tr('No active band selected.', 'Nijedan bend nije izabran.')}</Text>
        </ScrollView>
      </SafeAreaView>
    );
  }

  const isOwner = activeBand.role === 'owner';
  const isAdmin = activeBand.role === 'owner' || activeBand.role === 'admin';

  const refreshBands = () => {
    if (user?.id) {
      queryClient.invalidateQueries({ queryKey: queryKeys.bands(user.id) });
    }
  };

  const handleSaveLinks = async () => {
    if (!isAdmin) return;
    setSavingLinks(true);
    try {
      await updateBandProfile(activeBand.band_id, {
        instagram_url: instagramUrl.trim() || null,
        website_url: websiteUrl.trim() || null,
        google_drive_url: googleDriveUrl.trim() || null,
      });
      refreshBands();
      Alert.alert(tr('Saved', 'Sačuvano'), tr('Band links updated.', 'Linkovi benda su ažurirani.'));
    } catch (err) {
      Alert.alert(tr('Could not save links', 'Nije moguće sačuvati linkove'), err instanceof Error ? err.message : 'Error');
    } finally {
      setSavingLinks(false);
    }
  };

  const handlePickAvatar = async () => {
    if (!isAdmin) return;
    try {
      const picked = await pickPhotoWithSourceChoice();
      if (!picked) return;
      setUploadingSlot('avatar');
      const url = await uploadBandMediaImage({
        bandId: activeBand.band_id,
        uri: picked.uri,
        mimeType: picked.mimeType,
        slot: 'avatar',
      });
      await updateBandProfile(activeBand.band_id, { avatar_url: url });
      setAvatarUrl(url);
      refreshBands();
    } catch (err) {
      Alert.alert('Upload failed', err instanceof Error ? err.message : 'Error');
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleRemoveAvatar = async () => {
    if (!isAdmin) return;
    try {
      await updateBandProfile(activeBand.band_id, { avatar_url: null });
      setAvatarUrl(null);
      refreshBands();
    } catch (err) {
      Alert.alert('Could not remove icon', err instanceof Error ? err.message : 'Error');
    }
  };

  const handlePickGallerySlot = async (slotIdx: number) => {
    if (!isAdmin) return;
    try {
      const picked = await pickPhotoWithSourceChoice();
      if (!picked) return;
      setUploadingSlot(`gallery-${slotIdx}`);
      const url = await uploadBandMediaImage({
        bandId: activeBand.band_id,
        uri: picked.uri,
        mimeType: picked.mimeType,
        slot: `photo_${slotIdx}`,
      });
      const next = [...galleryUrls];
      if (slotIdx < next.length) {
        next[slotIdx] = url;
      } else {
        next.push(url);
      }
      const trimmed = next.slice(0, 5);
      await updateBandProfile(activeBand.band_id, { gallery_urls: trimmed });
      setGalleryUrls(trimmed);
      refreshBands();
    } catch (err) {
      Alert.alert('Upload failed', err instanceof Error ? err.message : 'Error');
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleRemoveGallerySlot = async (slotIdx: number) => {
    if (!isAdmin) return;
    try {
      const next = galleryUrls.filter((_, i) => i !== slotIdx);
      await updateBandProfile(activeBand.band_id, { gallery_urls: next });
      setGalleryUrls(next);
      refreshBands();
    } catch (err) {
      Alert.alert('Could not remove photo', err instanceof Error ? err.message : 'Error');
    }
  };

  const openLink = (raw: string) => {
    const url = normalizeExternalUrl(raw);
    if (!url) return;
    void Linking.openURL(url).catch(() => Alert.alert('Invalid link', 'Could not open URL.'));
  };

  const onLeave = () => {
    Alert.alert('Leave band', `Leave ${activeBand.band.name}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Leave band',
        style: 'destructive',
        onPress: async () => {
          try {
            await leaveBandRpc(activeBand.band_id);
            handleBandRevoked(activeBand.band_id);
            router.replace('/(tabs)');
          } catch (err) {
            Alert.alert('Cannot leave band', err instanceof Error ? err.message : 'Error');
          }
        },
      },
    ]);
  };

  const onDelete = () => {
    Alert.alert(
      'Delete band permanently',
      `Delete ${activeBand.band.name} and all its rehearsals, polls, and messages?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete band',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteBandRpc(activeBand.band_id);
              handleBandRevoked(activeBand.band_id);
              router.replace('/(tabs)');
            } catch (err) {
              Alert.alert('Cannot delete band', err instanceof Error ? err.message : 'Error');
            }
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {/* Top Bar matching Figma 06.2: ← Back | Role violet pill */}
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} hitSlop={10}>
            <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '700' }}>
              ← {tr('Back', 'Nazad')}
            </Text>
          </Pressable>
          <View style={[styles.rolePill, { backgroundColor: primitives.violet900 }]}>
            <Text style={{ color: primitives.violet300, fontSize: 11, fontWeight: '700' }}>
              {activeBand.role === 'owner'
                ? tr('Owner', 'Vlasnik')
                : activeBand.role === 'admin'
                ? 'Admin'
                : tr('Member', 'Član')}
            </Text>
          </View>
        </View>

        <Text style={[styles.h1, { color: colors.textPrimary }]}>{tr('Band settings', 'Podešavanja benda')}</Text>

        {/* Band Icon / Profile Image Card */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
          ]}
        >
          <Text style={{ color: colors.brandSecondary, fontSize: 12, fontWeight: '700' }}>
            {tr('Band icon / profile image', 'Ikonica / profilna slika benda')}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <Pressable
              disabled={!isAdmin || uploadingSlot === 'avatar'}
              onPress={handlePickAvatar}
              style={{ position: 'relative' }}
            >
              <View
                style={[
                  styles.avatarCircle,
                  {
                    backgroundColor: colors.bgElevated,
                    borderColor: activeBand.band.color_hex,
                  },
                ]}
              >
                {uploadingSlot === 'avatar' ? (
                  <ActivityIndicator color={colors.brandSecondary} />
                ) : avatarUrl ? (
                  <Image source={{ uri: avatarUrl }} style={styles.avatarImg} />
                ) : (
                  <Camera size={24} color={colors.textMuted} />
                )}
              </View>
              {isAdmin ? (
                <View
                  style={{
                    position: 'absolute',
                    right: -2,
                    bottom: -2,
                    width: 24,
                    height: 24,
                    borderRadius: 12,
                    backgroundColor: colors.brandSecondary,
                    borderWidth: 2,
                    borderColor: colors.bgSurface,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Pencil size={12} color={primitives.neutral950} />
                </View>
              ) : null}
            </Pressable>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: '800' }}>
                {activeBand.band.name}
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                {isAdmin
                  ? tr('Tap the circle to update the band icon.', 'Dodirni krug da promeniš sliku benda.')
                  : tr('Band admins can update the band icon.', 'Admini benda mogu promeniti sliku benda.')}
              </Text>
              {isAdmin && avatarUrl ? (
                <Pressable onPress={handleRemoveAvatar} hitSlop={6} style={{ alignSelf: 'flex-start' }}>
                  <Text style={{ color: primitives.coral400, fontSize: 11.5, fontWeight: '700' }}>
                    {tr('Remove icon', 'Ukloni sliku')}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        </View>

        {/* Key-Value Band Profile Card */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
          ]}
        >
          <View style={styles.kvRow}>
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>{tr('Band name', 'Naziv benda')}</Text>
            <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '700' }}>
              {activeBand.band.name}
            </Text>
          </View>
          <View style={styles.kvRow}>
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>{tr('Calendar color', 'Boja u kalendaru')}</Text>
            <View style={styles.colorValueRow}>
              <View style={[styles.colorDot, { backgroundColor: activeBand.band.color_hex }]} />
              <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '600' }}>
                {activeBand.band.color_hex}
              </Text>
            </View>
          </View>
          <View style={styles.kvRow}>
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>{tr('Default time zone', 'Podrazumevana vremenska zona')}</Text>
            <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '600' }}>
              {activeBand.band.default_time_zone}
            </Text>
          </View>
          <View style={styles.kvRow}>
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>{tr('Default rehearsal studio', 'Podrazumevani studio za probe')}</Text>
            <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '600' }}>
              {activeBand.band.default_rehearsal_location || tr('Not set', 'Nije podešeno')}
            </Text>
          </View>
          <View style={styles.kvRow}>
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>{tr('Genres', 'Žanrovi')}</Text>
            <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '600' }}>
              {activeBand.band.genres?.length ? activeBand.band.genres.join(', ') : tr('General', 'Opšte')}
            </Text>
          </View>
        </View>

        {/* Band Links Card: Instagram, Website, Google Drive */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
          ]}
        >
          <Text style={{ color: colors.brandSecondary, fontSize: 12, fontWeight: '700' }}>
            {tr('Links & shared folders', 'Linkovi i deljeni folderi')}
          </Text>

          {[
            {
              label: tr('Instagram profile', 'Instagram profil'),
              placeholder: tr('Add Instagram profile', 'Dodaj Instagram profil'),
              value: instagramUrl,
              onChange: setInstagramUrl,
            },
            {
              label: tr('Website URL', 'Veb-sajt URL'),
              placeholder: tr('Add website URL', 'Dodaj veb-sajt URL'),
              value: websiteUrl,
              onChange: setWebsiteUrl,
            },
            {
              label: tr('Google Drive URL', 'Google Drive URL'),
              placeholder: tr('Add Google Drive URL', 'Dodaj Google Drive URL'),
              value: googleDriveUrl,
              onChange: setGoogleDriveUrl,
            },
          ].map((field) => (
            <View key={field.label} style={{ gap: 5 }}>
              <View style={styles.kvRow}>
                <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '600' }}>
                  {field.label}
                </Text>
                {field.value.trim() ? (
                  <Pressable
                    onPress={() => openLink(field.value)}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
                  >
                    <ExternalLink size={12} color={colors.brandSecondary} />
                    <Text style={{ color: colors.brandSecondary, fontSize: 11, fontWeight: '700' }}>
                      Open
                    </Text>
                  </Pressable>
                ) : null}
              </View>
              {isAdmin ? (
                <TextInput
                  value={field.value}
                  onChangeText={field.onChange}
                  placeholder={field.placeholder}
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  style={[
                    styles.linkInput,
                    {
                      backgroundColor: colors.bgElevated,
                      borderColor: colors.borderDefault,
                      color: colors.textPrimary,
                    },
                  ]}
                />
              ) : (
                <Text style={{ color: field.value ? colors.textPrimary : colors.textMuted, fontSize: 13 }}>
                  {field.value || 'Not set'}
                </Text>
              )}
            </View>
          ))}

          {isAdmin ? (
            <Button
              label={tr('Save links', 'Sačuvaj linkove')}
              variant="secondary"
              loading={savingLinks}
              onPress={handleSaveLinks}
            />
          ) : null}
        </View>

        {/* Band Photos Card (5 Image Slots) */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
          ]}
        >
          <View style={styles.kvRow}>
            <Text style={{ color: colors.brandSecondary, fontSize: 12, fontWeight: '700' }}>
              {tr('Band photos', 'Fotografije benda')} ({galleryUrls.length}/5)
            </Text>
            <Text style={{ color: colors.textMuted, fontSize: 11 }}>{tr('Full res • Max 8 MB', 'Puna rezolucija • Maks 8 MB')}</Text>
          </View>
          <View style={styles.photoGrid}>
            {PHOTO_SLOTS.map((slotIdx) => {
              const url = galleryUrls[slotIdx] ?? null;
              const isUploading = uploadingSlot === `gallery-${slotIdx}`;
              const isSharing = sharingIdx === slotIdx;
              return (
                <View key={slotIdx} style={styles.photoSlotWrap}>
                  <Pressable
                    disabled={Boolean(uploadingSlot) || Boolean(sharingIdx !== null) || (!isAdmin && !url)}
                    onPress={() => {
                      if (url && !isAdmin) {
                        void handleShareGalleryPhoto(url, slotIdx);
                      } else if (isAdmin) {
                        void handlePickGallerySlot(slotIdx);
                      }
                    }}
                    style={[
                      styles.photoSlot,
                      {
                        backgroundColor: colors.bgElevated,
                        borderColor: url ? colors.borderDefault : colors.borderSubtle,
                      },
                    ]}
                  >
                    {isUploading || isSharing ? (
                      <ActivityIndicator color={colors.brandSecondary} />
                    ) : url ? (
                      <Image source={{ uri: url }} style={styles.photoImg} />
                    ) : (
                      <Plus size={18} color={colors.textMuted} />
                    )}
                  </Pressable>
                  {url ? (
                    <Pressable
                      disabled={isSharing}
                      onPress={() => void handleShareGalleryPhoto(url, slotIdx)}
                      hitSlop={6}
                      style={styles.sharePhotoBtn}
                    >
                      <Share2 size={11} color={primitives.neutral950} />
                    </Pressable>
                  ) : null}
                  {url && isAdmin ? (
                    <Pressable
                      onPress={() => handleRemoveGallerySlot(slotIdx)}
                      hitSlop={6}
                      style={styles.removePhotoBtn}
                    >
                      <X size={11} color={primitives.white} />
                    </Pressable>
                  ) : null}
                </View>
              );
            })}
          </View>
        </View>

        {/* Magenta Primary CTA */}
        <Pressable
          onPress={() => router.push('/band/members')}
          style={[styles.magentaCta, { backgroundColor: colors.brandPrimary }]}
        >
          <Text style={styles.magentaCtaText}>Manage members &amp; invitations</Text>
        </Pressable>

        {/* Coral-Bordered Danger Card */}
        <View
          style={[
            styles.dangerCard,
            {
              backgroundColor: 'rgba(69, 26, 40, 0.65)',
              borderColor: primitives.coral500,
            },
          ]}
        >
          <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: '800' }}>
            {tr('Ownership and workspace', 'Vlasništvo i prostor benda')}
          </Text>
          {isOwner ? (
            <>
              <Text style={{ color: colors.textSecondary, fontSize: 12, lineHeight: 18 }}>
                {t.bands.ownerLeaveGuard}
              </Text>
              <Pressable onPress={onDelete} style={styles.dangerBtn}>
                <Text style={{ color: primitives.coral400, fontSize: 13, fontWeight: '700' }}>
                  {t.bands.deleteBand}
                </Text>
              </Pressable>
            </>
          ) : (
            <Pressable onPress={onLeave} style={styles.dangerBtn}>
              <Text style={{ color: primitives.coral400, fontSize: 13, fontWeight: '700' }}>
                {t.bands.leaveBand}
              </Text>
            </Pressable>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { paddingHorizontal: spacing.lg, paddingTop: 24, paddingBottom: 48, gap: 14 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rolePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  h1: { fontSize: 24, fontWeight: '800', letterSpacing: -0.4 },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  kvRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  colorValueRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  colorDot: { width: 12, height: 12, borderRadius: 6 },
  avatarCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImg: { width: '100%', height: '100%' },
  smallActionPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  linkInput: {
    minHeight: 42,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 13,
  },
  photoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  photoSlotWrap: {
    position: 'relative',
    width: '30%',
    aspectRatio: 1,
  },
  photoSlot: {
    width: '100%',
    height: '100%',
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  photoImg: { width: '100%', height: '100%' },
  sharePhotoBtn: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: primitives.cyan300,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removePhotoBtn: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: primitives.coral500,
    alignItems: 'center',
    justifyContent: 'center',
  },
  magentaCta: {
    height: 48,
    borderRadius: radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  magentaCtaText: { color: primitives.white, fontSize: 14, fontWeight: '800' },
  dangerCard: {
    borderRadius: 20,
    borderWidth: 1.25,
    padding: 16,
    gap: 10,
  },
  dangerBtn: {
    paddingVertical: 10,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: primitives.coral500,
    alignItems: 'center',
  },
});
