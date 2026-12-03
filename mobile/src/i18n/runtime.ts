import { usePreferences } from '../state/preferences';
import { tr } from './tr';
import { en } from './en';
import { uxTr, uxEn } from './ux';
import { extraEn } from './extra';
import type { CatalogShape, Locale } from './types';
export const resources = { tr: { ...tr, ux: uxTr }, en: { ...en, ux: uxEn } };
export const useLocale = () => usePreferences(state => state.locale);
export const currentLocale = () => usePreferences.getState().locale;
export const localeTag = () => currentLocale() === 'en' ? 'en-US' : 'tr-TR';
export function catalog<K extends keyof typeof resources.tr>(group: K): CatalogShape<(typeof resources.tr)[K]> {
  const read = (path: PropertyKey[]): unknown => path.reduce<unknown>((v, key) => typeof v === 'object' && v !== null ? Reflect.get(v, key) : undefined, resources[currentLocale()]);
  const wrap = (path: PropertyKey[]): object => new Proxy(read(path) as object, { get: (_, key) => {
    const value = read([...path, key]); return typeof value === 'object' && value !== null ? wrap([...path, key]) : value;
  } });
  return wrap([group]) as CatalogShape<(typeof resources.tr)[K]>;
}
export const uxCopy = catalog('ux');
const messages = new Map<string, { tr: string; en: string }>();
function collect(t: unknown, e: unknown) {
  if (typeof t === 'string' && typeof e === 'string') { const pair = { tr: t, en: e }; messages.set(t, pair); messages.set(e, pair); }
  else if (t && e && typeof t === 'object' && typeof e === 'object') for (const key of Object.keys(t)) collect(Reflect.get(t, key), Reflect.get(e, key));
}
collect(resources.tr, resources.en);
for (const [trText, enText] of Object.entries(extraEn)) { const pair = { tr: trText, en: enText }; messages.set(trText, pair); messages.set(enText, pair); }
// Only callers with application-owned messages may use this; user names/content bypass it.
export const uiMessage = (value?: string | null): string => value ? messages.get(value)?.[currentLocale()] ?? value : '';
export const uiText = (source: keyof typeof extraEn): string => currentLocale() === 'en' ? extraEn[source] : source;
export const formatNumber = (value: number, options: Intl.NumberFormatOptions = {}) => value.toLocaleString(localeTag(), options);
export const formatDateTime = (value: string | Date) => new Date(value).toLocaleString(localeTag());
export const getCatalog = (locale: Locale) => resources[locale];
