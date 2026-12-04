import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { signInSchema } from '@/lib/validation';
import { useTheme } from '@/providers/AppProviders';
import { Button } from '@/components/Button';
import { BentoCard } from '@/components/BentoCard';
import { en } from '@/i18n/en';
import { radii, spacing } from '@/theme/tokens';

export default function SignInScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSignIn = async () => {
    const parsed = signInSchema.safeParse({ email, password });
    if (!parsed.success) {
      Alert.alert('Check your details', parsed.error.issues[0]?.message ?? 'Invalid input');
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: parsed.data.email,
        password: parsed.data.password,
      });
      if (error) {
        Alert.alert('Sign in failed', error.message);
      } else {
        router.replace('/(tabs)');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.hero}>
          <Text style={[styles.logoText, { color: colors.brandSecondary }]}>bandtime</Text>
          <Text style={[styles.slogan, { color: colors.brandAccent }]}>{en.brand.slogan}</Text>
          <Text style={[styles.sub, { color: colors.textPrimary }]}>
            {en.brand.heroSubheadline}
          </Text>
        </View>

        <BentoCard>
          <Text style={[styles.label, { color: colors.textSecondary }]}>Email address</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            placeholder="you@bandtime.app"
            placeholderTextColor={colors.textMuted}
            style={[
              styles.input,
              { backgroundColor: colors.bgInteractive, borderColor: colors.borderDefault, color: colors.textPrimary },
            ]}
          />

          <Text style={[styles.label, { color: colors.textSecondary }]}>Password</Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholder="Enter password"
            placeholderTextColor={colors.textMuted}
            style={[
              styles.input,
              { backgroundColor: colors.bgInteractive, borderColor: colors.borderDefault, color: colors.textPrimary },
            ]}
          />

          <Button
            label={en.auth.signInButton}
            variant="gradient"
            loading={loading}
            onPress={handleSignIn}
          />
          <Button
            label={en.auth.registerButton}
            variant="ghost"
            onPress={() => router.push('/(auth)/profile-setup')}
          />
        </BentoCard>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.xl, gap: spacing.xl, flexGrow: 1, justifyContent: 'center' },
  hero: { alignItems: 'center', gap: 6 },
  logoText: { fontSize: 36, fontWeight: '800', letterSpacing: -1 },
  slogan: { fontSize: 13, fontWeight: '700' },
  sub: { fontSize: 18, fontWeight: '700', marginTop: 4 },
  label: { fontSize: 12, fontWeight: '600' },
  input: {
    minHeight: 46,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 14,
  },
});
