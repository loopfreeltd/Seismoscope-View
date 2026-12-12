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

const GITHUB_URL = 'https://github.com/loopfreeltd/Seismoscope-View';

interface ContentPageOptions {
  title: string;
  description: string;
  canonical: string;
  image?: string;
  ogType?: string;
  body: string;
  jsonLd: unknown;
}

/** Shared shell for the server-rendered, crawlable content pages. */
function renderContentPage(options: ContentPageOptions): string {
  const title = escapeHtml(options.title);
  const description = escapeHtml(options.description);
  const canonical = escapeHtml(options.canonical);
  const image = options.image ? escapeHtml(options.image) : '';
  const jsonLd = JSON.stringify(options.jsonLd).replace(/</g, '\\u003c');
  const imageTags = image
    ? `
    <meta property="og:image" content="${image}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="675" />
    <meta name="twitter:image" content="${image}" />`
    : '';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${title}</title>
    <meta name="description" content="${description}" />
    <meta name="robots" content="index,follow,max-image-preview:large" />
    <meta name="theme-color" content="#05080f" />
    <link rel="canonical" href="${canonical}" />
    <link rel="icon" type="image/png" sizes="512x512" href="/seismoscope-icon.png" />
    <link rel="apple-touch-icon" sizes="180x180" href="/seismoscope-touch-icon.png" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:url" content="${canonical}" />
    <meta property="og:type" content="${options.ogType ?? 'website'}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${description}" />${imageTags}
    <style>
      :root { color-scheme: dark; }
      * { box-sizing: border-box; }
      body { margin: 0; background: #05080f; color: #e2e8f0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; line-height: 1.65; }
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
  </head>
  <body>
    <header class="site">
      <a class="brand" href="/">Seismoscope Global</a>
      <nav>
        <a href="/about">About</a>
        <a href="/data-sources">Data sources</a>
        <a href="/how-to-read">How to read</a>
        <a href="${GITHUB_URL}" rel="noopener">GitHub</a>
      </nav>
    </header>
    <main>${options.body}</main>
    <footer>
      <span>Free forever · No ads · Open source</span>
      <a href="https://seismoscope.live/">seismoscope.live</a>
    </footer>
  </body>
</html>`;
}

const ABOUT_BODY = `
  <h1>About Seismoscope Global</h1>
  <p class="lead">Seismoscope Global is a free, real-time earthquake monitoring site. It maps live USGS seismic data onto a 3D Earth and offers a quiet way to show solidarity when a major earthquake strikes.</p>
  <h2>What you can do</h2>
  <ul>
    <li>Follow earthquakes worldwide on the 3D globe, filtered by time window and magnitude.</li>
    <li>See magnitude, depth, coordinates and nearby seismic stations for the selected event.</li>
    <li>When an M6.0+ earthquake has occurred in the last 24 hours, light a candle and share a tribute card.</li>
  </ul>
  <h2>Where the data comes from</h2>
  <p>The site reads the USGS real-time GeoJSON feeds, NASA satellite imagery and FDSN station coordinates. <a href="/data-sources">See the full data sources</a>.</p>
  <h2>Free and open source</h2>
  <p>There are no ads and no paywall, and the project is open source on <a href="${GITHUB_URL}" rel="noopener">GitHub</a>. Contributions and ideas are welcome.</p>
  <p><a class="cta" href="/">Open the live earthquake map</a></p>
`;

const DATA_SOURCES_BODY = `
  <h1>Data sources</h1>
  <p class="lead">Everything shown on Seismoscope Global comes from public scientific sources.</p>
  <h2>Earthquakes</h2>
  <p>Live events come from the <a href="https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php" rel="noopener">USGS Earthquake Hazards Program</a> summary feeds (past hour, past day, past 7 days, past 30 days). The feeds are refreshed every minute, and the app polls them once a minute.</p>
  <h2>Earth imagery</h2>
  <p>The globe uses NASA Blue Marble daytime imagery and NASA Earth Observatory Black Marble night lights (VIIRS).</p>
  <h2>Seismic stations</h2>
  <p>Station markers and telemetry arcs use coordinates from the Global Seismographic Network (FDSN/GSN).</p>
  <h2>Offline fallback</h2>
  <p>If the USGS feed cannot be reached, the app falls back to a bundled sample snapshot and labels it as offline demo data. Those sample events are illustrative, not live.</p>
  <p><a class="cta" href="/">Open the live earthquake map</a></p>
`;

const HOW_TO_READ_BODY = `
  <h1>How to read the earthquake map</h1>
  <p class="lead">A quick guide to reading the globe and the live event feed.</p>
  <h2>Magnitude and intensity</h2>
  <p>Magnitude measures the energy released at the source. Intensity describes how strongly the ground shook at a particular place, and depends on depth, distance and local soil. A shallow M5 can be felt strongly nearby while a deep M6 may barely be felt.</p>
  <h2>Event markers</h2>
  <p>Marker color and size follow magnitude: blue below 3.5, yellow from 3.5, orange from 5.0 and red from 6.0. A pulsing ring marks the currently selected event, which is also shown in the "Current" card above the feed legend.</p>
  <h2>Depth</h2>
  <p>Depth is shown in kilometres. Deep earthquakes (hundreds of kilometres) usually produce weaker shaking at the surface than shallow earthquakes of the same magnitude.</p>
  <h2>The candle vigil</h2>
  <p>When an M6.0+ earthquake has occurred in the last 24 hours, a vigil bar appears above the seismograph. You can light one candle per event and per day, and share a tribute card. The global count is stored server-side so it stays consistent across visitors.</p>
  <p><a class="cta" href="/">Open the live earthquake map</a></p>
`;

const STATIC_PAGES: Record<string, { title: string; description: string; body: string }> = {
  '/about': {
    title: 'About Seismoscope Global — free real-time earthquake monitoring',
    description:
      'Seismoscope Global is a free, ad-free, open-source earthquake monitor with a live 3D Earth, USGS data and a candle vigil for major events.',
    body: ABOUT_BODY,
  },
  '/data-sources': {
    title: 'Data sources — Seismoscope Global',
    description:
      'Where Seismoscope Global gets its data: USGS real-time earthquake feeds, NASA satellite imagery and FDSN station coordinates.',
    body: DATA_SOURCES_BODY,
  },
  '/how-to-read': {
    title: 'How to read the earthquake map — Seismoscope Global',
    description:
      'Magnitude, intensity, depth and marker colors explained, plus how the candle vigil works.',
    body: HOW_TO_READ_BODY,
  },
};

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

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);

    // Crawlable, server-rendered content pages (no client bundle required).
    const normalizedPath = url.pathname !== '/' ? url.pathname.replace(/\/+$/, '') : '/';
    const staticPage = STATIC_PAGES[normalizedPath];
    if (staticPage) {
      const canonical = `${url.origin}${normalizedPath}`;
      return new Response(
        renderContentPage({
          title: staticPage.title,
          description: staticPage.description,
          canonical,
          body: staticPage.body,
          jsonLd: {
            '@context': 'https://schema.org',
            '@type': 'WebPage',
            name: staticPage.title,
            description: staticPage.description,
            url: canonical,
            isPartOf: {
              '@type': 'WebSite',
              name: 'Seismoscope Global',
              url: `${url.origin}/`,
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
      return handleSharePage(request, env, id, url.origin);
    }

    const notFound = () =>
      new Response('Not found', {
        status: 404,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      });

    // Files served as-is. Only `/` and `/index.html` are HTML documents; every
    // other static file must resolve to a real asset or a hard 404.
    const staticFiles = new Set([
      '/',
      '/index.html',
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
        if (url.pathname === '/' || url.pathname === '/index.html') {
          return assetResponse;
        }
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
