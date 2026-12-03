import { useColorScheme } from 'react-native';
import { usePreferences } from '../state/preferences';
import { palettes, type ThemeColors } from './tokens';

export function useAppTheme() {
  const system = useColorScheme();
  const preference = usePreferences((state) => state.theme);
  const scheme = preference === 'system' ? (system ?? 'light') : preference;
  return { colors: palettes[scheme] as ThemeColors, dark: scheme === 'dark', scheme };
}
