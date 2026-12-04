import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase';
import {
  normalizeInstrumentEntries,
  profileSchema,
  type InstrumentEntry,
} from '@/lib/validation';
import { useBandContext, useTheme } from '@/providers/AppProviders';
import { Button } from '@/components/Button';
import { BentoCard } from '@/components/BentoCard';
import { InstrumentPicker } from '@/components/InstrumentPicker';
import { en } from '@/i18n/en';
import { radii, spacing } from '@/theme/tokens';

export default function ProfileSetupScreen() {
  const { colors } = useTheme();
  const { user } = useBandContext();
  const router = useRouter();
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
      Alert.alert('Save failed', err instanceof Error ? err.message : 'Unable to save profile');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={[styles.h1, { color: colors.textPrimary }]}>
          {en.onboarding.profileTitle}
        </Text>
        <Text style={{ color: colors.textMuted, fontSize: 13 }}>
          {en.onboarding.profileSubtitle}
        </Text>

        <BentoCard>
          <View style={styles.row}>
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>First name*</Text>
              <TextInput
                value={firstName}
                onChangeText={setFirstName}
                placeholder="First"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  { backgroundColor: colors.bgInteractive, borderColor: colors.borderDefault, color: colors.textPrimary },
                ]}
              />
            </View>
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Last name*</Text>
              <TextInput
                value={lastName}
                onChangeText={setLastName}
                placeholder="Last"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  { backgroundColor: colors.bgInteractive, borderColor: colors.borderDefault, color: colors.textPrimary },
                ]}
              />
            </View>
          </View>

          <View style={{ gap: 6 }}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>
              Time zone* (auto-detected)
            </Text>
            <TextInput
              value={timeZone}
              onChangeText={setTimeZone}
              style={[
                styles.input,
                { backgroundColor: colors.bgInteractive, borderColor: colors.borderDefault, color: colors.textPrimary },
              ]}
            />
          </View>

          <InstrumentPicker entries={instrumentEntries} onChange={setInstrumentEntries} />
        </BentoCard>

        <BentoCard>
          <Text style={[styles.h3, { color: colors.textPrimary }]}>Privacy defaults</Text>
          <Text style={{ color: colors.textMuted, fontSize: 12 }}>
            Home address: {en.privacy.homeAddressPrivate} • Phone & email: {en.privacy.bandAdminsOnly} • Cross-band conflict indicator: Off
          </Text>
        </BentoCard>

        <Button
          label={en.onboarding.saveAndContinue}
          variant="primary"
          loading={saving}
          onPress={handleSave}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.lg },
  h1: { fontSize: 22, fontWeight: '700' },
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
