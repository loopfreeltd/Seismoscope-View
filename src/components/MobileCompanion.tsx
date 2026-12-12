import { lazy, Suspense, useState } from 'react';
import { Activity, AlertTriangle, Crosshair, Globe, List, Moon, Radio, Sun, X } from 'lucide-react';
import type { EarthquakeEvent, StationLink } from '../types/seismic';
import { EarthGlobe, type EarthRenderMode } from './EarthGlobe';
import { useMediaQuery } from '../hooks/useMediaQuery';
const WaveformAnalysisPanel = lazy(() =>
  import('./WaveformAnalysisPanel').then((m) => ({ default: m.WaveformAnalysisPanel })),
);
import { PrayerVigilBar } from './PrayerVigilBar';
import type { CandleStatus } from '../services/candleService';
import { formatCoords, formatRelativeTime, SEVERITY_PALETTE } from '../utils/seismicPhysics';

type MobileTab = 'globe' | 'events' | 'waveform' | 'stations';

interface MobileCompanionProps {
  events: EarthquakeEvent[];
  selectedEvent: EarthquakeEvent | null;
  stationLinks: StationLink[];
  activeStationIndex: number;
  onSelectStationIndex: (idx: number) => void;
  onSelectEvent: (ev: EarthquakeEvent) => void;
  onUserInteract: () => void;
  autoRotate: boolean;
  earthMode: EarthRenderMode;
  onChangeEarthMode: (mode: EarthRenderMode) => void;
  focusNonce: number;
  resetNonce: number;
  nowMs: number;
  todayPrayerEvent: EarthquakeEvent | null;
  candleStatus: CandleStatus;
  onLightCandle: () => Promise<boolean>;
  onOpenShare: () => void;
  loading: boolean;
  source: 'usgs-live' | 'snapshot-fallback';
}

/**
 * Section 4: Mobile Companion (9:19.5 dark-mode alert service).
 * Top 45% compact 3D globe, muted amber alert banner, glassmorphic card stack,
 * and thumb-reachable bottom 4-icon tab bar with subtle green accent glow.
 */
export function MobileCompanion({
  events,
  selectedEvent,
  stationLinks,
  activeStationIndex,
  onSelectStationIndex,
  onSelectEvent,
  onUserInteract,
  autoRotate,
  earthMode,
  onChangeEarthMode,
  focusNonce,
  resetNonce,
  nowMs,
  todayPrayerEvent,
  candleStatus,
  onLightCandle,
  onOpenShare,
  loading,
  source,
}: MobileCompanionProps) {
  const [activeTab, setActiveTab] = useState<MobileTab>('globe');
  // Only mount the compact globe while the mobile layout is actually visible;
  // the desktop globe has its own WebGL context and texture set.
  const isMobileViewport = useMediaQuery('(max-width: 767px)');
  // Event explicitly picked from the globe marker: show a detail card so the
  // tap has visible feedback even when the event is not among the newest rows.
  const [pickedId, setPickedId] = useState<string | null>(null);
  const pickedEvent = pickedId ? (events.find((e) => e.id === pickedId) ?? null) : null;

  // USGS lists an event as significant when its computed significance (sig)
  // reaches 600; magnitude alone would flag every moderate M5.0. The USGS
  // tsunami flag only marks tsunamigenic regions, not an issued advisory.
  const majorAlert = events.find((e) => e.significance >= 600) ?? null;

  const handleCardSelect = (ev: EarthquakeEvent) => {
    onSelectEvent(ev);
    setPickedId(null);
    if (activeTab === 'events') {
      setActiveTab('globe');
    }
  };

  const handleGlobeSelect = (ev: EarthquakeEvent) => {
    onSelectEvent(ev);
    setPickedId(ev.id);
  };

  return (
    <div className="md:hidden relative w-full h-full flex flex-col bg-[#03050a] text-slate-100 overflow-hidden">
      {/* Main content region above thumb bar */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {/* Offline fallback is synthetic demo data: make that unmistakable. */}
        {source === 'snapshot-fallback' && (
          <div className="shrink-0 flex items-center gap-1.5 px-3.5 py-1.5 bg-amber-500/12 border-b border-amber-400/25 text-[10.5px] font-medium text-amber-200">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Offline demo data — USGS unreachable. Not live.</span>
          </div>
        )}

        {/* Upper 45%: Compact 3D Globe — kept mounted while switching tabs.
            Re-creating the WebGL context on every switch freezes mobile browsers,
            so this node only hides (and its render loop pauses) on other tabs. */}
        <div
          className={
            activeTab === 'globe'
              ? 'relative h-[45%] shrink-0 w-full border-b border-slate-400/12'
              : 'hidden'
          }
        >
              {isMobileViewport && (
                <EarthGlobe
                  events={events}
                  selectedEvent={selectedEvent}
                  stationLinks={stationLinks}
                  onSelectEvent={handleGlobeSelect}
                  onUserInteract={onUserInteract}
                  autoRotate={autoRotate}
                  cameraMode="global"
                  earthMode={earthMode}
                  focusNonce={focusNonce}
                  resetNonce={resetNonce}
                  isCompact={true}
                />
              )}

              {/* Instant feedback while the first USGS feed / WebGL scene is loading */}
              {loading && events.length === 0 && (
                <div className="pointer-events-none absolute inset-0 z-[1] flex items-center justify-center">
                  <span className="text-[11px] tracking-[0.18em] text-slate-400 animate-pulse">
                    SYNCING SEISMIC FEED…
                  </span>
                </div>
              )}

              {/* Subtle top floating telemetry strip + Night / Day-Night toggle */}
              <div className="pointer-events-none absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                <span className="text-sm font-semibold tracking-tight text-slate-100">
                  Seismoscope
                </span>
                <div className="pointer-events-auto flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onChangeEarthMode(earthMode === 'night' ? 'day-night' : 'night')}
                    aria-label="Toggle Earth night or day-night view"
                    className="h-7 px-2.5 rounded-md bg-[#070b14]/88 border border-slate-400/20 text-[11px] font-medium text-slate-200 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {earthMode === 'night' ? <Moon className="w-3 h-3 text-cyan-300" /> : <Sun className="w-3 h-3 text-sky-300" />}
                    <span>{earthMode === 'night' ? 'Night' : 'Day-Night'}</span>
                  </button>
                  {selectedEvent && (
                    <span className="font-mono text-xs tabular-nums text-slate-300 bg-[#070b14]/85 border border-slate-400/15 px-2 py-1 rounded-md">
                      M{selectedEvent.magnitude.toFixed(1)}
                    </span>
                  )}
                </div>
              </div>
        </div>

        {/* Selected-from-globe detail card: immediate feedback for marker taps */}
        {activeTab === 'globe' && pickedEvent && (
          <div className="shrink-0 px-3.5 pt-2">
            <div
              key={pickedEvent.id}
              className="selected-card-flash rounded-xl cmd-panel-dark border border-cyan-400/30 bg-cyan-500/[0.06] px-3 py-2 shadow-[inset_2px_0_0_0_rgba(34,211,238,0.65)]"
            >
              <div className="flex items-center gap-1.5 mb-1.5">
                <Crosshair className="w-3 h-3 text-cyan-300 shrink-0" aria-hidden="true" />
                <span className="text-[10px] font-medium tracking-[0.08em] text-cyan-300">
                  Current
                </span>
                <span className="ml-auto font-mono text-[9.5px] text-slate-500">selected</span>
                <button
                  type="button"
                  onClick={() => setPickedId(null)}
                  aria-label="Dismiss selected event"
                  className="shrink-0 p-0.5 -mr-1 rounded-md text-slate-400 hover:text-slate-100 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex items-center gap-2.5">
                <span
                  className="font-mono text-sm font-bold tabular-nums px-1.5 py-0.5 rounded-md border shrink-0"
                  style={{
                    backgroundColor: SEVERITY_PALETTE[pickedEvent.severity].badgeBg,
                    color: SEVERITY_PALETTE[pickedEvent.severity].badgeText,
                    borderColor: SEVERITY_PALETTE[pickedEvent.severity].badgeBorder,
                  }}
                >
                  {pickedEvent.magnitude.toFixed(1)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-slate-100 truncate leading-tight">
                    {pickedEvent.place}
                  </div>
                  <div className="font-mono text-[10.5px] text-slate-400 tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-0.5">
                    <span>{formatCoords(pickedEvent.latitude, pickedEvent.longitude)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{pickedEvent.depthKm.toFixed(1)} km</span>
                    <span aria-hidden="true">·</span>
                    <span className="whitespace-nowrap">{formatRelativeTime(pickedEvent.time, nowMs)}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'globe' && (
          <>
            {/* Prayer vigil: fixed between the globe and the scrollable event list */}
            {todayPrayerEvent && (
              <div className="shrink-0 pt-2 pb-0.5">
                <PrayerVigilBar
                  event={todayPrayerEvent}
                  candleStatus={candleStatus}
                  onLightCandle={onLightCandle}
                  onOpenShare={onOpenShare}
                  compact={true}
                />
              </div>
            )}

            {/* Lower 55%: Alert banner + Glassmorphic recent events stack */}
            <div className="flex-1 min-h-0 overflow-y-auto cmd-scroll px-3.5 py-3 space-y-2.5">
              {majorAlert && (
                <button
                  type="button"
                  onClick={() => onSelectEvent(majorAlert)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-amber-500/12 border border-amber-400/30 text-left flex items-center gap-3 active:scale-[0.99] transition-transform cursor-pointer"
                >
                  <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-amber-200 truncate">
                      M{majorAlert.magnitude.toFixed(1)} Significant Event · {majorAlert.regionShort}
                    </div>
                    <div className="font-mono text-[11px] text-amber-200/75 tabular-nums">
                      {majorAlert.depthKm.toFixed(1)} km · {formatRelativeTime(majorAlert.time, nowMs)}
                    </div>
                  </div>
                </button>
              )}

              {loading && events.length === 0 && <MobileEventSkeletons count={7} />}

              {events.slice(0, 30).map((ev) => (
                <MobileEventCard
                  key={ev.id}
                  event={ev}
                  isSelected={selectedEvent?.id === ev.id}
                  nowMs={nowMs}
                  onSelect={handleCardSelect}
                />
              ))}
            </div>
          </>
        )}

        {activeTab === 'events' && (
          <div className="flex-1 min-h-0 overflow-y-auto cmd-scroll px-3.5 py-4 space-y-2.5">
            <div className="flex items-baseline justify-between mb-1">
              <h1 className="text-base font-semibold text-slate-100">Global Event Stream</h1>
              <span className="font-mono text-xs text-slate-400 tabular-nums">{events.length} events</span>
            </div>
            {loading && events.length === 0 ? (
              <MobileEventSkeletons count={10} />
            ) : (
              events.slice(0, 60).map((ev) => (
                <MobileEventCard
                  key={ev.id}
                  event={ev}
                  isSelected={selectedEvent?.id === ev.id}
                  nowMs={nowMs}
                  onSelect={handleCardSelect}
                />
              ))
            )}
            {events.length > 60 && (
              <p className="pt-2 text-center text-[11px] text-slate-500">
                Showing the 60 most recent of {events.length} events.
              </p>
            )}
          </div>
        )}

        {activeTab === 'waveform' &&
          (selectedEvent ? (
            <div className="flex-1 min-h-0 overflow-y-auto cmd-scroll p-3">
              <Suspense fallback={null}>
                <WaveformAnalysisPanel
                  event={selectedEvent}
                  stationLinks={stationLinks}
                  activeStationIndex={activeStationIndex}
                  onSelectStationIndex={onSelectStationIndex}
                  embedded={true}
                />
              </Suspense>
            </div>
          ) : (
            <MobileEmptyHint text={loading ? 'LOADING WAVEFORM DATA…' : 'NO EVENT SELECTED'} />
          ))}

        {activeTab === 'stations' && (
          <div className="flex-1 min-h-0 overflow-y-auto cmd-scroll px-3.5 py-4 space-y-2.5">
            <div className="flex items-baseline justify-between mb-1">
              <h1 className="text-base font-semibold text-slate-100">Nearest FDSN Stations</h1>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                {selectedEvent ? `M${selectedEvent.magnitude.toFixed(1)}` : 'GSN'}
              </span>
            </div>
            {stationLinks.length === 0 && (
              <MobileEmptyHint
                text={loading ? 'LOADING STATION TELEMETRY…' : 'NO STATION DATA'}
                compact
              />
            )}

            {stationLinks.map((link, idx) => (
              <button
                key={link.station.id}
                type="button"
                onClick={() => {
                  onSelectStationIndex(idx);
                  setActiveTab('waveform');
                }}
                className={`w-full p-3.5 rounded-xl cmd-tile text-left flex items-center justify-between gap-3 cursor-pointer ${
                  idx === activeStationIndex ? 'border-cyan-400/45' : ''
                }`}
              >
                <div className="min-w-0">
                  <div className="font-mono text-sm font-semibold text-slate-100">
                    {link.station.id} · {link.station.name}
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    {link.station.region} · {formatCoords(link.station.latitude, link.station.longitude)}
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  <div className="text-sm font-semibold text-cyan-300">
                    {Math.round(link.distanceKm)} km
                  </div>
                  <div className="text-[11px] text-lime-300">
                    P +{link.pArrivalSec.toFixed(1)}s
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Bottom Tab Bar: 4 minimal thumb-reachable icons, subtle green accent glow, <= 15% sticky height */}
      <nav
        aria-label="Mobile navigation"
        className="h-[60px] shrink-0 bg-[#060910]/96 border-t border-slate-400/14 px-2 flex items-center justify-around"
      >
        {(
          [
            { id: 'globe', label: 'Globe', icon: Globe },
            { id: 'events', label: 'Events', icon: List },
            { id: 'waveform', label: 'Spectrum', icon: Activity },
            { id: 'stations', label: 'Stations', icon: Radio },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`min-w-[68px] h-11 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                active
                  ? 'text-lime-300 bg-lime-400/10 shadow-[0_0_18px_rgba(163,230,53,0.16)]'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="text-[10px] font-medium">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

function MobileEventCard({
  event,
  isSelected,
  nowMs,
  onSelect,
}: {
  event: EarthquakeEvent;
  isSelected: boolean;
  nowMs: number;
  onSelect: (ev: EarthquakeEvent) => void;
}) {
  const palette = SEVERITY_PALETTE[event.severity];
  return (
    <button
      type="button"
      onClick={() => onSelect(event)}
      className={`w-full min-h-[60px] px-3.5 py-2.5 rounded-xl cmd-tile text-left flex items-center gap-3 transition-colors cursor-pointer ${
        isSelected ? 'border-cyan-400/45 bg-slate-800/65' : ''
      }`}
    >
      <div
        className="w-12 h-10 rounded-lg border font-mono text-sm font-bold tabular-nums flex items-center justify-center shrink-0"
        style={{
          backgroundColor: palette.badgeBg,
          color: palette.badgeText,
          borderColor: palette.badgeBorder,
        }}
      >
        {event.magnitude.toFixed(1)}
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium text-slate-100 truncate">
          {event.regionShort}
        </div>
        <div className="mt-0.5 flex items-center gap-2 font-mono text-xs text-slate-400 tabular-nums">
          <span>{event.depthKm.toFixed(1)} km</span>
          <span aria-hidden="true">·</span>
          <span>{formatRelativeTime(event.time, nowMs)}</span>
          <span aria-hidden="true">·</span>
          <span style={{ color: palette.badgeText }}>{palette.label}</span>
        </div>
      </div>
    </button>
  );
}

function MobileEventSkeletons({ count }: { count: number }) {
  return (
    <div className="space-y-2.5" aria-hidden="true">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="h-[64px] rounded-xl bg-slate-800/35 animate-pulse" />
      ))}
    </div>
  );
}

function MobileEmptyHint({ text, compact = false }: { text: string; compact?: boolean }) {
  return (
    <div className={compact ? 'py-6 text-center' : 'flex-1 flex items-center justify-center py-10 text-center'}>
      <span className="text-[11px] tracking-[0.18em] text-slate-500 animate-pulse">{text}</span>
    </div>
  );
}
