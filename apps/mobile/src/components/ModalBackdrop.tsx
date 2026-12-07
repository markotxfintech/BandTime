import React from 'react';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { primitives } from '@/theme/tokens';

/**
 * Bright, high-contrast elevated surface style for all BandTime popup dialogs & bottom sheets.
 * Clearly separates from the dimmed + blurred #161421 canvas behind it.
 */
export const modalSurfaceColors = {
  background: '#2E2945', // Bright elevated BandTime violet-slate (clear contrast vs #161421 canvas)
  inputBg: primitives.neutral900,
  border: 'rgba(132, 220, 230, 0.65)', // Crisp Cyan highlight border
  subtleBorder: primitives.neutral600,
};

interface ModalBackdropProps {
  onPress?: () => void;
  align?: 'center' | 'bottom';
  children: React.ReactNode;
  style?: ViewStyle;
}

/**
 * Shared dimmed + blurred backdrop for all popup modals and sheets.
 */
export function ModalBackdrop({
  onPress,
  align = 'center',
  children,
  style,
}: ModalBackdropProps) {
  return (
    <View
      style={[
        styles.root,
        align === 'bottom' ? styles.alignBottom : styles.alignCenter,
        style,
      ]}
    >
      <BlurView intensity={55} tint="dark" style={StyleSheet.absoluteFill} />
      <Pressable
        style={styles.dimScrim}
        onPress={onPress}
        accessibilityLabel="Dismiss modal"
      />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  alignCenter: {
    justifyContent: 'center',
    padding: 20,
  },
  alignBottom: {
    justifyContent: 'flex-end',
  },
  dimScrim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(8, 6, 18, 0.78)',
  },
});
