import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { radii, spacing } from '@/theme/tokens';
import { useTheme } from '@/providers/AppProviders';

interface BentoCardProps {
  children: React.ReactNode;
  borderColor?: string;
  backgroundColor?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * BandTime 24px squircle bento card built on dark violet-gray elevated surfaces.
 */
export function BentoCard({
  children,
  borderColor,
  backgroundColor,
  style,
}: BentoCardProps) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: backgroundColor ?? colors.bgElevated,
          borderColor: borderColor ?? colors.borderSubtle,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radii.xl, // 24px squircle
    borderWidth: 1,
    padding: spacing.lg,
    gap: spacing.md,
  },
});
