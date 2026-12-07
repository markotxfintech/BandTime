import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  Dimensions,
  Keyboard,
  Platform,
  ScrollView,
  TextInput,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewProps,
} from 'react-native';

const KEYBOARD_CLEARANCE_PX = 28;

/**
 * Drop-in ScrollView for all BandTime forms & modals.
 * Eliminates double/triple keyboard gaps while keeping reliable auto-scroll:
 * - Measures the ScrollView's actual screen bottom vs. the keyboard top.
 *   - Inside a KeyboardAvoidingView (already resized above keyboard): overlap === 0 -> ZERO extra gap.
 *   - Outside a KeyboardAvoidingView: adds exact `overlap + 28px` so the last CTA sits 28px above keyboard.
 * - Auto-scrolls any focused TextInput cleanly into view with 28px clearance above the keyboard/footer.
 */
export const KeyboardAwareScrollView = forwardRef<
  React.ComponentRef<typeof ScrollView>,
  ScrollViewProps
>(function KeyboardAwareScrollView(
  { children, contentContainerStyle, onScroll, scrollEventThrottle, ...rest },
  forwardedRef
) {
  const innerRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const scrollYRef = useRef(0);
  const keyboardHeightRef = useRef(0);
  const [bottomSpacer, setBottomSpacer] = useState(0);

  useImperativeHandle(
    forwardedRef,
    () => innerRef.current as React.ComponentRef<typeof ScrollView>
  );

  const syncKeyboardLayout = useCallback((kbHeight: number) => {
    if (kbHeight <= 0 || !innerRef.current) {
      setBottomSpacer(0);
      return;
    }

    const windowHeight = Dimensions.get('window').height;
    const keyboardTop = windowHeight - kbHeight;

    // Measure ScrollView's real bottom edge on screen to compute exact overlap (0 if KAV already shrank it)
    const measureScrollView = (onMeasured: (svBottom: number) => void) => {
      const svNode = innerRef.current as unknown as {
        measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void;
      };
      if (typeof svNode?.measureInWindow === 'function') {
        svNode.measureInWindow((_x, svY, _w, svH) => {
          if (Number.isFinite(svY) && Number.isFinite(svH) && svH > 0) {
            onMeasured(svY + svH);
          } else {
            onMeasured(windowHeight);
          }
        });
      } else {
        onMeasured(windowHeight);
      }
    };

    measureScrollView((svBottom) => {
      // Only add spacer for the portion of ScrollView actually covered by the keyboard
      const coveredPx = Math.max(0, Math.round(svBottom - keyboardTop));
      setBottomSpacer(coveredPx > 4 ? coveredPx + KEYBOARD_CLEARANCE_PX : 0);

      // Auto-scroll focused TextInput cleanly above whichever comes higher: ScrollView bottom or keyboard top
      const focused = TextInput.State.currentlyFocusedInput?.();
      if (!focused || typeof focused.measureInWindow !== 'function') return;

      focused.measureInWindow((_x, y, _w, height) => {
        if (!Number.isFinite(y) || !Number.isFinite(height)) return;
        const visibleBottom = Math.min(svBottom, keyboardTop) - KEYBOARD_CLEARANCE_PX;
        const inputBottom = y + height;

        if (inputBottom > visibleBottom) {
          const delta = inputBottom - visibleBottom;
          innerRef.current?.scrollTo({
            y: Math.max(0, scrollYRef.current + delta),
            animated: true,
          });
        }
      });
    });
  }, []);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (e) => {
      const h = e.endCoordinates?.height ?? 0;
      keyboardHeightRef.current = h;
      // Wait one tick so any enclosing KeyboardAvoidingView finishes resizing first
      setTimeout(() => syncKeyboardLayout(h), 110);
    });
    const didShowSub = Keyboard.addListener('keyboardDidShow', (e) => {
      const h = e.endCoordinates?.height ?? keyboardHeightRef.current;
      if (h > 0) {
        keyboardHeightRef.current = h;
        setTimeout(() => syncKeyboardLayout(h), 60);
      }
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      keyboardHeightRef.current = 0;
      setBottomSpacer(0);
    });

    return () => {
      showSub.remove();
      didShowSub.remove();
      hideSub.remove();
    };
  }, [syncKeyboardLayout]);

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      scrollYRef.current = e.nativeEvent.contentOffset.y;
      onScroll?.(e);
    },
    [onScroll]
  );

  // Re-check focused input when user taps a lower input while keyboard is already open
  const handleTouchEnd = useCallback(() => {
    if (keyboardHeightRef.current > 0) {
      setTimeout(() => syncKeyboardLayout(keyboardHeightRef.current), 140);
    }
  }, [syncKeyboardLayout]);

  return (
    <ScrollView
      ref={innerRef}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      automaticallyAdjustKeyboardInsets={false}
      showsVerticalScrollIndicator={false}
      onScroll={handleScroll}
      onTouchEnd={handleTouchEnd}
      scrollEventThrottle={scrollEventThrottle ?? 16}
      contentContainerStyle={contentContainerStyle}
      {...rest}
    >
      {children}
      {bottomSpacer > 0 ? <View style={{ height: bottomSpacer }} /> : null}
    </ScrollView>
  );
});
