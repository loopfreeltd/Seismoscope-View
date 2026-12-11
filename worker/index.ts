/**
 * Cloudflare Worker entrypoint serving:
 *   - GET  /api/candles?eventId=<id>  -> Read global & per-event lit candle counts
 *   - POST /api/candles               -> Light a white candle (enforces 1/event & 1/day per user)
 *   - All other routes                -> Static Vite SPA assets via env.ASSETS
 */

interface KVNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

interface AssetsFetcher {
  fetch(request: Request): Promise<Response>;
}

interface WorkerEnv {
  ASSETS: AssetsFetcher;
  CANDLES_KV?: KVNamespaceLike;
}

const GLOBAL_TOTAL_KEY = 'candles:global_total';
const DAY_TTL_SECONDS = 36 * 60 * 60; // 36 hours to cover global timezone edges
const EVENT_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
const EVENT_ID_PATTERN = /^[a-zA-Z0-9._:-]{1,128}$/;
const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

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
  const ip =
    request.headers.get('CF-Connecting-IP') ??
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ??
    'unknown';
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

  const requestedDate = typeof payload.dateKey === 'string' ? payload.dateKey.trim() : '';
  const dateKey = DATE_KEY_PATTERN.test(requestedDate) ? requestedDate : getUtcDateKey();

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

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/candles') {
      if (request.method === 'GET') {
        return handleGetCandles(request, env);
      }
      if (request.method === 'POST') {
        return handlePostCandle(request, env);
      }
      return jsonResponse({ error: 'Method not allowed' }, 405);
    }

    return env.ASSETS.fetch(request);
  },
};
