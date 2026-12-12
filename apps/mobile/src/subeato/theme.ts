// SuBeato chart module palette — mapped 1:1 onto BandTime design tokens (Figma "BandTime Colors").
// The chart editor & stage are always dark (stage use), independent of the app light/dark mode.
import { darkColors, primitives } from '@/theme/tokens';

export const C = {
  bg: darkColors.bgCanvas,
  surface: darkColors.bgSurface,
  border: darkColors.borderSubtle,
  amber: darkColors.brandAccent,
  blue: darkColors.brandSecondary,
  text: darkColors.textPrimary,
  muted: darkColors.textMuted,
  pressed: darkColors.bgElevated,
  red: darkColors.statusDanger,
  green: darkColors.statusSuccess,
  magenta: primitives.magenta500,
};
