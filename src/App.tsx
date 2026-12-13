import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  Eye,
  EyeOff,
  Globe,
  Grid3x3,
  Info,
  Moon,
  Radar,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Sun,
} from 'lucide-react';
import type { EarthquakeEvent, FeedTimeframe } from './types/seismic';
import { FEED_METADATA, fetchUsgsFeed } from './services/usgsService';
import {
  getCandleStatus,
  lightCandleForEvent,
  syncRemoteCandleCount,
  type CandleStatus,
} from './services/candleService';
import {
  formatUtcClock,
  getNearestStationLinks,
  GLOBAL_SEISMIC_STATIONS,
  SEVERITY_PALETTE,
} from './utils/seismicPhysics';
import { EarthGlobe, type EarthRenderMode } from './components/EarthGlobe';
import { useMediaQuery } from './hooks/useMediaQuery';
import { I18nProvider, useI18n } from './i18n';
import { LOCALES, pathForLocale } from './i18n/locales';
import { rememberLocale } from './i18n/boot';
import { TimeScrubber } from './components/TimeScrubber';
import { EventFeedPanel, type MinMagFilter } from './components/EventFeedPanel';
import { BottomSeismograph } from './components/BottomSeismograph';
import { MobileCompanion } from './components/MobileCompanion';
import { PrayerVigilBar } from './components/PrayerVigilBar';

// Overlays are not part of the first screen; load them on demand (and prefetch
// during idle below) so the dashboard bundle stays lean without changing layout.
const WaveformAnalysisPanel = lazy(() =>
  import('./components/WaveformAnalysisPanel').then((m) => ({ default: m.WaveformAnalysisPanel })),
);
const PrayerShareModal = lazy(() =>
  import('./components/PrayerShareModal').then((m) => ({ default: m.PrayerShareModal })),
);

const TIMEFRAMES: FeedTimeframe[] = ['all_hour', 'all_day', '2.5_week', 'significant_month'];
const MAJOR_QUAKE_THRESHOLD = 6.0;
// Prayer vigil threshold: only M6.0+ events in the last 24h qualify.
// The ?prayerThreshold= URL override still allows raising or lowering it for QA.
const PRAYER_QUAKE_THRESHOLD = 6.0;
const MAJOR_PATROL_DWELL_MS = 30_000;

export default function App() {
  const { t, locale, info, formatNumber } = useI18n();
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const langMenuRef = useRef<HTMLDivElement | null>(null);
  const langTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [timeframe, setTimeframe] = useState<FeedTimeframe>('all_day');
  // Mount only the globe for the viewport that is actually visible (each globe
  // owns a WebGL context + full texture set; mounting both can crash mobile).
  const isDesktop = useMediaQuery('(min-width: 768px)');

  // Keep <html lang> aligned with what is actually rendered: mobile is
  // English-only even when the page booted in another language.
  useEffect(() => {
    document.documentElement.lang = isDesktop ? info.htmlLang : 'en';
  }, [isDesktop, info.htmlLang]);

  const [events, setEvents] = useState<EarthquakeEvent[]>([]);
  const [todayEvents, setTodayEvents] = useState<EarthquakeEvent[]>([]);
  const [source, setSource] = useState<'usgs-live' | 'snapshot-fallback'>('usgs-live');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [activeStationIndex, setActiveStationIndex] = useState(0);
  const [minMag, setMinMag] = useState<MinMagFilter>(0);
  const [searchQuery, setSearchQuery] = useState('');

  // Time scrubber state (1.0 = Live / full window, 0.0 = oldest edge)
  const [scrubberPos, setScrubberPos] = useState(1);
  const [isPlayingReplay, setIsPlayingReplay] = useState(false);

  // Globe camera, M5+ auto-patrol & manual free-browse state
  const [autoRotate, setAutoRotate] = useState(true);
  const [manualFreeBrowse, setManualFreeBrowse] = useState(false);
  const [patrolIndex, setPatrolIndex] = useState(0);
  const [cameraMode, setCameraMode] = useState<'global' | 'closeup'>('global');
  const [earthMode, setEarthMode] = useState<EarthRenderMode>('night');
  const [showGrid, setShowGrid] = useState(false);
  const [isSpectrumOpen, setIsSpectrumOpen] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const [focusNonce, setFocusNonce] = useState(0);
  const [resetNonce, setResetNonce] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [candleStatus, setCandleStatus] = useState<CandleStatus>(() =>
    getCandleStatus('__init__'),
  );

  // Monotonic request token so a slow, superseded feed response can never
  // overwrite the data of a newer timeframe selection.
  const feedRequestRef = useRef(0);

  const loadFeed = useCallback(
    async (tf: FeedTimeframe, silent = false, signal?: AbortSignal) => {
      const requestId = ++feedRequestRef.current;
      if (!silent) setLoading(true);
      else setRefreshing(true);

      try {
        const result = await fetchUsgsFeed(tf, signal);
        if (requestId !== feedRequestRef.current) return;
        setEvents(result.events);
        if (tf === 'all_day') {
          setTodayEvents(result.events);
        }
        setSource(result.source);
        setNowMs(Date.now());
        setSelectedEventId((prev) => {
          if (prev && result.events.some((e) => e.id === prev)) return prev;
          const strongest = [...result.events].sort(
            (a, b) => b.magnitude - a.magnitude || b.time - a.time,
          )[0];
          return strongest?.id ?? result.events[0]?.id ?? null;
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        // Keep the previous dataset on other failures.
      } finally {
        if (requestId === feedRequestRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadFeed(timeframe, false, controller.signal);
    setScrubberPos(1);
    setIsPlayingReplay(false);

    // Poll USGS real-time GeoJSON every 60 seconds
    const pollId = window.setInterval(() => {
      loadFeed(timeframe, true);
    }, 60_000);
    return () => {
      controller.abort();
      window.clearInterval(pollId);
    };
  }, [timeframe, loadFeed]);

  // Keep the trailing-24h dataset fresh even when browsing 1H / 7D / 30D feeds
  // so the prayer vigil bar reflects real earthquakes from the last 24 hours.
  useEffect(() => {
    if (timeframe === 'all_day') return;
    let active = true;
    const controller = new AbortController();

    const refreshToday = async () => {
      try {
        const res = await fetchUsgsFeed('all_day', controller.signal);
        if (active) setTodayEvents(res.events);
      } catch {
        // Ignore aborts and transient failures here.
      }
    };

    refreshToday();
    const id = window.setInterval(refreshToday, 60_000);
    return () => {
      active = false;
      controller.abort();
      window.clearInterval(id);
    };
  }, [timeframe]);

  // Keep relative timestamps & UTC clock fresh
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  // Warm the overlay chunks while the browser is idle so the first open is instant.
  useEffect(() => {
    const prefetch = () => {
      void import('./components/PrayerShareModal');
      void import('./components/WaveformAnalysisPanel');
    };
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(prefetch, { timeout: 3000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(prefetch, 1500);
    return () => window.clearTimeout(id);
  }, []);

  // Scrubber playback loop
  useEffect(() => {
    if (!isPlayingReplay) return;
    const id = window.setInterval(() => {
      setScrubberPos((prev) => {
        if (prev >= 1) {
          setIsPlayingReplay(false);
          return 1;
        }
        return Math.min(1, prev + 0.012);
      });
    }, 100);
    return () => window.clearInterval(id);
  }, [isPlayingReplay]);

  // Keyboard shortcuts: Escape closes overlays, H toggles Zen Mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Escape') {
        if (isShareModalOpen) setIsShareModalOpen(false);
        else if (isSpectrumOpen) setIsSpectrumOpen(false);
      } else if (e.key === 'h' || e.key === 'H') {
        setZenMode((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isSpectrumOpen, isShareModalOpen]);

  const windowHours = FEED_METADATA[timeframe].windowHours;

  // Apply vertical time scrubber cutoff
  const timeWindowEvents = useMemo(() => {
    if (scrubberPos >= 0.995) return events;
    const spanMs = windowHours * 3_600_000;
    const cutoffMs = nowMs - (1 - scrubberPos) * spanMs;
    return events.filter((e) => e.time <= cutoffMs);
  }, [events, scrubberPos, windowHours, nowMs]);

  // Apply magnitude & search filters
  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return timeWindowEvents.filter((ev) => {
      if (ev.magnitude < minMag) return false;
      if (q && !ev.place.toLowerCase().includes(q) && !ev.regionShort.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [timeWindowEvents, minMag, searchQuery]);

  // All M >= 6.0 events sorted highest magnitude first (most recent tie-breaker)
  const majorPatrolQueue = useMemo(() => {
    return timeWindowEvents
      .filter((ev) => ev.magnitude >= MAJOR_QUAKE_THRESHOLD)
      .sort((a, b) => b.magnitude - a.magnitude || b.time - a.time);
  }, [timeWindowEvents]);

  const isPatrolActive = !manualFreeBrowse && !isPlayingReplay && majorPatrolQueue.length > 0;
  const patrolSignature = useMemo(
    () => majorPatrolQueue.map((e) => e.id).join('|'),
    [majorPatrolQueue],
  );
  const lastPatrolFocusedIdRef = useRef<string | null>(null);

  // Immediately focus highest-magnitude M >= 6.0 location when patrol is active & queue changes
  useEffect(() => {
    if (!isPatrolActive) {
      lastPatrolFocusedIdRef.current = null;
      return;
    }

    const safeIdx = patrolIndex < majorPatrolQueue.length ? patrolIndex : 0;
    if (safeIdx !== patrolIndex) {
      setPatrolIndex(0);
    }
    const target = majorPatrolQueue[safeIdx];
    if (!target) return;

    if (lastPatrolFocusedIdRef.current !== target.id) {
      lastPatrolFocusedIdRef.current = target.id;
      setSelectedEventId(target.id);
      setFocusNonce((n) => n + 1);
    }
  }, [isPatrolActive, patrolSignature, patrolIndex, majorPatrolQueue]);

  // Dwell 30 seconds on each M >= 6.0 location before cycling to the next one
  useEffect(() => {
    if (!isPatrolActive || majorPatrolQueue.length <= 1) return;

    const timerId = window.setInterval(() => {
      setPatrolIndex((prev) => (prev + 1) % majorPatrolQueue.length);
    }, MAJOR_PATROL_DWELL_MS);

    return () => window.clearInterval(timerId);
  }, [isPatrolActive, majorPatrolQueue.length, patrolSignature]);

  // Close the language menu on Escape or a click outside its wrapper.
  useEffect(() => {
    if (!langMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLangMenuOpen(false);
        // The option that had focus is about to unmount; return focus to the
        // trigger instead of letting it fall to <body>.
        langTriggerRef.current?.focus();
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest('[data-lang-menu]')) setLangMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    // Move focus to the selected language so the listbox is keyboard-usable.
    const selected = langMenuRef.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    selected?.focus();
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [langMenuOpen]);

  // Qualification threshold for the prayer vigil. The URL override still allows
  // raising it for QA without a rebuild (e.g. ?prayerThreshold=6).
  const prayerThreshold = useMemo(() => {
    if (typeof window === 'undefined') return PRAYER_QUAKE_THRESHOLD;
    const raw = new URLSearchParams(window.location.search).get('prayerThreshold');
    const parsed = raw !== null ? Number.parseFloat(raw) : Number.NaN;
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : PRAYER_QUAKE_THRESHOLD;
  }, []);

  // Strongest qualifying earthquake in the last 24 hours (panel hidden if none).
  // The bundled offline snapshot is synthetic demo data: never let it drive the
  // vigil bar or accept candle writes for a fictitious event.
  const todayMajorPrayerEvent = useMemo(() => {
    if (source === 'snapshot-fallback') return null;
    const cutoffMs = nowMs - 24 * 3_600_000;
    const qualifying = todayEvents
      .filter((ev) => ev.time >= cutoffMs && ev.magnitude >= prayerThreshold)
      .sort((a, b) => b.magnitude - a.magnitude || b.time - a.time);
    return qualifying[0] ?? null;
  }, [todayEvents, nowMs, prayerThreshold, source]);

  const prayerEventId = todayMajorPrayerEvent?.id ?? null;

  // Sync candle persistence state for the current prayer event. This must not
  // depend on the 15s clock tick or it would re-request KV four times a minute.
  useEffect(() => {
    if (!prayerEventId) {
      setIsShareModalOpen(false);
      return;
    }
    let active = true;
    const stamp = Date.now();
    setCandleStatus(getCandleStatus(prayerEventId, stamp));
    syncRemoteCandleCount(prayerEventId, stamp).then((synced) => {
      if (active) setCandleStatus(synced);
    });
    return () => {
      active = false;
    };
  }, [prayerEventId]);

  const handleLightCandle = useCallback(async (): Promise<boolean> => {
    if (!todayMajorPrayerEvent) return false;
    const result = await lightCandleForEvent(todayMajorPrayerEvent.id, Date.now());
    setCandleStatus(result.status);
    return result.success;
  }, [todayMajorPrayerEvent]);

  const selectedEvent = useMemo(() => {
    return (
      filteredEvents.find((e) => e.id === selectedEventId) ??
      events.find((e) => e.id === selectedEventId) ??
      filteredEvents[0] ??
      events[0] ??
      null
    );
  }, [filteredEvents, events, selectedEventId]);

  const stationLinks = useMemo(() => {
    if (!selectedEvent) return [];
    return getNearestStationLinks(selectedEvent, 5);
  }, [selectedEvent]);

  useEffect(() => {
    setActiveStationIndex(0);
  }, [selectedEvent?.id]);

  // Aggregate telemetry tiles (top-left)
  const stats = useMemo(() => {
    const activeCount = timeWindowEvents.length;
    let peakMag = 0;
    let maxDepth = 0;
    let strongCount = 0;
    for (const ev of timeWindowEvents) {
      if (ev.magnitude > peakMag) peakMag = ev.magnitude;
      if (ev.depthKm > maxDepth) maxDepth = ev.depthKm;
      if (ev.magnitude >= 4.5) strongCount += 1;
    }
    return { activeCount, peakMag, maxDepth, strongCount };
  }, [timeWindowEvents]);

  // Manual globe rotation/zoom -> immediately stay in manual free-browse mode
  const handleUserGlobeInteract = useCallback(() => {
    setManualFreeBrowse(true);
    setAutoRotate(false);
  }, []);

  // Manual selection from feed or globe marker -> focus it and stay in manual mode
  const handleSelectEvent = useCallback((ev: EarthquakeEvent) => {
    setManualFreeBrowse(true);
    setSelectedEventId(ev.id);
    setFocusNonce((n) => n + 1);
  }, []);

  const handleTogglePatrol = () => {
    if (isPatrolActive) {
      setManualFreeBrowse(true);
    } else if (majorPatrolQueue.length > 0) {
      lastPatrolFocusedIdRef.current = null;
      setPatrolIndex(0);
      setManualFreeBrowse(false);
    }
  };

  const handleTogglePlayReplay = () => {
    if (!isPlayingReplay && scrubberPos >= 0.99) {
      setScrubberPos(0.05);
    }
    setIsPlayingReplay((p) => !p);
  };

  const handleToggleCameraMode = () => {
    setCameraMode((prev) => (prev === 'global' ? 'closeup' : 'global'));
    setFocusNonce((n) => n + 1);
  };

  const handleResetView = () => {
    setManualFreeBrowse(true);
    setCameraMode('global');
    setResetNonce((n) => n + 1);
  };

  return (
    <main className="relative w-screen h-screen overflow-hidden cmd-backdrop">
      {/* Subtle full-screen radial focal vignette, fine film grain & faint scanlines */}
      <div className="pointer-events-none fixed inset-0 z-10 cmd-vignette" />
      <div className="pointer-events-none fixed inset-0 z-10 cmd-grain" />
      <div className="pointer-events-none fixed inset-0 z-10 cmd-scanlines" />

      {/* ================================================================= */}
      {/* MOBILE COMPANION VIEW (< 768px)                                   */}
      {/* ================================================================= */}
      {!isDesktop && (
        <I18nProvider locale="en">
          <MobileCompanion
            events={filteredEvents}
            selectedEvent={selectedEvent}
            stationLinks={stationLinks}
            activeStationIndex={activeStationIndex}
            onSelectStationIndex={setActiveStationIndex}
            onSelectEvent={handleSelectEvent}
            onUserInteract={handleUserGlobeInteract}
            autoRotate={autoRotate && !isPatrolActive}
            earthMode={earthMode}
            onChangeEarthMode={setEarthMode}
            focusNonce={focusNonce}
            resetNonce={resetNonce}
            nowMs={nowMs}
            todayPrayerEvent={todayMajorPrayerEvent}
            candleStatus={candleStatus}
            onLightCandle={handleLightCandle}
            onOpenShare={() => setIsShareModalOpen(true)}
            loading={loading}
            source={source}
          />
        </I18nProvider>
      )}

      {/* ================================================================= */}
      {/* DESKTOP COMMAND CENTER (>= 768px)                                 */}
      {/* ================================================================= */}
      {isDesktop && (
      <div className="relative w-full h-full">
        {/* Full-bleed 3D Real Satellite Earth Globe (Centerpiece) */}
        <div className="absolute inset-0 z-0">
          {isDesktop && (
            <EarthGlobe
              events={filteredEvents}
              selectedEvent={selectedEvent}
              stationLinks={stationLinks}
              onSelectEvent={handleSelectEvent}
              onUserInteract={handleUserGlobeInteract}
              autoRotate={autoRotate && !isPatrolActive}
              cameraMode={cameraMode}
              earthMode={earthMode}
              focusNonce={focusNonce}
              resetNonce={resetNonce}
              showGrid={showGrid}
            />
          )}
        </div>

        {/* HUD Overlay Grid — pointer-events-none container so central globe remains 100% interactive */}
        <div className="relative z-20 w-full h-full p-4 flex flex-col justify-between gap-2.5 pointer-events-none">
          {/* Upper Workspace Band: Far-Left Time Scrubber | Center Top-Left Stat Tiles + Open Globe | Right Event Feed */}
          <div className="flex-1 min-h-0 flex items-stretch gap-3.5">
            {/* Far-Left Edge: Thin Vertical 24-Hour Time Scrubber */}
            {!zenMode && (
              <div className="pointer-events-auto h-full">
                <TimeScrubber
                  events={events}
                  windowHours={windowHours}
                  scrubberPosition={scrubberPos}
                  onChangePosition={(p) => {
                    setIsPlayingReplay(false);
                    setScrubberPos(p);
                  }}
                  isPlaying={isPlayingReplay}
                  onTogglePlay={handleTogglePlayReplay}
                />
              </div>
            )}

            {/* Center Viewport Column (Top-left stat tiles + floating camera controls; center stays 100% open!) */}
            <div className="flex-1 min-w-0 flex flex-col justify-between">
              {/* Top-Left Brand + Compact Stat Tiles */}
              <div className="flex items-start justify-between gap-4">
                <div className="pointer-events-auto flex flex-col gap-2.5 max-w-[540px]">
                  {/* Clean Command Brand + Feed Selector */}
                  <div className="flex items-center gap-3 flex-wrap">
                    <h1 className="text-[15px] font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
                      Seismoscope
                    </h1>
                    <span className="text-slate-600" aria-hidden="true">/</span>
                    <div className="flex items-center gap-1 p-0.5 rounded-lg cmd-tile">
                      {TIMEFRAMES.map((tf) => {
                        const active = timeframe === tf;
                        return (
                          <button
                            key={tf}
                            type="button"
                            onClick={() => setTimeframe(tf)}
                            className={`px-2.5 py-1 text-[11px] font-mono rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400/70 ${
                              active
                                ? 'bg-cyan-500/20 text-cyan-200 font-semibold'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {FEED_METADATA[tf].shortLabel}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => loadFeed(timeframe, true)}
                      title={t('Refresh USGS live feed')}
                      aria-label={t('Refresh USGS live feed')}
                      className="w-7 h-7 rounded-lg cmd-tile flex items-center justify-center text-slate-400 hover:text-cyan-200 transition-colors cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-cyan-300' : ''}`} />
                    </button>

                    <span className="font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                      {t(source === 'usgs-live' ? 'USGS Live' : 'Offline demo data')} · {formatUtcClock(nowMs)} UTC
                    </span>
                  </div>

                  {/* Compact Top-Left Stat Tiles with large monospaced numerals */}
                  {!zenMode && (
                    <div className="grid grid-cols-4 gap-2">
                      <StatTile label={t('Active Events')} value={formatNumber(stats.activeCount)} />
                      <StatTile
                        label={t('Peak Mag')}
                        value={stats.peakMag > 0 ? stats.peakMag.toFixed(1) : '--'}
                        accent={
                          stats.peakMag >= 6
                            ? SEVERITY_PALETTE.major.hex
                            : stats.peakMag >= 5
                              ? SEVERITY_PALETTE.strong.hex
                              : SEVERITY_PALETTE.moderate.hex
                        }
                      />
                      <StatTile
                        label={t('Max Depth')}
                        value={
                          stats.maxDepth > 0 ? formatNumber(Math.round(stats.maxDepth)) : '--'
                        }
                        unit="km"
                      />
                      <StatTile
                        label={t('GSN Stations')}
                        value={formatNumber(GLOBAL_SEISMIC_STATIONS.length)}
                      />
                    </div>
                  )}
                </div>

                {/* Top-Right of Center Canvas: Compact Globe Camera & Earth Mode Controls */}
                <div className="pointer-events-auto flex items-center gap-1.5 flex-wrap justify-end">
                  {/* M6+ Auto-Focus Patrol indicator / resume control */}
                  {majorPatrolQueue.length > 0 && (
                    <button
                      type="button"
                      onClick={handleTogglePatrol}
                      title={t(
                        isPatrolActive
                          ? 'Auto-focusing M≥6.0 events (30s each). Click or drag globe for manual control.'
                          : 'Resume automatic M≥6.0 focus patrol (highest magnitude first, 30s each).',
                      )}
                      className={`h-8 px-2.5 rounded-lg cmd-tile text-[11px] font-mono tabular-nums flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isPatrolActive
                          ? 'text-red-200 border-red-400/45 bg-red-500/15'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <Radar className="w-3.5 h-3.5" />
                      <span>
                        {isPatrolActive
                          ? t('M6+ Auto {current}/{total}', {
                              current: Math.min(patrolIndex + 1, majorPatrolQueue.length),
                              total: majorPatrolQueue.length,
                            })
                          : t('M6+ Auto')}
                      </span>
                    </button>
                  )}

                  {/* One-click Earth Mode Switcher: Night Orbital / Real Day-Night */}
                  <div
                    role="group"
                    aria-label={t('Earth rendering mode')}
                    className="h-8 p-0.5 rounded-lg cmd-tile flex items-center gap-0.5"
                  >
                    <button
                      type="button"
                      onClick={() => setEarthMode('night')}
                      className={`h-full px-2.5 rounded-md text-[11px] font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        earthMode === 'night'
                          ? 'bg-cyan-500/22 text-cyan-200'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <Moon className="w-3 h-3" />
                      <span>{t('Night')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEarthMode('day-night')}
                      className={`h-full px-2.5 rounded-md text-[11px] font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        earthMode === 'day-night'
                          ? 'bg-sky-500/24 text-sky-100'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <Sun className="w-3 h-3" />
                      <span>{t('Day-Night')}</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleToggleCameraMode}
                    title={t(cameraMode === 'closeup' ? 'Switch to global overview' : 'Hero close-up on selected epicenter')}
                    className={`h-8 px-3 rounded-lg cmd-tile text-[11px] font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      cameraMode === 'closeup'
                        ? 'text-cyan-200 border-cyan-400/45 bg-cyan-500/15'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {cameraMode === 'closeup' ? <Globe className="w-3.5 h-3.5" /> : <Crosshair className="w-3.5 h-3.5" />}
                    <span>{t(cameraMode === 'closeup' ? 'Global View' : 'Hero Close-Up')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowGrid((g) => !g)}
                    title={t(showGrid ? 'Hide coordinate grid' : 'Show lat/lon coordinate grid')}
                    aria-label={t(showGrid ? 'Hide coordinate grid' : 'Show lat/lon coordinate grid')}
                    className={`w-8 h-8 rounded-lg cmd-tile flex items-center justify-center transition-colors cursor-pointer ${
                      showGrid ? 'text-cyan-300 border-cyan-400/45 bg-cyan-500/15' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Grid3x3 className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setAutoRotate((r) => !r)}
                    title={t(autoRotate ? 'Pause globe rotation' : 'Resume globe rotation')}
                    aria-label={t(autoRotate ? 'Pause globe rotation' : 'Resume globe rotation')}
                    className={`w-8 h-8 rounded-lg cmd-tile flex items-center justify-center transition-colors cursor-pointer ${
                      autoRotate && !isPatrolActive ? 'text-cyan-300' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={handleResetView}
                    title={t('Reset camera angle')}
                    aria-label={t('Reset camera angle')}
                    className="w-8 h-8 rounded-lg cmd-tile flex items-center justify-center text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setZenMode((z) => !z)}
                    title={t('Toggle Zen Mode (H)')}
                    aria-label={t(zenMode ? 'Show dashboard panels' : 'Hide dashboard panels')}
                    className="w-8 h-8 rounded-lg cmd-tile flex items-center justify-center text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
                  >
                    {zenMode ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  </button>

                  <a
                    href={info.slug ? `/${info.slug}/about` : '/about'}
                    title={t('About Seismoscope')}
                    aria-label={t('About Seismoscope')}
                    className="w-8 h-8 rounded-lg cmd-tile flex items-center justify-center text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
                  >
                    <Info className="w-3.5 h-3.5" />
                  </a>

                  <div data-lang-menu className="relative">
                    <button
                      ref={langTriggerRef}
                      type="button"
                      onClick={() => setLangMenuOpen((open) => !open)}
                      title={t('Change language')}
                      aria-label={t('Change language')}
                      aria-haspopup="listbox"
                      aria-expanded={langMenuOpen}
                      aria-controls="language-menu"
                      className={`w-8 h-8 rounded-lg cmd-tile flex items-center justify-center font-mono text-[9px] leading-none tracking-tight whitespace-nowrap font-medium transition-colors cursor-pointer ${
                        langMenuOpen ? 'text-cyan-200 border-cyan-400/45 bg-cyan-500/15' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {info.short}
                    </button>

                    {langMenuOpen && (
                      <div
                        id="language-menu"
                        ref={langMenuRef}
                        role="listbox"
                        aria-label={t('Language')}
                        onKeyDown={(e) => {
                          const items = Array.from(
                            langMenuRef.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [],
                          );
                          const index = items.indexOf(document.activeElement as HTMLElement);
                          if (e.key === 'ArrowDown') {
                            e.preventDefault();
                            items[(index + 1) % items.length]?.focus();
                          } else if (e.key === 'ArrowUp') {
                            e.preventDefault();
                            items[(index - 1 + items.length) % items.length]?.focus();
                          } else if (e.key === 'Home') {
                            e.preventDefault();
                            items[0]?.focus();
                          } else if (e.key === 'End') {
                            e.preventDefault();
                            items[items.length - 1]?.focus();
                          } else if (e.key === 'Tab') {
                            // Dismiss the popup and keep focus on the trigger;
                            // the next Tab moves on from there.
                            e.preventDefault();
                            setLangMenuOpen(false);
                            langTriggerRef.current?.focus();
                          }
                        }}
                        className="absolute right-0 top-full mt-1.5 z-50 w-52 max-h-[60vh] overflow-y-auto cmd-scroll cmd-panel-dark rounded-xl border border-slate-400/15 p-1.5 shadow-2xl"
                      >
                        {LOCALES.map((option) => {
                          const active = option.code === locale;
                          return (
                            <button
                              key={option.code}
                              type="button"
                              role="option"
                              aria-selected={active}
                              onClick={() => {
                                rememberLocale(option.code);
                                window.location.assign(
                                  pathForLocale(option.code) +
                                    window.location.search +
                                    window.location.hash,
                                );
                              }}
                              className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                                active
                                  ? 'bg-cyan-500/15 text-cyan-200'
                                  : 'text-slate-300 hover:bg-slate-500/10 hover:text-slate-100'
                              }`}
                            >
                              <span className="text-xs font-medium truncate">{option.native}</span>
                              <span className={`font-mono text-[9.5px] shrink-0 ${active ? 'text-cyan-300' : 'text-slate-500'}`}>
                                {option.short}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>

            </div>

            {/* Right Edge: Darker Frosted Glass Live Event Feed Panel */}
            {!zenMode && (
              <div className="pointer-events-auto h-full">
                <EventFeedPanel
                  events={filteredEvents}
                  selectedEventId={selectedEvent?.id ?? null}
                  selectedEvent={selectedEvent}
                  onSelectEvent={handleSelectEvent}
                  minMag={minMag}
                  onChangeMinMag={setMinMag}
                  searchQuery={searchQuery}
                  onChangeSearch={setSearchQuery}
                  loading={loading}
                  nowMs={nowMs}
                />
              </div>
            )}
          </div>

          {/* Bottom Band: Compact Centered Transparent Prayer Bar (only when the last 24h has a qualifying M6.0+) + Scrolling Seismograph */}
          {!zenMode && (
            <div className="shrink-0 flex flex-col gap-2">
              {todayMajorPrayerEvent && (
                <div className="w-full flex justify-center pointer-events-none">
                  <PrayerVigilBar
                    event={todayMajorPrayerEvent}
                    candleStatus={candleStatus}
                    onLightCandle={handleLightCandle}
                    onOpenShare={() => setIsShareModalOpen(true)}
                  />
                </div>
              )}

              <div className="pointer-events-auto">
                <BottomSeismograph
                  selectedEvent={selectedEvent}
                  primaryStationLink={stationLinks[activeStationIndex] ?? stationLinks[0] ?? null}
                  onExpandSpectrum={() => setIsSpectrumOpen((o) => !o)}
                  isSpectrumOpen={isSpectrumOpen}
                />
              </div>
            </div>
          )}
        </div>

        {/* Floating Waveform / Spectrum Analysis Panel (4:3 Instrument Overlay) */}
        {isSpectrumOpen && selectedEvent && (
          <div className="fixed inset-0 z-40 flex items-center justify-center p-6 bg-[#020409]/72">
            <Suspense fallback={null}>
              <WaveformAnalysisPanel
                event={selectedEvent}
                stationLinks={stationLinks}
                activeStationIndex={activeStationIndex}
                onSelectStationIndex={setActiveStationIndex}
                onClose={() => setIsSpectrumOpen(false)}
              />
            </Suspense>
          </div>
        )}
      </div>
      )}

      {/* Prayer Tribute Share Modal (Desktop + Mobile) */}
      {isShareModalOpen && todayMajorPrayerEvent && (
        <Suspense fallback={null}>
          <I18nProvider locale={isDesktop ? locale : 'en'}>
            <PrayerShareModal
              event={todayMajorPrayerEvent}
              globalTotal={candleStatus.globalTotal}
              onClose={() => setIsShareModalOpen(false)}
            />
          </I18nProvider>
        </Suspense>
      )}
    </main>
  );
}

function StatTile({
  label,
  value,
  unit,
  accent,
}: {
  label: string;
  value: string;
  unit?: string;
  accent?: string;
}) {
  return (
    <div className="cmd-tile rounded-xl px-3 py-2.5 min-w-[104px]">
      <div className="text-[11px] text-slate-400 truncate">{label}</div>
      <div className="mt-1 flex items-baseline gap-1 font-mono tabular-nums">
        <span
          className="text-xl font-semibold leading-none tracking-tight"
          style={{ color: accent ?? '#F8FAFC' }}
        >
          {value}
        </span>
        {unit && <span className="text-[10px] text-slate-500">{unit}</span>}
      </div>
    </div>
  );
}
