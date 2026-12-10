import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Crosshair,
  Eye,
  EyeOff,
  Globe,
  Grid3x3,
  Moon,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Sun,
} from 'lucide-react';
import type { EarthquakeEvent, FeedTimeframe } from './types/seismic';
import { FEED_METADATA, fetchUsgsFeed } from './services/usgsService';
import {
  formatCoords,
  formatUtcClock,
  getNearestStationLinks,
  GLOBAL_SEISMIC_STATIONS,
  SEVERITY_PALETTE,
} from './utils/seismicPhysics';
import { EarthGlobe, type EarthRenderMode } from './components/EarthGlobe';
import { TimeScrubber } from './components/TimeScrubber';
import { EventFeedPanel, type MinMagFilter } from './components/EventFeedPanel';
import { BottomSeismograph } from './components/BottomSeismograph';
import { WaveformAnalysisPanel } from './components/WaveformAnalysisPanel';
import { MobileCompanion } from './components/MobileCompanion';

const TIMEFRAMES: FeedTimeframe[] = ['all_hour', 'all_day', '2.5_week', 'significant_month'];

export default function App() {
  const [timeframe, setTimeframe] = useState<FeedTimeframe>('all_day');
  const [events, setEvents] = useState<EarthquakeEvent[]>([]);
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

  // Globe camera & HUD state
  const [autoRotate, setAutoRotate] = useState(true);
  const [cameraMode, setCameraMode] = useState<'global' | 'closeup'>('global');
  const [earthMode, setEarthMode] = useState<EarthRenderMode>('night');
  const [showGrid, setShowGrid] = useState(false);
  const [isSpectrumOpen, setIsSpectrumOpen] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const [focusNonce, setFocusNonce] = useState(0);
  const [resetNonce, setResetNonce] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const loadFeed = useCallback(async (tf: FeedTimeframe, silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);

    try {
      const result = await fetchUsgsFeed(tf);
      setEvents(result.events);
      setSource(result.source);
      setNowMs(Date.now());
      setSelectedEventId((prev) => {
        if (prev && result.events.some((e) => e.id === prev)) return prev;
        // Default focus to strongest event in the feed for immediate visual impact
        const strongest = [...result.events].sort((a, b) => b.magnitude - a.magnitude)[0];
        return strongest?.id ?? result.events[0]?.id ?? null;
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadFeed(timeframe, false);
    setScrubberPos(1);
    setIsPlayingReplay(false);

    // Poll USGS real-time GeoJSON every 60 seconds
    const pollId = window.setInterval(() => {
      loadFeed(timeframe, true);
    }, 60_000);
    return () => window.clearInterval(pollId);
  }, [timeframe, loadFeed]);

  // Keep relative timestamps & UTC clock fresh
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(id);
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

  // Keyboard shortcuts: Escape closes Spectrum Lab, H toggles Zen Mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Escape' && isSpectrumOpen) {
        setIsSpectrumOpen(false);
      } else if (e.key === 'h' || e.key === 'H') {
        setZenMode((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isSpectrumOpen]);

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

  const handleSelectEvent = useCallback((ev: EarthquakeEvent) => {
    setSelectedEventId(ev.id);
    setFocusNonce((n) => n + 1);
  }, []);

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
    setCameraMode('global');
    setResetNonce((n) => n + 1);
  };

  return (
    <main className="relative w-screen h-screen overflow-hidden cmd-backdrop">
      {/* Subtle full-screen radial focal vignette, fine film grain & faint scanlines (Edit 5 + Style Baseline) */}
      <div className="pointer-events-none fixed inset-0 z-10 cmd-vignette" />
      <div className="pointer-events-none fixed inset-0 z-10 cmd-grain" />
      <div className="pointer-events-none fixed inset-0 z-10 cmd-scanlines" />

      {/* ================================================================= */}
      {/* MOBILE COMPANION VIEW (< 768px — Section 4)                       */}
      {/* ================================================================= */}
      <MobileCompanion
        events={filteredEvents}
        selectedEvent={selectedEvent}
        stationLinks={stationLinks}
        activeStationIndex={activeStationIndex}
        onSelectStationIndex={setActiveStationIndex}
        onSelectEvent={handleSelectEvent}
        earthMode={earthMode}
        onChangeEarthMode={setEarthMode}
        focusNonce={focusNonce}
        resetNonce={resetNonce}
        nowMs={nowMs}
      />

      {/* ================================================================= */}
      {/* DESKTOP COMMAND CENTER (>= 768px — Sections 1, 2, 3, 6)           */}
      {/* ================================================================= */}
      <div className="hidden md:block relative w-full h-full">
        {/* Full-bleed 3D Real Satellite Earth Globe (Centerpiece) */}
        <div className="absolute inset-0 z-0">
          <EarthGlobe
            events={filteredEvents}
            selectedEvent={selectedEvent}
            stationLinks={stationLinks}
            onSelectEvent={handleSelectEvent}
            autoRotate={autoRotate}
            cameraMode={cameraMode}
            earthMode={earthMode}
            focusNonce={focusNonce}
            resetNonce={resetNonce}
            showGrid={showGrid}
          />
        </div>

        {/* HUD Overlay Grid — pointer-events-none container so central globe remains 100% interactive */}
        <div className="relative z-20 w-full h-full p-4 flex flex-col justify-between gap-3 pointer-events-none">
          {/* Upper Workspace Band: Far-Left Time Scrubber | Center Top-Left Stat Tiles + Open Globe | Right Event Feed */}
          <div className="flex-1 min-h-0 flex items-stretch gap-3.5">
            {/* Far-Left Edge: Thin Vertical 24-Hour Time Scrubber (Edit 4) */}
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
                      title="Refresh USGS live feed"
                      aria-label="Refresh USGS live feed"
                      className="w-7 h-7 rounded-lg cmd-tile flex items-center justify-center text-slate-400 hover:text-cyan-200 transition-colors cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-cyan-300' : ''}`} />
                    </button>

                    <span className="font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                      {source === 'usgs-live' ? 'USGS Live' : 'Offline Snapshot'} · {formatUtcClock(nowMs)} UTC
                    </span>
                  </div>

                  {/* Compact Top-Left Stat Tiles with large monospaced numerals */}
                  {!zenMode && (
                    <div className="grid grid-cols-4 gap-2">
                      <StatTile label="Active Events" value={stats.activeCount.toString()} />
                      <StatTile
                        label="Peak Mag"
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
                        label="Max Depth"
                        value={stats.maxDepth > 0 ? `${Math.round(stats.maxDepth)}` : '--'}
                        unit="km"
                      />
                      <StatTile
                        label="GSN Stations"
                        value={GLOBAL_SEISMIC_STATIONS.length.toString()}
                      />
                    </div>
                  )}
                </div>

                {/* Top-Right of Center Canvas: Compact Globe Camera & Earth Mode Controls */}
                <div className="pointer-events-auto flex items-center gap-1.5">
                  {/* One-click Earth Mode Switcher: Night Orbital / Real Day-Night */}
                  <div
                    role="group"
                    aria-label="Earth rendering mode"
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
                      <span>Night</span>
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
                      <span>Day-Night</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleToggleCameraMode}
                    title={cameraMode === 'closeup' ? 'Switch to global overview' : 'Hero close-up on selected epicenter'}
                    className={`h-8 px-3 rounded-lg cmd-tile text-[11px] font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      cameraMode === 'closeup'
                        ? 'text-cyan-200 border-cyan-400/45 bg-cyan-500/15'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {cameraMode === 'closeup' ? <Globe className="w-3.5 h-3.5" /> : <Crosshair className="w-3.5 h-3.5" />}
                    <span>{cameraMode === 'closeup' ? 'Global View' : 'Hero Close-Up'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowGrid((g) => !g)}
                    title={showGrid ? 'Hide coordinate grid' : 'Show lat/lon coordinate grid'}
                    aria-label={showGrid ? 'Hide coordinate grid' : 'Show lat/lon coordinate grid'}
                    className={`w-8 h-8 rounded-lg cmd-tile flex items-center justify-center transition-colors cursor-pointer ${
                      showGrid ? 'text-cyan-300 border-cyan-400/45 bg-cyan-500/15' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Grid3x3 className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setAutoRotate((r) => !r)}
                    title={autoRotate ? 'Pause globe rotation' : 'Resume globe rotation'}
                    aria-label={autoRotate ? 'Pause globe rotation' : 'Resume globe rotation'}
                    className={`w-8 h-8 rounded-lg cmd-tile flex items-center justify-center transition-colors cursor-pointer ${
                      autoRotate ? 'text-cyan-300' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={handleResetView}
                    title="Reset camera angle"
                    aria-label="Reset camera angle"
                    className="w-8 h-8 rounded-lg cmd-tile flex items-center justify-center text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setZenMode((z) => !z)}
                    title="Toggle Zen Mode (H)"
                    aria-label={zenMode ? 'Show dashboard panels' : 'Hide dashboard panels'}
                    className="w-8 h-8 rounded-lg cmd-tile flex items-center justify-center text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
                  >
                    {zenMode ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              {/* Subtle Selected Epicenter Readout anchored bottom-left above seismograph */}
              {!zenMode && selectedEvent && (
                <div className="pointer-events-auto self-start cmd-tile rounded-xl px-3.5 py-2.5 flex items-center gap-3.5 max-w-[460px]">
                  <span
                    className="font-mono text-base font-bold tabular-nums px-2 py-0.5 rounded-md border shrink-0"
                    style={{
                      backgroundColor: SEVERITY_PALETTE[selectedEvent.severity].badgeBg,
                      color: SEVERITY_PALETTE[selectedEvent.severity].badgeText,
                      borderColor: SEVERITY_PALETTE[selectedEvent.severity].badgeBorder,
                    }}
                  >
                    {selectedEvent.magnitude.toFixed(1)}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100 truncate">
                      {selectedEvent.place}
                    </div>
                    <div className="font-mono text-[11px] text-slate-400 tabular-nums flex items-center gap-2 mt-0.5">
                      <span>{formatCoords(selectedEvent.latitude, selectedEvent.longitude)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{selectedEvent.depthKm.toFixed(1)} km</span>
                      {selectedEvent.tsunami && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-300 font-semibold">Tsunami Advisory</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Right Edge: Darker Frosted Glass Live Event Feed Panel (Edit 2) */}
            {!zenMode && (
              <div className="pointer-events-auto h-full">
                <EventFeedPanel
                  events={filteredEvents}
                  selectedEventId={selectedEvent?.id ?? null}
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

          {/* Bottom Strip: Full-Width Scrolling Lime-Green Seismograph Waveform */}
          {!zenMode && (
            <div className="pointer-events-auto shrink-0">
              <BottomSeismograph
                selectedEvent={selectedEvent}
                primaryStationLink={stationLinks[activeStationIndex] ?? stationLinks[0] ?? null}
                onExpandSpectrum={() => setIsSpectrumOpen((o) => !o)}
                isSpectrumOpen={isSpectrumOpen}
              />
            </div>
          )}
        </div>

        {/* Section 3: Floating Waveform / Spectrum Analysis Panel (4:3 Instrument Overlay) */}
        {isSpectrumOpen && selectedEvent && (
          <div className="fixed inset-0 z-40 flex items-center justify-center p-6 bg-[#020409]/72">
            <WaveformAnalysisPanel
              event={selectedEvent}
              stationLinks={stationLinks}
              activeStationIndex={activeStationIndex}
              onSelectStationIndex={setActiveStationIndex}
              onClose={() => setIsSpectrumOpen(false)}
            />
          </div>
        )}
      </div>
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
