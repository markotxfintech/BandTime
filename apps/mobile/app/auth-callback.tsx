import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/providers/AppProviders';

/**
 * Landing route for deep-link auth callbacks (exp://.../--/auth-callback and bandtime://auth-callback).
 * Token consumption and routing happen centrally in RootLayout so both cold-start and warm links work.
 */
export default function AuthCallbackScreen() {
  const { colors } = useTheme();
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.brandPrimary} />
        <Text style={[styles.text, { color: colors.textSecondary }]}>
          Verifying your account...
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  text: {
    fontSize: 15,
    fontWeight: '600',
  },
});
