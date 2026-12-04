// BandTime Design System Tokens — Synced 1:1 with Figma ("BandTime Primitives" & "BandTime Colors")
// Dark violet-gray studio surfaces (never pure #000000 black) + vivid logo accents.

export const primitives = {
  neutral950: '#161421',
  neutral900: '#1E1B2E',
  neutral850: '#262238',
  neutral800: '#312C47',
  neutral700: '#423C5C',
  neutral600: '#5B5478',
  neutral400: '#968FB3',
  neutral200: '#D2CEE3',
  neutral100: '#EEEBF7',
  neutral50: '#F7F5FC',
  white: '#FFFFFF',

  magenta300: '#F59BC2',
  magenta400: '#F07CAE',
  magenta500: '#E9609B',
  magenta600: '#D13F80',
  magenta900: '#471A32',

  cyan300: '#84DCE6',
  cyan400: '#5FD0DE',
  cyan500: '#46BBCA',
  cyan600: '#299AA9',
  cyan900: '#173B46',

  yellow300: '#F5F17D',
  yellow500: '#E8E138',
  yellow600: '#C7BE1D',
  yellow900: '#3D3A17',

  violet300: '#C299FF',
  violet400: '#A66BFF',
  violet500: '#8A38F5',
  violet600: '#6F22D6',
  violet900: '#2E1C4F',

  emerald400: '#5FF0B5',
  emerald500: '#2CE59B',
  emerald700: '#129E67',
  emerald900: '#163B34',

  amber400: '#FFC65C',
  amber500: '#FFB020',
  amber700: '#C47F00',
  amber900: '#403018',

  coral400: '#FF758F',
  coral500: '#FF4D6D',
  coral700: '#D62849',
  coral900: '#451A28',

  sky400: '#7DBBFF',
  sky500: '#58A6FF',
  sky700: '#2274D6',
  sky900: '#1B2F4D',

  tangerine500: '#FF7A3D',
} as const;

export const darkColors = {
  bgCanvas: primitives.neutral950,
  bgSurface: primitives.neutral900,
  bgElevated: primitives.neutral850,
  bgInteractive: primitives.neutral800,

  textPrimary: primitives.neutral50,
  textSecondary: primitives.neutral200,
  textMuted: primitives.neutral400,
  textInverse: primitives.neutral950,

  borderSubtle: primitives.neutral800,
  borderDefault: primitives.neutral700,
  borderStrong: primitives.neutral600,
  borderFocus: primitives.cyan500,

  brandPrimary: primitives.magenta500,
  brandPrimaryHover: primitives.magenta400,
  brandPrimarySubtle: primitives.magenta900,
  brandSecondary: primitives.cyan500,
  brandSecondarySubtle: primitives.cyan900,
  brandAccent: primitives.yellow500,
  brandAccentSubtle: primitives.yellow900,
  brandViolet: primitives.violet500,
  brandVioletSubtle: primitives.violet900,

  statusSuccess: primitives.emerald500,
  statusSuccessBg: primitives.emerald900,
  statusWarning: primitives.amber500,
  statusWarningBg: primitives.amber900,
  statusDanger: primitives.coral500,
  statusDangerBg: primitives.coral900,
  statusInfo: primitives.sky500,
  statusInfoBg: primitives.sky900,
} as const;

export const lightColors = {
  bgCanvas: primitives.neutral50,
  bgSurface: primitives.white,
  bgElevated: primitives.neutral100,
  bgInteractive: primitives.neutral200,

  textPrimary: primitives.neutral900,
  textSecondary: primitives.neutral700,
  textMuted: primitives.neutral600,
  textInverse: primitives.white,

  borderSubtle: primitives.neutral200,
  borderDefault: primitives.neutral400,
  borderStrong: primitives.neutral600,
  borderFocus: primitives.cyan600,

  brandPrimary: primitives.magenta600,
  brandPrimaryHover: primitives.magenta500,
  brandPrimarySubtle: primitives.magenta300,
  brandSecondary: primitives.cyan600,
  brandSecondarySubtle: primitives.cyan300,
  brandAccent: primitives.yellow600,
  brandAccentSubtle: primitives.yellow300,
  brandViolet: primitives.violet600,
  brandVioletSubtle: primitives.violet300,

  statusSuccess: primitives.emerald700,
  statusSuccessBg: primitives.emerald400,
  statusWarning: primitives.amber700,
  statusWarningBg: primitives.amber400,
  statusDanger: primitives.coral700,
  statusDangerBg: primitives.coral400,
  statusInfo: primitives.sky700,
  statusInfoBg: primitives.sky400,
} as const;

export type ThemeColors = { [K in keyof typeof darkColors]: string };

export const gradients = {
  stageNeon: [primitives.magenta500, primitives.violet500] as const,
  inThePocket: [primitives.magenta500, primitives.violet500, primitives.cyan500] as const,
  electricGroove: [primitives.cyan500, primitives.violet500] as const,
  spotlightPop: [primitives.yellow500, primitives.cyan500] as const,
  encoreGlow: [primitives.magenta500, primitives.tangerine500, primitives.yellow500] as const,
  velvetStage: ['#2B2542', '#181525'] as const,
};

export const bandCalendarPalette = [
  { name: 'Magenta', hex: primitives.magenta500 },
  { name: 'Cyan', hex: primitives.cyan500 },
  { name: 'Yellow', hex: primitives.yellow500 },
  { name: 'Violet', hex: primitives.violet400 },
  { name: 'Mint', hex: primitives.emerald500 },
  { name: 'Orange', hex: primitives.tangerine500 },
  { name: 'Sky', hex: primitives.sky500 },
  { name: 'Coral', hex: primitives.coral500 },
] as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  '2xl': 32,
  '3xl': 48,
} as const;

export const radii = {
  sm: 8,
  md: 12, // Buttons (logo-aligned)
  lg: 16,
  xl: 24, // Bento cards & modals
  full: 999, // Floating tab dock & pills
} as const;
