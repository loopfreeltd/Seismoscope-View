import { useEffect, useRef } from 'react';
import { Activity, Maximize2 } from 'lucide-react';
import type { EarthquakeEvent, StationLink } from '../types/seismic';
import { evaluateSeismicTraces, formatUtcClock, hashSeed } from '../utils/seismicPhysics';
import { useI18n } from '../i18n';

interface BottomSeismographProps {
  selectedEvent: EarthquakeEvent | null;
  primaryStationLink: StationLink | null;
  onExpandSpectrum: () => void;
  isSpectrumOpen: boolean;
}

export function BottomSeismograph({
  selectedEvent,
  primaryStationLink,
  onExpandSpectrum,
  isSpectrumOpen,
}: BottomSeismographProps) {
  const { t } = useI18n();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const velocityReadoutRef = useRef<HTMLSpanElement | null>(null);

  const eventRef = useRef(selectedEvent);
  eventRef.current = selectedEvent;
  const linkRef = useRef(primaryStationLink);
  linkRef.current = primaryStationLink;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let disposed = false;
    const startTime = performance.now();

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(parent.clientWidth, 1);
      const h = Math.max(parent.clientHeight, 1);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    const draw = (now: number) => {
      if (disposed) return;
      const elapsedSec = (now - startTime) / 1000;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w <= 0 || h <= 0) {
        rafId = requestAnimationFrame(draw);
        return;
      }

      ctx.clearRect(0, 0, w, h);

      // Subtle dark instrument grid
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = 1;
      const vCols = 16;
      const scrollPx = (elapsedSec * 28) % (w / vCols);
      ctx.beginPath();
      for (let i = 0; i <= vCols + 1; i++) {
        const x = Math.round(i * (w / vCols) - scrollPx) + 0.5;
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      // Horizontal center + upper/lower ticks
      const midY = Math.round(h * 0.5) + 0.5;
      ctx.moveTo(0, midY);
      ctx.lineTo(w, midY);
      ctx.moveTo(0, Math.round(h * 0.22) + 0.5);
      ctx.lineTo(w, Math.round(h * 0.22) + 0.5);
      ctx.moveTo(0, Math.round(h * 0.78) + 0.5);
      ctx.lineTo(w, Math.round(h * 0.78) + 0.5);
      ctx.stroke();

      const ev = eventRef.current;
      const link = linkRef.current;
      const seed = ev ? hashSeed(ev.id) : 0.42;
      const mag = ev ? ev.magnitude : 3.2;
      const depth = ev ? ev.depthKm : 18;
      const dist = link ? link.distanceKm : 650;

      // Draw crisp bright lime-green scrolling seismograph trace
      const samples = Math.min(480, Math.max(160, Math.floor(w * 0.6)));
      const ampPx = h * 0.41;
      let latestVelocity = 0;

      // Faint outer phosphor glow pass
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i <= samples; i++) {
        const x = (i / samples) * w;
        const scrollT = ((i / samples) + elapsedSec * 0.085) % 1;
        const trace = evaluateSeismicTraces(scrollT, seed, mag, depth, dist, elapsedSec * 0.45);
        const combined = Math.max(-1, Math.min(1, trace.pWave * 0.55 + trace.sWave * 0.78 + trace.surfaceWave * 0.5));
        const y = midY - combined * ampPx;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        if (i === samples) latestVelocity = trace.velocityUmPerS;
      }
      ctx.strokeStyle = 'rgba(163, 230, 53, 0.22)';
      ctx.lineWidth = 4.2;
      ctx.stroke();

      // Core razor-sharp lime-green signal line
      ctx.strokeStyle = '#A3E635';
      ctx.lineWidth = 1.35;
      ctx.stroke();
      ctx.restore();

      // Leading live stylus dot on right edge
      const lastTrace = evaluateSeismicTraces((1 + elapsedSec * 0.085) % 1, seed, mag, depth, dist, elapsedSec * 0.45);
      const lastY = midY - Math.max(-1, Math.min(1, lastTrace.pWave * 0.55 + lastTrace.sWave * 0.78 + lastTrace.surfaceWave * 0.5)) * ampPx;
      ctx.fillStyle = '#ECFCCB';
      ctx.beginPath();
      ctx.arc(w - 2, lastY, 2.2, 0, Math.PI * 2);
      ctx.fill();

      if (velocityReadoutRef.current && Math.floor(now / 120) !== Math.floor((now - 16) / 120)) {
        velocityReadoutRef.current.textContent = `${latestVelocity >= 0 ? '+' : ''}${latestVelocity.toFixed(1)} µm/s`;
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  const stationId = primaryStationLink ? `${primaryStationLink.station.id} · ${primaryStationLink.station.channel}` : 'IU.ANMO · BHZ';

  return (
    <div className="h-[88px] w-full cmd-panel rounded-xl flex items-stretch overflow-hidden">
      {/* Left compact telemetry metadata */}
      <div className="w-[216px] shrink-0 px-4 py-2.5 border-r border-slate-400/12 flex flex-col justify-between">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Activity className="w-3.5 h-3.5 text-lime-400 shrink-0" />
            <span className="font-mono text-xs font-semibold text-slate-100 tracking-tight truncate">
              {stationId}
            </span>
          </div>
          <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
            40 Hz
          </span>
        </div>

        <div className="flex items-baseline justify-between gap-2">
          <span
            ref={velocityReadoutRef}
            className="font-mono text-sm font-semibold text-lime-300 tabular-nums"
          >
            +0.0 µm/s
          </span>
          <span className="font-mono text-[11px] text-slate-500 tabular-nums">
            {selectedEvent ? formatUtcClock(selectedEvent.time) : 'UTC'}
          </span>
        </div>

        <div className="text-[11px] text-slate-400 truncate">
          {primaryStationLink
            ? `${primaryStationLink.station.name} · ${Math.round(primaryStationLink.distanceKm)} km`
            : t('Global Broadband Stream')}
        </div>
      </div>

      {/* Scrolling lime-green Canvas 2D seismograph */}
      <div className="flex-1 relative min-w-0 bg-[#05080f]/80">
        <canvas ref={canvasRef} className="w-full h-full block" />
      </div>

      {/* Right expand spectrum action */}
      <div className="shrink-0 px-3 border-l border-slate-400/12 flex items-center">
        <button
          type="button"
          onClick={onExpandSpectrum}
          className={`h-10 px-3.5 rounded-lg text-xs font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 ${
            isSpectrumOpen
              ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
              : 'bg-slate-800/70 text-slate-200 border border-slate-400/15 hover:bg-slate-700/70 hover:text-white'
          }`}
        >
          <Maximize2 className="w-3.5 h-3.5" />
          <span>{t(isSpectrumOpen ? 'Hide Spectrum' : 'Spectrum Lab')}</span>
        </button>
      </div>
    </div>
  );
}
