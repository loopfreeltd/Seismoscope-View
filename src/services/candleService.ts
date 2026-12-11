const STORAGE_KEY = 'seismoscope_candle_ledger_v1';

interface CandleLedger {
  globalTotal: number;
  eventCounts: Record<string, number>;
  litEventIds: string[];
  lastLitDate: string | null;
  lastLitEventId: string | null;
}

export type CandleBlockReason = 'already-lit-event' | 'already-lit-today' | null;

export interface CandleStatus {
  globalTotal: number;
  eventCount: number;
  hasLitThisEvent: boolean;
  hasLitToday: boolean;
  canLight: boolean;
  blockReason: CandleBlockReason;
}

export interface LightCandleResult {
  success: boolean;
  status: CandleStatus;
}

interface RemoteCandleGetResponse {
  storage?: 'kv' | 'unconfigured';
  globalTotal?: number;
  eventCount?: number;
  hasLitToday?: boolean;
  hasLitThisEvent?: boolean;
}

interface RemoteCandlePostResponse {
  ok?: boolean;
  storage?: 'kv' | 'unconfigured';
  blockReason?: CandleBlockReason;
  globalTotal?: number;
  eventCount?: number;
}

const DEFAULT_LEDGER: CandleLedger = {
  globalTotal: 0,
  eventCounts: {},
  litEventIds: [],
  lastLitDate: null,
  lastLitEventId: null,
};

/**
 * Returns local calendar date string (YYYY-MM-DD) for strict "same day" checks.
 */
export function getLocalDateKey(timeMs: number = Date.now()): string {
  const d = new Date(timeMs);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isSameLocalDay(eventTimeMs: number, referenceMs: number = Date.now()): boolean {
  return getLocalDateKey(eventTimeMs) === getLocalDateKey(referenceMs);
}

function readLedger(): CandleLedger {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_LEDGER, eventCounts: {}, litEventIds: [] };
    const parsed = JSON.parse(raw) as Partial<CandleLedger>;
    return {
      globalTotal:
        typeof parsed.globalTotal === 'number' &&
        Number.isFinite(parsed.globalTotal) &&
        parsed.globalTotal >= 0
          ? Math.floor(parsed.globalTotal)
          : 0,
      // Keep the ledger bounded: everything here is a local convenience cache.
      eventCounts:
        parsed.eventCounts && typeof parsed.eventCounts === 'object'
          ? Object.fromEntries(Object.entries(parsed.eventCounts).slice(-50))
          : {},
      litEventIds: Array.isArray(parsed.litEventIds)
        ? parsed.litEventIds.filter((id): id is string => typeof id === 'string').slice(-50)
        : [],
      lastLitDate: typeof parsed.lastLitDate === 'string' ? parsed.lastLitDate : null,
      lastLitEventId: typeof parsed.lastLitEventId === 'string' ? parsed.lastLitEventId : null,
    };
  } catch {
    return { ...DEFAULT_LEDGER, eventCounts: {}, litEventIds: [] };
  }
}

function writeLedger(ledger: CandleLedger): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ledger));
  } catch {
    // Ignore storage quota / private-mode write failures
  }
}

function buildStatus(ledger: CandleLedger, eventId: string, nowMs: number): CandleStatus {
  const todayKey = getLocalDateKey(nowMs);
  const hasLitThisEvent = ledger.litEventIds.includes(eventId);
  const hasLitToday = ledger.lastLitDate === todayKey;

  let blockReason: CandleBlockReason = null;
  if (hasLitThisEvent) {
    blockReason = 'already-lit-event';
  } else if (hasLitToday) {
    blockReason = 'already-lit-today';
  }

  return {
    globalTotal: ledger.globalTotal,
    eventCount: ledger.eventCounts[eventId] ?? 0,
    hasLitThisEvent,
    hasLitToday,
    canLight: blockReason === null,
    blockReason,
  };
}

/**
 * Defaults to same-origin `/api/candles` (served by worker/index.ts on Cloudflare Workers).
 * Can be overridden with VITE_CANDLE_API_URL if hosting the API on a separate domain.
 */
function getCandleApiEndpoint(): string {
  const raw = import.meta.env.VITE_CANDLE_API_URL as string | undefined;
  if (raw && typeof raw === 'string' && raw.trim().length > 0) {
    return raw.trim().replace(/\/+$/, '');
  }
  return '/api/candles';
}

function isJsonResponse(res: Response): boolean {
  return (res.headers.get('content-type') ?? '').toLowerCase().includes('application/json');
}

export function getCandleStatus(eventId: string, nowMs: number = Date.now()): CandleStatus {
  const ledger = readLedger();
  return buildStatus(ledger, eventId, nowMs);
}

/**
 * Syncs global count and daily/event lit status from the Cloudflare Worker KV API.
 * Silently falls back to localStorage when running in pure Vite dev without Workers.
 */
export async function syncRemoteCandleCount(
  eventId: string,
  nowMs: number = Date.now(),
): Promise<CandleStatus> {
  const ledger = readLedger();
  const todayKey = getLocalDateKey(nowMs);
  const endpoint = getCandleApiEndpoint();

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    const res = await fetch(
      `${endpoint}?eventId=${encodeURIComponent(eventId)}&dateKey=${encodeURIComponent(todayKey)}`,
      { signal: controller.signal },
    );
    window.clearTimeout(timer);

    if (res.ok && isJsonResponse(res)) {
      const data = (await res.json()) as RemoteCandleGetResponse;
      if (data.storage === 'kv') {
        let changed = false;
        if (typeof data.globalTotal === 'number' && data.globalTotal >= 0) {
          ledger.globalTotal = Math.max(Math.floor(data.globalTotal), ledger.globalTotal);
          changed = true;
        }
        if (typeof data.eventCount === 'number' && data.eventCount >= 0) {
          ledger.eventCounts[eventId] = Math.max(
            Math.floor(data.eventCount),
            ledger.eventCounts[eventId] ?? 0,
          );
          changed = true;
        }
        if (data.hasLitToday && ledger.lastLitDate !== todayKey) {
          ledger.lastLitDate = todayKey;
          changed = true;
        }
        if (data.hasLitThisEvent && !ledger.litEventIds.includes(eventId)) {
          ledger.litEventIds.push(eventId);
          changed = true;
        }
        if (changed) writeLedger(ledger);
      }
    }
  } catch {
    // Gracefully stay on local storage if Worker endpoint is unreachable
  }

  return buildStatus(ledger, eventId, nowMs);
}

/**
 * Lights a white candle for a specific major earthquake.
 * Strictly enforces both locally and on Cloudflare Worker KV:
 *   1. One light per earthquake per user.
 *   2. One light per calendar day per user.
 */
export async function lightCandleForEvent(
  eventId: string,
  nowMs: number = Date.now(),
): Promise<LightCandleResult> {
  const ledger = readLedger();
  const current = buildStatus(ledger, eventId, nowMs);

  if (!current.canLight) {
    return { success: false, status: current };
  }

  const todayKey = getLocalDateKey(nowMs);
  const endpoint = getCandleApiEndpoint();

  // Attempt authoritative sync with Cloudflare Worker KV first when available.
  // Bounded by a timeout so a stalled request cannot leave the button pending.
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId, dateKey: todayKey }),
      signal: controller.signal,
    });

    if (isJsonResponse(res)) {
      const data = (await res.json()) as RemoteCandlePostResponse;

      if (res.status === 409 || res.status === 429) {
        if (typeof data.globalTotal === 'number' && data.globalTotal >= 0) {
          ledger.globalTotal = Math.floor(data.globalTotal);
        }
        if (typeof data.eventCount === 'number' && data.eventCount >= 0) {
          ledger.eventCounts[eventId] = Math.floor(data.eventCount);
        }
        if (data.blockReason === 'already-lit-event' && !ledger.litEventIds.includes(eventId)) {
          ledger.litEventIds.push(eventId);
        }
        if (data.blockReason === 'already-lit-today') {
          ledger.lastLitDate = todayKey;
        }
        writeLedger(ledger);
        return { success: false, status: buildStatus(ledger, eventId, nowMs) };
      }

      if (res.ok && data.ok && data.storage === 'kv') {
        ledger.globalTotal =
          typeof data.globalTotal === 'number' ? Math.floor(data.globalTotal) : ledger.globalTotal + 1;
        ledger.eventCounts[eventId] =
          typeof data.eventCount === 'number'
            ? Math.floor(data.eventCount)
            : (ledger.eventCounts[eventId] ?? 0) + 1;
        ledger.litEventIds.push(eventId);
        ledger.lastLitDate = todayKey;
        ledger.lastLitEventId = eventId;
        writeLedger(ledger);
        return { success: true, status: buildStatus(ledger, eventId, nowMs) };
      }
    }
  } catch {
    // Fall back to local ledger when running without Cloudflare Worker
  } finally {
    window.clearTimeout(timer);
  }

  // Local fallback persistence (pure static / Vite dev / unconfigured KV)
  ledger.globalTotal += 1;
  ledger.eventCounts[eventId] = (ledger.eventCounts[eventId] ?? 0) + 1;
  ledger.litEventIds.push(eventId);
  ledger.lastLitDate = todayKey;
  ledger.lastLitEventId = eventId;
  writeLedger(ledger);

  return {
    success: true,
    status: buildStatus(ledger, eventId, nowMs),
  };
}
