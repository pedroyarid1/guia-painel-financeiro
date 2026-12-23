import { argbFromHex, Hct, hexFromArgb, TonalPalette } from '@material/material-color-utilities';

export const SEED_COLOR = '#4F46E5';

export type ThemeMode = 'light' | 'dark';

export interface ThemeRoles {
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  secondary: string;
  onSecondary: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
  tertiary: string;
  onTertiary: string;
  tertiaryContainer: string;
  onTertiaryContainer: string;
  error: string;
  onError: string;
  errorContainer: string;
  onErrorContainer: string;
  positive: string;
  onPositive: string;
  positiveContainer: string;
  onPositiveContainer: string;
  warning: string;
  onWarning: string;
  warningContainer: string;
  onWarningContainer: string;
  background: string;
  onBackground: string;
  surface: string;
  onSurface: string;
  onSurfaceVariant: string;
  surfaceContainerLowest: string;
  surfaceContainerLow: string;
  surfaceContainer: string;
  surfaceContainerHigh: string;
  surfaceContainerHighest: string;
  outline: string;
  outlineVariant: string;
  inverseSurface: string;
  inverseOnSurface: string;
  inversePrimary: string;
  scrim: string;
}

function channelToLinear(v: number): number {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return 0.2126 * channelToLinear(r) + 0.7152 * channelToLinear(g) + 0.0722 * channelToLinear(b);
}

export function contrastRatio(hexA: string, hexB: string): number {
  const la = relativeLuminance(hexA);
  const lb = relativeLuminance(hexB);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

function toneHex(palette: TonalPalette, tone: number): string {
  return hexFromArgb(palette.tone(Math.max(0, Math.min(100, Math.round(tone)))));
}

export function buildThemeScheme(seedHex: string = SEED_COLOR, mode: ThemeMode = 'light'): ThemeRoles {
  const seed = Hct.fromInt(argbFromHex(seedHex));
  const primaryP = TonalPalette.fromHueAndChroma(seed.hue, Math.max(48, seed.chroma));
  const secondaryP = TonalPalette.fromHueAndChroma(seed.hue, 16);
  const tertiaryP = TonalPalette.fromHueAndChroma((seed.hue + 60) % 360, 28);
  const neutralP = TonalPalette.fromHueAndChroma(seed.hue, 6);
  const neutralVarP = TonalPalette.fromHueAndChroma(seed.hue, 10);
  const errorP = TonalPalette.fromHueAndChroma(25, 84);
  const positiveP = TonalPalette.fromHueAndChroma(145, 58);
  const warningP = TonalPalette.fromHueAndChroma(72, 68);

  if (mode === 'light') {
    return {
      primary: toneHex(primaryP, 40),
      onPrimary: toneHex(primaryP, 100),
      primaryContainer: toneHex(primaryP, 90),
      onPrimaryContainer: toneHex(primaryP, 10),
      secondary: toneHex(secondaryP, 40),
      onSecondary: toneHex(secondaryP, 100),
      secondaryContainer: toneHex(secondaryP, 90),
      onSecondaryContainer: toneHex(secondaryP, 10),
      tertiary: toneHex(tertiaryP, 40),
      onTertiary: toneHex(tertiaryP, 100),
      tertiaryContainer: toneHex(tertiaryP, 90),
      onTertiaryContainer: toneHex(tertiaryP, 10),
      error: toneHex(errorP, 40),
      onError: toneHex(errorP, 100),
      errorContainer: toneHex(errorP, 90),
      onErrorContainer: toneHex(errorP, 10),
      positive: toneHex(positiveP, 34),
      onPositive: toneHex(positiveP, 100),
      positiveContainer: toneHex(positiveP, 90),
      onPositiveContainer: toneHex(positiveP, 12),
      warning: toneHex(warningP, 38),
      onWarning: toneHex(warningP, 100),
      warningContainer: toneHex(warningP, 90),
      onWarningContainer: toneHex(warningP, 14),
      background: toneHex(neutralP, 98),
      onBackground: toneHex(neutralP, 10),
      surface: toneHex(neutralP, 98),
      onSurface: toneHex(neutralP, 10),
      onSurfaceVariant: toneHex(neutralVarP, 30),
      surfaceContainerLowest: toneHex(neutralP, 100),
      surfaceContainerLow: toneHex(neutralP, 96),
      surfaceContainer: toneHex(neutralP, 94),
      surfaceContainerHigh: toneHex(neutralP, 92),
      surfaceContainerHighest: toneHex(neutralP, 90),
      outline: toneHex(neutralVarP, 50),
      outlineVariant: toneHex(neutralVarP, 80),
      inverseSurface: toneHex(neutralP, 20),
      inverseOnSurface: toneHex(neutralP, 95),
      inversePrimary: toneHex(primaryP, 80),
      scrim: 'rgba(0, 0, 0, 0.36)',
    };
  }

  return {
    primary: toneHex(primaryP, 80),
    onPrimary: toneHex(primaryP, 20),
    primaryContainer: toneHex(primaryP, 30),
    onPrimaryContainer: toneHex(primaryP, 90),
    secondary: toneHex(secondaryP, 80),
    onSecondary: toneHex(secondaryP, 20),
    secondaryContainer: toneHex(secondaryP, 30),
    onSecondaryContainer: toneHex(secondaryP, 90),
    tertiary: toneHex(tertiaryP, 80),
    onTertiary: toneHex(tertiaryP, 20),
    tertiaryContainer: toneHex(tertiaryP, 30),
    onTertiaryContainer: toneHex(tertiaryP, 90),
    error: toneHex(errorP, 80),
    onError: toneHex(errorP, 20),
    errorContainer: toneHex(errorP, 30),
    onErrorContainer: toneHex(errorP, 90),
    positive: toneHex(positiveP, 78),
    onPositive: toneHex(positiveP, 14),
    positiveContainer: toneHex(positiveP, 26),
    onPositiveContainer: toneHex(positiveP, 90),
    warning: toneHex(warningP, 80),
    onWarning: toneHex(warningP, 16),
    warningContainer: toneHex(warningP, 28),
    onWarningContainer: toneHex(warningP, 90),
    background: toneHex(neutralP, 7),
    onBackground: toneHex(neutralP, 90),
    surface: toneHex(neutralP, 7),
    onSurface: toneHex(neutralP, 90),
    onSurfaceVariant: toneHex(neutralVarP, 80),
    surfaceContainerLowest: toneHex(neutralP, 4),
    surfaceContainerLow: toneHex(neutralP, 10),
    surfaceContainer: toneHex(neutralP, 12),
    surfaceContainerHigh: toneHex(neutralP, 17),
    surfaceContainerHighest: toneHex(neutralP, 22),
    outline: toneHex(neutralVarP, 60),
    outlineVariant: toneHex(neutralVarP, 30),
    inverseSurface: toneHex(neutralP, 90),
    inverseOnSurface: toneHex(neutralP, 20),
    inversePrimary: toneHex(primaryP, 40),
    scrim: 'rgba(0, 0, 0, 0.56)',
  };
}

export interface CategoryToneResult {
  color: string;
  container: string;
  onContainer: string;
}

const SURFACE_CACHE: Record<ThemeMode, string[]> = {
  light: (() => {
    const s = buildThemeScheme(SEED_COLOR, 'light');
    return [
      s.surface,
      s.surfaceContainerLow,
      s.surfaceContainer,
      s.surfaceContainerHigh,
      s.surfaceContainerHighest,
    ];
  })(),
  dark: (() => {
    const s = buildThemeScheme(SEED_COLOR, 'dark');
    return [
      s.surface,
      s.surfaceContainerLow,
      s.surfaceContainer,
      s.surfaceContainerHigh,
      s.surfaceContainerHighest,
    ];
  })(),
};

/**
 * Generates theme-aware HCT category tones guaranteeing:
 * - color >= 3:1 against ALL neutral surfaces
 * - onContainer >= 4.5:1 against container
 */
export function categoryTone(hex: string, theme: ThemeMode): CategoryToneResult {
  const safeHex = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : '#757575';
  const hct = Hct.fromInt(argbFromHex(safeHex));
  const chroma = Math.max(hct.chroma < 12 ? 8 : 36, Math.min(hct.chroma, 72));
  const palette = TonalPalette.fromHueAndChroma(hct.hue, chroma);
  const surfaces = SURFACE_CACHE[theme];

  let markTone = theme === 'light' ? 42 : 76;
  const step = theme === 'light' ? -3 : 3;
  while (markTone >= 10 && markTone <= 96) {
    const candidate = toneHex(palette, markTone);
    if (surfaces.every((sf) => contrastRatio(candidate, sf) >= 3.05)) break;
    markTone += step;
  }
  const color = toneHex(palette, Math.max(10, Math.min(96, markTone)));

  const container = toneHex(palette, theme === 'light' ? 92 : 24);
  let onTone = theme === 'light' ? 18 : 92;
  const onStep = theme === 'light' ? -3 : 2;
  while (onTone >= 4 && onTone <= 98) {
    const cand = toneHex(palette, onTone);
    if (contrastRatio(cand, container) >= 4.6) break;
    onTone += onStep;
  }
  const onContainer = toneHex(palette, Math.max(4, Math.min(98, onTone)));

  return { color, container, onContainer };
}

// Colorblind-safe Okabe-Ito palette adapted for light/dark themes
const OKABE_ITO_LIGHT = [
  '#0072B2',
  '#D55E00',
  '#009E73',
  '#CC79A7',
  '#B8860B',
  '#2B6CB0',
  '#9C4221',
  '#5F6B7A',
];
const OKABE_ITO_DARK = [
  '#56B4E9',
  '#F08A4B',
  '#4FD1A5',
  '#E096BF',
  '#F0E442',
  '#90CDF4',
  '#F6AD55',
  '#A0AEC0',
];

export function seriesColor(index: number, theme: ThemeMode): string {
  const list = theme === 'dark' ? OKABE_ITO_DARK : OKABE_ITO_LIGHT;
  return list[Math.abs(index) % list.length];
}
