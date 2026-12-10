import React, { useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';

const ACTION_WIDTH = 92;

export interface SwipeActionConfig {
  label: string;
  backgroundColor: string;
  textColor: string;
  icon?: React.ReactNode;
  onPress: () => void;
}

interface SwipeActionCardProps {
  enabled?: boolean;
  leftAction?: SwipeActionConfig;
  rightAction?: SwipeActionConfig;
  children: React.ReactNode;
}

/**
 * Reusable native RNGH v3 swipe-action card for Messages:
 * - Swipe left -> right reveals `leftAction` (e.g. Edit or Unarchive)
 * - Swipe right -> left reveals `rightAction` (e.g. Delete or Archive)
 */
export function SwipeActionCard({
  enabled = true,
  leftAction,
  rightAction,
  children,
}: SwipeActionCardProps) {
  const translateX = useRef(new Animated.Value(0)).current;
  const openSideRef = useRef<'none' | 'left' | 'right'>('none');
  const baseXRef = useRef(0);
  const lastTxRef = useRef(0);
  const lastVxRef = useRef(0);

  const actionsRef = useRef({ leftAction, rightAction });
  actionsRef.current = { leftAction, rightAction };

  const hasLeft = Boolean(leftAction);
  const hasRight = Boolean(rightAction);
  const isEnabled = enabled && (hasLeft || hasRight);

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
    enabled: isEnabled,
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
      const minX = hasRight ? -(ACTION_WIDTH + 16) : 0;
      const maxX = hasLeft ? ACTION_WIDTH + 16 : 0;
      const clamped = Math.max(minX, Math.min(maxX, baseXRef.current + event.translationX));
      translateX.setValue(clamped);
    },
    onFinalize: () => {
      const finalPos = baseXRef.current + lastTxRef.current;
      if (hasLeft && (finalPos > ACTION_WIDTH * 0.45 || (lastVxRef.current > 450 && finalPos > 10))) {
        snapTo('left');
      } else if (
        hasRight &&
        (finalPos < -ACTION_WIDTH * 0.45 || (lastVxRef.current < -450 && finalPos < -10))
      ) {
        snapTo('right');
      } else {
        snapTo('none');
      }
    },
  });

  if (!isEnabled) {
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
      {leftAction ? (
        <Animated.View style={[styles.leftTray, { opacity: leftOpacity }]}>
          <Pressable
            onPress={() => {
              snapTo('none');
              actionsRef.current.leftAction?.onPress();
            }}
            accessibilityRole="button"
            accessibilityLabel={leftAction.label}
            style={({ pressed }) => [
              styles.actionBtn,
              { backgroundColor: leftAction.backgroundColor, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            {leftAction.icon}
            <Text style={[styles.actionLabel, { color: leftAction.textColor }]}>
              {leftAction.label}
            </Text>
          </Pressable>
        </Animated.View>
      ) : null}

      {rightAction ? (
        <Animated.View style={[styles.rightTray, { opacity: rightOpacity }]}>
          <Pressable
            onPress={() => {
              snapTo('none');
              actionsRef.current.rightAction?.onPress();
            }}
            accessibilityRole="button"
            accessibilityLabel={rightAction.label}
            style={({ pressed }) => [
              styles.actionBtn,
              { backgroundColor: rightAction.backgroundColor, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            {rightAction.icon}
            <Text style={[styles.actionLabel, { color: rightAction.textColor }]}>
              {rightAction.label}
            </Text>
          </Pressable>
        </Animated.View>
      ) : null}

      <GestureDetector gesture={panGesture}>
        <Animated.View style={{ transform: [{ translateX }] }}>{children}</Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    overflow: 'hidden',
    borderRadius: 16,
  },
  leftTray: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: ACTION_WIDTH,
    justifyContent: 'center',
    alignItems: 'stretch',
    paddingRight: 6,
  },
  rightTray: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: ACTION_WIDTH,
    justifyContent: 'center',
    alignItems: 'stretch',
    paddingLeft: 6,
  },
  actionBtn: {
    flex: 1,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
  },
  actionLabel: {
    fontSize: 11,
    fontWeight: '800',
    textAlign: 'center',
  },
});
