import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, Pencil } from 'lucide-react-native';
import {
  fetchUserProfile,
  fetchUserPrivacySettings,
  removeProfileAvatar,
  uploadProfileAvatar,
} from '@/api/phase1';
import { pickPhotoWithSourceChoice } from '@/lib/pickBandFile';
import { supabase } from '@/lib/supabase';
import { queryKeys } from '@/lib/queryKeys';
import { useBandContext, useI18n, useTheme } from '@/providers/AppProviders';
import { PLANNED_LANGUAGES, SUPPORTED_LANGUAGES } from '@/i18n';
import { primitives, radii, spacing } from '@/theme/tokens';

export default function ProfilePrivacyScreen() {
  const { colors, preference, setPreference } = useTheme();
  const { user, signOut } = useBandContext();
  const { language, setLanguage, t, tr } = useI18n();
  const queryClient = useQueryClient();
  const router = useRouter();

  const { data: privacy } = useQuery({
    queryKey: user ? queryKeys.privacy(user.id) : ['noop'],
    queryFn: () => fetchUserPrivacySettings(user!.id),
    enabled: Boolean(user),
  });

  const { data: profile } = useQuery({
    queryKey: user ? queryKeys.profile(user.id) : ['noop-profile'],
    queryFn: () => fetchUserProfile(user!.id),
    enabled: Boolean(user),
  });

  const [shareConflicts, setShareConflicts] = useState(false);
  const [keepAddressPrivate, setKeepAddressPrivate] = useState(true);
  const [criticalOverride, setCriticalOverride] = useState(true);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const handleUploadAvatar = async () => {
    if (!user?.id) return;
    try {
      const picked = await pickPhotoWithSourceChoice();
      if (!picked) return;
      setUploadingAvatar(true);
      await uploadProfileAvatar({
        userId: user.id,
        uri: picked.uri,
        mimeType: picked.mimeType,
      });
      queryClient.invalidateQueries({ queryKey: queryKeys.profile(user.id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.userRoot(user.id) });
    } catch (err) {
      Alert.alert('Upload failed', err instanceof Error ? err.message : 'Error');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    if (!user?.id) return;
    try {
      await removeProfileAvatar(user.id);
      queryClient.invalidateQueries({ queryKey: queryKeys.profile(user.id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.userRoot(user.id) });
    } catch (err) {
      Alert.alert('Could not remove photo', err instanceof Error ? err.message : 'Error');
    }
  };

  useEffect(() => {
    if (privacy) {
      setShareConflicts(privacy.share_cross_band_conflict_indicator);
    }
  }, [privacy]);

  const toggleConflictIndicator = async (next: boolean) => {
    setShareConflicts(next);
    if (!user) return;
    const { error } = await supabase
      .from('user_privacy_settings')
      .update({ share_cross_band_conflict_indicator: next })
      .eq('user_id', user.id);
    if (error) {
      Alert.alert('Update failed', error.message);
      setShareConflicts(!next);
    } else {
      queryClient.invalidateQueries({ queryKey: queryKeys.privacy(user.id) });
    }
  };

  const cycleTheme = () => {
    const order = ['dark', 'light', 'system'] as const;
    const next = order[(order.indexOf(preference) + 1) % order.length] ?? 'dark';
    void setPreference(next);
  };

  const handleExportData = () => {
    Alert.alert(
      'Export personal data',
      'BandTime generates a GDPR-compliant JSON export of your profile, bands, events, and gear.',
      [{ text: 'OK' }]
    );
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '700' }}>
            ← {tr('Back', 'Nazad')}
          </Text>
        </Pressable>

        <Text style={[styles.h1, { color: colors.textPrimary }]}>{t.privacy.title}</Text>

        {/* Member Profile Photo Card */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
          ]}
        >
          <Text style={{ color: colors.brandSecondary, fontSize: 12, fontWeight: '700' }}>
            {tr('Profile photo', 'Profilna slika')}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <Pressable
              disabled={uploadingAvatar}
              onPress={handleUploadAvatar}
              style={{ position: 'relative' }}
            >
              <View
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: 32,
                  borderWidth: 2,
                  borderColor: colors.brandSecondary,
                  backgroundColor: colors.bgElevated,
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                }}
              >
                {uploadingAvatar ? (
                  <ActivityIndicator color={colors.brandSecondary} />
                ) : profile?.avatar_path ? (
                  <Image
                    source={{ uri: profile.avatar_path }}
                    style={{ width: '100%', height: '100%' }}
                  />
                ) : (
                  <Camera size={22} color={colors.textMuted} />
                )}
              </View>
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
            </Pressable>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '700' }}>
                {profile
                  ? `${profile.first_name} ${profile.last_name}`.trim() || tr('Musician', 'Muzičar')
                  : tr('Musician', 'Muzičar')}
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                {tr('Tap the circle to update your profile photo.', 'Dodirni krug da promeniš profilnu sliku.')}
              </Text>
              {profile?.avatar_path ? (
                <Pressable onPress={handleRemoveAvatar} hitSlop={6} style={{ alignSelf: 'flex-start' }}>
                  <Text style={{ color: primitives.coral400, fontSize: 11.5, fontWeight: '700' }}>
                    {tr('Remove photo', 'Ukloni sliku')}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        </View>

        {/* Personal Documents (Passport, Personal ID, Musician License) */}
        <Pressable
          onPress={() => router.push('/settings/documents')}
          style={[
            styles.card,
            {
              backgroundColor: colors.bgSurface,
              borderColor: 'rgba(70, 187, 202, 0.55)',
              borderWidth: 1.25,
            },
          ]}
        >
          <View style={styles.kvRow}>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={{ color: colors.brandSecondary, fontSize: 12, fontWeight: '700' }}>
                {tr('Visas & touring', 'Vize i turneje')}
              </Text>
              <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: '800' }}>
                {tr('Personal documents', 'Lična dokumenta')}
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                {tr(
                  'Passport, Personal ID (front & back), and Musician license • Export & audit log',
                  'Pasoš, lična karta (obe strane) i licenca muzičara • Izvoz i evidencija'
                )}
              </Text>
            </View>
            <Text style={{ color: colors.brandSecondary, fontSize: 16, fontWeight: '800' }}>
              →
            </Text>
          </View>
        </Pressable>

        {/* Display and units Card (Figma 06.3) */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
          ]}
        >
          <Text style={{ color: colors.brandSecondary, fontSize: 12, fontWeight: '700' }}>
            {tr('Display and units', 'Prikaz i jedinice')}
          </Text>

          <Pressable onPress={cycleTheme} style={styles.kvRow}>
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>{tr('Theme', 'Tema')}</Text>
            <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '600' }}>
              {preference === 'dark'
                ? tr('Dark violet (default)', 'Tamno ljubičasta (podrazumevano)')
                : preference === 'light'
                ? tr('Light studio', 'Svetli studio')
                : tr('System default', 'Sistemska')}
            </Text>
          </Pressable>

          <View style={styles.kvRow}>
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>Language / Jezik</Text>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {SUPPORTED_LANGUAGES.map((opt) => {
                const active = language === opt.code;
                return (
                  <Pressable
                    key={opt.code}
                    onPress={() => void setLanguage(opt.code)}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                      borderRadius: radii.full,
                      borderWidth: 1,
                      backgroundColor: active ? colors.brandPrimary : colors.bgElevated,
                      borderColor: active ? colors.brandPrimary : colors.borderSubtle,
                    }}
                  >
                    <Text
                      style={{
                        color: active ? primitives.white : colors.textSecondary,
                        fontSize: 11.5,
                        fontWeight: '700',
                      }}
                    >
                      {opt.nativeLabel}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
          <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: -4 }}>
            {tr('Coming soon:', 'Uskoro:')} {PLANNED_LANGUAGES.map((l) => l.nativeLabel).join(' • ')}
          </Text>

          <View style={styles.kvRow}>
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>{tr('Time format', 'Format vremena')}</Text>
            <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '600' }}>
              {tr('24-hour • Local', '24-časovni • Lokalno')}
            </Text>
          </View>

          <View style={styles.kvRow}>
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>{tr('Equipment weight', 'Težina opreme')}</Text>
            <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '600' }}>
              {tr('Kilograms (kg)', 'Kilogrami (kg)')}
            </Text>
          </View>

          <View style={styles.kvRow}>
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>{tr('Travel buffer warning', 'Upozorenje za vreme puta')}</Text>
            <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '600' }}>
              {tr('30 min gap', '30 min razmaka')}
            </Text>
          </View>
        </View>

        {/* Cross-band privacy Card (Figma 06.3 with Emerald switches) */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
          ]}
        >
          <Text style={{ color: colors.brandPrimary, fontSize: 12, fontWeight: '700' }}>
            {tr('Cross-band privacy', 'Privatnost između bendova')}
          </Text>

          <View style={styles.toggleRow}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 14 }}>
                {tr('Share conflict indicator', 'Deli indikator konflikta')}
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                {tr('Show generic busy flag only (no details)', 'Prikaži samo opštu oznaku zauzetosti (bez detalja)')}
              </Text>
            </View>
            <Switch
              value={shareConflicts}
              onValueChange={toggleConflictIndicator}
              trackColor={{ false: colors.bgInteractive, true: primitives.emerald500 }}
              thumbColor={primitives.white}
            />
          </View>

          <View style={styles.toggleRow}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 14 }}>
                {tr('Keep address private', 'Zadrži adresu privatnom')}
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                {tr('Hidden from all band members', 'Sakriveno od svih članova benda')}
              </Text>
            </View>
            <Switch
              value={keepAddressPrivate}
              onValueChange={setKeepAddressPrivate}
              trackColor={{ false: colors.bgInteractive, true: primitives.emerald500 }}
              thumbColor={primitives.white}
            />
          </View>

          <View style={styles.toggleRow}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 14 }}>
                {tr('Critical alerts override', 'Hitna obaveštenja uvek uključena')}
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                {tr('Always notify for cancellations & invites', 'Uvek obavesti za otkazivanja i pozivnice')}
              </Text>
            </View>
            <Switch
              value={criticalOverride}
              onValueChange={setCriticalOverride}
              trackColor={{ false: colors.bgInteractive, true: primitives.emerald500 }}
              thumbColor={primitives.white}
            />
          </View>

          <Pressable
            onPress={() => router.push('/notifications/preferences')}
            style={[styles.prefLinkRow, { borderTopColor: colors.borderSubtle }]}
          >
            <Text style={{ color: colors.brandSecondary, fontSize: 13, fontWeight: '700' }}>
              {tr('Configure per-band notification rules →', 'Podesi obaveštenja po bendu →')}
            </Text>
          </Pressable>
        </View>

        {/* Bottom 2-button row (Figma 06.3: Export data | Log out) */}
        <View style={styles.bottomRow}>
          <Pressable
            onPress={handleExportData}
            style={[
              styles.exportBtn,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
            ]}
          >
            <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '700' }}>
              {tr('Export data', 'Izvezi podatke')}
            </Text>
          </Pressable>
          <Pressable onPress={signOut} style={styles.logoutBtn}>
            <Text style={{ color: primitives.white, fontSize: 14, fontWeight: '800' }}>
              {t.auth.logout}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: 48, gap: 16 },
  h1: { fontSize: 24, fontWeight: '800', letterSpacing: -0.4 },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 14,
  },
  kvRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  prefLinkRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
  },
  bottomRow: { flexDirection: 'row', gap: 10 },
  exportBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoutBtn: {
    flex: 1,
    backgroundColor: primitives.coral500,
    minHeight: 48,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
