/**
 * Cloudflare Worker entrypoint serving:
 *   - GET  /api/candles?eventId=<id>  -> Read global & per-event lit candle counts
 *   - POST /api/candles               -> Light a white candle (enforces 1/event & 1/day per user)
 *   - POST /api/share                 -> Store a generated prayer card + its OG metadata
 *   - GET  /s/<id>                    -> HTML with event-specific Open Graph tags (X card)
 *   - GET  /og/<id>.png               -> The stored prayer card image
 *   - All other routes                -> Static Vite SPA assets via env.ASSETS
 */

interface KVNamespaceLike {
  get(key: string): Promise<string | null>;
  get(key: string, type: 'arrayBuffer'): Promise<ArrayBuffer | null>;
  put(key: string, value: string | ArrayBuffer, options?: { expirationTtl?: number }): Promise<void>;
}

interface AssetsFetcher {
  fetch(request: Request): Promise<Response>;
}

interface DurableObjectStubLike {
  fetch(request: Request): Promise<Response>;
}

interface DurableObjectNamespaceLike {
  idFromName(name: string): string;
  get(id: string): DurableObjectStubLike;
}

interface DurableObjectStorageLike {
  get<T>(key: string): Promise<T | undefined>;
  put<T>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<boolean>;
  list<T>(): Promise<Map<string, T>>;
  getAlarm(): Promise<number | null>;
  setAlarm(timestamp: number): Promise<void>;
}

interface DurableObjectStateLike {
  storage: DurableObjectStorageLike;
}

interface VersionMetadata {
  id?: string;
  tag?: string;
  timestamp?: string;
}

interface WorkerEnv {
  ASSETS: AssetsFetcher;
  CANDLES_KV?: KVNamespaceLike;
  CANDLE_COUNTER?: DurableObjectNamespaceLike;
  CF_VERSION_METADATA?: VersionMetadata;
}

const GLOBAL_TOTAL_KEY = 'candles:global_total';
const DAY_TTL_SECONDS = 36 * 60 * 60; // 36 hours to cover global timezone edges
const EVENT_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
const EVENT_ID_PATTERN = /^[a-zA-Z0-9._:-]{1,128}$/;
const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const SHARE_ID_PATTERN = /^[a-zA-Z0-9._:-]{1,160}$/;
const SHARE_TTL_SECONDS = 90 * 24 * 60 * 60; // 90 days
const MAX_SHARE_PNG_BYTES = 3 * 1024 * 1024;
const MAX_SHARE_BODY_BYTES = 5 * 1024 * 1024;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const DEFAULT_OG_TITLE = 'Seismoscope Global — Real-Time Earthquake Monitoring';
const DEFAULT_OG_DESCRIPTION =
  'Real-time global earthquake monitoring command center with 8K 3D Earth visualization, USGS telemetry, live waveform analysis, and global seismic vigil.';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function getUtcDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

async function computeVisitorHash(request: Request): Promise<string> {
  // Trust only Cloudflare's connecting IP; X-Forwarded-For is client-controlled.
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const ua = request.headers.get('User-Agent') ?? '';
  const data = new TextEncoder().encode(`seismoscope-vigil-v1:${ip}:${ua.slice(0, 120)}`);
  const hashBuf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuf))
    .slice(0, 16)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function readCount(kv: KVNamespaceLike, key: string): Promise<number> {
  const raw = await kv.get(key);
  if (!raw) return 0;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

/**
 * Best-effort per-IP rate limit (KV counters are not atomic, but they still
 * raise the cost of scripted abuse substantially).
 */
async function isRateLimited(
  env: WorkerEnv,
  bucket: string,
  limit: number,
  windowSeconds: number,
): Promise<boolean> {
  if (!env.CANDLES_KV) return false;
  const slot = Math.floor(Date.now() / (windowSeconds * 1000));
  const key = `rl:${bucket}:${slot}`;
  const raw = await env.CANDLES_KV.get(key);
  const used = raw ? Number.parseInt(raw, 10) || 0 : 0;
  if (used >= limit) return true;
  await env.CANDLES_KV.put(key, String(used + 1), { expirationTtl: windowSeconds * 2 });
  return false;
}

async function handleGetCandles(request: Request, env: WorkerEnv): Promise<Response> {
  if (!env.CANDLES_KV) {
    return jsonResponse({
      storage: 'unconfigured',
      globalTotal: 0,
      eventCount: 0,
      hasLitToday: false,
      hasLitThisEvent: false,
    });
  }

  const url = new URL(request.url);
  const eventId = (url.searchParams.get('eventId') ?? '').trim();
  const requestedDate = (url.searchParams.get('dateKey') ?? '').trim();
  const dateKey = DATE_KEY_PATTERN.test(requestedDate) ? requestedDate : getUtcDateKey();

  const validEvent = EVENT_ID_PATTERN.test(eventId);
  const visitorHash = await computeVisitorHash(request);

  const [globalTotal, eventCount, litTodayMarker, litEventMarker] = await Promise.all([
    readCount(env.CANDLES_KV, GLOBAL_TOTAL_KEY),
    validEvent ? readCount(env.CANDLES_KV, `candles:event:${eventId}`) : Promise.resolve(0),
    env.CANDLES_KV.get(`lit:day:${dateKey}:${visitorHash}`),
    validEvent
      ? env.CANDLES_KV.get(`lit:event:${eventId}:${visitorHash}`)
      : Promise.resolve(null),
  ]);

  return jsonResponse({
    storage: 'kv',
    globalTotal,
    eventCount,
    hasLitToday: litTodayMarker !== null,
    hasLitThisEvent: litEventMarker !== null,
  });
}

async function handlePostCandle(request: Request, env: WorkerEnv): Promise<Response> {
  if (!env.CANDLES_KV) {
    return jsonResponse(
      {
        ok: false,
        storage: 'unconfigured',
        globalTotal: 0,
        eventCount: 0,
      },
      200,
    );
  }

  const clientIp = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  if (await isRateLimited(env, `candle:${clientIp}`, 30, 3600)) {
    return jsonResponse({ ok: false, error: 'Too many requests' }, 429);
  }

  let payload: { eventId?: unknown; dateKey?: unknown };
  try {
    payload = (await request.json()) as { eventId?: unknown; dateKey?: unknown };
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON payload' }, 400);
  }

  const eventId = typeof payload.eventId === 'string' ? payload.eventId.trim() : '';
  if (!EVENT_ID_PATTERN.test(eventId)) {
    return jsonResponse({ ok: false, error: 'Invalid eventId' }, 400);
  }

  // Always key the daily limit on the server's UTC date; never trust the client.
  const dateKey = getUtcDateKey();

  const visitorHash = await computeVisitorHash(request);
  const dayKey = `lit:day:${dateKey}:${visitorHash}`;
  const eventUserKey = `lit:event:${eventId}:${visitorHash}`;
  const eventCountKey = `candles:event:${eventId}`;

  const [existingEventLit, existingDayLit, currentGlobal, currentEventCount] = await Promise.all([
    env.CANDLES_KV.get(eventUserKey),
    env.CANDLES_KV.get(dayKey),
    readCount(env.CANDLES_KV, GLOBAL_TOTAL_KEY),
    readCount(env.CANDLES_KV, eventCountKey),
  ]);

  if (existingEventLit !== null) {
    return jsonResponse(
      {
        ok: false,
        blockReason: 'already-lit-event',
        globalTotal: currentGlobal,
        eventCount: currentEventCount,
      },
      409,
    );
  }

  if (existingDayLit !== null) {
    return jsonResponse(
      {
        ok: false,
        blockReason: 'already-lit-today',
        globalTotal: currentGlobal,
        eventCount: currentEventCount,
      },
      429,
    );
  }

  const nextGlobal = currentGlobal + 1;
  const nextEventCount = currentEventCount + 1;

  await Promise.all([
    env.CANDLES_KV.put(GLOBAL_TOTAL_KEY, String(nextGlobal)),
    env.CANDLES_KV.put(eventCountKey, String(nextEventCount)),
    env.CANDLES_KV.put(dayKey, eventId, { expirationTtl: DAY_TTL_SECONDS }),
    env.CANDLES_KV.put(eventUserKey, dateKey, { expirationTtl: EVENT_TTL_SECONDS }),
  ]);

  return jsonResponse({
    ok: true,
    storage: 'kv',
    globalTotal: nextGlobal,
    eventCount: nextEventCount,
  });
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

const GITHUB_URL = 'https://github.com/loopfreeltd/Seismoscope-View';
// Canonical origin must never follow the request scheme: the apex answers
// plain HTTP with 200 today, which would otherwise emit http:// canonicals.
const SITE_ORIGIN = 'https://seismoscope.live';

import { LOCALES, getLocaleInfo } from '../src/i18n/locales';
import { SITE_META } from '../src/i18n/meta';
import type { PagesModule } from './pages/types';
import PAGES_EN from './pages/en';
import PAGES_ZH_CN from './pages/zh-CN';
import PAGES_ZH_TW from './pages/zh-TW';
import PAGES_VI from './pages/vi';
import PAGES_JA from './pages/ja';
import PAGES_KO from './pages/ko';
import PAGES_ES from './pages/es';
import PAGES_IT from './pages/it';
import PAGES_FR from './pages/fr';
import PAGES_DE from './pages/de';
import PAGES_HI from './pages/hi';
import PAGES_ID from './pages/id';

const PAGES: Record<string, PagesModule> = {
  en: PAGES_EN,
  'zh-CN': PAGES_ZH_CN,
  'zh-TW': PAGES_ZH_TW,
  vi: PAGES_VI,
  ja: PAGES_JA,
  ko: PAGES_KO,
  es: PAGES_ES,
  it: PAGES_IT,
  fr: PAGES_FR,
  de: PAGES_DE,
  hi: PAGES_HI,
  id: PAGES_ID,
};

type PageKey = 'about' | 'dataSources' | 'howToRead';

const PAGE_PATH_TO_KEY: Record<string, PageKey> = {
  '/about': 'about',
  '/data-sources': 'dataSources',
  '/how-to-read': 'howToRead',
};

const PAGE_KEY_TO_PATH: Record<PageKey, string> = {
  about: 'about',
  dataSources: 'data-sources',
  howToRead: 'how-to-read',
};

function renderSitePage(origin: string, localeCode: string, pageKey: PageKey): Response {
  const info = getLocaleInfo(localeCode);
  const pages = PAGES[info.code] ?? PAGES_EN;
  const pathSegment = PAGE_KEY_TO_PATH[pageKey];
  const base = info.slug ? `/${info.slug}` : '';
  const canonical = `${origin}${base}/${pathSegment}`;
  const alternates =
    LOCALES.map(
      (l) =>
        `<link rel="alternate" hreflang="${l.htmlLang}" href="${origin}${l.slug ? `/${l.slug}` : ''}/${pathSegment}" />`,
    ).join('\n    ') + `\n    <link rel="alternate" hreflang="x-default" href="${origin}/${pathSegment}" />`;
  const meta = pages.meta[pageKey];

  return new Response(
    renderContentPage({
      title: meta.title,
      description: meta.description,
      canonical,
      image: `${origin}/og-image.png`,
      imageWidth: 1200,
      imageHeight: 630,
      body: pages[pageKey],
      lang: info.htmlLang,
      ogLocale: (SITE_META[info.code] ?? SITE_META.en).ogLocale,
      chrome: pages.chrome,
      base,
      alternates,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: meta.title,
        description: meta.description,
        url: canonical,
        inLanguage: info.htmlLang,
        isPartOf: {
          '@type': 'WebSite',
          name: 'Seismoscope Global',
          url: `${origin}/`,
        },
      },
    }),
    {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      },
    },
  );
}

/** Pre-hydration copy shown on localized shells before React mounts. */
const BOOT_COPY: Record<
  string,
  { loading: string; failed: string; timeout: string; jsRequired: string }
> = {
  'zh-CN': {
    loading: '正在加载 Seismoscope…',
    failed: '加载失败',
    timeout: '脚本未能启动（网络或缓存问题）。请强制刷新页面。',
    jsRequired: '交互式地图需要启用 JavaScript。',
  },
  'zh-TW': {
    loading: '正在載入 Seismoscope…',
    failed: '載入失敗',
    timeout: '指令碼未能啟動（網路或快取問題）。請強制重新整理頁面。',
    jsRequired: '互動式地圖需要啟用 JavaScript。',
  },
  vi: {
    loading: 'Đang tải Seismoscope…',
    failed: 'TẢI THẤT BẠI',
    timeout: 'Tập lệnh không khởi động (lỗi mạng hoặc bộ nhớ đệm). Hãy tải lại trang bằng cách làm mới cứng.',
    jsRequired: 'Bản đồ tương tác cần JavaScript.',
  },
  ja: {
    loading: 'Seismoscope を読み込み中…',
    failed: '読み込み失敗',
    timeout: 'スクリプトが起動しませんでした（ネットワークまたはキャッシュ）。強制再読み込みしてください。',
    jsRequired: 'インタラクティブマップには JavaScript が必要です。',
  },
  ko: {
    loading: 'Seismoscope 불러오는 중…',
    failed: '로드 실패',
    timeout: '스크립트가 시작되지 않았습니다(네트워크 또는 캐시). 강력 새로고침하세요.',
    jsRequired: '대화형 지도에는 JavaScript가 필요합니다.',
  },
  es: {
    loading: 'Cargando Seismoscope…',
    failed: 'ERROR DE CARGA',
    timeout: 'El script no se inició (red o caché). Fuerza la recarga de la página.',
    jsRequired: 'El mapa interactivo requiere JavaScript.',
  },
  it: {
    loading: 'Caricamento di Seismoscope…',
    failed: 'CARICAMENTO NON RIUSCITO',
    timeout: 'Lo script non è partito (rete o cache). Forza il ricaricamento della pagina.',
    jsRequired: 'La mappa interattiva richiede JavaScript.',
  },
  fr: {
    loading: 'Chargement de Seismoscope…',
    failed: 'ÉCHEC DU CHARGEMENT',
    timeout: "Le script ne s'est pas lancé (réseau ou cache). Forcez le rechargement de la page.",
    jsRequired: 'La carte interactive nécessite JavaScript.',
  },
  de: {
    loading: 'Seismoscope wird geladen…',
    failed: 'LADEN FEHLGESCHLAGEN',
    timeout: 'Das Skript wurde nicht gestartet (Netzwerk oder Cache). Bitte erzwinge ein Neuladen.',
    jsRequired: 'Die interaktive Karte benötigt JavaScript.',
  },
  hi: {
    loading: 'Seismoscope लोड हो रहा है…',
    failed: 'लोड विफल',
    timeout: 'स्क्रिप्ट शुरू नहीं हुआ (नेटवर्क या कैश)। कृपया ज़ोरपूर्वक पृष्ठ पुनः लोड करें।',
    jsRequired: 'इंटरैक्टिव मैप के लिए JavaScript आवश्यक है।',
  },
  id: {
    loading: 'Memuat Seismoscope…',
    failed: 'GAGAL MEMUAT',
    timeout: 'Skrip tidak dimulai (jaringan atau cache). Muat ulang paksa halaman.',
    jsRequired: 'Peta interaktif memerlukan JavaScript.',
  },
};

function hreflangLinks(origin: string): string {
  const alternates = LOCALES.map((l) => {
    const href = l.slug ? `${origin}/${l.slug}/` : `${origin}/`;
    return `<link rel="alternate" hreflang="${l.htmlLang}" href="${href}" />`;
  });
  alternates.push(`<link rel="alternate" hreflang="x-default" href="${origin}/" />`);
  return alternates.join('\n    ');
}

interface EdgeCacheLike {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
}

const SHELL_CACHE_TTL_SECONDS = 5 * 60;

function getEdgeCache(): EdgeCacheLike | null {
  const storage = (globalThis as { caches?: { default?: EdgeCacheLike } }).caches;
  return storage?.default ?? null;
}

/**
 * Deploy identifier for shell cache keys. The version id changes on every
 * deploy, so old entries are never reused. If the binding is unavailable,
 * fall back to the shell asset's ETag; when neither exists the shell is not
 * cached, since a stale document could reference deleted hashed bundles.
 */
async function shellCacheVersion(request: Request, env: WorkerEnv): Promise<string | null> {
  if (env.CF_VERSION_METADATA?.id) return env.CF_VERSION_METADATA.id;
  try {
    const head = await env.ASSETS.fetch(
      new Request(new URL('/index.html', request.url), { method: 'HEAD' }),
    );
    return head.headers.get('etag') ?? head.headers.get('last-modified');
  } catch {
    return null;
  }
}

/** Client-facing shell response: never cached by the browser. */
function shellClientResponse(body: BodyInit | null, cacheStatus: string): Response {
  return new Response(body, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Shell-Cache': cacheStatus,
    },
  });
}

/**
 * Serves the app shell with language-specific metadata. The English root is
 * x-default; each language lives at its own URL so crawlers never see
 * IP-dependent content at a single address.
 */
async function renderLocalizedShell(request: Request, env: WorkerEnv, localeCode: string): Promise<Response> {
  const info = getLocaleInfo(localeCode);
  const meta = SITE_META[info.code] ?? SITE_META.en;
  const origin = SITE_ORIGIN;
  const canonical = info.slug ? `${origin}/${info.slug}/` : `${origin}/`;
  const fontPreload: Record<string, string> = {
    'zh-CN': '/fonts/i18n/noto-sans-sc-v2.woff2',
    'zh-TW': '/fonts/i18n/noto-sans-tc-v2.woff2',
    ja: '/fonts/i18n/noto-sans-jp-v2.woff2',
    ko: '/fonts/i18n/noto-sans-kr-v2.woff2',
    hi: '/fonts/i18n/noto-sans-devanagari-v2.woff2',
    vi: '/fonts/i18n/plus-jakarta-vietnamese-v2.woff2',
  };
  const preloadTag = fontPreload[info.code]
    ? `<link rel="preload" href="${fontPreload[info.code]}" as="font" type="font/woff2" crossorigin />`
    : '';
  // Only the English root needs the country hint: explicit language URLs win
  // before country detection, so caching non-English shells per country would
  // multiply cache entries for no behavioural gain.
  const country =
    info.code === 'en'
      ? request.headers.get('CF-IPCountry') ??
        ((request as unknown as { cf?: { country?: string } }).cf?.country ?? '')
      : '';

  // The only per-request field in the shell is the country meta, so cache one
  // copy per locale + country at the edge. Browsers still receive no-store.
  const cache = getEdgeCache();
  const cacheVersion = cache ? await shellCacheVersion(request, env) : null;
  const cacheKey =
    cache && cacheVersion
      ? new Request(
          new URL(
            `/__seismoscope_shell/${encodeURIComponent(info.code)}/${encodeURIComponent(country || 'ZZ')}/${encodeURIComponent(cacheVersion)}`,
            request.url,
          ).toString(),
        )
      : null;
  if (cache && cacheKey) {
    try {
      const hit = await cache.match(cacheKey);
      if (hit) return shellClientResponse(hit.body, 'HIT');
    } catch {
      // A cache read failure must never prevent rendering.
    }
  }

  const indexRes = await env.ASSETS.fetch(new Request(new URL('/index.html', request.url)));
  let html = await indexRes.text();

  html = html
    .replace(/<html lang="[^"]*"/, `<html lang="${info.htmlLang}"`)
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(meta.title)}</title>`)
    .replace(
      /<meta\s+name="description"[\s\S]*?\/>/,
      `<meta name="description" content="${escapeHtml(meta.description)}" />`,
    )
    .replace(
      /<link rel="canonical" href="[^"]*"\s*\/>/,
      `<link rel="canonical" href="${escapeHtml(canonical)}" />`,
    )
    .replace(
      /<meta\s+property="og:title"[\s\S]*?\/>/,
      `<meta property="og:title" content="${escapeHtml(meta.title)}" />`,
    )
    .replace(
      /<meta\s+property="og:description"[\s\S]*?\/>/,
      `<meta property="og:description" content="${escapeHtml(meta.description)}" />`,
    )
    .replace(
      /<meta\s+property="og:url"[\s\S]*?\/>/,
      `<meta property="og:url" content="${canonical}" />`,
    )
    .replace(
      /<meta\s+name="twitter:title"[\s\S]*?\/>/,
      `<meta name="twitter:title" content="${escapeHtml(meta.title)}" />`,
    )
    .replace(
      /<meta\s+name="twitter:description"[\s\S]*?\/>/,
      `<meta name="twitter:description" content="${escapeHtml(meta.description)}" />`,
    )
    .replace(
      /<meta\s+property="og:image:alt"[\s\S]*?\/>/,
      `<meta property="og:image:alt" content="${escapeHtml(meta.title)}" />`,
    )
    .replace(
      /<meta\s+name="twitter:image:alt"[\s\S]*?\/>/,
      `<meta name="twitter:image:alt" content="${escapeHtml(meta.title)}" />`,
    )
    .replace(
      /<script type="application\/ld\+json">[\s\S]*?<\/script>/,
      `<script type="application/ld+json">${JSON.stringify({
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'WebSite',
            '@id': `${canonical}#website`,
            url: canonical,
            name: 'Seismoscope Global',
            description: meta.description,
            inLanguage: info.htmlLang,
          },
          {
            '@type': 'WebApplication',
            '@id': `${canonical}#app`,
            name: 'Seismoscope Global',
            url: canonical,
            applicationCategory: 'UtilitiesApplication',
            operatingSystem: 'Any',
            browserRequirements: 'Requires WebGL',
            isAccessibleForFree: true,
            inLanguage: info.htmlLang,
            offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
          },
        ],
      }).replace(/</g, '\\u003c')}</script>`,
    )
    .replace(
      '</head>',
      `  ${country ? `<meta name="cf-ipcountry" content="${escapeHtml(country)}" />` : ''}
    <meta property="og:locale" content="${meta.ogLocale}" />
    ${preloadTag}
    ${hreflangLinks(origin)}
  </head>`,
    );

  // The shell's loader and noscript copy are English; on a localized URL they
  // would be the only readable text a no-JS visitor or crawler sees, so swap in
  // the locale's own copy (nav labels come from the localized content pages).
  if (info.code !== 'en') {
    const base = info.slug ? `/${info.slug}` : '';
    const chrome = (PAGES[info.code] ?? PAGES_EN).chrome;
    const boot = BOOT_COPY[info.code];
    html = html.replace(
      /<noscript>[\s\S]*?<\/noscript>/,
      `<noscript>
      <style>
        #boot-loader { display: none !important; }
      </style>
      <main style="max-width: 720px; margin: 0 auto; padding: 48px 20px; background: #05080f; color: #cbd5e1; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; line-height: 1.65;">
        <h1 style="margin: 0 0 16px; color: #f8fafc; font-size: 32px; letter-spacing: -0.02em;">Seismoscope Global</h1>
        <p style="font-size: 16px;">${escapeHtml(meta.description)}</p>
        <p style="font-size: 16px;">${escapeHtml(boot ? boot.jsRequired : 'The interactive map requires JavaScript.')}</p>
        <p style="font-size: 14px;">
          <a style="color: #67e8f9;" href="${base}/about">${escapeHtml(chrome.about)}</a> ·
          <a style="color: #67e8f9;" href="${base}/data-sources">${escapeHtml(chrome.dataSources)}</a> ·
          <a style="color: #67e8f9;" href="${base}/how-to-read">${escapeHtml(chrome.howToRead)}</a> ·
          <a style="color: #67e8f9;" href="${GITHUB_URL}">${escapeHtml(chrome.github)}</a>
        </p>
      </main>
    </noscript>`,
    );
    if (boot) {
      // The label sits inside a single-quoted inline-script string and is later
      // assigned to innerHTML, so HTML-escape it first, then escape the
      // characters that would terminate the JS literal.
      const failed = escapeHtml(boot.failed)
        .replace(/\\/g, '\\\\')
        .replace(/'/g, "\\'")
        .replace(/\r?\n/g, '\\n');
      // Replacement functions keep `$&`/`$1` inside translations literal.
      html = html
        .replace(
          /<span>LOADING SEISMOSCOPE…<\/span>/,
          () => `<span>${escapeHtml(boot.loading)}</span>`,
        )
        .replace('LOAD FAILED: ', () => `${failed}: `)
        .replace(
          "'Script never started (network or cache). Try a hard refresh.'",
          () => JSON.stringify(boot.timeout).replace(/</g, '\\u003c'),
        )
        .replace(
          "'unhandled rejection'",
          () => JSON.stringify(boot.failed).replace(/</g, '\\u003c'),
        );
    }
  }
  // CJK/Devanagari shells render with their own Noto face, so the Latin display
  // font preloads only compete for bandwidth. The mono face (numbers, LIVE)
  // still loads on demand when used.
  if (['zh-CN', 'zh-TW', 'ja', 'ko', 'hi'].includes(info.code)) {
    html = html.replace(/<link rel="preload" href="\/fonts\/plus-jakarta-sans[^"]*"[^>]*\/>\s*/g, '');
  }

  if (cache && cacheKey) {
    try {
      await cache.put(
        cacheKey,
        new Response(html, {
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': `public, max-age=${SHELL_CACHE_TTL_SECONDS}`,
          },
        }),
      );
    } catch {
      // Cache writes are best-effort.
    }
  }

  return shellClientResponse(html, cacheKey ? 'MISS' : 'BYPASS');
}

interface ContentPageOptions {
  title: string;
  description: string;
  canonical: string;
  image?: string;
  imageWidth?: number;
  imageHeight?: number;
  ogType?: string;
  body: string;
  jsonLd: unknown;
  lang?: string;
  ogLocale?: string;
  alternates?: string;
  chrome?: PageChrome;
  base?: string;
  robots?: string;
}

/** Self-hosted locale faces, shared with the app shell, keyed by `<html lang>`. */
const CONTENT_PAGE_FONTS: Record<string, { family: string; src: string }> = {
  'zh-CN': { family: 'SZN SC', src: '/fonts/i18n/noto-sans-sc-v2.woff2' },
  'zh-TW': { family: 'SZN TC', src: '/fonts/i18n/noto-sans-tc-v2.woff2' },
  ja: { family: 'SZN JP', src: '/fonts/i18n/noto-sans-jp-v2.woff2' },
  ko: { family: 'SZN KR', src: '/fonts/i18n/noto-sans-kr-v2.woff2' },
  hi: { family: 'SZN Devanagari', src: '/fonts/i18n/noto-sans-devanagari-v2.woff2' },
  vi: { family: 'Plus Jakarta Sans', src: '/fonts/i18n/plus-jakarta-vietnamese-v2.woff2' },
};

interface PageChrome {
  about: string;
  dataSources: string;
  howToRead: string;
  github: string;
  freeForever: string;
  noAds: string;
  openSource: string;
}

const ENGLISH_CHROME: PageChrome = {
  about: 'About',
  dataSources: 'Data sources',
  howToRead: 'How to read',
  github: 'GitHub',
  freeForever: 'Free forever',
  noAds: 'No ads',
  openSource: 'Open source',
};

/** Shared shell for the server-rendered, crawlable content pages. */
function renderContentPage(options: ContentPageOptions): string {
  const title = escapeHtml(options.title);
  const description = escapeHtml(options.description);
  const canonical = escapeHtml(options.canonical);
  const image = options.image ? escapeHtml(options.image) : '';
  const jsonLd = JSON.stringify(options.jsonLd).replace(/</g, '\\u003c');
  const lang = options.lang ?? 'en';
  const ogLocale = options.ogLocale ?? 'en_US';
  const chrome = options.chrome ?? ENGLISH_CHROME;
  const base = options.base ?? '';
  const robots = options.robots ?? 'index,follow,max-image-preview:large';
  const font = CONTENT_PAGE_FONTS[lang];
  const fontFace = font
    ? `@font-face { font-family: '${font.family}'; src: url('${font.src}') format('woff2'); font-weight: 100 900; font-style: normal; font-display: swap; }`
    : '';
  const fontFamily = font
    ? `'${font.family}', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`
    : '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  const imageWidth = options.imageWidth ?? 1200;
  const imageHeight = options.imageHeight ?? 675;
  const imageTags = image
    ? `
    <meta property="og:image" content="${image}" />
    <meta property="og:image:width" content="${imageWidth}" />
    <meta property="og:image:height" content="${imageHeight}" />
    <meta property="og:image:alt" content="${title}" />
    <meta name="twitter:image" content="${image}" />
    <meta name="twitter:image:alt" content="${title}" />`
    : '';

  return `<!doctype html>
<html lang="${lang}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${title}</title>
    <meta name="description" content="${description}" />
    <meta name="robots" content="${robots}" />
    <meta name="theme-color" content="#05080f" />
    <link rel="canonical" href="${canonical}" />
    <link rel="icon" type="image/png" sizes="512x512" href="/seismoscope-icon.png" />
    <link rel="apple-touch-icon" sizes="180x180" href="/seismoscope-touch-icon.png" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:url" content="${canonical}" />
    <meta property="og:type" content="${options.ogType ?? 'website'}" />
    <meta property="og:locale" content="${ogLocale}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${description}" />${imageTags}
    ${font ? `<link rel="preload" href="${font.src}" as="font" type="font/woff2" crossorigin />` : ''}
    <style>
      :root { color-scheme: dark; }
      * { box-sizing: border-box; }
      ${fontFace}
      body { margin: 0; background: #05080f; color: #e2e8f0; font-family: ${fontFamily}; line-height: 1.65; }
      a { color: #67e8f9; text-decoration: none; }
      a:hover { text-decoration: underline; }
      .site { max-width: 860px; margin: 0 auto; padding: 22px 20px; display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap; border-bottom: 1px solid rgba(148, 163, 184, 0.14); }
      .brand { font-weight: 600; color: #f8fafc; letter-spacing: -0.01em; }
      nav { display: flex; gap: 16px; font-size: 13px; flex-wrap: wrap; }
      main { max-width: 760px; margin: 0 auto; padding: 44px 20px 24px; }
      h1 { font-size: 34px; line-height: 1.2; margin: 0 0 16px; letter-spacing: -0.02em; }
      h2 { font-size: 20px; margin: 32px 0 8px; }
      p, li { font-size: 15.5px; color: #cbd5e1; }
      .lead { font-size: 17px; color: #e2e8f0; }
      .eyebrow { font-size: 11px; letter-spacing: 0.16em; text-transform: uppercase; color: #67e8f9; margin: 0 0 10px; }
      ul { padding-left: 20px; }
      li { margin: 6px 0; }
      .cta { display: inline-block; margin-top: 28px; padding: 11px 18px; border-radius: 10px; border: 1px solid rgba(34, 211, 238, 0.45); background: rgba(34, 211, 238, 0.1); color: #a5f3fc; font-weight: 600; font-size: 14px; }
      .cta:hover { text-decoration: none; background: rgba(34, 211, 238, 0.18); }
      .card { display: block; width: 100%; aspect-ratio: 16 / 9; height: auto; object-fit: cover; border-radius: 12px; border: 1px solid rgba(148, 163, 184, 0.18); margin: 20px 0; }
      .muted { color: #94a3b8; font-size: 13px; }
      footer { max-width: 760px; margin: 0 auto; padding: 20px; border-top: 1px solid rgba(148, 163, 184, 0.14); color: #64748b; font-size: 12.5px; display: flex; gap: 14px; flex-wrap: wrap; }
    </style>
    <script type="application/ld+json">${jsonLd}</script>
    ${options.alternates ?? ''}
  </head>
  <body>
    <header class="site">
      <a class="brand" href="${base}/">Seismoscope Global</a>
      <nav>
        <a href="${base}/about">${escapeHtml(chrome.about)}</a>
        <a href="${base}/data-sources">${escapeHtml(chrome.dataSources)}</a>
        <a href="${base}/how-to-read">${escapeHtml(chrome.howToRead)}</a>
        <a href="${GITHUB_URL}" rel="noopener">${escapeHtml(chrome.github)}</a>
      </nav>
    </header>
    <main>${options.body}</main>
    <footer>
      <span>${escapeHtml(chrome.freeForever)} · ${escapeHtml(chrome.noAds)} · ${escapeHtml(chrome.openSource)}</span>
      <a href="${base}/">seismoscope.live</a>
    </footer>
  </body>
</html>`;
}

/**
 * Stores a client-generated prayer card and its OG metadata under a share id.
 * Body: { id, title, description, pngBase64 }.
 */
async function handleCreateShare(request: Request, env: WorkerEnv): Promise<Response> {
  if (!env.CANDLES_KV) {
    return jsonResponse({ ok: false, error: 'Storage unconfigured' }, 503);
  }

  const contentType = (request.headers.get('content-type') ?? '').toLowerCase();
  if (!contentType.includes('application/json')) {
    return jsonResponse({ ok: false, error: 'Unsupported content type' }, 415);
  }

  const clientIp = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  if (await isRateLimited(env, `share:${clientIp}`, 10, 3600)) {
    return jsonResponse({ ok: false, error: 'Too many requests' }, 429);
  }

  const contentLength = Number(request.headers.get('content-length') ?? '0');
  if (contentLength > MAX_SHARE_BODY_BYTES) {
    return jsonResponse({ ok: false, error: 'Payload too large' }, 413);
  }

  let payload: { id?: unknown; title?: unknown; description?: unknown; pngBase64?: unknown };
  try {
    payload = (await request.json()) as typeof payload;
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON payload' }, 400);
  }

  const id = typeof payload.id === 'string' ? payload.id.trim() : '';
  if (!SHARE_ID_PATTERN.test(id)) {
    return jsonResponse({ ok: false, error: 'Invalid id' }, 400);
  }

  const base64 = typeof payload.pngBase64 === 'string' ? payload.pngBase64 : '';
  if (!base64) {
    return jsonResponse({ ok: false, error: 'Missing image' }, 400);
  }

  let bytes: Uint8Array;
  try {
    const binary = atob(base64);
    if (binary.length > MAX_SHARE_PNG_BYTES) {
      return jsonResponse({ ok: false, error: 'Image too large' }, 413);
    }
    bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid image encoding' }, 400);
  }

  if (bytes.length < PNG_SIGNATURE.length || PNG_SIGNATURE.some((b, i) => bytes[i] !== b)) {
    return jsonResponse({ ok: false, error: 'Invalid image format' }, 400);
  }

  // Idempotent per deterministic id: reuse the first card instead of overwriting it.
  const existing = await env.CANDLES_KV.get(`og:meta:${id}`);
  if (existing !== null) {
    return jsonResponse({ ok: true, reused: true, url: `/s/${id}` });
  }

  const title = (typeof payload.title === 'string' ? payload.title : '').slice(0, 200);
  const description = (typeof payload.description === 'string' ? payload.description : '').slice(0, 500);

  const pngBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;

  await Promise.all([
    env.CANDLES_KV.put(`og:meta:${id}`, JSON.stringify({ title, description }), {
      expirationTtl: SHARE_TTL_SECONDS,
    }),
    env.CANDLES_KV.put(`og:png:${id}`, pngBuffer, { expirationTtl: SHARE_TTL_SECONDS }),
  ]);

  return jsonResponse({ ok: true, url: `/s/${id}` });
}

async function handleShareImage(env: WorkerEnv, id: string): Promise<Response> {
  if (!SHARE_ID_PATTERN.test(id) || !env.CANDLES_KV) {
    return new Response('Not found', { status: 404 });
  }
  const png = await env.CANDLES_KV.get(`og:png:${id}`, 'arrayBuffer');
  if (!png) {
    return new Response('Not found', { status: 404 });
  }
  return new Response(png, {
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
}

/**
 * Serves the SPA shell with event-specific OG/Twitter tags so X renders the
 * prayer card (real magnitude, place and candle count) as the link preview.
 */
async function handleSharePage(request: Request, env: WorkerEnv, id: string, origin: string): Promise<Response> {
  if (!SHARE_ID_PATTERN.test(id)) {
    return new Response('Not found', { status: 404 });
  }

  let meta: { title?: string; description?: string } | null = null;
  if (env.CANDLES_KV) {
    const raw = await env.CANDLES_KV.get(`og:meta:${id}`);
    if (raw) {
      try {
        meta = JSON.parse(raw) as { title?: string; description?: string };
      } catch {
        meta = null;
      }
    }
  }

  if (!meta) {
    return new Response('Not found', { status: 404 });
  }

  const title = meta.title || DEFAULT_OG_TITLE;
  const description = meta.description || DEFAULT_OG_DESCRIPTION;
  const image = `${origin}/og/${id}.png`;
  const pageUrl = `${origin}/s/${id}`;

  const body = `
    <article>
      <p class="eyebrow">Seismic vigil</p>
      <h1>${escapeHtml(title)}</h1>
      <img class="card" src="/og/${id}.png" alt="${escapeHtml(title)}" width="1200" height="675" loading="lazy" />
      <p class="lead">${escapeHtml(description)}</p>
      <p class="muted">This tribute card was generated from live USGS earthquake data. Candles can be lit once per event and once per day.</p>
      <a class="cta" href="/">Open the live earthquake map</a>
    </article>
  `;

  return new Response(
    renderContentPage({
      title,
      description,
      canonical: pageUrl,
      image,
      ogType: 'article',
      body,
      // Share cards are user-generated and tied to one event. They stay
      // self-canonical but noindex, so X can read the OG tags while search
      // engines keep the page out of their index.
      robots: 'noindex, follow',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: title,
        description,
        url: pageUrl,
        primaryImageOfPage: { '@type': 'ImageObject', url: image, width: 1200, height: 675 },
      },
    }),
    {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'public, max-age=300',
        'X-Content-Type-Options': 'nosniff',
      },
    },
  );
}

const LANGUAGE_ROUTE_PATTERN = 'zh-cn|zh-tw|vi|ja|ko|es|it|fr|de|hi|id';

/**
 * Canonical path for a known route, or null when the path is not one of ours.
 * Languages live at `/<slug>/`; content pages at `/<slug>/<page>` (no trailing
 * slash). Lower-cases and strips redundant slashes so crawlers only ever see
 * one address per page.
 */
function normalizeRoutePath(pathname: string): string | null {
  const lower = pathname.toLowerCase();
  const home = lower.match(new RegExp(`^/(${LANGUAGE_ROUTE_PATTERN})/*$`));
  if (home) return `/${home[1]}/`;
  const page = lower.match(
    new RegExp(`^/(${LANGUAGE_ROUTE_PATTERN})/(about|data-sources|how-to-read)/*$`),
  );
  if (page) return `/${page[1]}/${page[2]}`;
  const englishPage = lower.match(/^\/(about|data-sources|how-to-read)\/*$/);
  if (englishPage) return `/${englishPage[1]}`;
  return null;
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);

    const isProductionHost =
      url.hostname === 'seismoscope.live' || url.hostname === 'www.seismoscope.live';
    const publicOrigin = isProductionHost ? SITE_ORIGIN : url.origin;

    // CF-Visitor is added by Cloudflare's edge and reflects the client scheme;
    // it is absent in wrangler dev, so enforcing HTTPS here cannot loop local
    // previews (where the Worker is presented with a production hostname).
    let visitorScheme: string | undefined;
    const visitorHeader = request.headers.get('CF-Visitor');
    if (visitorHeader) {
      try {
        visitorScheme = (JSON.parse(visitorHeader) as { scheme?: string }).scheme;
      } catch {
        // Ignore malformed header and treat the request as HTTPS.
      }
    }
    const isPlainHttp = visitorScheme === 'http';

    // Mixed-case, trailing-slash, plain-HTTP and www variants all 301 to the
    // canonical HTTPS address in a single hop. `/index.html` canonicalizes to
    // `/` so the www + index combination is also one hop.
    const canonicalPath =
      url.pathname === '/index.html' ? '/' : normalizeRoutePath(url.pathname);
    const pathNeedsRedirect = canonicalPath !== null && canonicalPath !== url.pathname;
    if (
      url.hostname === 'www.seismoscope.live' ||
      (isProductionHost && (pathNeedsRedirect || isPlainHttp))
    ) {
      return Response.redirect(`${SITE_ORIGIN}${canonicalPath ?? url.pathname}${url.search}`, 301);
    }
    if (pathNeedsRedirect) {
      return Response.redirect(`${publicOrigin}${canonicalPath}${url.search}`, 301);
    }

    const isReadMethod = request.method === 'GET' || request.method === 'HEAD';
    const methodNotAllowed = () =>
      new Response('Method not allowed', {
        status: 405,
        headers: { Allow: 'GET, HEAD' },
      });

    // English root (x-default) and per-language app shells.
    if (url.pathname === '/') {
      if (!isReadMethod) return methodNotAllowed();
      return renderLocalizedShell(request, env, 'en');
    }

    const langMatch = url.pathname.match(new RegExp(`^/(${LANGUAGE_ROUTE_PATTERN})/$`));
    if (langMatch) {
      const info = LOCALES.find((l) => l.slug === langMatch[1]);
      if (info) {
        if (!isReadMethod) return methodNotAllowed();
        return renderLocalizedShell(request, env, info.code);
      }
    }

    // Crawlable, server-rendered content pages (no client bundle required).
    const normalizedPath = url.pathname !== '/' ? url.pathname.replace(/\/+$/, '') : '/';
    const englishPageKey = PAGE_PATH_TO_KEY[normalizedPath];
    if (englishPageKey) {
      if (!isReadMethod) return methodNotAllowed();
      return renderSitePage(publicOrigin, 'en', englishPageKey);
    }

    const langPageMatch = url.pathname.match(
      new RegExp(`^/(${LANGUAGE_ROUTE_PATTERN})/(about|data-sources|how-to-read)$`),
    );
    if (langPageMatch) {
      const info = LOCALES.find((l) => l.slug === langPageMatch[1]);
      const pageKey = PAGE_PATH_TO_KEY[`/${langPageMatch[2]}`];
      if (info && pageKey) {
        if (!isReadMethod) return methodNotAllowed();
        return renderSitePage(publicOrigin, info.code, pageKey);
      }
    }

    if (url.pathname === '/api/candles') {
      if (request.method !== 'GET' && request.method !== 'POST') {
        return jsonResponse({ error: 'Method not allowed' }, 405);
      }
      // Durable Object = serialized, atomic read-modify-write for counters.
      // A transient DO failure (deploy rollover, storage hiccup) must not turn
      // into a 500 for the client: fall through to the KV path instead.
      if (env.CANDLE_COUNTER) {
        try {
          // 'global-v2' starts a fresh counter after the 2026-12-12 test-data reset.
          const id = env.CANDLE_COUNTER.idFromName('global-v2');
          return await env.CANDLE_COUNTER.get(id).fetch(request);
        } catch (err) {
          console.error('CandleCounter unavailable; falling back to KV', err);
        }
      }
      // Fallback when the DO binding is absent or temporarily unavailable.
      if (request.method === 'GET') {
        return handleGetCandles(request, env);
      }
      return handlePostCandle(request, env);
    }

    if (url.pathname === '/api/share') {
      if (request.method === 'POST') {
        return handleCreateShare(request, env);
      }
      return jsonResponse({ error: 'Method not allowed' }, 405);
    }

    if (url.pathname.startsWith('/api/share/')) {
      if (request.method !== 'GET') {
        return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET' } });
      }
      let id = '';
      try {
        id = decodeURIComponent(url.pathname.slice('/api/share/'.length));
      } catch {
        return jsonResponse({ ok: false }, 404);
      }
      if (!SHARE_ID_PATTERN.test(id) || !env.CANDLES_KV) {
        return jsonResponse({ ok: false }, 404);
      }
      const meta = await env.CANDLES_KV.get(`og:meta:${id}`);
      if (!meta) return jsonResponse({ ok: false }, 404);
      return jsonResponse({ ok: true, url: `/s/${id}` });
    }

    if (url.pathname.startsWith('/og/') && url.pathname.endsWith('.png')) {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
      }
      let id = '';
      try {
        id = decodeURIComponent(url.pathname.slice(4, -4));
      } catch {
        return new Response('Not found', { status: 404 });
      }
      return handleShareImage(env, id);
    }

    if (url.pathname.startsWith('/s/')) {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
      }
      let id = '';
      try {
        id = decodeURIComponent(url.pathname.slice(3));
      } catch {
        return new Response('Not found', { status: 404 });
      }
      return handleSharePage(request, env, id, SITE_ORIGIN);
    }

    const notFound = () =>
      new Response('Not found', {
        status: 404,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      });

    // Files served as-is. Only `/` is an HTML document; every other static
    // file must resolve to a real asset or a hard 404.
    const staticFiles = new Set([
      '/',
      '/robots.txt',
      '/sitemap.xml',
      '/manifest.json',
      '/favicon.ico',
      '/og-image.png',
      '/seismoscope-logo.png',
      '/seismoscope-icon.png',
      '/seismoscope-touch-icon.png',
    ]);

    // Static asset paths must never fall back to the SPA shell: a missing
    // asset would otherwise be served as index.html and cached as immutable,
    // leaving clients with HTML where JavaScript was expected.
    const isStaticAssetPath =
      url.pathname.startsWith('/assets/') ||
      url.pathname.startsWith('/fonts/') ||
      url.pathname.startsWith('/textures/') ||
      staticFiles.has(url.pathname);

    if (isStaticAssetPath) {
      const assetResponse = await env.ASSETS.fetch(request);
      const contentType = assetResponse.headers.get('content-type') ?? '';
      if (contentType.includes('text/html')) {
        // `/` is handled before this branch; any other HTML asset request is
        // a miss, never a soft SPA fallback.
        return notFound();
      }
      return assetResponse;
    }

    // The app has no client-side routes, so anything left is a hard 404 rather
    // than the SPA shell (which search engines treat as a soft 404).
    return notFound();
  },
};

interface StoredCount {
  v: number;
  /** Expiry as epoch ms; 0 means "never expires". */
  exp: number;
}

const EVENT_MARKER_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const DAY_MARKER_TTL_MS = 36 * 60 * 60 * 1000;

/**
 * Single Durable Object holding the global candle counter, per-event counts and
 * per-visitor "already lit" markers. Durable Object requests are serialized (and
 * input-gated during storage awaits), which makes the read-modify-write atomic —
 * unlike the previous KV implementation, concurrent lights can no longer be lost.
 */
export class CandleCounter {
  private state: DurableObjectStateLike;
  private env: WorkerEnv;

  constructor(state: DurableObjectStateLike, env: WorkerEnv) {
    this.state = state;
    this.env = env;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== '/api/candles') {
      return jsonResponse({ error: 'Not found' }, 404);
    }
    if (request.method === 'GET') return this.handleGet(request);
    if (request.method === 'POST') return this.handlePost(request);
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  private async readValue(key: string): Promise<StoredCount | null> {
    const record = await this.state.storage.get<StoredCount>(key);
    if (!record) return null;
    if (record.exp > 0 && record.exp <= Date.now()) {
      await this.state.storage.delete(key);
      return null;
    }
    return record;
  }

  private async readCount(key: string): Promise<number> {
    const record = await this.readValue(key);
    return record ? Math.max(0, Math.floor(record.v)) : 0;
  }

  private async hasMarker(key: string): Promise<boolean> {
    return (await this.readValue(key)) !== null;
  }

  /** Seed the counter from the legacy KV total on first use. */
  private async ensureSeeded(): Promise<void> {
    const existing = await this.state.storage.get<StoredCount>('global_total');
    if (existing) return;
    let seed = 0;
    if (this.env.CANDLES_KV) {
      try {
        seed = await readCount(this.env.CANDLES_KV, GLOBAL_TOTAL_KEY);
      } catch {
        seed = 0;
      }
    }
    await this.state.storage.put('global_total', { v: seed, exp: 0 });
  }

  private async handleGet(request: Request): Promise<Response> {
    await this.ensureSeeded();
    const url = new URL(request.url);
    const eventId = (url.searchParams.get('eventId') ?? '').trim();
    const requestedDate = (url.searchParams.get('dateKey') ?? '').trim();
    const dateKey = DATE_KEY_PATTERN.test(requestedDate) ? requestedDate : getUtcDateKey();
    const validEvent = EVENT_ID_PATTERN.test(eventId);
    const visitorHash = await computeVisitorHash(request);

    const [globalTotal, eventCount, hasLitToday, hasLitThisEvent] = await Promise.all([
      this.readCount('global_total'),
      validEvent ? this.readCount(`event:${eventId}`) : Promise.resolve(0),
      this.hasMarker(`lit:day:${dateKey}:${visitorHash}`),
      validEvent ? this.hasMarker(`lit:event:${eventId}:${visitorHash}`) : Promise.resolve(false),
    ]);

    return jsonResponse({
      storage: 'kv',
      globalTotal,
      eventCount,
      hasLitToday,
      hasLitThisEvent,
    });
  }

  private async handlePost(request: Request): Promise<Response> {
    await this.ensureSeeded();

    let payload: { eventId?: unknown };
    try {
      payload = (await request.json()) as { eventId?: unknown };
    } catch {
      return jsonResponse({ ok: false, error: 'Invalid JSON payload' }, 400);
    }

    const eventId = typeof payload.eventId === 'string' ? payload.eventId.trim() : '';
    if (!EVENT_ID_PATTERN.test(eventId)) {
      return jsonResponse({ ok: false, error: 'Invalid eventId' }, 400);
    }

    const dateKey = getUtcDateKey();
    const visitorHash = await computeVisitorHash(request);
    const dayKey = `lit:day:${dateKey}:${visitorHash}`;
    const eventUserKey = `lit:event:${eventId}:${visitorHash}`;
    const eventCountKey = `event:${eventId}`;
    const now = Date.now();

    const [existingEventLit, existingDayLit, currentGlobal, currentEventCount] = await Promise.all([
      this.hasMarker(eventUserKey),
      this.hasMarker(dayKey),
      this.readCount('global_total'),
      this.readCount(eventCountKey),
    ]);

    if (existingEventLit) {
      return jsonResponse(
        {
          ok: false,
          blockReason: 'already-lit-event',
          globalTotal: currentGlobal,
          eventCount: currentEventCount,
        },
        409,
      );
    }

    if (existingDayLit) {
      return jsonResponse(
        {
          ok: false,
          blockReason: 'already-lit-today',
          globalTotal: currentGlobal,
          eventCount: currentEventCount,
        },
        429,
      );
    }

    const nextGlobal = currentGlobal + 1;
    const nextEventCount = currentEventCount + 1;

    await Promise.all([
      this.state.storage.put('global_total', { v: nextGlobal, exp: 0 }),
      this.state.storage.put(eventCountKey, { v: nextEventCount, exp: now + EVENT_MARKER_TTL_MS }),
      this.state.storage.put(dayKey, { v: 1, exp: now + DAY_MARKER_TTL_MS }),
      this.state.storage.put(eventUserKey, { v: 1, exp: now + EVENT_MARKER_TTL_MS }),
    ]);

    await this.scheduleCleanup();

    return jsonResponse({
      ok: true,
      storage: 'kv',
      globalTotal: nextGlobal,
      eventCount: nextEventCount,
    });
  }

  private async scheduleCleanup(): Promise<void> {
    const alarm = await this.state.storage.getAlarm();
    if (alarm === null) {
      await this.state.storage.setAlarm(Date.now() + 24 * 60 * 60 * 1000);
    }
  }

  async alarm(): Promise<void> {
    const now = Date.now();
    const records = await this.state.storage.list<StoredCount>();
    for (const [key, record] of records) {
      if (record && record.exp > 0 && record.exp <= now) {
        await this.state.storage.delete(key);
      }
    }
    await this.state.storage.setAlarm(now + 24 * 60 * 60 * 1000);
  }
}
