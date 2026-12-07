import React from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { deleteBandRpc, leaveBandRpc } from '@/api/phase1';
import { useBandContext, useTheme } from '@/providers/AppProviders';
import { en } from '@/i18n/en';
import { primitives, radii, spacing } from '@/theme/tokens';

export default function BandSettingsScreen() {
  const { colors } = useTheme();
  const { activeBand, handleBandRevoked } = useBandContext();
  const router = useRouter();

  if (!activeBand) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
        <ScrollView contentContainerStyle={styles.content}>
          <Pressable onPress={() => router.back()}>
            <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '700' }}>
              ← Back
            </Text>
          </Pressable>
          <Text style={{ color: colors.textMuted }}>No active band selected.</Text>
        </ScrollView>
      </SafeAreaView>
    );
  }

  const isOwner = activeBand.role === 'owner';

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
      <ScrollView contentContainerStyle={styles.content}>
        {/* Top Bar matching Figma 06.2: ← More | Owner violet pill */}
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} hitSlop={10}>
            <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '700' }}>
              ← Back
            </Text>
          </Pressable>
          <View style={[styles.rolePill, { backgroundColor: primitives.violet900 }]}>
            <Text style={{ color: primitives.violet300, fontSize: 11, fontWeight: '700' }}>
              {activeBand.role.charAt(0).toUpperCase() + activeBand.role.slice(1)}
            </Text>
          </View>
        </View>

        <Text style={[styles.h1, { color: colors.textPrimary }]}>Band settings</Text>

        {/* Key-Value Band Profile Card (Figma 06.2) */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
          ]}
        >
          <View style={styles.kvRow}>
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>Band name</Text>
            <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '700' }}>
              {activeBand.band.name}
            </Text>
          </View>
          <View style={styles.kvRow}>
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>Calendar color</Text>
            <View style={styles.colorValueRow}>
              <View style={[styles.colorDot, { backgroundColor: activeBand.band.color_hex }]} />
              <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '600' }}>
                {activeBand.band.color_hex}
              </Text>
            </View>
          </View>
          <View style={styles.kvRow}>
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>Default time zone</Text>
            <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '600' }}>
              {activeBand.band.default_time_zone}
            </Text>
          </View>
          <View style={styles.kvRow}>
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>Default rehearsal studio</Text>
            <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '600' }}>
              {activeBand.band.default_rehearsal_location || 'Not set'}
            </Text>
          </View>
          <View style={styles.kvRow}>
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>Genres</Text>
            <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '600' }}>
              {activeBand.band.genres?.length ? activeBand.band.genres.join(', ') : 'General'}
            </Text>
          </View>
        </View>

        {/* Magenta Primary CTA (Figma 06.2) */}
        <Pressable
          onPress={() => router.push('/band/members')}
          style={[styles.magentaCta, { backgroundColor: colors.brandPrimary }]}
        >
          <Text style={styles.magentaCtaText}>Manage members & invitations</Text>
        </Pressable>

        {/* Coral-Bordered Danger Card (Figma 06.2: Ownership and workspace) */}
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
            Ownership and workspace
          </Text>
          {isOwner ? (
            <>
              <Text style={{ color: colors.textSecondary, fontSize: 12, lineHeight: 18 }}>
                {en.bands.ownerLeaveGuard}
              </Text>
              <Pressable
                onPress={() => router.push('/band/members')}
                style={[
                  styles.outlineDangerBtn,
                  { borderColor: 'rgba(255, 77, 109, 0.45)', backgroundColor: 'rgba(22, 20, 33, 0.35)' },
                ]}
              >
                <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '700' }}>
                  Transfer ownership
                </Text>
              </Pressable>
              <Pressable onPress={onDelete} style={styles.coralCta}>
                <Text style={styles.coralCtaText}>{en.bands.deleteBand}</Text>
              </Pressable>
            </>
          ) : (
            <Pressable onPress={onLeave} style={styles.coralCta}>
              <Text style={styles.coralCtaText}>{en.bands.leaveBand}</Text>
            </Pressable>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: 48, gap: 16 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rolePill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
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
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  colorValueRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  colorDot: { width: 10, height: 10, borderRadius: 999 },
  magentaCta: {
    minHeight: 48,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  magentaCtaText: { color: primitives.white, fontSize: 15, fontWeight: '800' },
  dangerCard: {
    borderRadius: 20,
    borderWidth: 1.25,
    padding: 18,
    gap: 12,
  },
  outlineDangerBtn: {
    minHeight: 46,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coralCta: {
    backgroundColor: primitives.coral500,
    minHeight: 46,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coralCtaText: { color: primitives.white, fontSize: 15, fontWeight: '800' },
});
