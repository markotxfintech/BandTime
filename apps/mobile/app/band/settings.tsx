import React from 'react';
import { Alert, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { deleteBandRpc, leaveBandRpc } from '@/api/phase1';
import { useBandContext, useTheme } from '@/providers/AppProviders';
import { BentoCard } from '@/components/BentoCard';
import { Button } from '@/components/Button';
import { en } from '@/i18n/en';
import { spacing } from '@/theme/tokens';

export default function BandSettingsScreen() {
  const { colors } = useTheme();
  const { activeBand, handleBandRevoked } = useBandContext();
  const router = useRouter();

  if (!activeBand) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
        <ScrollView contentContainerStyle={styles.content}>
          <Button label="← Back" variant="ghost" onPress={() => router.back()} />
          <Text style={{ color: colors.textMuted }}>No active band selected.</Text>
        </ScrollView>
      </SafeAreaView>
    );
  }

  const isOwner = activeBand.role === 'owner';

  const onLeave = async () => {
    try {
      await leaveBandRpc(activeBand.band_id);
      handleBandRevoked(activeBand.band_id);
      router.replace('/(tabs)');
    } catch (err) {
      Alert.alert('Cannot leave band', err instanceof Error ? err.message : 'Error');
    }
  };

  const onDelete = async () => {
    try {
      await deleteBandRpc(activeBand.band_id);
      handleBandRevoked(activeBand.band_id);
      router.replace('/(tabs)');
    } catch (err) {
      Alert.alert('Cannot delete band', err instanceof Error ? err.message : 'Error');
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Button label="← Back" variant="ghost" onPress={() => router.back()} style={{ alignSelf: 'flex-start' }} />

        <Text style={[styles.h1, { color: colors.textPrimary }]}>Band settings</Text>

        <BentoCard>
          <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: '700' }}>
            {activeBand.band.name}
          </Text>
          <Text style={{ color: colors.textMuted, fontSize: 13 }}>
            Color: {activeBand.band.color_hex} • Time zone: {activeBand.band.default_time_zone}
          </Text>
          <Text style={{ color: colors.textMuted, fontSize: 13 }}>
            Your role: {activeBand.role}
          </Text>
        </BentoCard>

        <BentoCard backgroundColor={colors.statusDangerBg} borderColor={colors.statusDanger}>
          <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '700' }}>
            Ownership and workspace
          </Text>
          {isOwner ? (
            <>
              <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                {en.bands.ownerLeaveGuard}
              </Text>
              <Button label={en.bands.deleteBand} variant="danger" onPress={onDelete} />
            </>
          ) : (
            <Button label={en.bands.leaveBand} variant="danger" onPress={onLeave} />
          )}
        </BentoCard>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.lg },
  h1: { fontSize: 22, fontWeight: '700' },
});
