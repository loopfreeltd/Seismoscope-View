import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  type ReactNode,
} from 'react';
import { DEFAULT_LOCALE, getLocaleInfo, type Locale, type LocaleInfo } from './locales';

type Messages = Record<string, string>;

const cache = new Map<string, Messages>();

export async function loadMessages(locale: string): Promise<void> {
  if (locale === DEFAULT_LOCALE || cache.has(locale)) return;
  const mod = await import(`./messages/${locale}.ts`);
  cache.set(locale, (mod.default ?? mod) as Messages);
}

export type TranslateParams = Record<string, string | number>;

export function translate(locale: string, key: string, params?: TranslateParams): string {
  const template = cache.get(locale)?.[key] ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}

interface I18nContextValue {
  locale: Locale;
  info: LocaleInfo;
  t: (key: string, params?: TranslateParams) => string;
  formatNumber: (value: number) => string;
}

const I18nContext = createContext<I18nContextValue>({
  locale: DEFAULT_LOCALE,
  info: getLocaleInfo(DEFAULT_LOCALE),
  t: (key, params) => translate(DEFAULT_LOCALE, key, params),
  formatNumber: (value) => String(value),
});

export function I18nProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  const value = useMemo<I18nContextValue>(() => {
    const info = getLocaleInfo(locale);
    const numberFormat = new Intl.NumberFormat(info.intl);
    return {
      locale,
      info,
      t: (key, params) => translate(locale, key, params),
      formatNumber: (value) => numberFormat.format(value),
    };
  }, [locale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}

export function useT() {
  const { t } = useI18n();
  return useCallback((key: string, params?: TranslateParams) => t(key, params), [t]);
}
