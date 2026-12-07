import React, { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { MailCheck } from 'lucide-react-native';
import { supabase } from '@/lib/supabase';
import { getAuthRedirectUrl } from '@/lib/authRedirect';
import { useTheme } from '@/providers/AppProviders';
import { BandTimeLogoFull, StageAuraBackdrop } from '@/components/BrandLogo';
import { Button } from '@/components/Button';
import { radii, spacing } from '@/theme/tokens';

const RESEND_COOLDOWN_SECONDS = 60;

export default function VerifyEmailScreen() {
  const { colors, mode } = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();
  const email = typeof params.email === 'string' ? params.email : '';

  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const handleResend = async () => {
    if (!email) {
      Alert.alert('Missing email', 'Go back and enter your email address again.');
      return;
    }
    setResending(true);
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email,
        options: {
          emailRedirectTo: getAuthRedirectUrl(),
        },
      });
      if (error) {
        Alert.alert('Could not resend email', error.message);
      } else {
        setCooldown(RESEND_COOLDOWN_SECONDS);
        Alert.alert('Verification email sent', `We sent a fresh confirmation link to ${email}.`);
      }
    } finally {
      setResending(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      {mode === 'dark' ? <StageAuraBackdrop /> : null}

      <View style={styles.container}>
        <Pressable
          onPress={() => router.replace('/(auth)/sign-in')}
          hitSlop={8}
          style={styles.backBtn}
        >
          <Text style={[styles.backText, { color: colors.textSecondary }]}>← Back</Text>
        </Pressable>

        <View style={styles.centerBlock}>
          <BandTimeLogoFull scale={0.82} />

          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.bgSurface,
                borderColor: colors.borderDefault,
              },
            ]}
          >
            <View
              style={[
                styles.iconCircle,
                {
                  backgroundColor: colors.brandPrimarySubtle,
                  borderColor: colors.brandPrimary,
                },
              ]}
            >
              <MailCheck size={28} color={colors.brandPrimary} />
            </View>

            <Text style={[styles.title, { color: colors.textPrimary }]}>Check your inbox</Text>

            <Text style={[styles.body, { color: colors.textSecondary }]}>
              We sent a verification link to{' '}
              <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>
                {email || 'your email'}
              </Text>
              . Tap the link in that email to open BandTime and finish setting up your profile and
              first band.
            </Text>

            <View
              style={[
                styles.stepsBox,
                {
                  backgroundColor: colors.bgElevated,
                  borderColor: colors.borderSubtle,
                },
              ]}
            >
              <Text style={[styles.stepText, { color: colors.textSecondary }]}>
                1. Open the email from BandTime
              </Text>
              <Text style={[styles.stepText, { color: colors.textSecondary }]}>
                2. Tap "Confirm your mail"
              </Text>
              <Text style={[styles.stepText, { color: colors.textSecondary }]}>
                3. BandTime opens automatically for Name & Band setup
              </Text>
            </View>

            <View style={styles.actions}>
              <Button
                label={
                  cooldown > 0
                    ? `Resend email in ${cooldown}s`
                    : 'Resend verification email'
                }
                variant="secondary"
                loading={resending}
                disabled={cooldown > 0}
                onPress={handleResend}
              />

              <Pressable
                onPress={() => router.replace('/(auth)/sign-in')}
                hitSlop={8}
                style={styles.signInLink}
              >
                <Text style={{ color: colors.brandSecondary, fontSize: 13, fontWeight: '600' }}>
                  Already confirmed? Sign in
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: {
    flex: 1,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: spacing.xl,
  },
  backBtn: {
    alignSelf: 'flex-start',
    paddingVertical: 6,
  },
  backText: {
    fontSize: 15,
    fontWeight: '600',
  },
  centerBlock: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 24,
  },
  card: {
    width: '100%',
    borderRadius: radii.xl,
    borderWidth: 1,
    padding: spacing.xl,
    alignItems: 'center',
    gap: 16,
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
    textAlign: 'center',
  },
  body: {
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
  },
  stepsBox: {
    width: '100%',
    borderRadius: radii.md,
    borderWidth: 1,
    padding: 14,
    gap: 6,
  },
  stepText: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '500',
  },
  actions: {
    width: '100%',
    gap: 12,
    marginTop: 4,
  },
  signInLink: {
    alignSelf: 'center',
    paddingVertical: 6,
  },
});
