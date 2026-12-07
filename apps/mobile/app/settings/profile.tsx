import React, { useEffect, useState } from 'react';
import {
  Alert,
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
import { fetchUserPrivacySettings } from '@/api/phase1';
import { supabase } from '@/lib/supabase';
import { queryKeys } from '@/lib/queryKeys';
import { useBandContext, useTheme } from '@/providers/AppProviders';
import { en } from '@/i18n/en';
import { primitives, radii, spacing } from '@/theme/tokens';

export default function ProfilePrivacyScreen() {
  const { colors, preference, setPreference } = useTheme();
  const { user, signOut } = useBandContext();
  const queryClient = useQueryClient();
  const router = useRouter();

  const { data: privacy } = useQuery({
    queryKey: user ? queryKeys.privacy(user.id) : ['noop'],
    queryFn: () => fetchUserPrivacySettings(user!.id),
    enabled: Boolean(user),
  });

  const [shareConflicts, setShareConflicts] = useState(false);
  const [keepAddressPrivate, setKeepAddressPrivate] = useState(true);
  const [criticalOverride, setCriticalOverride] = useState(true);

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
            ← Back
          </Text>
        </Pressable>

        <Text style={[styles.h1, { color: colors.textPrimary }]}>Settings and privacy</Text>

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
                Visas &amp; touring
              </Text>
              <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: '800' }}>
                Personal documents
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                Passport, Personal ID (front &amp; back), and Musician license • Export &amp; audit log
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
            Display and units
          </Text>

          <Pressable onPress={cycleTheme} style={styles.kvRow}>
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>Theme</Text>
            <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '600' }}>
              {preference === 'dark'
                ? 'Dark violet (default)'
                : preference === 'light'
                ? 'Light studio'
                : 'System default'}
            </Text>
          </Pressable>

          <View style={styles.kvRow}>
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>Time format</Text>
            <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '600' }}>
              24-hour • Local
            </Text>
          </View>

          <View style={styles.kvRow}>
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>Equipment weight</Text>
            <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '600' }}>
              Kilograms (kg)
            </Text>
          </View>

          <View style={styles.kvRow}>
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>Travel buffer warning</Text>
            <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '600' }}>
              30 min gap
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
            Cross-band privacy
          </Text>

          <View style={styles.toggleRow}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 14 }}>
                Share conflict indicator
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                Show generic busy flag only (no details)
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
                Keep address private
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                Hidden from all band members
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
                Critical alerts override
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                Always notify for cancellations & invites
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
              Configure per-band notification rules →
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
              Export data
            </Text>
          </Pressable>
          <Pressable onPress={signOut} style={styles.logoutBtn}>
            <Text style={{ color: primitives.white, fontSize: 14, fontWeight: '800' }}>
              {en.auth.logout}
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
