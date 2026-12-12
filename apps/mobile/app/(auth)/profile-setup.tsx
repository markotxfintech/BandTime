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
import { supabase } from '@/lib/supabase';
import {
  normalizeInstrumentEntries,
  profileSchema,
  type InstrumentEntry,
} from '@/lib/validation';
import { useBandContext, useI18n, useTheme } from '@/providers/AppProviders';
import { StageAuraBackdrop } from '@/components/BrandLogo';
import { Button } from '@/components/Button';
import { BentoCard } from '@/components/BentoCard';
import { InstrumentPicker } from '@/components/InstrumentPicker';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { radii, spacing } from '@/theme/tokens';

export default function ProfileSetupScreen() {
  const { colors, mode } = useTheme();
  const { t, tr } = useI18n();
  const { user } = useBandContext();
  const router = useRouter();
  const lastNameRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const timeZoneRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [timeZone, setTimeZone] = useState(
    Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  );
  const [instrumentEntries, setInstrumentEntries] = useState<InstrumentEntry[]>([
    { selected: '' },
  ]);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    const instruments = normalizeInstrumentEntries(instrumentEntries);
    const parsed = profileSchema.safeParse({
      firstName,
      lastName,
      timeZone,
      instruments,
    });
    if (!parsed.success) {
      Alert.alert('Complete required fields', parsed.error.issues[0]?.message ?? 'Invalid input');
      return;
    }
    if (!user) {
      router.push('/(auth)/create-band');
      return;
    }

    setSaving(true);
    try {
      const { error: pErr } = await supabase
        .from('profiles')
        .update({
          first_name: parsed.data.firstName,
          last_name: parsed.data.lastName,
          instruments: parsed.data.instruments,
          profile_completed: true,
        })
        .eq('id', user.id);
      if (pErr) throw pErr;

      const { error: prefErr } = await supabase
        .from('user_preferences')
        .update({ time_zone: parsed.data.timeZone })
        .eq('user_id', user.id);
      if (prefErr) throw prefErr;

      router.push('/(auth)/create-band');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === 'object' && err !== null && 'message' in err
          ? String((err as { message: unknown }).message)
          : 'Unable to save profile';
      Alert.alert('Save failed', msg);
    } finally {
      setSaving(false);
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
              router.canGoBack() ? router.back() : router.replace('/(auth)/sign-in')
            }
            hitSlop={10}
            style={{ alignSelf: 'flex-start', paddingVertical: 4 }}
          >
            <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '700' }}>
              ← {tr('Back', 'Nazad')}
            </Text>
          </Pressable>

          <View style={styles.headerBlock}>
            <View style={[styles.stepPill, { backgroundColor: colors.brandSecondarySubtle }]}>
              <Text style={{ color: colors.brandSecondary, fontSize: 11, fontWeight: '700' }}>
                {tr('Musician profile', 'Profil muzičara')}
              </Text>
            </View>
            <Text style={[styles.h1, { color: colors.textPrimary }]}>
              {t.onboarding.profileTitle}
            </Text>
            <Text style={{ color: colors.textMuted, fontSize: 13, lineHeight: 18 }}>
              {t.onboarding.profileSubtitle}
            </Text>
          </View>

          <BentoCard>
            <View style={styles.row}>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>{tr('First name*', 'Ime*')}</Text>
                <TextInput
                  value={firstName}
                  onChangeText={setFirstName}
                  returnKeyType="next"
                  onSubmitEditing={() => lastNameRef.current?.focus()}
                  placeholder={tr('First', 'Ime')}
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
              </View>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>{tr('Last name*', 'Prezime*')}</Text>
                <TextInput
                  ref={lastNameRef}
                  value={lastName}
                  onChangeText={setLastName}
                  returnKeyType="next"
                  onSubmitEditing={() => timeZoneRef.current?.focus()}
                  placeholder={tr('Last', 'Prezime')}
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
              </View>
            </View>

            <View style={{ gap: 6 }}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>
                {tr('Time zone* (auto-detected)', 'Vremenska zona* (automatski)')}
              </Text>
              <TextInput
                ref={timeZoneRef}
                value={timeZone}
                onChangeText={setTimeZone}
                returnKeyType="done"
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.bgInteractive,
                    borderColor: colors.borderDefault,
                    color: colors.textPrimary,
                  },
                ]}
              />
            </View>

            <InstrumentPicker entries={instrumentEntries} onChange={setInstrumentEntries} />
          </BentoCard>

          <BentoCard>
            <Text style={[styles.h3, { color: colors.textPrimary }]}>{tr('Privacy defaults', 'Podrazumevana privatnost')}</Text>
            <Text style={{ color: colors.textMuted, fontSize: 12, lineHeight: 18 }}>
              {tr('Home address:', 'Kućna adresa:')} {t.privacy.homeAddressPrivate} • {tr('Phone & email:', 'Telefon i email:')}{' '}
              {t.privacy.bandAdminsOnly} • {tr('Cross-band conflict indicator: Off', 'Indikator konflikta: Isključeno')}
            </Text>
          </BentoCard>

          <Button
            label={t.onboarding.saveAndContinue}
            variant="gradient"
            loading={saving}
            onPress={handleSave}
          />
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
  h3: { fontSize: 15, fontWeight: '600' },
  row: { flexDirection: 'row', gap: spacing.md },
  label: { fontSize: 12, fontWeight: '600' },
  input: {
    minHeight: 46,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 14,
  },
});
