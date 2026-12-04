import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { gradients, primitives, radii } from '@/theme/tokens';
import { useTheme } from '@/providers/AppProviders';

export type ButtonVariant =
  | 'primary'
  | 'gradient'
  | 'secondary'
  | 'accent'
  | 'ghost'
  | 'success'
  | 'danger';

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

/**
 * BandTime Button — 12px logo-aligned radius, >= 46px height, 7 vivid Figma variants.
 * Green (success) = Confirm/Approve/Save; Red (danger) = Cancel/Reject/Revoke/Delete.
 */
export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
  style,
  accessibilityLabel,
}: ButtonProps) {
  const { colors } = useTheme();
  const isDisabled = disabled || loading;

  const getTextColor = () => {
    if (isDisabled) return colors.textMuted;
    switch (variant) {
      case 'secondary':
      case 'accent':
      case 'success':
        return primitives.neutral950;
      case 'ghost':
        return colors.textPrimary;
      default:
        return primitives.white;
    }
  };

  const getBgStyle = (pressed: boolean): ViewStyle => {
    if (isDisabled) {
      return {
        backgroundColor: colors.bgInteractive,
        borderColor: colors.borderSubtle,
        borderWidth: 1,
      };
    }
    switch (variant) {
      case 'primary':
        return { backgroundColor: pressed ? primitives.magenta600 : colors.brandPrimary };
      case 'secondary':
        return { backgroundColor: pressed ? primitives.cyan600 : colors.brandSecondary };
      case 'accent':
        return { backgroundColor: pressed ? primitives.yellow600 : colors.brandAccent };
      case 'success':
        return { backgroundColor: pressed ? primitives.emerald700 : colors.statusSuccess };
      case 'danger':
        return { backgroundColor: pressed ? primitives.coral700 : colors.statusDanger };
      case 'ghost':
        return {
          backgroundColor: pressed ? colors.bgInteractive : 'transparent',
          borderColor: pressed ? colors.brandSecondary : colors.borderStrong,
          borderWidth: 1.5,
        };
      case 'gradient':
        return { opacity: pressed ? 0.86 : 1 };
    }
  };

  const textColor = getTextColor();

  if (variant === 'gradient' && !isDisabled) {
    return (
      <Pressable
        onPress={onPress}
        disabled={isDisabled}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ disabled: isDisabled, busy: loading }}
        style={({ pressed }) => [styles.base, { opacity: pressed ? 0.86 : 1 }, style]}
      >
        <LinearGradient
          colors={[...gradients.stageNeon]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.gradientFill}
        >
          {loading ? (
            <ActivityIndicator color={textColor} />
          ) : (
            <Text style={[styles.label, { color: textColor }]}>{label}</Text>
          )}
        </LinearGradient>
      </Pressable>
    );
  }

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={({ pressed }) => [styles.base, styles.solidPad, getBgStyle(pressed), style]}
    >
      {loading ? (
        <ActivityIndicator color={textColor} />
      ) : (
        <Text style={[styles.label, { color: textColor }]}>{label}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 46,
    borderRadius: radii.md, // 12px logo-aligned radius
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  solidPad: {
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  gradientFill: {
    width: '100%',
    minHeight: 46,
    paddingHorizontal: 20,
    paddingVertical: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  label: {
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 18,
  },
});
