import { create } from 'zustand';
import { getLocales } from 'expo-localization';
import * as SecureStore from 'expo-secure-store';
import type { Locale } from '../i18n/types';

export type ThemePreference = 'system' | 'light' | 'dark';
type Preferences = {
  theme: ThemePreference;
  locale: Locale;
  languagePreference: Locale | null;
  languageError: boolean;
  setTheme: (theme: ThemePreference) => void;
};

export const usePreferences = create<Preferences>((set) => ({
  theme: 'system',
  locale: deviceLocale(), languagePreference: null, languageError: false,
  setTheme: (theme) => set({ theme }),
}));

export function supportedLocale(code?: string | null): Locale { return code?.toLowerCase().split(/[-_]/)[0] === 'en' ? 'en' : 'tr'; }
export function deviceLocale(): Locale { try { return supportedLocale(getLocales()[0]?.languageCode); } catch { return 'tr'; } }
const key = 'evora.preferences.language.v1';
let generation = 0; let writes: Promise<unknown> = Promise.resolve();
async function bounded<T>(operation: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try { return await Promise.race([operation, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('language-storage')), 1500); })]); }
  finally { clearTimeout(timer); }
}
export async function loadLanguagePreference() {
  const started = generation;
  try {
    const stored = await bounded(SecureStore.getItemAsync(key));
    if (started !== generation) return;
    const preference = stored === 'tr' || stored === 'en' ? stored : null;
    usePreferences.setState({ locale: preference ?? deviceLocale(), languagePreference: preference, languageError: false });
  } catch { if (started === generation) usePreferences.setState({ languageError: true }); }
}
export async function setLanguagePreference(locale: Locale) {
  const started = ++generation;
  usePreferences.setState({ locale, languagePreference: locale, languageError: false });
  const operation = writes.then(() => SecureStore.setItemAsync(key, locale));
  writes = operation.catch(() => undefined);
  try { await bounded(operation); } catch { if (started === generation) usePreferences.setState({ languageError: true }); }
}
export function refreshDeviceLocale() { if (!usePreferences.getState().languagePreference) usePreferences.setState({ locale: deviceLocale() }); }
