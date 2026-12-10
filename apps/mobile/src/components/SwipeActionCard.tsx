import React, { useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';

const SINGLE_ACTION_WIDTH = 86;
const MULTI_ACTION_UNIT_WIDTH = 72;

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
  leftActions?: SwipeActionConfig[];
  rightActions?: SwipeActionConfig[];
  containerStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

/**
 * Reusable native RNGH v3 swipe-action card for Messages:
 * - Swipe left -> right reveals `leftActions` (e.g. Reply + Pin, or Edit / Unarchive)
 * - Swipe right -> left reveals `rightActions` (e.g. Edit + Delete, or Archive)
 */
export function SwipeActionCard({
  enabled = true,
  leftAction,
  rightAction,
  leftActions,
  rightActions,
  containerStyle,
  children,
}: SwipeActionCardProps) {
  const resolvedLeft = leftActions ?? (leftAction ? [leftAction] : []);
  const resolvedRight = rightActions ?? (rightAction ? [rightAction] : []);

  const leftWidth =
    resolvedLeft.length === 0
      ? 0
      : resolvedLeft.length === 1
      ? SINGLE_ACTION_WIDTH
      : resolvedLeft.length * MULTI_ACTION_UNIT_WIDTH;
  const rightWidth =
    resolvedRight.length === 0
      ? 0
      : resolvedRight.length === 1
      ? SINGLE_ACTION_WIDTH
      : resolvedRight.length * MULTI_ACTION_UNIT_WIDTH;

  const translateX = useRef(new Animated.Value(0)).current;
  const openSideRef = useRef<'none' | 'left' | 'right'>('none');
  const baseXRef = useRef(0);
  const lastTxRef = useRef(0);
  const lastVxRef = useRef(0);

  const actionsRef = useRef({ resolvedLeft, resolvedRight });
  actionsRef.current = { resolvedLeft, resolvedRight };

  const hasLeft = resolvedLeft.length > 0;
  const hasRight = resolvedRight.length > 0;
  const isEnabled = enabled && (hasLeft || hasRight);

  const snapTo = (side: 'none' | 'left' | 'right') => {
    openSideRef.current = side;
    const target = side === 'left' ? leftWidth : side === 'right' ? -rightWidth : 0;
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
    hitSlop: { left: -28 },
    activeOffsetX: [-14, 14],
    failOffsetY: [-14, 14],
    onActivate: () => {
      baseXRef.current =
        openSideRef.current === 'left'
          ? leftWidth
          : openSideRef.current === 'right'
          ? -rightWidth
          : 0;
      lastTxRef.current = 0;
      lastVxRef.current = 0;
    },
    onUpdate: (event) => {
      lastTxRef.current = event.translationX;
      lastVxRef.current = event.velocityX;
      const minX = hasRight ? -(rightWidth + 16) : 0;
      const maxX = hasLeft ? leftWidth + 16 : 0;
      const clamped = Math.max(minX, Math.min(maxX, baseXRef.current + event.translationX));
      translateX.setValue(clamped);
    },
    onFinalize: () => {
      const finalPos = baseXRef.current + lastTxRef.current;
      if (hasLeft && (finalPos > leftWidth * 0.4 || (lastVxRef.current > 450 && finalPos > 10))) {
        snapTo('left');
      } else if (
        hasRight &&
        (finalPos < -rightWidth * 0.4 || (lastVxRef.current < -450 && finalPos < -10))
      ) {
        snapTo('right');
      } else {
        snapTo('none');
      }
    },
  });

  if (!isEnabled) {
    return <View style={containerStyle}>{children}</View>;
  }

  const leftOpacity = hasLeft
    ? translateX.interpolate({
        inputRange: [0, 12, Math.max(24, leftWidth)],
        outputRange: [0, 1, 1],
        extrapolate: 'clamp',
      })
    : 0;

  const rightOpacity = hasRight
    ? translateX.interpolate({
        inputRange: [-Math.max(24, rightWidth), -12, 0],
        outputRange: [1, 1, 0],
        extrapolate: 'clamp',
      })
    : 0;

  return (
    <View style={[styles.container, containerStyle]}>
      {hasLeft ? (
        <Animated.View style={[styles.leftTray, { width: leftWidth, opacity: leftOpacity }]}>
          {resolvedLeft.map((action, idx) => (
            <Pressable
              key={`${action.label}-${idx}`}
              onPress={() => {
                snapTo('none');
                actionsRef.current.resolvedLeft[idx]?.onPress();
              }}
              accessibilityRole="button"
              accessibilityLabel={action.label}
              style={({ pressed }) => [
                styles.actionBtn,
                { backgroundColor: action.backgroundColor, opacity: pressed ? 0.85 : 1 },
              ]}
            >
              {action.icon}
              <Text style={[styles.actionLabel, { color: action.textColor }]}>{action.label}</Text>
            </Pressable>
          ))}
        </Animated.View>
      ) : null}

      {hasRight ? (
        <Animated.View style={[styles.rightTray, { width: rightWidth, opacity: rightOpacity }]}>
          {resolvedRight.map((action, idx) => (
            <Pressable
              key={`${action.label}-${idx}`}
              onPress={() => {
                snapTo('none');
                actionsRef.current.resolvedRight[idx]?.onPress();
              }}
              accessibilityRole="button"
              accessibilityLabel={action.label}
              style={({ pressed }) => [
                styles.actionBtn,
                { backgroundColor: action.backgroundColor, opacity: pressed ? 0.85 : 1 },
              ]}
            >
              {action.icon}
              <Text style={[styles.actionLabel, { color: action.textColor }]}>{action.label}</Text>
            </Pressable>
          ))}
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
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 5,
    paddingRight: 6,
  },
  rightTray: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 5,
    paddingLeft: 6,
  },
  actionBtn: {
    flex: 1,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 4,
  },
  actionLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    textAlign: 'center',
  },
});
