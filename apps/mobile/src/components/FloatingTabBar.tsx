import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
interface FloatingTabBarProps {
  state: {
    index: number;
    routes: ReadonlyArray<{ key: string; name: string }>;
  };
  navigateToTab?: (routeKey: string) => void;
  emitter?: {
    emit: (options: {
      type: 'tabPress';
      target: string;
      canPreventDefault: true;
    }) => { defaultPrevented?: boolean };
  };
  navigation?: {
    emit: (event: { type: 'tabPress'; target: string; canPreventDefault: true }) => {
      defaultPrevented?: boolean;
    };
    navigate: (name: string) => void;
  };
}
import { LinearGradient } from 'expo-linear-gradient';
import { BarChart3, Calendar, Home, LayoutGrid, MessageCircle } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { gradients, primitives, radii } from '@/theme/tokens';
import { useTheme } from '@/providers/AppProviders';

const TAB_META: Record<string, { label: string; Icon: typeof Home }> = {
  index: { label: 'Home', Icon: Home },
  calendar: { label: 'Calendar', Icon: Calendar },
  polls: { label: 'Polls', Icon: BarChart3 },
  messages: { label: 'Messages', Icon: MessageCircle },
  more: { label: 'More', Icon: LayoutGrid },
};

/**
 * BandTime Floating Pill Bottom Tab Bar (Figma 07. UX Patterns — 13:135)
 */
export function FloatingTabBar({
  state,
  navigateToTab,
  emitter,
  navigation,
}: FloatingTabBarProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View
      pointerEvents="box-none"
      style={[styles.outerWrap, { paddingBottom: Math.max(insets.bottom, 12) }]}
    >
      <View
        style={[
          styles.dock,
          { backgroundColor: colors.bgElevated, borderColor: colors.borderDefault },
        ]}
      >
        {state.routes.map((route, idx) => {
          const isFocused = state.index === idx;
          const meta = TAB_META[route.name] ?? { label: route.name, Icon: LayoutGrid };
          const IconComponent = meta.Icon;

          const onPress = () => {
            const event = emitter
              ? emitter.emit({
                  type: 'tabPress',
                  target: route.key,
                  canPreventDefault: true,
                })
              : navigation?.emit({
                  type: 'tabPress',
                  target: route.key,
                  canPreventDefault: true,
                });
            if (!isFocused && !event?.defaultPrevented) {
              if (navigateToTab) {
                navigateToTab(route.key);
              } else {
                navigation?.navigate(route.name);
              }
            }
          };

          if (isFocused) {
            return (
              <Pressable
                key={route.key}
                onPress={onPress}
                accessibilityRole="tab"
                accessibilityLabel={meta.label}
                accessibilityState={{ selected: true }}
                style={styles.activeWrap}
              >
                <LinearGradient
                  colors={[...gradients.stageNeon]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.activePill}
                >
                  <IconComponent size={18} color={primitives.white} />
                  <Text style={styles.activeLabel}>{meta.label}</Text>
                </LinearGradient>
              </Pressable>
            );
          }

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              accessibilityRole="tab"
              accessibilityLabel={meta.label}
              accessibilityState={{ selected: false }}
              style={styles.inactiveSlot}
            >
              <IconComponent size={19} color={colors.textMuted} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outerWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 0,
  },
  dock: {
    height: 62,
    borderRadius: radii.full,
    borderWidth: 1,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  activeWrap: {
    borderRadius: radii.full,
    overflow: 'hidden',
  },
  activePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radii.full,
  },
  activeLabel: {
    color: primitives.white,
    fontSize: 12,
    fontWeight: '700',
  },
  inactiveSlot: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
