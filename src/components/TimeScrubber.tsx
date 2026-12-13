import { useMemo, useRef } from 'react';
import { Pause, Play } from 'lucide-react';
import type { EarthquakeEvent } from '../types/seismic';
import { useI18n } from '../i18n';

interface TimeScrubberProps {
  events: EarthquakeEvent[];
  windowHours: number;
  /** Fraction in [0, 1], where 1 = Live (now), 0 = oldest boundary of window */
  scrubberPosition: number;
  onChangePosition: (nextPos: number) => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
}

/**
 * Edit 4: Thin vertical time-scrubber on the far left edge of the dashboard
 * with 24 hour ticks, subtle seismic density bars, and a draggable glowing handle.
 */
export function TimeScrubber({
  events,
  windowHours,
  scrubberPosition,
  onChangePosition,
  isPlaying,
  onTogglePlay,
}: TimeScrubberProps) {
  const { t, formatNumber } = useI18n();
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  // Bin events into 24 vertical slices (index 0 = top/live, index 23 = bottom/oldest)
  const densityBuckets = useMemo(() => {
    const bins = new Array<number>(24).fill(0);
    const now = Date.now();
    const spanMs = windowHours * 3_600_000;
    for (const ev of events) {
      const ageMs = Math.max(0, now - ev.time);
      if (ageMs > spanMs) continue;
      const idx = Math.min(23, Math.floor((ageMs / spanMs) * 24));
      bins[idx] += 1;
    }
    const maxCount = Math.max(1, ...bins);
    return bins.map((c) => c / maxCount);
  }, [events, windowHours]);

  const updateFromClientY = (clientY: number) => {
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    // Top of track = 1.0 (Live), bottom = 0.0 (-windowHours)
    const relY = (clientY - rect.top) / Math.max(rect.height, 1);
    const clamped = Math.max(0, Math.min(1, 1 - relY));
    onChangePosition(clamped);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromClientY(e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    updateFromClientY(e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    draggingRef.current = false;
    e.currentTarget.releasePointerCapture(e.pointerId);
  };

  const hoursAgo = Math.round((1 - scrubberPosition) * windowHours);
  const handleTopPct = (1 - scrubberPosition) * 100;

  return (
    <aside
      aria-label={t('24-hour seismic time scrubber')}
      className="w-[50px] shrink-0 h-full cmd-panel rounded-xl py-3 flex flex-col items-center justify-between select-none"
    >
      {/* Top label */}
      <div className="text-center">
        <div className="font-mono text-[10px] font-semibold text-cyan-300 tabular-nums">
          {scrubberPosition >= 0.99 ? t('LIVE') : `-${formatNumber(hoursAgo)}h`}
        </div>
      </div>

      {/* Vertical 24-tick interactive rail */}
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label={t('Time window scrub handle')}
        aria-valuemin={0}
        aria-valuemax={windowHours}
        aria-valuenow={Math.round(scrubberPosition * windowHours)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp') onChangePosition(Math.min(1, scrubberPosition + 1 / 24));
          if (e.key === 'ArrowDown') onChangePosition(Math.max(0, scrubberPosition - 1 / 24));
        }}
        className="relative flex-1 w-full my-3 flex flex-col justify-between items-center cursor-ns-resize focus-visible:outline-none"
      >
        {/* Hairline vertical spine */}
        <div className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-px bg-slate-500/25" />

        {/* Active illuminated range below handle */}
        <div
          className="absolute bottom-0 left-1/2 -translate-x-1/2 w-[1.5px] bg-cyan-400/55 transition-[height] duration-75"
          style={{ height: `${scrubberPosition * 100}%` }}
        />

        {/* 24 Hour Ticks + subtle event density micro-bars */}
        {densityBuckets.map((density, idx) => {
          const isMajor = idx % 6 === 0;
          return (
            <div key={idx} className="relative w-full flex items-center justify-center h-0">
              <span
                className={`block h-px transition-colors ${
                  isMajor ? 'w-3.5 bg-slate-400/60' : 'w-2 bg-slate-600/50'
                }`}
              />
              {density > 0 && (
                <span
                  className="absolute right-1.5 h-[2px] rounded-full bg-cyan-400/45"
                  style={{ width: `${Math.max(2, Math.round(density * 10))}px` }}
                />
              )}
            </div>
          );
        })}

        {/* Small glowing scrub handle */}
        <div
          className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-cyan-300 border-2 border-[#050810] shadow-[0_0_12px_rgba(34,211,238,0.85)] pointer-events-none"
          style={{ top: `${handleTopPct}%` }}
        />
      </div>

      {/* Bottom play/pause replay button */}
      <button
        type="button"
        onClick={onTogglePlay}
        aria-label={t(isPlaying ? 'Pause time replay' : 'Play time replay')}
        title={t(isPlaying ? 'Pause replay' : 'Replay time window')}
        className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-cyan-200 hover:bg-slate-800/80 border border-slate-400/12 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60"
      >
        {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
      </button>
    </aside>
  );
}
