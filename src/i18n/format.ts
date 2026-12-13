const relativeFormats = new Map<string, Intl.RelativeTimeFormat>();

function relativeFormat(locale: string): Intl.RelativeTimeFormat {
  let rtf = relativeFormats.get(locale);
  if (!rtf) {
    rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
    relativeFormats.set(locale, rtf);
  }
  return rtf;
}

/** Locale-aware relative time, e.g. "5 minutes ago" / "5 分钟前". */
export function formatRelative(locale: string, timeMs: number, nowMs: number): string {
  const diffSeconds = Math.round((timeMs - nowMs) / 1000);
  const abs = Math.abs(diffSeconds);
  const rtf = relativeFormat(locale);

  if (abs < 60) return rtf.format(diffSeconds, 'second');
  if (abs < 3600) return rtf.format(Math.round(diffSeconds / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diffSeconds / 3600), 'hour');
  return rtf.format(Math.round(diffSeconds / 86400), 'day');
}
