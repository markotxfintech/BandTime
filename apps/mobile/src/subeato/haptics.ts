// Haptics are optional: a dev build made before expo-haptics was added must not crash the editor.
type HapticsModule = typeof import('expo-haptics');
let H: HapticsModule | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  H = require('expo-haptics') as HapticsModule;
} catch {
  H = null;
}

const run = (fn: (h: HapticsModule) => Promise<void>) => {
  if (!H) return;
  fn(H).catch(() => {});
};

export const hapticLight = () => run((h) => h.impactAsync(h.ImpactFeedbackStyle.Light));
export const hapticMedium = () => run((h) => h.impactAsync(h.ImpactFeedbackStyle.Medium));
export const hapticSuccess = () => run((h) => h.notificationAsync(h.NotificationFeedbackType.Success));
