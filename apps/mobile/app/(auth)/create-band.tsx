import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { createBandRpc } from '@/api/phase1';
import { createBandSchema } from '@/lib/validation';
import { queryKeys } from '@/lib/queryKeys';
import { useBandContext, useTheme } from '@/providers/AppProviders';
import { Button } from '@/components/Button';
import { BentoCard } from '@/components/BentoCard';
import { bandCalendarPalette, primitives, radii, spacing } from '@/theme/tokens';
import { en } from '@/i18n/en';

export default function CreateBandScreen() {
  const { colors } = useTheme();
  const { user, selectBand } = useBandContext();
  const queryClient = useQueryClient();
  const router = useRouter();

  const [name, setName] = useState('');
  const [colorHex, setColorHex] = useState<string>(bandCalendarPalette[0].hex);
  const [defaultRehearsalLocation, setDefaultRehearsalLocation] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleCreate = async () => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    const parsed = createBandSchema.safeParse({
      name,
      colorHex,
      defaultTimeZone: tz,
      defaultRehearsalLocation,
    });
    if (!parsed.success) {
      Alert.alert('Check band details', parsed.error.issues[0]?.message ?? 'Invalid input');
      return;
    }
    setSubmitting(true);
    try {
      const band = await createBandRpc(parsed.data);
      if (user) {
        await queryClient.invalidateQueries({ queryKey: queryKeys.bands(user.id) });
      }
      await selectBand(band.id);
      router.replace('/(tabs)');
    } catch (err) {
      Alert.alert('Could not create band', err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={[styles.h1, { color: colors.textPrimary }]}>
          {en.onboarding.createBandTitle}
        </Text>
        <Text style={{ color: colors.textMuted, fontSize: 13 }}>
          {en.brand.heroSubheadline} You become the band Owner and can invite members right away.
        </Text>

        <BentoCard>
          <Text style={[styles.label, { color: colors.textSecondary }]}>Band name*</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="e.g. The Velvet Groove"
            placeholderTextColor={colors.textMuted}
            style={[
              styles.input,
              { backgroundColor: colors.bgInteractive, borderColor: colors.borderDefault, color: colors.textPrimary },
            ]}
          />

          <Text style={[styles.label, { color: colors.textSecondary }]}>
            Default rehearsal location
          </Text>
          <TextInput
            value={defaultRehearsalLocation}
            onChangeText={setDefaultRehearsalLocation}
            placeholder="Studio name or address"
            placeholderTextColor={colors.textMuted}
            style={[
              styles.input,
              { backgroundColor: colors.bgInteractive, borderColor: colors.borderDefault, color: colors.textPrimary },
            ]}
          />

          <Text style={[styles.label, { color: colors.textSecondary }]}>Band calendar color*</Text>
          <View style={styles.paletteRow}>
            {bandCalendarPalette.map((item) => {
              const selected = item.hex === colorHex;
              return (
                <Pressable
                  key={item.hex}
                  onPress={() => setColorHex(item.hex)}
                  accessibilityRole="radio"
                  accessibilityLabel={item.name}
                  accessibilityState={{ checked: selected }}
                  style={[
                    styles.swatch,
                    {
                      backgroundColor: item.hex,
                      borderColor: selected ? primitives.white : 'transparent',
                      borderWidth: selected ? 2.5 : 0,
                    },
                  ]}
                />
              );
            })}
          </View>
        </BentoCard>

        <Button
          label={en.onboarding.createBandButton}
          variant="gradient"
          loading={submitting}
          onPress={handleCreate}
        />
        <Button label="Cancel" variant="ghost" onPress={() => router.back()} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.lg },
  h1: { fontSize: 22, fontWeight: '700' },
  label: { fontSize: 12, fontWeight: '600' },
  input: {
    minHeight: 46,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 14,
  },
  paletteRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  swatch: { width: 32, height: 32, borderRadius: 999 },
});
