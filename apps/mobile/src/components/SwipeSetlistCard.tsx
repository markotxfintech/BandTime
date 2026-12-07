import React, { useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { Archive, ArchiveRestore, Trash2 } from 'lucide-react-native';
import { primitives, radii } from '@/theme/tokens';

const ACTION_WIDTH = 90;

interface SwipeSetlistCardProps {
  enabled?: boolean;
  isArchived?: boolean;
  onArchive: () => void;
  onDelete: () => void;
  children: React.ReactNode;
}

/**
 * Bidirectional swipe card for setlists (native RNGH v3):
 * - Swipe left -> right (positive X): reveals Archive / Restore on the LEFT side.
 * - Swipe right -> left (negative X): reveals Coral Red Delete on the RIGHT side.
 */
export function SwipeSetlistCard({
  enabled = true,
  isArchived = false,
  onArchive,
  onDelete,
  children,
}: SwipeSetlistCardProps) {
  const translateX = useRef(new Animated.Value(0)).current;
  const openSideRef = useRef<'none' | 'left' | 'right'>('none');
  const baseXRef = useRef(0);
  const lastTxRef = useRef(0);
  const lastVxRef = useRef(0);

  const callbacksRef = useRef({ onArchive, onDelete });
  callbacksRef.current = { onArchive, onDelete };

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

  return (
    <View style={styles.container}>
      {/* LEFT tray — revealed on swipe left-to-right (Archive / Restore) */}
      <View style={styles.leftTray}>
        <Pressable
          onPress={() => {
            snapTo('none');
            callbacksRef.current.onArchive();
          }}
          accessibilityRole="button"
          accessibilityLabel={isArchived ? 'Restore setlist' : 'Archive setlist'}
          style={({ pressed }) => [
            styles.archiveBtn,
            {
              backgroundColor: isArchived ? primitives.cyan500 : primitives.violet500,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          {isArchived ? (
            <ArchiveRestore size={20} color={primitives.neutral950} />
          ) : (
            <Archive size={20} color={primitives.white} />
          )}
          <Text
            style={[
              styles.actionLabel,
              { color: isArchived ? primitives.neutral950 : primitives.white },
            ]}
          >
            {isArchived ? 'Restore' : 'Archive'}
          </Text>
        </Pressable>
      </View>

      {/* RIGHT tray — revealed on swipe right-to-left (Delete) */}
      <View style={styles.rightTray}>
        <Pressable
          onPress={() => {
            snapTo('none');
            callbacksRef.current.onDelete();
          }}
          accessibilityRole="button"
          accessibilityLabel="Delete setlist"
          style={({ pressed }) => [styles.deleteBtn, { opacity: pressed ? 0.85 : 1 }]}
        >
          <Trash2 size={20} color={primitives.white} />
          <Text style={[styles.actionLabel, { color: primitives.white }]}>Delete</Text>
        </Pressable>
      </View>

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
  archiveBtn: {
    flex: 1,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  deleteBtn: {
    flex: 1,
    backgroundColor: primitives.coral500,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  actionLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
});
