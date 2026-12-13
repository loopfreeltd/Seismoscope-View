import { useEffect, useRef, useState } from 'react';
import { Crosshair, Search, X } from 'lucide-react';
import type { EarthquakeEvent } from '../types/seismic';
import { formatCoords, SEVERITY_PALETTE } from '../utils/seismicPhysics';
import { useI18n } from '../i18n';
import { formatRelative } from '../i18n/format';

export type MinMagFilter = 0 | 2.5 | 4.5 | 6.0;

interface EventFeedPanelProps {
  events: EarthquakeEvent[];
  selectedEventId: string | null;
  selectedEvent: EarthquakeEvent | null;
  onSelectEvent: (event: EarthquakeEvent) => void;
  minMag: MinMagFilter;
  onChangeMinMag: (val: MinMagFilter) => void;
  searchQuery: string;
  onChangeSearch: (q: string) => void;
  loading: boolean;
  nowMs: number;
}

const MAG_FILTERS: Array<{ value: MinMagFilter; label: string }> = [
  { value: 0, label: 'All' },
  { value: 2.5, label: '2.5+' },
  { value: 4.5, label: '4.5+' },
  { value: 6.0, label: '6.0+' },
];

export function EventFeedPanel({
  events,
  selectedEventId,
  selectedEvent,
  onSelectEvent,
  minMag,
  onChangeMinMag,
  searchQuery,
  onChangeSearch,
  loading,
  nowMs,
}: EventFeedPanelProps) {
  // Cap the initial render; "Show more" grows the list in pages so a 260-event
  // feed never mounts hundreds of rows at once on low-end hardware.
  const { t, locale, formatNumber } = useI18n();
  const [visibleCount, setVisibleCount] = useState(120);
  const listRef = useRef<HTMLDivElement | null>(null);

  // Keep the row for a globe/marker selection visible in the feed.
  useEffect(() => {
    if (!selectedEventId) return;
    const row = listRef.current?.querySelector<HTMLElement>(
      `[data-event-id="${selectedEventId}"]`,
    );
    row?.scrollIntoView({ block: 'nearest' });
  }, [selectedEventId]);

  return (
    <aside
      aria-label={t('Live seismic event feed')}
      className="w-[324px] shrink-0 h-full cmd-panel-dark rounded-xl flex flex-col overflow-hidden"
    >
      {/* Header + Filter Controls */}
      <div className="px-4 pt-3.5 pb-3 border-b border-slate-400/12 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[13px] font-semibold tracking-tight text-slate-100">
            {t('Live Event Feed')}
          </h2>
          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
            {t('{count} events', { count: formatNumber(events.length) })}
          </span>
        </div>

        {/* Interactive magnitude filter bar */}
        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#050810] border border-slate-400/12">
          {MAG_FILTERS.map((f) => {
            const active = minMag === f.value;
            return (
              <button
                key={f.value}
                type="button"
                onClick={() => onChangeMinMag(f.value)}
                className={`flex-1 py-1 text-[11px] font-mono rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400/70 ${
                  active
                    ? 'bg-slate-800/95 text-slate-100 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {t(f.label)}
              </button>
            );
          })}
        </div>

        {/* Compact region search */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onChangeSearch(e.target.value)}
            placeholder={t('Filter region...')}
            aria-label={t('Filter earthquakes by region')}
            className="w-full h-8 pl-8 pr-7 rounded-lg bg-[#050810] border border-slate-400/14 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/50 transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onChangeSearch('')}
              aria-label={t('Clear search')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* High-contrast scrollable event rows (Edit 2) */}
      <div ref={listRef} className="flex-1 overflow-y-auto cmd-scroll divide-y divide-slate-400/10">
        {loading && events.length === 0 ? (
          <div className="p-4 space-y-2.5">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div
                key={idx}
                className="h-12 rounded-lg bg-slate-800/35 animate-pulse"
              />
            ))}
          </div>
        ) : events.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400">
            {t('No seismic events match this filter window.')}
          </div>
        ) : (
          <>
          {events.slice(0, visibleCount).map((ev) => {
            const palette = SEVERITY_PALETTE[ev.severity];
            const isSelected = ev.id === selectedEventId;

            return (
              <button
                key={ev.id}
                type="button"
                data-event-id={ev.id}
                onClick={() => onSelectEvent(ev)}
                className={`w-full px-3.5 py-2.5 text-left flex items-center gap-3 transition-colors cursor-pointer focus-visible:outline-none focus-visible:bg-slate-800/70 ${
                  isSelected
                    ? 'bg-slate-800/75'
                    : 'hover:bg-slate-800/40'
                }`}
              >
                {/* Strict 4-step rounded magnitude badge */}
                <div
                  className="w-11 h-8 rounded-md border font-mono text-xs font-bold tabular-nums flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: palette.badgeBg,
                    color: palette.badgeText,
                    borderColor: palette.badgeBorder,
                  }}
                >
                  {ev.magnitude.toFixed(1)}
                </div>

                {/* Region + depth / relative time metadata */}
                <div className="flex-1 min-w-0">
                  <div className="text-[12.5px] font-medium text-slate-100 truncate leading-tight">
                    {ev.regionShort}
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 font-mono text-[10.5px] text-slate-400 tabular-nums">
                    <span>{ev.depthKm.toFixed(0)} km</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatRelative(locale, ev.time, nowMs)}</span>
                  </div>
                </div>

                {/* Tiny seismic envelope sparkline */}
                <MiniSparkline points={ev.sparkline} stroke={palette.hex} />

                {/* Clean static severity status dot (non-pulsing, paired with numeric magnitude) */}
                <span
                  aria-label={t('{severity} severity', { severity: t(palette.label) })}
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{
                    backgroundColor: palette.hex,
                    boxShadow: isSelected ? `0 0 8px ${palette.hex}` : 'none',
                  }}
                />
              </button>
            );
          })}
          {events.length > visibleCount && (
            <button
              type="button"
              onClick={() => setVisibleCount((count) => count + 120)}
              className="w-full py-3 text-[11px] font-medium text-cyan-300 hover:text-cyan-200 border-t border-slate-400/10 cursor-pointer"
            >
              {t('Show {shown} more of {remaining} remaining events', {
                shown: formatNumber(Math.min(120, events.length - visibleCount)),
                remaining: formatNumber(events.length - visibleCount),
              })}
            </button>
          )}
          </>
        )}
      </div>

      {/* Pinned selected-epicenter readout (above the legend footer) */}
      {selectedEvent && (
        <div className="px-3 py-2.5 border-t border-slate-400/12">
          <div
            key={selectedEvent.id}
            className="selected-card-flash rounded-lg border border-cyan-400/30 bg-cyan-500/[0.06] px-3 py-2 shadow-[inset_2px_0_0_0_rgba(34,211,238,0.65)]"
          >
            <div className="flex items-center gap-1.5 mb-1.5">
              <Crosshair className="w-3 h-3 text-cyan-300 shrink-0" aria-hidden="true" />
              <span className="text-[10px] font-medium tracking-[0.08em] text-cyan-300">
                {t('Current')}
              </span>
              <span className="ml-auto font-mono text-[9.5px] text-slate-500">{t('selected')}</span>
            </div>
            <div className="flex items-center gap-2.5">
              <span
                className="font-mono text-sm font-bold tabular-nums px-1.5 py-0.5 rounded-md border shrink-0"
                style={{
                  backgroundColor: SEVERITY_PALETTE[selectedEvent.severity].badgeBg,
                  color: SEVERITY_PALETTE[selectedEvent.severity].badgeText,
                  borderColor: SEVERITY_PALETTE[selectedEvent.severity].badgeBorder,
                }}
              >
                {selectedEvent.magnitude.toFixed(1)}
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-slate-100 truncate leading-tight">
                  {selectedEvent.place}
                </div>
                <div className="font-mono text-[10.5px] text-slate-400 tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                  <span>{formatCoords(selectedEvent.latitude, selectedEvent.longitude)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedEvent.depthKm.toFixed(1)} km</span>
                  {selectedEvent.tsunami && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-slate-300 font-medium">{t('Tsunami zone')}</span>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Strict 4-step legend footer */}
      <div className="px-4 py-2.5 border-t border-slate-400/12 flex items-center justify-between text-[10px] font-mono text-slate-400">
        {(['minor', 'moderate', 'strong', 'major'] as const).map((tier) => {
          const p = SEVERITY_PALETTE[tier];
          const range =
            tier === 'minor'
              ? '<3.5'
              : tier === 'moderate'
                ? '3.5+'
                : tier === 'strong'
                  ? '5.0+'
                  : '6.0+';
          return (
            <div key={tier} className="flex items-center gap-1.5">
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: p.hex }}
              />
              <span>{range}</span>
            </div>
          );
        })}
      </div>
    </aside>
  );
}

function MiniSparkline({ points, stroke }: { points: number[]; stroke: string }) {
  const width = 46;
  const height = 20;
  const mid = height / 2;

  const d = points
    .map((val, i) => {
      const x = (i / (points.length - 1)) * width;
      const y = mid - val * (height * 0.44);
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="shrink-0 opacity-90"
      aria-hidden="true"
    >
      <path d={d} fill="none" stroke={stroke} strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
