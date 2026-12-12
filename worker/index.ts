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

interface WorkerEnv {
  ASSETS: AssetsFetcher;
  CANDLES_KV?: KVNamespaceLike;
  CANDLE_COUNTER?: DurableObjectNamespaceLike;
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

  // Reuse the current build's hashed asset URLs from index.html.
  const indexRes = await env.ASSETS.fetch(new Request(new URL('/index.html', request.url)));
  const indexHtml = await indexRes.text();
  const jsSrc = indexHtml.match(/<script[^>]+src="([^"]+\.js)"/)?.[1] ?? '';
  const cssHref = indexHtml.match(/<link[^>]+href="([^"]+\.css)"/)?.[1] ?? '';

  if (!jsSrc) {
    return new Response('Share page unavailable', { status: 500 });
  }

  const title = escapeHtml(meta.title || DEFAULT_OG_TITLE);
  const description = escapeHtml(meta.description || DEFAULT_OG_DESCRIPTION);
  const image = `${origin}/og/${id}.png`;
  const pageUrl = `${origin}/s/${id}`;

  const html = `<!doctype html>
<html lang="en" class="dark">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${title}</title>
    <link rel="icon" type="image/png" sizes="512x512" href="/seismoscope-icon.png" />
    <link rel="apple-touch-icon" sizes="180x180" href="/seismoscope-touch-icon.png" />
    <meta name="description" content="${description}" />
    <link rel="canonical" href="${pageUrl}" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:url" content="${pageUrl}" />
    <meta property="og:image" content="${image}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="675" />
    <meta property="og:type" content="article" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${description}" />
    <meta name="twitter:image" content="${image}" />
    ${cssHref ? `<link rel="stylesheet" crossorigin href="${cssHref}" />` : ''}
    <style>
      #boot-loader { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; background: #04070d; color: #94a3b8; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; font-size: 12px; letter-spacing: 0.14em; }
      #boot-loader span { animation: boot-pulse 1.4s ease-in-out infinite; }
      @keyframes boot-pulse { 0%, 100% { opacity: 0.35; } 50% { opacity: 1; } }
    </style>
  </head>
  <body class="bg-[#04070d] text-slate-100 antialiased selection:bg-cyan-500/30 selection:text-cyan-100 overflow-hidden">
    <div id="root"><div id="boot-loader"><span>LOADING SEISMOSCOPE…</span></div></div>
    <script>
      (function () {
        function showError(message) {
          var el = document.getElementById('boot-loader');
          if (!el) return;
          el.innerHTML = '<span style="color:#f87171;max-width:90vw;text-align:center;line-height:1.6">LOAD FAILED: ' + String(message).slice(0, 300) + '</span>';
        }
        window.addEventListener('error', function (event) { if (event && event.message) showError(event.message); }, true);
        window.addEventListener('unhandledrejection', function (event) { var reason = event && event.reason; showError((reason && (reason.message || reason)) || 'unhandled rejection'); });
        window.setTimeout(function () { if (!window.__appBooted) showError('Script never started (network or cache). Try a hard refresh.'); }, 10000);
      })();
    </script>
    <script type="module" crossorigin src="${jsSrc}"></script>
  </body>
</html>`;

  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy':
        "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' https://earthquake.usgs.gov; font-src 'self'; media-src 'self'; frame-ancestors 'none'; base-uri 'self'",
    },
  });
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/candles') {
      if (request.method !== 'GET' && request.method !== 'POST') {
        return jsonResponse({ error: 'Method not allowed' }, 405);
      }
      // Durable Object = serialized, atomic read-modify-write for counters.
      // A transient DO failure (deploy rollover, storage hiccup) must not turn
      // into a 500 for the client: fall through to the KV path instead.
      if (env.CANDLE_COUNTER) {
        try {
          const id = env.CANDLE_COUNTER.idFromName('global');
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
      return handleSharePage(request, env, id, url.origin);
    }

    // Static asset paths must never fall back to the SPA shell: a missing
    // asset would otherwise be served as index.html and cached as immutable,
    // leaving clients with HTML where JavaScript was expected.
    const isStaticAssetPath =
      url.pathname.startsWith('/assets/') ||
      url.pathname.startsWith('/fonts/') ||
      url.pathname.startsWith('/textures/') ||
      url.pathname === '/seismoscope-logo.png' ||
      url.pathname === '/seismoscope-icon.png' ||
      url.pathname === '/seismoscope-touch-icon.png';

    if (isStaticAssetPath) {
      const assetResponse = await env.ASSETS.fetch(request);
      const contentType = assetResponse.headers.get('content-type') ?? '';
      if (contentType.includes('text/html')) {
        return new Response('Not found', {
          status: 404,
          headers: {
            'Content-Type': 'text/plain; charset=utf-8',
            'Cache-Control': 'no-store',
          },
        });
      }
      return assetResponse;
    }

    return env.ASSETS.fetch(request);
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
