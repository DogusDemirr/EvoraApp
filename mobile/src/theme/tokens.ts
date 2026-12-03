import type { TextStyle, ViewStyle } from 'react-native';
export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, section: 40 } as const;
export const radius = { sm: 10, md: 16, lg: 24, xl: 32, pill: 999 } as const;
export const typography = {
  display: { fontSize: 40, lineHeight: 48, fontWeight: '700', letterSpacing: -1.5 },
  title: { fontSize: 28, lineHeight: 36, fontWeight: '700', letterSpacing: -0.6 },
  heading: { fontSize: 20, lineHeight: 28, fontWeight: '600', letterSpacing: -0.3 },
  body: { fontSize: 16, lineHeight: 24, fontWeight: '400' },
  label: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
  caption: { fontSize: 12, lineHeight: 18, fontWeight: '500' },
  eyebrow: { fontSize: 11, lineHeight: 18, fontWeight: '700', letterSpacing: 1.8 },
} satisfies Record<string, TextStyle>;
export const palettes = {
  light: {
    background: '#F3F7F6', surface: '#FFFFFF', raised: '#E9F1EF', text: '#14283D', secondary: '#526575',
    accent: '#087369', accentSoft: '#DDF2EC', onAccent: '#FFFFFF', border: '#D4E2DF', controlBorder: '#71877F',
    danger: '#AD303B', dangerSoft: '#FCE9EB', warning: '#81541C', warningSoft: '#FFF0D9',
    hero: '#14283D', onHero: '#F4F8FA', heroMuted: '#BDD1D9', decorative: '#0D9488', scrim: '#081824AA',
  },
  dark: {
    background: '#0D1926', surface: '#172A3B', raised: '#20364A', text: '#EEF6F5', secondary: '#B1C5CF',
    accent: '#64D9C8', accentSoft: '#153E40', onAccent: '#092C2B', border: '#344C5E', controlBorder: '#73909F',
    danger: '#FFADB5', dangerSoft: '#482C39', warning: '#F1C77E', warningSoft: '#3C362C',
    hero: '#203B51', onHero: '#F4F8FA', heroMuted: '#BDD1D9', decorative: '#0D9488', scrim: '#000000BB',
  },
} as const;
export type ThemeColors = { [Key in keyof typeof palettes.light]: string };
export const shadows: Record<'card' | 'none', ViewStyle> = {
  card: { shadowColor: '#14283D', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.05, shadowRadius: 16, elevation: 2 },
  none: { elevation: 0, shadowOpacity: 0 },
};
