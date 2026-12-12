import React, { useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { createBandRpc, fetchMyActiveBands } from '@/api/phase1';
import { createBandSchema } from '@/lib/validation';
import { queryKeys } from '@/lib/queryKeys';
import { useBandContext, useI18n, useTheme } from '@/providers/AppProviders';
import { StageAuraBackdrop } from '@/components/BrandLogo';
import { Button } from '@/components/Button';
import { BentoCard } from '@/components/BentoCard';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { bandCalendarPalette, primitives, radii, spacing } from '@/theme/tokens';

export default function CreateBandScreen() {
  const { colors, mode } = useTheme();
  const { t, tr } = useI18n();
  const { user, bands, selectBand } = useBandContext();
  const queryClient = useQueryClient();
  const router = useRouter();
  const locationRef = useRef<React.ComponentRef<typeof TextInput>>(null);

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
    if (!user) {
      Alert.alert(
        'Sign in required',
        'Your email may still need confirmation. Please sign in after confirming your email (or temporarily disable Confirm email in Supabase Auth settings for testing).',
        [{ text: 'Go to Sign In', onPress: () => router.replace('/(auth)/sign-in') }]
      );
      return;
    }
    setSubmitting(true);
    try {
      const band = await createBandRpc(parsed.data);
      const refreshedBands = await queryClient.fetchQuery({
        queryKey: queryKeys.bands(user.id),
        queryFn: () => fetchMyActiveBands(user.id),
        staleTime: 0,
      });
      if (!refreshedBands.some((b) => b.band_id === band.id)) {
        Alert.alert(
          'Band created, but not visible',
          `Band "${band.name}" was created (id: ${band.id}), but fetchMyActiveBands returned ${refreshedBands.length} bands. Please screenshot this message.`
        );
        return;
      }
      await selectBand(band.id);
      router.replace('/(tabs)');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === 'object' && err !== null && 'message' in err
          ? String((err as { message: unknown }).message)
          : 'Unknown error';
      Alert.alert('Could not create band', msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      {mode === 'dark' ? <StageAuraBackdrop /> : null}
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <KeyboardAwareScrollView contentContainerStyle={styles.content}>
          <Pressable
            onPress={() =>
              router.canGoBack() ? router.back() : router.replace('/(tabs)')
            }
            hitSlop={10}
            style={{ alignSelf: 'flex-start', paddingVertical: 4 }}
          >
            <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '700' }}>
              ← {tr('Back', 'Nazad')}
            </Text>
          </Pressable>

          <View style={styles.headerBlock}>
            <View style={[styles.stepPill, { backgroundColor: colors.brandPrimarySubtle }]}>
              <Text style={{ color: colors.brandPrimary, fontSize: 11, fontWeight: '700' }}>
                {tr('Optional • Band workspace', 'Opciono • Radni prostor benda')}
              </Text>
            </View>
            <Text style={[styles.h1, { color: colors.textPrimary }]}>
              {t.onboarding.createBandTitle}
            </Text>
            <Text style={{ color: colors.textMuted, fontSize: 13, lineHeight: 18 }}>
              {tr(
                'Creating a band is optional. If you’re joining an existing band as a member, skip this step and open your invite link when it arrives.',
                'Kreiranje benda je opciono. Ako se pridružuješ postojećem bendu kao član, preskoči ovaj korak i otvori link pozivnice kada stigne.'
              )}
            </Text>
          </View>

          <BentoCard borderColor={colorHex}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>{tr('Band name*', 'Naziv benda*')}</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              returnKeyType="next"
              onSubmitEditing={() => locationRef.current?.focus()}
              placeholder={tr('Add band name', 'Unesi naziv benda')}
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: colors.bgInteractive,
                  borderColor: colors.borderDefault,
                  color: colors.textPrimary,
                },
              ]}
            />

            <Text style={[styles.label, { color: colors.textSecondary }]}>
              {tr('Default rehearsal location', 'Podrazumevana lokacija za probe')}
            </Text>
            <TextInput
              ref={locationRef}
              value={defaultRehearsalLocation}
              onChangeText={setDefaultRehearsalLocation}
              returnKeyType="done"
              onSubmitEditing={handleCreate}
              placeholder={tr('Studio name or address', 'Naziv studija ili adresa')}
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: colors.bgInteractive,
                  borderColor: colors.borderDefault,
                  color: colors.textPrimary,
                },
              ]}
            />

            <Text style={[styles.label, { color: colors.textSecondary }]}>
              {tr('Band calendar color*', 'Boja benda u kalendaru*')}
            </Text>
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
            label={t.onboarding.createBandButton}
            variant="gradient"
            loading={submitting}
            onPress={handleCreate}
          />
          {bands.length === 0 ? (
            <Button
              label={tr('Skip for now — enter app', 'Preskoči za sada — uđi u aplikaciju')}
              variant="secondary"
              onPress={() => router.replace('/(tabs)')}
            />
          ) : (
            <Button label={tr('Cancel', 'Otkaži')} variant="ghost" onPress={() => router.back()} />
          )}
        </KeyboardAwareScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: 40, gap: spacing.lg },
  headerBlock: { gap: 8, paddingTop: 6 },
  stepPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.full,
  },
  h1: { fontSize: 24, fontWeight: '700' },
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
