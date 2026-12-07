import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { acceptBandInvitationRpc } from '@/api/phase1';
import { queryKeys } from '@/lib/queryKeys';
import { useBandContext, useTheme } from '@/providers/AppProviders';
import { BentoCard } from '@/components/BentoCard';
import { Button } from '@/components/Button';
import { spacing } from '@/theme/tokens';

/**
 * Deep-link band invitation acceptance route (bandtime://join/<token>).
 * Re-verifies authentication and delegates validation/idempotency strictly to PostgreSQL RPC (AC-02).
 */
export default function JoinBandByTokenScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const { colors } = useTheme();
  const { user, selectBand } = useBandContext();
  const queryClient = useQueryClient();
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);

  const handleAccept = async () => {
    if (!user) {
      router.replace('/(auth)/sign-in');
      return;
    }
    if (!token) {
      Alert.alert('Invalid link', 'Invitation token is missing.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await acceptBandInvitationRpc(token);
      await queryClient.invalidateQueries({ queryKey: queryKeys.bands(user.id) });
      await selectBand(res.band_id);
      router.replace('/(tabs)');
    } catch (err) {
      Alert.alert('Invitation could not be accepted', err instanceof Error ? err.message : 'Error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <Pressable
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
        hitSlop={10}
        style={{ paddingHorizontal: spacing.xl, paddingTop: 14 }}
      >
        <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '700' }}>
          ← Back
        </Text>
      </Pressable>
      <View style={styles.wrap}>
        <BentoCard borderColor={colors.brandSecondary}>
          <Text style={[styles.h1, { color: colors.textPrimary }]}>Band invitation</Text>
          <Text style={{ color: colors.textMuted, fontSize: 13 }}>
            Accept this invitation to join the band workspace on BandTime.
          </Text>
          <Button label="Accept invitation" variant="success" loading={submitting} onPress={handleAccept} />
          <Button label="Cancel" variant="danger" onPress={() => router.replace('/(tabs)')} />
        </BentoCard>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  wrap: { flex: 1, justifyContent: 'center', padding: spacing.xl },
  h1: { fontSize: 22, fontWeight: '700' },
});
