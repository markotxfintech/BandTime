import React, { useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { CheckCircle2, XCircle } from 'lucide-react-native';
import { primitives } from '@/theme/tokens';

const ACTION_WIDTH = 96;

interface SwipeCalendarEventCardProps {
  enabled?: boolean;
  onGoing: () => void;
  onNotComing: () => void;
  children: React.ReactNode;
}

/**
 * Calendar Event bidirectional swipe wrapper (native RNGH v3):
 * - Swipe right -> left: reveals Coral Red "Not coming" action on the RIGHT to quickly resolve overlaps.
 * - Swipe left -> right: reveals Emerald Green "Going" action on the LEFT.
 */
export function SwipeCalendarEventCard({
  enabled = true,
  onGoing,
  onNotComing,
  children,
}: SwipeCalendarEventCardProps) {
  const translateX = useRef(new Animated.Value(0)).current;
  const openSideRef = useRef<'none' | 'left' | 'right'>('none');
  const baseXRef = useRef(0);
  const lastTxRef = useRef(0);
  const lastVxRef = useRef(0);

  const callbacksRef = useRef({ onGoing, onNotComing });
  callbacksRef.current = { onGoing, onNotComing };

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
      {/* LEFT tray — Going (Emerald Green), hidden when card is closed */}
      <Animated.View style={[styles.leftTray, { opacity: leftOpacity }]}>
        <Pressable
          onPress={() => {
            snapTo('none');
            callbacksRef.current.onGoing();
          }}
          accessibilityRole="button"
          accessibilityLabel="Mark going"
          style={({ pressed }) => [styles.goingBtn, { opacity: pressed ? 0.85 : 1 }]}
        >
          <CheckCircle2 size={20} color={primitives.neutral950} />
          <Text style={styles.goingLabel}>Going</Text>
        </Pressable>
      </Animated.View>

      {/* RIGHT tray — Not coming (Coral Red), hidden when card is closed */}
      <Animated.View style={[styles.rightTray, { opacity: rightOpacity }]}>
        <Pressable
          onPress={() => {
            snapTo('none');
            callbacksRef.current.onNotComing();
          }}
          accessibilityRole="button"
          accessibilityLabel="Mark not coming"
          style={({ pressed }) => [styles.notComingBtn, { opacity: pressed ? 0.85 : 1 }]}
        >
          <XCircle size={20} color={primitives.white} />
          <Text style={styles.notComingLabel}>Not coming</Text>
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
  goingBtn: {
    flex: 1,
    backgroundColor: primitives.emerald500,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  goingLabel: {
    color: primitives.neutral950,
    fontSize: 11,
    fontWeight: '800',
  },
  notComingBtn: {
    flex: 1,
    backgroundColor: primitives.coral500,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  notComingLabel: {
    color: primitives.white,
    fontSize: 11,
    fontWeight: '800',
  },
});
