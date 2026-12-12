import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  LayoutAnimation,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  UIManager,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Eye, EyeOff } from 'lucide-react-native';
import { supabase } from '@/lib/supabase';
import { getAuthRedirectUrl } from '@/lib/authRedirect';
import { signInSchema } from '@/lib/validation';
import { useI18n, useTheme } from '@/providers/AppProviders';
import { BandTimeLogoFull, StageAuraBackdrop } from '@/components/BrandLogo';
import { Button } from '@/components/Button';
import { primitives, radii, spacing } from '@/theme/tokens';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export default function SignInScreen() {
  const { colors, mode } = useTheme();
  const { t, tr } = useI18n();
  const router = useRouter();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const passwordRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const [authMode, setAuthMode] = useState<'sign_in' | 'sign_up'>('sign_in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, () => {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      setKeyboardOpen(true);
      setTimeout(() => {
        scrollRef.current?.scrollTo({ y: 40, animated: true });
      }, 60);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      setKeyboardOpen(false);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const handleSubmit = async () => {
    const parsed = signInSchema.safeParse({ email, password });
    if (!parsed.success) {
      Alert.alert('Check your details', parsed.error.issues[0]?.message ?? 'Invalid input');
      return;
    }

    Keyboard.dismiss();
    setLoading(true);
    try {
      if (authMode === 'sign_in') {
        const { error } = await supabase.auth.signInWithPassword({
          email: parsed.data.email,
          password: parsed.data.password,
        });
        if (error) {
          Alert.alert('Sign in failed', error.message);
        } else {
          router.replace('/(tabs)');
        }
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: parsed.data.email,
          password: parsed.data.password,
          options: {
            emailRedirectTo: getAuthRedirectUrl(),
          },
        });
        if (error) {
          Alert.alert('Could not create account', error.message);
        } else if (!data.session) {
          // Email confirmation required: pause on Check Your Inbox until the user taps the link
          router.replace({
            pathname: '/(auth)/verify-email',
            params: { email: parsed.data.email },
          });
        } else {
          router.replace('/(auth)/profile-setup');
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes('@')) {
      Alert.alert('Enter your email', 'Type your email address above first to reset your password.');
      return;
    }
    const { error } = await supabase.auth.resetPasswordForEmail(trimmed, {
      redirectTo: getAuthRedirectUrl(),
    });
    if (error) {
      Alert.alert('Reset failed', error.message);
    } else {
      Alert.alert('Check your inbox', `We sent a password reset link to ${trimmed}.`);
    }
  };

  const handleOAuth = (provider: 'apple' | 'google') => {
    Alert.alert(
      provider === 'apple' ? t.auth.continueApple : t.auth.continueGoogle,
      'Social sign-in connects when OAuth provider keys are configured in Supabase Auth. Use email and password on local dev.'
    );
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      {mode === 'dark' ? <StageAuraBackdrop /> : null}

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[
            styles.scrollContent,
            keyboardOpen && styles.scrollContentCompact,
          ]}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.mainBlock}>
            {/* Brand Hero (matches Figma 15:121, compresses smoothly when keyboard opens) */}
            <View style={[styles.hero, keyboardOpen && styles.heroCompact]}>
              <BandTimeLogoFull scale={keyboardOpen ? 0.78 : 1} />
              {!keyboardOpen ? (
                <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                  {tr(
                    'Structured rehearsal voting and unified scheduling for every band you play in.',
                    'Organizovano glasanje za probe i objedinjen raspored za svaki bend u kome sviraš.'
                  )}
                </Text>
              ) : null}
            </View>

            {/* Form Fields */}
            <View style={styles.form}>
              <View style={styles.fieldGroup}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>{tr('Email address', 'Email adresa')}</Text>
                <TextInput
                  value={email}
                  onChangeText={setEmail}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  textContentType="emailAddress"
                  returnKeyType="next"
                  onSubmitEditing={() => passwordRef.current?.focus()}
                  placeholder={tr('Your email', 'Tvoj email')}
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

              <View style={styles.fieldGroup}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>{tr('Password', 'Lozinka')}</Text>
                <View
                  style={[
                    styles.passwordWrap,
                    {
                      backgroundColor: colors.bgInteractive,
                      borderColor: colors.borderDefault,
                    },
                  ]}
                >
                  <TextInput
                    ref={passwordRef}
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    textContentType={authMode === 'sign_in' ? 'password' : 'newPassword'}
                    returnKeyType="go"
                    onSubmitEditing={handleSubmit}
                    placeholder={tr('Your password', 'Tvoja lozinka')}
                    placeholderTextColor={colors.textMuted}
                    style={[styles.passwordInput, { color: colors.textPrimary }]}
                  />
                  <Pressable
                    onPress={() => setShowPassword((prev) => !prev)}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                    style={styles.eyeButton}
                  >
                    {showPassword ? (
                      <EyeOff size={20} color={colors.textMuted} />
                    ) : (
                      <Eye size={20} color={colors.textMuted} />
                    )}
                  </Pressable>
                </View>
              </View>

              {authMode === 'sign_in' ? (
                <Pressable onPress={handleForgotPassword} hitSlop={6} style={styles.forgotLink}>
                  <Text style={{ color: colors.brandSecondary, fontSize: 12, fontWeight: '500' }}>
                    {t.auth.forgotPassword}
                  </Text>
                </Pressable>
              ) : null}

              {/* Stage Neon Gradient Primary CTA with Magenta Glow */}
              <View style={styles.ctaGlow}>
                <Button
                  label={authMode === 'sign_in' ? t.auth.signInButton : t.auth.registerButton}
                  variant="gradient"
                  loading={loading}
                  onPress={handleSubmit}
                />
              </View>

              {/* Divider + Social Auth (kept compact or hidden while typing so Sign in stays clear) */}
              {!keyboardOpen ? (
                <>
                  <View style={styles.dividerRow}>
                    <View style={[styles.dividerLine, { backgroundColor: colors.borderSubtle }]} />
                    <Text style={{ color: colors.textMuted, fontSize: 12 }}>{tr('or continue with', 'ili nastavi putem')}</Text>
                    <View style={[styles.dividerLine, { backgroundColor: colors.borderSubtle }]} />
                  </View>

                  <View style={styles.ssoRow}>
                    <Pressable
                      onPress={() => handleOAuth('apple')}
                      style={({ pressed }) => [
                        styles.ssoBtn,
                        {
                          backgroundColor: colors.bgElevated,
                          borderColor: colors.borderDefault,
                          opacity: pressed ? 0.85 : 1,
                        },
                      ]}
                    >
                      <Text style={[styles.ssoLabel, { color: colors.textPrimary }]}>
                        {t.auth.continueApple}
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() => handleOAuth('google')}
                      style={({ pressed }) => [
                        styles.ssoBtn,
                        {
                          backgroundColor: colors.bgElevated,
                          borderColor: colors.borderDefault,
                          opacity: pressed ? 0.85 : 1,
                        },
                      ]}
                    >
                      <Text style={[styles.ssoLabel, { color: colors.textPrimary }]}>
                        {t.auth.continueGoogle}
                      </Text>
                    </Pressable>
                  </View>

                  <Pressable
                    onPress={() =>
                      setAuthMode((m) => (m === 'sign_in' ? 'sign_up' : 'sign_in'))
                    }
                    hitSlop={8}
                    style={styles.switchModeBtn}
                  >
                    <Text style={{ color: colors.brandSecondary, fontSize: 12, fontWeight: '500' }}>
                      {authMode === 'sign_in'
                        ? tr('New to BandTime? Create an account', 'Novi si u BandTime-u? Napravi nalog')
                        : tr('Already have an account? Sign in', 'Već imaš nalog? Prijavi se')}
                    </Text>
                  </Pressable>
                </>
              ) : null}
            </View>
          </View>

          {!keyboardOpen ? (
            <Text style={[styles.footerTagline, { color: colors.textPrimary }]}>
              {t.brand.heroSubheadline}
            </Text>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xl,
    justifyContent: 'space-between',
  },
  scrollContentCompact: {
    justifyContent: 'flex-start',
    paddingTop: spacing.sm,
    paddingBottom: spacing.lg,
  },
  mainBlock: {
    gap: 20,
  },
  hero: {
    alignItems: 'center',
    paddingTop: 24,
    paddingBottom: 6,
    gap: 22,
  },
  heroCompact: {
    paddingTop: 8,
    paddingBottom: 2,
    gap: 8,
  },
  subtitle: {
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
    maxWidth: 310,
  },
  form: {
    gap: 16,
  },
  fieldGroup: {
    gap: 6,
  },
  label: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  input: {
    height: 46,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 14,
  },
  passwordWrap: {
    height: 46,
    borderRadius: radii.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 14,
    paddingRight: 8,
  },
  passwordInput: {
    flex: 1,
    height: 44,
    fontSize: 14,
  },
  eyeButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  forgotLink: {
    alignSelf: 'flex-start',
    marginTop: -4,
  },
  ctaGlow: {
    marginTop: 2,
    shadowColor: primitives.magenta500,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.38,
    shadowRadius: 14,
    elevation: 6,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  ssoRow: {
    flexDirection: 'row',
    gap: 12,
  },
  ssoBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  ssoLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  switchModeBtn: {
    alignSelf: 'flex-start',
    marginTop: 2,
  },
  footerTagline: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.2,
    textAlign: 'center',
    marginTop: 28,
  },
});
