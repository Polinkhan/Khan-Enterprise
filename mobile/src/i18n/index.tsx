import { createContext, useContext, useMemo } from 'react';
import { formatTaka, toBanglaDigits, type Lang } from '@/domain/money';
import { formatQty } from '@/domain/quantity';
import { strings, type StringKey } from './strings';

export type { Lang } from '@/domain/money';
export type { StringKey } from './strings';
export const DEFAULT_LANG: Lang = 'en';
export const LANG_NAMES: Record<Lang, string> = { en: 'English', bn: 'বাংলা' };

export function translate(lang: Lang, key: StringKey, vars?: Record<string, string | number>): string {
  let s: string = strings[key][lang];
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

/** Error messages from the data layer are written "বাংলা / English"; pick the right half. */
export function localizeError(lang: Lang, e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  const i = msg.indexOf(' / ');
  if (i < 0) return msg;
  return lang === 'bn' ? msg.slice(0, i) : msg.slice(i + 3);
}

export const LangContext = createContext<Lang>(DEFAULT_LANG);
export const useLang = () => useContext(LangContext);

/** Everything a screen needs to speak the current language. */
export function useI18n() {
  const lang = useLang();
  return useMemo(() => {
    const digits = (s: string | number) => (lang === 'bn' ? toBanglaDigits(String(s)) : String(s));
    return {
      lang,
      t: (key: StringKey, vars?: Record<string, string | number>) => translate(lang, key, vars),
      money: (poisha: number) => formatTaka(poisha, lang),
      digits,
      qty: (n: number) => digits(formatQty(n)),
      /** dd/mm/yyyy from a yyyy-mm-dd business date */
      day: (isoDate: string) => digits(isoDate.split('-').reverse().join('/')),
      err: (e: unknown) => localizeError(lang, e),
      unitName: (u: { name_bn?: string | null; name_en?: string | null }) =>
        (lang === 'bn' ? u.name_bn : u.name_en) ?? u.name_en ?? u.name_bn ?? '',
    };
  }, [lang]);
}
