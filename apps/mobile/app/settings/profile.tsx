import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchUserPrivacySettings } from '@/api/phase1';
import { supabase } from '@/lib/supabase';
import { queryKeys } from '@/lib/queryKeys';
import { useBandContext, useTheme } from '@/providers/AppProviders';
import { BentoCard } from '@/components/BentoCard';
import { Button } from '@/components/Button';
import { en } from '@/i18n/en';
import { spacing } from '@/theme/tokens';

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

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Button label="← Back" variant="ghost" onPress={() => router.back()} style={{ alignSelf: 'flex-start' }} />
        <Text style={[styles.h1, { color: colors.textPrimary }]}>{en.privacy.title}</Text>

        <BentoCard>
          <Text style={{ color: colors.brandSecondary, fontSize: 12, fontWeight: '700' }}>
            Appearance
          </Text>
          <View style={styles.themeRow}>
            {(['dark', 'light', 'system'] as const).map((t) => (
              <Button
                key={t}
                label={t.charAt(0).toUpperCase() + t.slice(1)}
                variant={preference === t ? 'primary' : 'ghost'}
                onPress={() => setPreference(t)}
                style={{ flex: 1 }}
              />
            ))}
          </View>
        </BentoCard>

        <BentoCard>
          <Text style={{ color: colors.brandPrimary, fontSize: 12, fontWeight: '700' }}>
            Cross-band privacy
          </Text>
          <View style={styles.toggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.textPrimary, fontWeight: '600', fontSize: 14 }}>
                {en.privacy.crossBandConflictLabel}
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                {en.privacy.crossBandConflictHelp}
              </Text>
            </View>
            <Switch value={shareConflicts} onValueChange={toggleConflictIndicator} />
          </View>
        </BentoCard>

        <Button label={en.auth.logout} variant="danger" onPress={signOut} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.lg },
  h1: { fontSize: 22, fontWeight: '700' },
  themeRow: { flexDirection: 'row', gap: spacing.sm },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
});
