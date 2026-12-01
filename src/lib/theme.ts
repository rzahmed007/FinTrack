import type { ThemeMode } from '@/types/finance';

export interface ThemeColors {
  background: string;
  primary: string;
  primaryForeground: string;
  surface: string;
  card: string;
  hover: string;
  text: string;
  textSecondary: string;
  border: string;
  chartPalette: string[];
  grid: string;
  stripeTint: string;
}

export const LIGHT_COLORS: ThemeColors = {
  background: '#FFFFFF',
  primary: '#000000',
  primaryForeground: '#FFFFFF',
  surface: '#F7F7F7',
  card: '#FFFFFF',
  hover: '#F0F0F0',
  text: '#171717',
  textSecondary: '#737373',
  border: '#E5E5E5',
  chartPalette: ['#000000', '#333333', '#525252', '#737373', '#A3A3A3', '#D4D4D4'],
  grid: '#E5E5E5',
  stripeTint: 'rgba(115, 115, 115, 0.14)',
};

export const DARK_COLORS: ThemeColors = {
  background: '#0A0A0A',
  primary: '#FFFFFF',
  primaryForeground: '#000000',
  surface: '#171717',
  card: '#171717',
  hover: '#262626',
  text: '#FFFFFF',
  textSecondary: '#A3A3A3',
  border: '#303030',
  chartPalette: ['#FFFFFF', '#D4D4D4', '#A3A3A3', '#737373', '#525252', '#383838'],
  grid: '#2A2A2A',
  stripeTint: 'rgba(255, 255, 255, 0.12)',
};

export function getThemeColors(theme: ThemeMode): ThemeColors {
  return theme === 'dark' ? DARK_COLORS : LIGHT_COLORS;
}

export const FONTS = {
  regular: 'Manrope_400Regular',
  medium: 'Manrope_500Medium',
  semibold: 'Manrope_600SemiBold',
  bold: 'Manrope_700Bold',
  extrabold: 'Manrope_800ExtraBold',
} as const;
