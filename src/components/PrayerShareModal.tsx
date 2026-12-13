import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, ExternalLink, Image as ImageIcon, X } from 'lucide-react';
import type { EarthquakeEvent } from '../types/seismic';
import { useI18n } from '../i18n';
import {
  buildPrayerShareCopy,
  buildXShareUrl,
  generatePrayerShareAssets,
  type PrayerShareAssets,
} from '../utils/prayerCardGenerator';

interface PrayerShareModalProps {
  event: EarthquakeEvent;
  globalTotal: number;
  onClose: () => void;
}

export function PrayerShareModal({ event, globalTotal, onClose }: PrayerShareModalProps) {
  // Freeze the earthquake snapshot for the modal's lifetime: the parent swaps
  // the event object on every 60s poll, which used to reset the share card.
  const { t, locale } = useI18n();
  const [frozenEvent] = useState(event);
  const [frozenTotal] = useState(globalTotal);

  const [assets, setAssets] = useState<PrayerShareAssets | null>(null);
  const [customCopy, setCustomCopy] = useState('');
  const [copiedText, setCopiedText] = useState(false);
  const [copiedImage, setCopiedImage] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [copyImageError, setCopyImageError] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(true);
  const [prepError, setPrepError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  const appUrl =
    typeof window !== 'undefined' ? window.location.origin + window.location.pathname : '';
  // Same earthquake + same day reuses the same card (and share URL).
  const shareId = useMemo(() => buildShareId(frozenEvent, locale), [frozenEvent, locale]);

  useEffect(() => {
    let cancelled = false;
    setPreparing(true);
    setPrepError(null);
    setShareUrl(null);
    setAssets(null);

    const run = async () => {
      pruneShareCache();
      const cacheKey = `${SHARE_CACHE_PREFIX}${shareId}`;

      // 1. Reuse the card cached locally for this event/day.
      const cached = readShareCache(cacheKey);
      if (cached) {
        const restored = await restoreFromShareUrl(cached, frozenEvent, frozenTotal, locale).catch(() => null);
        if (cancelled) return;
        if (restored) {
          setAssets(restored);
          setCustomCopy(restored.shareText);
          setShareUrl(cached);
          setPreparing(false);
          return;
        }
        clearShareCache(cacheKey);
      }

      // 2. Reuse a card already stored on the server for this location/day.
      try {
        const head = await fetch(`/api/share/${encodeURIComponent(shareId)}`);
        if (head.ok) {
          const data = (await head.json()) as { ok?: boolean; url?: string };
          if (data.ok && data.url) {
            const absolute = new URL(data.url, window.location.origin).toString();
            const restored = await restoreFromShareUrl(absolute, frozenEvent, frozenTotal, locale).catch(() => null);
            if (cancelled) return;
            if (restored) {
              setAssets(restored);
              setCustomCopy(restored.shareText);
              setShareUrl(absolute);
              writeShareCache(cacheKey, absolute);
              setPreparing(false);
              return;
            }
          }
        }
      } catch {
        // Fall through and generate a fresh card.
      }

      // 3. Generate a fresh card and upload it under the deterministic id.
      const generated = await generatePrayerShareAssets(frozenEvent, frozenTotal, appUrl, locale);
      if (cancelled) return;
      setAssets(generated);
      setCustomCopy(generated.shareText);
      if (!generated.blob) throw new Error('Image generation failed');

      try {
        const pngBase64 = await blobToBase64(generated.blob);
        const res = await fetch('/api/share', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: shareId,
            title: `M${frozenEvent.magnitude.toFixed(1)} earthquake · ${
              frozenEvent.regionShort || frozenEvent.place
            } — Seismoscope Global`,
            description: generated.shareText,
            pngBase64,
          }),
        });
        if (!res.ok) throw new Error('Upload failed');
        const data = (await res.json()) as { ok?: boolean; url?: string };
        if (!data.ok || !data.url) throw new Error('Upload failed');
        const absolute = new URL(data.url, window.location.origin).toString();
        if (cancelled) return;
        setShareUrl(absolute);
        writeShareCache(cacheKey, absolute);
        setPreparing(false);
      } catch (uploadError) {
        const isLocalPreview =
          window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
        if (!isLocalPreview) throw uploadError;
        // Local preview has no Worker: keep the generated card for inspection.
        setPrepError(t('Share link requires the deployed Worker; card preview is still available.'));
        setPreparing(false);
      }
    };

    run().catch(() => {
      if (cancelled) return;
      setPrepError(t('Could not prepare the share card.'));
      setPreparing(false);
    });

    return () => {
      cancelled = true;
    };
  }, [appUrl, shareId, retryNonce, frozenEvent, frozenTotal]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  // Modal focus management: focus the dialog on open, keep Tab inside it, and
  // restore focus to the opener on close.
  useEffect(() => {
    const node = dialogRef.current;
    const previouslyFocused = document.activeElement as HTMLElement | null;

    const getFocusable = () =>
      node
        ? Array.from(
            node.querySelectorAll<HTMLElement>(
              'button:not([disabled]), [href], textarea, input, select, [tabindex]:not([tabindex="-1"])',
            ),
          ).filter((el) => el.offsetParent !== null)
        : [];

    getFocusable()[0]?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const focusable = getFocusable();
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previouslyFocused?.focus?.();
    };
  }, []);

  const ready = !preparing && !!shareUrl && !!assets;
  const liveXUrl =
    ready && shareUrl
      ? buildXShareUrl(customCopy || assets?.shareText || '', shareUrl)
      : undefined;

  const handleDownloadImage = () => {
    if (!assets?.dataUrl) return;
    const link = document.createElement('a');
    link.href = assets.dataUrl;
    link.download = assets.fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setDownloaded(true);
    window.setTimeout(() => setDownloaded(false), 2600);
  };

  const handleCopyImage = async () => {
    if (!assets?.blob) return;
    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': assets.blob })]);
        setCopiedImage(true);
        setCopyImageError(false);
        window.setTimeout(() => setCopiedImage(false), 2600);
        return;
      }
      setCopyImageError(true);
    } catch {
      setCopyImageError(true);
    }
  };

  const handleCopyText = async () => {
    if (!shareUrl) return;
    const payload = `${customCopy || assets?.shareText || ''}\n${shareUrl}`;
    try {
      await navigator.clipboard.writeText(payload);
      setCopiedText(true);
      window.setTimeout(() => setCopiedText(false), 2400);
    } catch {
      // Clipboard write unavailable in restricted context
    }
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={t('Share earthquake prayer tribute on X')}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#02040a]/80"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[680px] rounded-2xl cmd-panel-dark overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-400/14 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-100">
              {t('Share Prayer Tribute on X')}
            </h2>
            <p className="text-xs text-slate-400 truncate mt-0.5">
              M{event.magnitude.toFixed(1)} · {event.regionShort || event.place}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Close share dialog')}
            className="w-8 h-8 rounded-lg cmd-tile flex items-center justify-center text-slate-400 hover:text-slate-100 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto cmd-scroll space-y-4">
          {/* Generated 16:9 Prayer Tribute Card Preview */}
          <div className="rounded-xl overflow-hidden border border-slate-400/18 bg-[#03060e] aspect-video flex items-center justify-center">
            {assets?.dataUrl ? (
              <img
                src={assets.dataUrl}
                alt={t('Prayer tribute card for {place}', { place: event.regionShort || event.place })}
                className="w-full h-full object-contain block"
              />
            ) : (
              <span className="font-mono text-xs text-slate-500">
                {t('Rendering prayer tribute card...')}
              </span>
            )}
          </div>

          {/* English Prayer Copy & App Link */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="prayer-share-copy"
                className="font-mono text-[11px] uppercase tracking-wider text-slate-400"
              >
                {t('Post Copy & App Link')}
              </label>
              <button
                type="button"
                onClick={handleCopyText}
                className="text-[11px] font-medium text-cyan-300 hover:text-cyan-200 flex items-center gap-1 cursor-pointer"
              >
                {copiedText ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedText ? t('Copied') : t('Copy text + link')}</span>
              </button>
            </div>
            <textarea
              id="prayer-share-copy"
              rows={3}
              value={customCopy}
              onChange={(e) => setCustomCopy(e.target.value)}
              className="w-full rounded-xl bg-[#04070f] border border-slate-400/16 px-3.5 py-2.5 text-xs leading-relaxed text-slate-100 focus:outline-none focus:border-amber-300/45 resize-none"
            />
            <div className="font-mono text-[11px] text-slate-400 truncate">
              {t('Link included:')} <span className="text-slate-300">{shareUrl ?? t('Preparing share card…')}</span>
            </div>
          </div>

          {/* Action Row */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleDownloadImage}
                disabled={!assets?.dataUrl}
                className="h-9 px-3.5 rounded-lg cmd-tile text-xs font-medium text-slate-200 hover:text-white hover:border-slate-300/35 flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40"
              >
                {downloaded ? (
                  <Check className="w-3.5 h-3.5 text-emerald-300" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>{downloaded ? t('Saved PNG') : t('Download Image')}</span>
              </button>

              <button
                type="button"
                onClick={handleCopyImage}
                disabled={!assets?.blob}
                className="h-9 px-3.5 rounded-lg cmd-tile text-xs font-medium text-slate-200 hover:text-white hover:border-slate-300/35 flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40"
              >
                {copiedImage ? (
                  <Check className="w-3.5 h-3.5 text-emerald-300" />
                ) : (
                  <ImageIcon className="w-3.5 h-3.5" />
                )}
                <span>{copiedImage ? t('Image Copied') : t('Copy Image')}</span>
              </button>
            </div>

            {ready && liveXUrl ? (
              <a
                href={liveXUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="h-9 px-4 rounded-lg bg-slate-100 hover:bg-white text-slate-950 text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <XLogoSvg />
                <span>{t('Share on X')}</span>
                <ExternalLink className="w-3.5 h-3.5 opacity-70" />
              </a>
            ) : (
              <span
                aria-disabled="true"
                className="h-9 px-4 rounded-lg bg-slate-100/50 text-slate-950/60 text-xs font-semibold flex items-center gap-2 whitespace-nowrap cursor-not-allowed"
              >
                <XLogoSvg />
                <span>{prepError ? t('Share unavailable') : t('Preparing card…')}</span>
              </span>
            )}
          </div>

          {prepError && (
            <div className="flex items-center gap-2 text-[11px] text-amber-300">
              <span>{prepError}</span>
              <button
                type="button"
                onClick={() => setRetryNonce((n) => n + 1)}
                className="underline underline-offset-2 hover:text-amber-200 cursor-pointer"
              >
                {t('Retry')}
              </button>
            </div>
          )}

          <p className="text-[11px] text-slate-400 leading-relaxed">
            {copyImageError
              ? t('Your browser blocked direct image clipboard copy — click Download Image and attach the PNG to your X post.')
              : t('Tip: Download or Copy the image above, then paste or attach it directly inside the X composer alongside your pre-filled text and link.')}
          </p>
        </div>
      </div>
    </div>
  );
}

function XLogoSvg() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : '');
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

const SHARE_CACHE_PREFIX = 'seismoscope_share_v1_';
const SHARE_CACHE_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;

function shortHash(value: string): string {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

/** Deterministic per-event, per-day share id so the same quake reuses one card. */
function buildShareId(event: EarthquakeEvent, locale: string): string {
  const now = new Date();
  const dateKey = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
    now.getDate(),
  ).padStart(2, '0')}`;
  const location = (event.regionShort || event.place)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 40);
  // The rendered card is localized, so the cache key must include the locale;
  // otherwise the first visitor's language would be served to everyone.
  return `d${dateKey}-${location || 'event'}-${shortHash(`${event.id}:${dateKey}:${locale}`)}`;
}

/** Drops cached share entries older than a few days. */
function pruneShareCache(): void {
  try {
    const now = Date.now();
    const stale: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key || !key.startsWith(SHARE_CACHE_PREFIX)) continue;
      try {
        const parsed = JSON.parse(window.localStorage.getItem(key) || '{}') as { at?: unknown };
        if (typeof parsed.at !== 'number' || now - parsed.at > SHARE_CACHE_MAX_AGE_MS) {
          stale.push(key);
        }
      } catch {
        stale.push(key);
      }
    }
    stale.forEach((key) => window.localStorage.removeItem(key));
  } catch {
    // Ignore storage failures.
  }
}

function readShareCache(key: string): string | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { url?: unknown };
    return typeof parsed.url === 'string' ? parsed.url : null;
  } catch {
    return null;
  }
}

function writeShareCache(key: string, url: string): void {
  try {
    window.localStorage.setItem(key, JSON.stringify({ url, at: Date.now() }));
  } catch {
    // Ignore quota / private-mode failures.
  }
}

function clearShareCache(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore.
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function buildShareFileName(event: EarthquakeEvent): string {
  const slug = (event.regionShort || 'earthquake')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 32);
  return `seismoscope-prayer-m${event.magnitude.toFixed(1)}-${slug || 'vigil'}.png`;
}

/** Rebuilds the modal's preview assets from the stored share PNG. */
async function restoreFromShareUrl(
  url: string,
  event: EarthquakeEvent,
  globalTotal: number,
  locale = 'en',
): Promise<PrayerShareAssets> {
  const match = url.match(/\/s\/([^/?#]+)/);
  if (!match) throw new Error('Invalid share URL');
  const imageUrl = new URL(`/og/${match[1]}.png`, window.location.origin).toString();
  const res = await fetch(imageUrl);
  if (!res.ok) throw new Error('Share image missing');
  const blob = await res.blob();
  const dataUrl = await blobToDataUrl(blob);
  const shareText = buildPrayerShareCopy(event, globalTotal, locale);
  return {
    dataUrl,
    blob,
    shareText,
    shareUrl: url,
    xIntentUrl: buildXShareUrl(shareText, url),
    fileName: buildShareFileName(event),
  };
}
