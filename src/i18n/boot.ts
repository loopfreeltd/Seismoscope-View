import {
  DEFAULT_LOCALE,
  LOCALES,
  LOCALE_STORAGE_KEY,
  localeFromCountry,
  localeFromLanguageTags,
  localeFromPath,
  pathForLocale,
  type Locale,
} from './locales';

export function isMobileViewport(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches;
}

function isValidLocale(code: string): code is Locale {
  return LOCALES.some((locale) => locale.code === code);
}

export function readManualLocale(): string | null {
  try {
    return window.localStorage.getItem(LOCALE_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function rememberLocale(locale: string): void {
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Ignore storage failures (private mode).
  }
}

function forgetManualLocale(): void {
  try {
    window.localStorage.removeItem(LOCALE_STORAGE_KEY);
  } catch {
    // Ignore storage failures.
  }
}

/** Clears the stored choice only when it points at the locale that just failed. */
export function forgetManualLocaleIf(locale: string): void {
  if (readManualLocale() === locale) forgetManualLocale();
}

const LOCALE_FALLBACK_KEY = 'seismoscope-locale-fallback';
const LOCALE_FALLBACK_TTL_MS = 30 * 60 * 1000;

/**
 * A failed locale chunk must not be retried forever: without this flag the
 * root page re-detects the same language and redirects back into the failure.
 * The flag suppresses automatic detection for a short window; explicit
 * language URLs and valid manual choices still work, and a successful locale
 * load clears it.
 */
export function hasAutoLocaleFallback(): boolean {
  try {
    const raw = window.sessionStorage.getItem(LOCALE_FALLBACK_KEY);
    if (!raw) return false;
    const at = Number(raw);
    if (!Number.isFinite(at) || Date.now() - at > LOCALE_FALLBACK_TTL_MS) {
      window.sessionStorage.removeItem(LOCALE_FALLBACK_KEY);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function markAutoLocaleFallback(): void {
  try {
    window.sessionStorage.setItem(LOCALE_FALLBACK_KEY, String(Date.now()));
  } catch {
    // Ignore storage failures; main.tsx also falls back in place without reload.
  }
}

export function clearAutoLocaleFallback(): void {
  try {
    window.sessionStorage.removeItem(LOCALE_FALLBACK_KEY);
  } catch {
    // Ignore storage failures.
  }
}

export function readCountry(): string | undefined {
  if (typeof document === 'undefined') return undefined;
  return document.querySelector('meta[name="cf-ipcountry"]')?.getAttribute('content') ?? undefined;
}

/**
 * Locale for this page load:
 * - an explicit language URL always wins (except mobile, which redirects below)
 * - otherwise a valid manual choice (including English) wins
 * - otherwise IP country > Accept-Language > English
 * - mobile always renders English
 */
export function resolveBootLocale(): Locale {
  const pathLocale = localeFromPath(window.location.pathname);
  const onLanguagePath = window.location.pathname !== '/' && pathLocale !== DEFAULT_LOCALE;
  if (onLanguagePath && !isMobileViewport()) return pathLocale;

  // Mobile is English-only for now, regardless of a manual desktop choice.
  if (isMobileViewport()) return DEFAULT_LOCALE;

  const manual = readManualLocale();
  if (manual) {
    if (isValidLocale(manual)) return manual;
    // Stale/legacy/invalid value: clear it so it cannot cause a redirect loop.
    forgetManualLocale();
  }

  // After a chunk failure, stay on English instead of auto-detecting the same
  // broken locale again. Explicit paths and manual choices above still win.
  if (hasAutoLocaleFallback()) return DEFAULT_LOCALE;

  const fromCountry = localeFromCountry(readCountry());
  if (fromCountry) return fromCountry;

  const fromLanguage = localeFromLanguageTags(navigator.languages ?? [navigator.language]);
  return (fromLanguage ?? DEFAULT_LOCALE) as Locale;
}

/**
 * On the English root, move first-time/mapped visitors to their language URL.
 * Only redirects when the target is a real language path, and keeps query/hash.
 */
export function maybeRedirectToLocale(locale: Locale): boolean {
  if (window.location.pathname !== '/') return false;
  if (isMobileViewport()) return false;
  const target = pathForLocale(locale);
  if (target === '/') return false;
  window.location.replace(target + window.location.search + window.location.hash);
  return true;
}
