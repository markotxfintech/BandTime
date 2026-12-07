import React, { useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { Pencil, Trash2 } from 'lucide-react-native';
import { primitives } from '@/theme/tokens';

const ACTION_WIDTH = 90;

interface SwipeSongCardProps {
  enabled?: boolean;
  onEdit: () => void;
  onDelete: () => void;
  children: React.ReactNode;
}

/**
 * Song Library bidirectional swipe card (BandTime unified swipe standard):
 * - Swipe left -> right: reveals Cyan Edit button on the LEFT side.
 * - Swipe right -> left: reveals Coral Red Delete button on the RIGHT side.
 */
export function SwipeSongCard({
  enabled = true,
  onEdit,
  onDelete,
  children,
}: SwipeSongCardProps) {
  const translateX = useRef(new Animated.Value(0)).current;
  const openSideRef = useRef<'none' | 'left' | 'right'>('none');
  const baseXRef = useRef(0);
  const lastTxRef = useRef(0);
  const lastVxRef = useRef(0);

  const callbacksRef = useRef({ onEdit, onDelete });
  callbacksRef.current = { onEdit, onDelete };

  const snapTo = (side: 'none' | 'left' | 'right') => {
    openSideRef.current = side;
    const target = side === 'left' ? ACTION_WIDTH : side === 'right' ? -ACTION_WIDTH : 0;
    Animated.spring(translateX, {
      toValue: target,
      useNativeDriver: true,
      bounciness: 4,
      speed: 20,
    }).start();
  };

  const panGesture = usePanGesture({
    enabled,
    disableReanimated: true,
    runOnJS: true,
    activeOffsetX: [-12, 12],
    failOffsetY: [-14, 14],
    onActivate: () => {
      baseXRef.current =
        openSideRef.current === 'left'
          ? ACTION_WIDTH
          : openSideRef.current === 'right'
          ? -ACTION_WIDTH
          : 0;
      lastTxRef.current = 0;
      lastVxRef.current = 0;
    },
    onUpdate: (event) => {
      lastTxRef.current = event.translationX;
      lastVxRef.current = event.velocityX;
      const clamped = Math.max(
        -(ACTION_WIDTH + 18),
        Math.min(ACTION_WIDTH + 18, baseXRef.current + event.translationX)
      );
      translateX.setValue(clamped);
    },
    onFinalize: () => {
      const finalPos = baseXRef.current + lastTxRef.current;
      if (finalPos > ACTION_WIDTH * 0.45 || (lastVxRef.current > 450 && finalPos > 10)) {
        snapTo('left');
      } else if (finalPos < -ACTION_WIDTH * 0.45 || (lastVxRef.current < -450 && finalPos < -10)) {
        snapTo('right');
      } else {
        snapTo('none');
      }
    },
  });

  if (!enabled) {
    return <View>{children}</View>;
  }

  const leftOpacity = translateX.interpolate({
    inputRange: [0, 12, ACTION_WIDTH],
    outputRange: [0, 1, 1],
    extrapolate: 'clamp',
  });

  const rightOpacity = translateX.interpolate({
    inputRange: [-ACTION_WIDTH, -12, 0],
    outputRange: [1, 1, 0],
    extrapolate: 'clamp',
  });

  return (
    <View style={styles.container}>
      {/* LEFT tray — revealed on swipe left-to-right (Edit) */}
      <Animated.View style={[styles.leftTray, { opacity: leftOpacity }]}>
        <Pressable
          onPress={() => {
            snapTo('none');
            callbacksRef.current.onEdit();
          }}
          accessibilityRole="button"
          accessibilityLabel="Edit item"
          style={({ pressed }) => [styles.editBtn, { opacity: pressed ? 0.85 : 1 }]}
        >
          <Pencil size={19} color={primitives.neutral950} />
          <Text style={styles.editLabel}>Edit</Text>
        </Pressable>
      </Animated.View>

      {/* RIGHT tray — revealed on swipe right-to-left (Delete) */}
      <Animated.View style={[styles.rightTray, { opacity: rightOpacity }]}>
        <Pressable
          onPress={() => {
            snapTo('none');
            callbacksRef.current.onDelete();
          }}
          accessibilityRole="button"
          accessibilityLabel="Delete item"
          style={({ pressed }) => [styles.deleteBtn, { opacity: pressed ? 0.85 : 1 }]}
        >
          <Trash2 size={19} color={primitives.white} />
          <Text style={styles.deleteLabel}>Delete</Text>
        </Pressable>
      </Animated.View>

      {/* Foreground swipeable card */}
      <GestureDetector gesture={panGesture}>
        <Animated.View style={{ transform: [{ translateX }] }}>{children}</Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    justifyContent: 'center',
  },
  leftTray: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: ACTION_WIDTH - 6,
    justifyContent: 'center',
  },
  rightTray: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: ACTION_WIDTH - 6,
    justifyContent: 'center',
  },
  editBtn: {
    flex: 1,
    backgroundColor: primitives.cyan400,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  editLabel: {
    color: primitives.neutral950,
    fontSize: 11,
    fontWeight: '800',
  },
  deleteBtn: {
    flex: 1,
    backgroundColor: primitives.coral500,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  deleteLabel: {
    color: primitives.white,
    fontSize: 11,
    fontWeight: '800',
  },
});
