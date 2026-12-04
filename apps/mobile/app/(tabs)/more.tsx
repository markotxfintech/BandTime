import React from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useBandContext, useTheme } from '@/providers/AppProviders';
import { BandSwitcherBar } from '@/components/BandSwitcherBar';
import { BentoCard } from '@/components/BentoCard';
import { Button } from '@/components/Button';
import { en } from '@/i18n/en';
import { spacing } from '@/theme/tokens';

export default function MoreScreen() {
  const { colors } = useTheme();
  const { activeBand, signOut } = useBandContext();
  const router = useRouter();

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <BandSwitcherBar />

        <BentoCard>
          <Text style={[styles.h2, { color: colors.textPrimary }]}>Band tools</Text>
          <Button
            label={`${en.setlists.title} & ${en.setlists.songsTitle.toLowerCase()}`}
            variant="gradient"
            disabled={!activeBand}
            onPress={() => router.push('/setlists')}
          />
          <Button
            label={en.equipment.title}
            variant="secondary"
            onPress={() => router.push('/equipment')}
          />
          <Button
            label={en.studios.title}
            variant="secondary"
            onPress={() => router.push('/studios')}
          />
        </BentoCard>

        <BentoCard>
          <Text style={[styles.h2, { color: colors.textPrimary }]}>Workspace</Text>
          <Button
            label={en.bands.members}
            variant="secondary"
            disabled={!activeBand}
            onPress={() => router.push('/band/members')}
          />
          <Button
            label="Band settings"
            variant="ghost"
            disabled={!activeBand}
            onPress={() => router.push('/band/settings')}
          />
          <Button
            label={en.onboarding.createBandButton}
            variant="primary"
            onPress={() => router.push('/(auth)/create-band')}
          />
        </BentoCard>

        <BentoCard>
          <Text style={[styles.h2, { color: colors.textPrimary }]}>Account</Text>
          <Button
            label={en.notifications.title}
            variant="secondary"
            onPress={() => router.push('/notifications')}
          />
          <Button
            label={en.notifications.preferencesTitle}
            variant="ghost"
            onPress={() => router.push('/notifications/preferences')}
          />
          <Button
            label={en.privacy.title}
            variant="ghost"
            onPress={() => router.push('/settings/profile')}
          />
          <Button label={en.auth.logout} variant="danger" onPress={signOut} />
        </BentoCard>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: 110, gap: spacing.lg },
  h2: { fontSize: 18, fontWeight: '700' },
});
