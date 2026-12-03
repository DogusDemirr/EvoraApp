import * as SecureStore from 'expo-secure-store';
import { getLocales } from 'expo-localization';
import { act } from '@testing-library/react-native';
import { resources, currentLocale, formatNumber, localeTag, uiMessage } from '../src/i18n/runtime';
import { deviceLocale, loadLanguagePreference, refreshDeviceLocale, setLanguagePreference, supportedLocale, usePreferences } from '../src/state/preferences';
import { getGreeting } from '../src/greeting/greeting';
import { authenticated, testSystem } from './auth-fixture';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createSourceFile, forEachChild, isStringLiteral, ScriptTarget, type Node } from 'typescript';
import { extraEn } from '../src/i18n/extra';
function leaves(value: unknown, prefix = ''): string[] {
  if (typeof value === 'string' || typeof value === 'function') return [prefix];
  return value && typeof value === 'object' ? Object.entries(value).flatMap(([key, v]) => leaves(v, prefix + '.' + key)) : [];
}
afterEach(() => { jest.mocked(SecureStore.getItemAsync).mockResolvedValue(null); jest.mocked(getLocales).mockReturnValue([{ ...getLocales()[0], languageCode: 'tr', languageTag: 'tr-TR' }]); });
it('requires exactly the same leaf translation keys in Turkish and English, including nested errors and guide steps', () => {
  expect(leaves(resources.en).sort()).toEqual(leaves(resources.tr).sort());
  const nonempty = (v: unknown): boolean => typeof v === 'string' ? !!v.trim() : typeof v === 'function' || !!v && typeof v === 'object' && Object.values(v).every(nonempty);
  expect(nonempty(resources.en)).toBe(true); expect(nonempty(resources.tr)).toBe(true);
});
it('covers every existing Turkish auth/config/storage error message without changing auth control flow', () => {
  for (const name of ['config', 'errors', 'hooks', 'session', 'storageDeadline', 'system']) {
    const source = createSourceFile(name, readFileSync(resolve(`src/auth/${name}.ts`), 'utf8'), ScriptTarget.Latest, true);
    const walk = (node: Node) => { if (isStringLiteral(node) && /[çğıöşüÇĞİÖŞÜ]/.test(node.text)) expect(extraEn[node.text]).toEqual(expect.any(String)); forEachChild(node, walk); };
    walk(source);
  }
});
it.each([['en', 'en'], ['en-GB', 'en'], ['tr-TR', 'tr'], ['fr', 'tr'], [undefined, 'tr']])('resolves supported device code %s to %s', (value, expected) => expect(supportedLocale(value)).toBe(expected));
it('uses device language when no preference exists and falls back to Turkish for unsupported locales', async () => {
  jest.mocked(getLocales).mockReturnValue([{ ...getLocales()[0], languageCode: 'en', languageTag: 'en-US' }]); expect(deviceLocale()).toBe('en');
  await loadLanguagePreference(); expect(currentLocale()).toBe('en');
  jest.mocked(getLocales).mockReturnValue([{ ...getLocales()[0], languageCode: 'fr', languageTag: 'fr-FR' }]); refreshDeviceLocale(); expect(currentLocale()).toBe('tr');
});
it('saves only the language code under a separate device key and restores it on restart', async () => {
  const set = jest.spyOn(SecureStore, 'setItemAsync').mockResolvedValue(); await setLanguagePreference('en');
  expect(set).toHaveBeenCalledWith('evora.preferences.language.v1', 'en');
  usePreferences.setState({ locale: 'tr', languagePreference: null }); jest.mocked(SecureStore.getItemAsync).mockResolvedValue('en');
  await loadLanguagePreference(); expect(currentLocale()).toBe('en'); expect(usePreferences.getState().languagePreference).toBe('en');
});
it('a delayed preference restore cannot overwrite a newer explicit user choice', async () => {
  let resolve!: (value: string | null) => void; jest.mocked(SecureStore.getItemAsync).mockImplementationOnce(() => new Promise(r => { resolve = r; }));
  const restore = loadLanguagePreference(); await setLanguagePreference('en'); resolve('tr'); await restore; expect(currentLocale()).toBe('en');
});
it('language is a device preference and survives account logout without holding identity data', async () => {
  await authenticated(); await setLanguagePreference('en'); await testSystem.session.logout(); expect(currentLocale()).toBe('en');
  expect(usePreferences.getState().languagePreference).toBe('en');
});
it('a failed preference write leaves the UI responsive and reports that persistence is unconfirmed', async () => {
  jest.mocked(SecureStore.setItemAsync).mockRejectedValueOnce(new Error('test native failure'));
  await setLanguagePreference('en'); expect(currentLocale()).toBe('en'); expect(usePreferences.getState().languageError).toBe(true);
});
it.each(['tr', 'en'] as const)('%s formats numbers and application-owned errors without translating user content', async locale => {
  await act(async () => usePreferences.setState({ locale })); expect(localeTag()).toBe(locale === 'tr' ? 'tr-TR' : 'en-US');
  expect(formatNumber(1234.5)).toBe(locale === 'tr' ? '1.234,5' : '1,234.5');
  expect(uiMessage(resources.tr.auth.incorrectCredentials)).toBe(resources[locale].auth.incorrectCredentials);
});
it.each([[5, 'Good morning'], [11, 'Good afternoon'], [18, 'Good evening'], [22, 'Good night']])('English local-time greeting at %s preserves the user name', (hour, salutation) => {
  usePreferences.setState({ locale: 'en' }); expect(getGreeting(new Date(2026, 11, 2, Number(hour)), 'Doğuş Çelik')).toBe(`${salutation}, Doğuş!`);
});
