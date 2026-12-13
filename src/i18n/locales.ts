export const DEFAULT_LOCALE = 'en' as const;

export interface LocaleInfo {
  code: string;
  /** URL path segment; empty for English (served at the root). */
  slug: string;
  /** English name shown in tooling. */
  label: string;
  /** Native name shown in the language menu. */
  native: string;
  /** Short English abbreviation shown on the header button. */
  short: string;
  /** Value for <html lang>. */
  htmlLang: string;
  /** BCP-47 tag for Intl formatting. */
  intl: string;
}

export const LOCALES: LocaleInfo[] = [
  { code: 'en', slug: '', label: 'English', native: 'English', short: 'EN', htmlLang: 'en', intl: 'en' },
  { code: 'zh-CN', slug: 'zh-cn', label: 'Chinese (Simplified)', native: '简体中文', short: 'ZH-CN', htmlLang: 'zh-CN', intl: 'zh-CN' },
  { code: 'zh-TW', slug: 'zh-tw', label: 'Chinese (Traditional)', native: '繁體中文', short: 'ZH-TW', htmlLang: 'zh-TW', intl: 'zh-TW' },
  { code: 'vi', slug: 'vi', label: 'Vietnamese', native: 'Tiếng Việt', short: 'VI', htmlLang: 'vi', intl: 'vi' },
  { code: 'ja', slug: 'ja', label: 'Japanese', native: '日本語', short: 'JA', htmlLang: 'ja', intl: 'ja' },
  { code: 'ko', slug: 'ko', label: 'Korean', native: '한국어', short: 'KO', htmlLang: 'ko', intl: 'ko' },
  { code: 'es', slug: 'es', label: 'Spanish', native: 'Español', short: 'ES', htmlLang: 'es', intl: 'es' },
  { code: 'it', slug: 'it', label: 'Italian', native: 'Italiano', short: 'IT', htmlLang: 'it', intl: 'it' },
  { code: 'fr', slug: 'fr', label: 'French', native: 'Français', short: 'FR', htmlLang: 'fr', intl: 'fr' },
  { code: 'de', slug: 'de', label: 'German', native: 'Deutsch', short: 'DE', htmlLang: 'de', intl: 'de' },
  { code: 'hi', slug: 'hi', label: 'Hindi', native: 'हिन्दी', short: 'HI', htmlLang: 'hi', intl: 'hi' },
  { code: 'id', slug: 'id', label: 'Indonesian', native: 'Bahasa Indonesia', short: 'ID', htmlLang: 'id', intl: 'id' },
];

export type Locale = (typeof LOCALES)[number]['code'];

export function getLocaleInfo(code: string): LocaleInfo {
  return LOCALES.find((l) => l.code === code) ?? LOCALES[0];
}

export function pathForLocale(code: string): string {
  const info = getLocaleInfo(code);
  return info.slug ? `/${info.slug}/` : '/';
}

/** Reads the locale from the first URL segment (`/zh-cn/...`). */
export function localeFromPath(pathname: string): Locale {
  const first = pathname.split('/').filter(Boolean)[0];
  const match = LOCALES.find((l) => l.slug && l.slug === first);
  return (match?.code ?? DEFAULT_LOCALE) as Locale;
}

const COUNTRY_TO_LOCALE: Record<string, Locale> = {
  CN: 'zh-CN',
  TW: 'zh-TW',
  HK: 'zh-TW',
  MO: 'zh-TW',
  VN: 'vi',
  JP: 'ja',
  KR: 'ko',
  ES: 'es',
  MX: 'es',
  AR: 'es',
  CO: 'es',
  CL: 'es',
  PE: 'es',
  VE: 'es',
  EC: 'es',
  GT: 'es',
  CU: 'es',
  BO: 'es',
  DO: 'es',
  HN: 'es',
  PY: 'es',
  SV: 'es',
  NI: 'es',
  CR: 'es',
  PA: 'es',
  UY: 'es',
  PR: 'es',
  IT: 'it',
  FR: 'fr',
  DE: 'de',
  AT: 'de',
  ID: 'id',
  // Product decision: these countries default to English even when the
  // browser advertises another language. A manual choice still wins.
  IN: 'en',
  CH: 'en',
  CA: 'en',
  BE: 'en',
};

export function localeFromCountry(country: string | undefined): Locale | null {
  if (!country) return null;
  return COUNTRY_TO_LOCALE[country.toUpperCase()] ?? null;
}

export function localeFromLanguageTags(tags: readonly string[]): Locale | null {
  for (const raw of tags) {
    const tag = raw.toLowerCase();
    if (tag.startsWith('zh')) {
      if (tag.includes('tw') || tag.includes('hk') || tag.includes('mo') || tag.includes('hant')) return 'zh-TW';
      return 'zh-CN';
    }
    if (tag.startsWith('vi')) return 'vi';
    if (tag.startsWith('ja')) return 'ja';
    if (tag.startsWith('ko')) return 'ko';
    if (tag.startsWith('es')) return 'es';
    if (tag.startsWith('it')) return 'it';
    if (tag.startsWith('fr')) return 'fr';
    if (tag.startsWith('de')) return 'de';
    if (tag.startsWith('hi')) return 'hi';
    if (tag.startsWith('id')) return 'id';
    if (tag.startsWith('en')) return 'en';
  }
  return null;
}

export const LOCALE_STORAGE_KEY = 'seismoscope-locale';
