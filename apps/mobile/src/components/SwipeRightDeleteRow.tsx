import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  Vibration,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import {
  GestureDetector,
  useCompetingGestures,
  useLongPressGesture,
  usePanGesture,
  type GestureTouchEvent,
} from 'react-native-gesture-handler';
import { Pencil, Trash2 } from 'lucide-react-native';
import { primitives, radii } from '@/theme/tokens';

const REVEAL_WIDTH = 86;
const DEFAULT_ROW_HEIGHT = 96;
const LIST_ROW_GAP = 12;

export interface RowDragController {
  setShiftY: (px: number, immediate?: boolean) => void;
  getHeight: () => number;
}

interface SwipeRightDeleteRowProps {
  enabled?: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
  /** Index of this row in the flat setlist array */
  index?: number;
  /** Registers imperative controller so parent can shift siblings at 60fps with zero re-renders */
  onRegisterController?: (index: number, controller: RowDragController | null) => void;
  /** Notifies parent wrapper (e.g. medley container) when this card needs elevated zIndex */
  onElevateChange?: (elevated: boolean) => void;
  /** Called once when hold threshold is met and drag begins */
  onDragStart?: (index: number, rowHeight: number) => void;
  /** Called continuously on every pixel of vertical drag movement */
  onDragMove?: (index: number, dy: number) => void;
  /** Called when finger is lifted or cancelled */
  onDragEnd?: (index: number) => void;
  children: React.ReactNode;
}

/**
 * Setlist Builder interactive row (Hold + Drag anywhere + bidirectional horizontal swipe):
 * - Hold (~230ms) & Drag vertically anywhere on the card:
 *   Uses native UILongPressGestureRecognizer (`useLongPressGesture` with memoized config,
 *   `maxDistance: 100000`, `shouldCancelWhenOutside: false`) + `onTouchesMove` tracking.
 *   Once the 230ms hold completes, UIKit natively fails both UIScrollView's pan recognizer
 *   and the horizontal swipe recognizer, locking scroll with zero React state churn.
 * - Horizontal swipe (`usePanGesture` with memoized config):
 *   Left -> Right reveals Cyan Edit on the LEFT; Right -> Left reveals Coral Delete on the RIGHT.
 */
export function SwipeRightDeleteRow({
  enabled = true,
  onEdit,
  onDelete,
  index = 0,
  onRegisterController,
  onElevateChange,
  onDragStart,
  onDragMove,
  onDragEnd,
  children,
}: SwipeRightDeleteRowProps) {
  const translateX = useRef(new Animated.Value(0)).current;
  const dragY = useRef(new Animated.Value(0)).current;
  const siblingShiftY = useRef(new Animated.Value(0)).current;
  const combinedY = useRef(Animated.add(dragY, siblingShiftY)).current;
  const dragScale = useRef(new Animated.Value(1)).current;
  const activeGlowOpacity = useRef(new Animated.Value(0)).current;
  const elevatedZIndex = useRef(new Animated.Value(0)).current;

  const openSideRef = useRef<'none' | 'left' | 'right'>('none');
  const swipeBaseXRef = useRef(0);
  const lastTxRef = useRef(0);
  const lastVxRef = useRef(0);

  const rowHeightRef = useRef(DEFAULT_ROW_HEIGHT);
  const currentShiftTargetRef = useRef(0);
  const isDraggingRef = useRef(false);
  const dragStartAbsYRef = useRef(0);
  const latestAbsYRef = useRef(0);

  const hasEdit = Boolean(onEdit);
  const hasDelete = Boolean(onDelete);
  const hasDrag = Boolean(onDragEnd);

  const stateRef = useRef({
    enabled,
    index,
    hasEdit,
    hasDelete,
    hasDrag,
    onEdit,
    onDelete,
    onElevateChange,
    onDragStart,
    onDragMove,
    onDragEnd,
  });
  stateRef.current = {
    enabled,
    index,
    hasEdit,
    hasDelete,
    hasDrag,
    onEdit,
    onDelete,
    onElevateChange,
    onDragStart,
    onDragMove,
    onDragEnd,
  };

  useEffect(() => {
    if (!onRegisterController) return;
    const controller: RowDragController = {
      setShiftY: (px: number, immediate?: boolean) => {
        if (immediate) {
          currentShiftTargetRef.current = px;
          siblingShiftY.stopAnimation();
          siblingShiftY.setValue(px);
          return;
        }
        if (currentShiftTargetRef.current === px) return;
        currentShiftTargetRef.current = px;
        Animated.spring(siblingShiftY, {
          toValue: px,
          useNativeDriver: true,
          speed: 28,
          bounciness: 2,
        }).start();
      },
      getHeight: () => rowHeightRef.current,
    };
    onRegisterController(index, controller);
    return () => {
      onRegisterController(index, null);
    };
  }, [index, onRegisterController, siblingShiftY]);

  const snapXTo = useCallback(
    (side: 'none' | 'left' | 'right') => {
      openSideRef.current = side;
      const toValue = side === 'left' ? REVEAL_WIDTH : side === 'right' ? -REVEAL_WIDTH : 0;
      Animated.spring(translateX, {
        toValue,
        useNativeDriver: true,
        bounciness: 4,
        speed: 20,
      }).start();
    },
    [translateX]
  );

  const handleLayout = useCallback((e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    if (h > 30) {
      rowHeightRef.current = h + LIST_ROW_GAP;
    }
  }, []);

  // ── 1. Horizontal Swipe Pan Gesture (memoized config prevents RNGH resetConfig mid-gesture) ──
  const onSwipeActivate = useCallback(() => {
    swipeBaseXRef.current =
      openSideRef.current === 'left'
        ? REVEAL_WIDTH
        : openSideRef.current === 'right'
        ? -REVEAL_WIDTH
        : 0;
    lastTxRef.current = 0;
    lastVxRef.current = 0;
  }, []);

  const onSwipeUpdate = useCallback(
    (event: { translationX: number; velocityX: number }) => {
      if (isDraggingRef.current) return;
      lastTxRef.current = event.translationX;
      lastVxRef.current = event.velocityX;
      const maxRight = stateRef.current.hasEdit ? REVEAL_WIDTH + 18 : 0;
      const minLeft = stateRef.current.hasDelete ? -(REVEAL_WIDTH + 18) : 0;
      const next = Math.min(
        maxRight,
        Math.max(minLeft, swipeBaseXRef.current + event.translationX)
      );
      translateX.setValue(next);
    },
    [translateX]
  );

  const onSwipeFinalize = useCallback(() => {
    if (isDraggingRef.current) return;
    const finalPos = swipeBaseXRef.current + lastTxRef.current;
    if (
      stateRef.current.hasEdit &&
      (finalPos > REVEAL_WIDTH * 0.45 || (lastVxRef.current > 450 && finalPos > 10))
    ) {
      snapXTo('left');
    } else if (
      stateRef.current.hasDelete &&
      (finalPos < -REVEAL_WIDTH * 0.45 || (lastVxRef.current < -450 && finalPos < -10))
    ) {
      snapXTo('right');
    } else {
      snapXTo('none');
    }
  }, [snapXTo]);

  const swipeConfig = useMemo(
    () => ({
      enabled,
      disableReanimated: true as const,
      runOnJS: true as const,
      activeOffsetX: [-16, 16] as [number, number],
      failOffsetY: [-14, 14] as [number, number],
      onActivate: onSwipeActivate,
      onUpdate: onSwipeUpdate,
      onFinalize: onSwipeFinalize,
    }),
    [enabled, onSwipeActivate, onSwipeUpdate, onSwipeFinalize]
  );

  const swipeGesture = usePanGesture(swipeConfig);

  // ── 2. Hold + Drag Anywhere Gesture (native UILongPressGestureRecognizer + live touch tracking) ──
  const finishDrag = useCallback(() => {
    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;
    const idx = stateRef.current.index;

    dragY.stopAnimation();
    dragY.setValue(0);
    Animated.parallel([
      Animated.spring(dragScale, {
        toValue: 1,
        useNativeDriver: true,
        speed: 28,
        bounciness: 2,
      }),
      Animated.timing(activeGlowOpacity, {
        toValue: 0,
        duration: 120,
        useNativeDriver: true,
      }),
    ]).start();

    elevatedZIndex.setValue(0);
    stateRef.current.onElevateChange?.(false);
    stateRef.current.onDragEnd?.(idx);
  }, [activeGlowOpacity, dragScale, dragY, elevatedZIndex]);

  const updateDragAbsY = useCallback(
    (absY: number) => {
      if (!isDraggingRef.current || !Number.isFinite(absY)) return;
      const dy = absY - dragStartAbsYRef.current;
      dragY.setValue(dy);
      stateRef.current.onDragMove?.(stateRef.current.index, dy);
    },
    [dragY]
  );

  const onLongPressTouchesDown = useCallback((event: GestureTouchEvent) => {
    const t = event.allTouches[0] ?? event.changedTouches[0];
    if (t) {
      latestAbsYRef.current = t.absoluteY;
    }
  }, []);

  const onLongPressBegin = useCallback((event: { absoluteX: number; absoluteY: number }) => {
    if (Number.isFinite(event.absoluteY)) {
      latestAbsYRef.current = event.absoluteY;
    }
  }, []);

  const onLongPressActivate = useCallback(
    (event: { absoluteX: number; absoluteY: number }) => {
      if (!stateRef.current.enabled || !stateRef.current.hasDrag) {
        return;
      }

      isDraggingRef.current = true;
      dragStartAbsYRef.current = Number.isFinite(event.absoluteY)
        ? event.absoluteY
        : latestAbsYRef.current;

      if (openSideRef.current !== 'none') {
        snapXTo('none');
      }

      elevatedZIndex.setValue(999);
      stateRef.current.onElevateChange?.(true);
      Vibration.vibrate(15);

      Animated.parallel([
        Animated.spring(dragScale, {
          toValue: 1.03,
          useNativeDriver: true,
          speed: 28,
          bounciness: 4,
        }),
        Animated.timing(activeGlowOpacity, {
          toValue: 1,
          duration: 110,
          useNativeDriver: true,
        }),
      ]).start();

      stateRef.current.onDragStart?.(stateRef.current.index, rowHeightRef.current);
    },
    [activeGlowOpacity, dragScale, elevatedZIndex, snapXTo]
  );

  const onLongPressUpdate = useCallback(
    (event: { absoluteY: number }) => {
      updateDragAbsY(event.absoluteY);
    },
    [updateDragAbsY]
  );

  const onLongPressTouchesMove = useCallback(
    (event: GestureTouchEvent) => {
      const t = event.allTouches[0] ?? event.changedTouches[0];
      if (!t) return;
      latestAbsYRef.current = t.absoluteY;
      updateDragAbsY(t.absoluteY);
    },
    [updateDragAbsY]
  );

  const onLongPressFinalize = useCallback(() => {
    finishDrag();
  }, [finishDrag]);

  const longPressConfig = useMemo(
    () => ({
      enabled: enabled && hasDrag,
      disableReanimated: true as const,
      runOnJS: true as const,
      minDuration: 180,
      maxDistance: 100000,
      shouldCancelWhenOutside: false,
      onTouchesDown: onLongPressTouchesDown,
      onBegin: onLongPressBegin,
      onActivate: onLongPressActivate,
      onUpdate: onLongPressUpdate,
      onTouchesMove: onLongPressTouchesMove,
      onTouchesUp: onLongPressFinalize,
      onTouchesCancel: onLongPressFinalize,
      onFinalize: onLongPressFinalize,
    }),
    [
      enabled,
      hasDrag,
      onLongPressTouchesDown,
      onLongPressBegin,
      onLongPressActivate,
      onLongPressUpdate,
      onLongPressTouchesMove,
      onLongPressFinalize,
    ]
  );

  const longPressDragGesture = useLongPressGesture(longPressConfig);

  // Memoize composed Race gesture so HostGestureDetector never receives a new handlerTags array on re-render
  const rawComposed = useCompetingGestures(swipeGesture, longPressDragGesture);
  const composedGesture = useMemo(
    () => rawComposed,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [swipeGesture, longPressDragGesture]
  );

  // Interpolate tray opacity to 0 when card is closed so trays never bleed through
  const editTrayOpacity = translateX.interpolate({
    inputRange: [0, 12, REVEAL_WIDTH],
    outputRange: [0, 0.9, 1],
    extrapolate: 'clamp',
  });
  const deleteTrayOpacity = translateX.interpolate({
    inputRange: [-REVEAL_WIDTH, -12, 0],
    outputRange: [1, 0.9, 0],
    extrapolate: 'clamp',
  });

  if (!enabled) {
    return <View>{children}</View>;
  }

  return (
    <Animated.View
      onLayout={handleLayout}
      style={[styles.container, { zIndex: elevatedZIndex }]}
    >
      {/* Left Edit Tray */}
      <Animated.View
        pointerEvents={!hasEdit ? 'none' : 'auto'}
        style={[styles.editTray, { opacity: hasEdit ? editTrayOpacity : 0 }]}
      >
        <Pressable
          onPress={() => {
            snapXTo('none');
            stateRef.current.onEdit?.();
          }}
          accessibilityRole="button"
          accessibilityLabel="Edit song"
          style={({ pressed }) => [styles.editBtn, { opacity: pressed ? 0.85 : 1 }]}
        >
          <Pencil size={19} color={primitives.neutral950} />
          <Text style={styles.editLabel}>Edit</Text>
        </Pressable>
      </Animated.View>

      {/* Right Delete Tray */}
      <Animated.View
        pointerEvents={!hasDelete ? 'none' : 'auto'}
        style={[styles.deleteTray, { opacity: hasDelete ? deleteTrayOpacity : 0 }]}
      >
        <Pressable
          onPress={() => {
            snapXTo('none');
            stateRef.current.onDelete?.();
          }}
          accessibilityRole="button"
          accessibilityLabel="Delete song from setlist"
          style={({ pressed }) => [styles.deleteBtn, { opacity: pressed ? 0.85 : 1 }]}
        >
          <Trash2 size={20} color={primitives.white} />
          <Text style={styles.deleteLabel}>Delete</Text>
        </Pressable>
      </Animated.View>

      {/* Foreground card — props never mutate on GestureDetector/Animated.View mid-gesture */}
      <GestureDetector gesture={composedGesture}>
        <Animated.View
          style={[
            styles.cardWrap,
            {
              transform: [
                { translateX },
                { translateY: combinedY },
                { scale: dragScale },
              ],
            },
          ]}
        >
          {children}
          <Animated.View
            pointerEvents="none"
            style={[styles.activeGlowRing, { opacity: activeGlowOpacity }]}
          />
        </Animated.View>
      </GestureDetector>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    justifyContent: 'center',
  },
  containerDragging: {
    zIndex: 999,
    elevation: 24,
  },
  cardWrap: {
    position: 'relative',
  },
  activeGlowRing: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: primitives.cyan400,
    shadowColor: primitives.cyan400,
    shadowOpacity: 0.55,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
  },
  editTray: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: REVEAL_WIDTH - 6,
    justifyContent: 'center',
  },
  editBtn: {
    flex: 1,
    backgroundColor: primitives.cyan400,
    borderRadius: radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  editLabel: {
    color: primitives.neutral950,
    fontSize: 11,
    fontWeight: '800',
  },
  deleteTray: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: REVEAL_WIDTH - 6,
    justifyContent: 'center',
  },
  deleteBtn: {
    flex: 1,
    backgroundColor: primitives.coral500,
    borderRadius: radii.lg,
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
