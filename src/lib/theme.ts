import { type ImageStyle, StyleSheet, type TextStyle, type ViewStyle } from 'react-native';

const LIGHT = {
  bg: '#FFFFFF',
  band: '#F4F4F2',
  line: '#E9E7E4',
  text: '#4A3F37',
  muted: '#9A938D',
  faint: '#C9C4BF',
  accent: '#0F7B5F',
  income: '#2E9E4F',
  expense: '#E5484D',
  white: '#FFFFFF',
};

const DARK: typeof LIGHT = {
  bg: '#121212',
  band: '#1E1E1E',
  line: '#2E2E2E',
  text: '#ECE8E3',
  muted: '#A39C95',
  faint: '#615C57',
  accent: '#1FA37E',
  income: '#3DBE63',
  expense: '#F0585C',
  white: '#FFFFFF',
};

export type ThemeName = 'light' | 'dark';

// The colors of the theme in use. `applyTheme` swaps the values in place, so code keeps
// writing `C.text` and gets the right color for the current theme.
export const C = { ...LIGHT };

let current: ThemeName = 'light';
let version = 0;

export function applyTheme(name: ThemeName) {
  current = name;
  Object.assign(C, name === 'dark' ? DARK : LIGHT);
  version++;
}

export function isDark(): boolean {
  return current === 'dark';
}

// Like StyleSheet.create, but the styles are rebuilt after the theme changes.
// Use as: const styles = themed(() => ({ row: { backgroundColor: C.bg } }));
export function themed<T extends Record<string, ViewStyle | TextStyle | ImageStyle>>(factory: () => T): T {
  let built: T | null = null;
  let builtFor = -1;
  return new Proxy({} as object, {
    get(_target, key) {
      if (built == null || builtFor !== version) {
        built = StyleSheet.create(factory()) as T;
        builtFor = version;
      }
      return (built as T)[key as keyof T];
    },
  }) as T;
}

// Choices offered for account and category colors.
export const PALETTE = [
  '#7C3AED',
  '#2563EB',
  '#0891B2',
  '#0F7B5F',
  '#65A30D',
  '#D97706',
  '#EA580C',
  '#E5484D',
  '#DB2777',
  '#6B7280',
];
