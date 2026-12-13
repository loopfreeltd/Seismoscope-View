import { useEffect, useRef, useState } from 'react';
import { ExternalLink, X } from 'lucide-react';
import type { EarthquakeEvent, StationLink } from '../types/seismic';
import { useI18n } from '../i18n';
import {
  evaluateSeismicTraces,
  formatCoords,
  formatUtcClock,
  hashSeed,
  SEVERITY_PALETTE,
} from '../utils/seismicPhysics';

interface WaveformAnalysisPanelProps {
  event: EarthquakeEvent;
  stationLinks: StationLink[];
  activeStationIndex: number;
  onSelectStationIndex: (idx: number) => void;
  onClose?: () => void;
  embedded?: boolean;
}

interface HoverReadout {
  xPct: number;
  timeOffsetSec: number;
  pAmp: number;
  sAmp: number;
  surfAmp: number;
  domFreqHz: number;
}

/**
 * Teal-to-magenta spectral energy colormap matching Prompt #3 specification.
 */
function spectrogramColor(intensity: number): [number, number, number] {
  const v = Math.max(0, Math.min(1, intensity));
  if (v < 0.25) {
    const t = v / 0.25;
    return [
      Math.round(7 + t * 5),
      Math.round(12 + t * 62),
      Math.round(24 + t * 72),
    ];
  }
  if (v < 0.55) {
    const t = (v - 0.25) / 0.3;
    return [
      Math.round(12 + t * 24),
      Math.round(74 + t * 116),
      Math.round(96 + t * 88),
    ];
  }
  if (v < 0.8) {
    const t = (v - 0.55) / 0.25;
    return [
      Math.round(36 + t * 144),
      Math.round(190 - t * 92),
      Math.round(184 + t * 30),
    ];
  }
  const t = (v - 0.8) / 0.2;
  return [
    Math.round(180 + t * 64),
    Math.round(98 - t * 34),
    Math.round(214 - t * 38),
  ];
}

export function WaveformAnalysisPanel({
  event,
  stationLinks,
  activeStationIndex,
  onSelectStationIndex,
  onClose,
  embedded = false,
}: WaveformAnalysisPanelProps) {
  const { t, formatNumber } = useI18n();
  const tracesCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const specCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hover, setHover] = useState<HoverReadout | null>(null);
  const hoverXRef = useRef<number | null>(null);

  const activeLink = stationLinks[activeStationIndex] ?? stationLinks[0] ?? null;
  const severity = SEVERITY_PALETTE[event.severity];
  const seed = hashSeed(`${event.id}-${activeLink?.station.id ?? 'default'}`);
  const distKm = activeLink?.distanceKm ?? 520;

  // Render live 3-channel stacked waveforms (P-wave lime, S-wave cyan, Surface amber)
  useEffect(() => {
    const canvas = tracesCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let disposed = false;
    const start = performance.now();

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

    const pOnsetNorm = 0.14;
    const distFactor = Math.min(1, distKm / 4500);
    const sOnsetNorm = Math.min(0.54, pOnsetNorm + 0.14 + distFactor * 0.22);
    const surfOnsetNorm = Math.min(0.72, sOnsetNorm + 0.12 + distFactor * 0.12);

    const draw = (now: number) => {
      if (disposed) return;
      const elapsed = (now - start) / 1000;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w <= 0 || h <= 0) {
        rafId = requestAnimationFrame(draw);
        return;
      }

      ctx.clearRect(0, 0, w, h);

      const topPad = 14;
      const bottomPad = 24;
      const usableH = h - topPad - bottomPad;
      const laneH = usableH / 3;
      const centers = [
        topPad + laneH * 0.5,
        topPad + laneH * 1.5,
        topPad + laneH * 2.5,
      ];

      // Faint calibrated graticule
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      const timeCols = 6;
      for (let c = 0; c <= timeCols; c++) {
        const x = Math.round((c / timeCols) * w) + 0.5;
        ctx.moveTo(x, topPad);
        ctx.lineTo(x, h - bottomPad);
      }
      for (let lane = 0; lane < 3; lane++) {
        const yMid = Math.round(centers[lane]) + 0.5;
        ctx.moveTo(0, yMid);
        ctx.lineTo(w, yMid);
        if (lane > 0) {
          const yDiv = Math.round(topPad + lane * laneH) + 0.5;
          ctx.moveTo(0, yDiv);
          ctx.lineTo(w, yDiv);
        }
      }
      ctx.stroke();

      // Phase arrival vertical dashed markers (P, S, R)
      const phaseMarkers = [
        { norm: pOnsetNorm, label: 'P', color: 'rgba(163, 230, 53, 0.45)' },
        { norm: sOnsetNorm, label: 'S', color: 'rgba(34, 211, 238, 0.45)' },
        { norm: surfOnsetNorm, label: 'LR', color: 'rgba(245, 158, 11, 0.45)' },
      ];
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.font = '600 10px "JetBrains Mono", monospace';
      for (const pm of phaseMarkers) {
        const px = Math.round(pm.norm * w) + 0.5;
        ctx.strokeStyle = pm.color;
        ctx.beginPath();
        ctx.moveTo(px, topPad);
        ctx.lineTo(px, h - bottomPad);
        ctx.stroke();
        ctx.fillStyle = pm.color;
        ctx.fillText(pm.label, px + 4, topPad + 10);
      }
      ctx.restore();

      // Draw the 3 stacked glowing traces
      const channels = [
        { key: 'pWave' as const, color: '#A3E635', glow: 'rgba(163, 230, 53, 0.22)', label: t('P-WAVE · Z'), center: centers[0] },
        { key: 'sWave' as const, color: '#22D3EE', glow: 'rgba(34, 211, 238, 0.22)', label: t('S-WAVE · N'), center: centers[1] },
        { key: 'surfaceWave' as const, color: '#F59E0B', glow: 'rgba(245, 158, 11, 0.22)', label: t('SURFACE · E'), center: centers[2] },
      ];

      const samples = Math.min(460, Math.max(200, Math.floor(w * 0.72)));
      const laneAmp = laneH * 0.39;

      for (const ch of channels) {
        ctx.save();
        ctx.beginPath();
        for (let i = 0; i <= samples; i++) {
          const tNorm = i / samples;
          const x = tNorm * w;
          const val = evaluateSeismicTraces(
            tNorm,
            seed,
            event.magnitude,
            event.depthKm,
            distKm,
            elapsed * 0.55,
          )[ch.key];
          const y = ch.center - val * laneAmp;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = ch.glow;
        ctx.lineWidth = 4;
        ctx.stroke();

        ctx.strokeStyle = ch.color;
        ctx.lineWidth = 1.35;
        ctx.stroke();
        ctx.restore();

        // Subtle left-aligned channel label
        ctx.font = '500 10px "JetBrains Mono", monospace';
        ctx.fillStyle = ch.color;
        ctx.fillText(ch.label, 8, ch.center - laneAmp + 8);
      }

      // Bottom time axis ticks
      ctx.font = '400 10px "JetBrains Mono", monospace';
      ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
      for (let c = 0; c <= timeCols; c++) {
        const sec = Math.round((c / timeCols) * 120);
        const x = (c / timeCols) * w;
        const label = c === 0 ? 'T+0s' : `+${sec}s`;
        const alignOffset = c === timeCols ? -34 : c === 0 ? 4 : -14;
        ctx.fillText(label, x + alignOffset, h - 7);
      }

      // Interactive cursor crosshair line
      if (hoverXRef.current !== null) {
        const hx = Math.round(hoverXRef.current * w) + 0.5;
        ctx.save();
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(hx, topPad);
        ctx.lineTo(hx, h - bottomPad);
        ctx.stroke();
        ctx.restore();
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [event.id, event.magnitude, event.depthKm, distKm, seed]);

  // Render static high-precision Canvas 2D Heat-Strip Spectrogram (teal-to-magenta)
  useEffect(() => {
    const canvas = specCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const renderSpectrogram = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const w = Math.max(Math.floor(parent.clientWidth), 1);
      const h = Math.max(Math.floor(parent.clientHeight), 1);
      canvas.width = w;
      canvas.height = h;

      const img = ctx.createImageData(w, h);
      const data = img.data;

      const pOnset = 0.14;
      const distFactor = Math.min(1, distKm / 4500);
      const sOnset = Math.min(0.54, pOnset + 0.14 + distFactor * 0.22);
      const surfOnset = Math.min(0.72, sOnset + 0.12 + distFactor * 0.12);
      const magBoost = Math.min(1.0, Math.max(0.35, (event.magnitude - 1.2) / 6.0));

      for (let y = 0; y < h; y++) {
        // Frequency normalized: top = 15 Hz, bottom = 0.1 Hz
        const freqNorm = 1 - y / Math.max(h - 1, 1);

        for (let x = 0; x < w; x++) {
          const tNorm = x / Math.max(w - 1, 1);
          let energy = 0.08 + 0.05 * Math.sin(tNorm * 38 + freqNorm * 14 + seed * 31);

          // P-wave broadband high-frequency burst
          if (tNorm >= pOnset) {
            const dt = tNorm - pOnset;
            const timeEnv = Math.min(1, dt * 32) * Math.exp(-dt * 4.5);
            const freqBand = Math.exp(-Math.pow((freqNorm - 0.62) / 0.28, 2));
            energy += timeEnv * freqBand * 0.85 * magBoost;
          }

          // S-wave strong mid-frequency packet
          if (tNorm >= sOnset) {
            const dt = tNorm - sOnset;
            const timeEnv = Math.min(1, dt * 20) * Math.exp(-dt * 2.8);
            const freqBand = Math.exp(-Math.pow((freqNorm - 0.38) / 0.24, 2));
            energy += timeEnv * freqBand * 0.98 * magBoost;
          }

          // Surface wave dispersive low-frequency tail
          if (tNorm >= surfOnset) {
            const dt = tNorm - surfOnset;
            const timeEnv = Math.min(1, dt * 14) * Math.exp(-dt * 1.7);
            const centerF = 0.16 + dt * 0.18;
            const freqBand = Math.exp(-Math.pow((freqNorm - centerF) / 0.16, 2));
            energy += timeEnv * freqBand * 0.92 * magBoost;
          }

          // Micro-spectral texture ripple
          energy += (Math.sin(tNorm * 120 + seed * 19) * Math.cos(freqNorm * 45)) * 0.04;

          const [r, g, b] = spectrogramColor(energy);
          const idx = (y * w + x) * 4;
          data[idx] = r;
          data[idx + 1] = g;
          data[idx + 2] = b;
          data[idx + 3] = 255;
        }
      }

      ctx.putImageData(img, 0, 0);
    };

    renderSpectrogram();
    const ro = new ResizeObserver(renderSpectrogram);
    if (canvas.parentElement) ro.observe(canvas.parentElement);
    return () => ro.disconnect();
  }, [event.id, event.magnitude, distKm, seed]);

  const handlePointerMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    hoverXRef.current = xPct;

    const sample = evaluateSeismicTraces(xPct, seed, event.magnitude, event.depthKm, distKm, 0);
    const scale = Math.pow(10, Math.max(0.4, event.magnitude - 2.6)) * (1 / (1 + distKm / 1200)) * 18;
    const domFreq = xPct < 0.35 ? 6.4 : xPct < 0.65 ? 2.8 : 0.7;

    setHover({
      xPct,
      timeOffsetSec: Math.round(xPct * 120),
      pAmp: Number((sample.pWave * scale * 0.75).toFixed(1)),
      sAmp: Number((sample.sWave * scale).toFixed(1)),
      surfAmp: Number((sample.surfaceWave * scale * 1.1).toFixed(1)),
      domFreqHz: domFreq,
    });
  };

  const handlePointerLeave = () => {
    hoverXRef.current = null;
    setHover(null);
  };

  const spLagSec = activeLink ? Math.max(0, activeLink.sArrivalSec - activeLink.pArrivalSec) : 0;

  return (
    <div
      className={`${
        embedded ? 'w-full h-full' : 'w-[min(860px,92vw)] max-h-[82vh]'
      } cmd-panel-dark rounded-2xl overflow-hidden flex flex-col`}
    >
      {/* Top Instrument Header */}
      <div className="px-5 py-3.5 border-b border-slate-400/12 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <span
            className="font-mono text-sm font-bold tabular-nums px-2.5 py-1 rounded-md border shrink-0"
            style={{
              backgroundColor: severity.badgeBg,
              color: severity.badgeText,
              borderColor: severity.badgeBorder,
            }}
          >
            {event.magnitude.toFixed(1)}
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-100 truncate">
              {event.place}
            </h2>
            <div className="flex items-center gap-2 text-xs font-mono text-slate-400 tabular-nums">
              <span>{formatCoords(event.latitude, event.longitude)}</span>
              <span aria-hidden="true">·</span>
              <span>{formatUtcClock(event.time)} UTC</span>
              <span aria-hidden="true">·</span>
              <span>{t(severity.label)}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Station selector tabs */}
          {stationLinks.length > 0 && (
            <div className="hidden sm:flex items-center gap-1 p-0.5 rounded-lg bg-slate-900/90 border border-slate-400/12">
              {stationLinks.slice(0, 4).map((link, idx) => (
                <button
                  key={link.station.id}
                  type="button"
                  onClick={() => onSelectStationIndex(idx)}
                  className={`px-2 py-1 text-[11px] font-mono rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    idx === activeStationIndex
                      ? 'bg-cyan-500/20 text-cyan-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {link.station.code}
                </button>
              ))}
            </div>
          )}

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={t('Close waveform analysis panel')}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Main 4:3 Body: Stacked 3-trace waveform + Spectrogram on left, Metric Stack on right */}
      <div className="flex-1 min-h-0 flex flex-col md:flex-row">
        {/* Left Waveform & Spectrogram Column */}
        <div className="flex-1 min-w-0 p-4 flex flex-col gap-3">
          {/* Three Stacked Traces */}
          <div
            className="relative flex-1 min-h-[210px] rounded-xl bg-[#060910] border border-slate-400/12 overflow-hidden cursor-crosshair"
            onMouseMove={handlePointerMove}
            onMouseLeave={handlePointerLeave}
          >
            <canvas ref={tracesCanvasRef} className="w-full h-full block" />

            {/* Floating Crosshair Readout Tooltip */}
            {hover && (
              <div
                className="pointer-events-none absolute top-2.5 z-20 px-2.5 py-2 rounded-lg cmd-panel-dark text-[11px] font-mono tabular-nums space-y-0.5"
                style={{
                  left: hover.xPct > 0.68 ? undefined : `calc(${hover.xPct * 100}% + 10px)`,
                  right: hover.xPct > 0.68 ? `calc(${(1 - hover.xPct) * 100}% + 10px)` : undefined,
                }}
              >
                <div className="text-slate-300 font-semibold">
                  T+{hover.timeOffsetSec}s · {hover.domFreqHz.toFixed(1)} Hz
                </div>
                <div className="text-lime-300">P: {hover.pAmp >= 0 ? '+' : ''}{hover.pAmp} µm/s</div>
                <div className="text-cyan-300">S: {hover.sAmp >= 0 ? '+' : ''}{hover.sAmp} µm/s</div>
                <div className="text-amber-300">R: {hover.surfAmp >= 0 ? '+' : ''}{hover.surfAmp} µm/s</div>
              </div>
            )}
          </div>

          {/* Heat-Strip Spectrogram (Teal-to-Magenta) */}
          <div className="shrink-0">
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 mb-1.5 px-0.5">
              <span>{t('Spectrogram · 0.1–15.0 Hz')}</span>
              <div className="flex items-center gap-2">
                <span>{t('Low')}</span>
                <span
                  className="inline-block w-20 h-2 rounded-sm"
                  style={{
                    background: 'linear-gradient(90deg, #070c18 0%, #0d9488 38%, #a855f7 74%, #ec4899 100%)',
                  }}
                />
                <span>{t('Peak dB')}</span>
              </div>
            </div>
            <div
              className="relative h-[74px] rounded-xl overflow-hidden border border-slate-400/12 cursor-crosshair"
              onMouseMove={handlePointerMove}
              onMouseLeave={handlePointerLeave}
            >
              <canvas ref={specCanvasRef} className="w-full h-full block" />
              {hover && (
                <div
                  className="pointer-events-none absolute top-0 bottom-0 w-px bg-slate-200/60"
                  style={{ left: `${hover.xPct * 100}%` }}
                />
              )}
              <div className="pointer-events-none absolute left-2 top-1 text-[9px] font-mono text-slate-300/75">
                15 Hz
              </div>
              <div className="pointer-events-none absolute left-2 bottom-1 text-[9px] font-mono text-slate-300/75">
                0.1 Hz
              </div>
            </div>
          </div>
        </div>

        {/* Right Edge: Vertical Stack of Precision Monospaced Metric Blocks */}
        <div className="w-full md:w-[196px] shrink-0 border-t md:border-t-0 md:border-l border-slate-400/12 p-4 flex flex-col justify-between gap-2.5 bg-[#070a12]/60">
          <div className="grid grid-cols-3 md:grid-cols-1 gap-2.5">
            <MetricBlock
              label={t('Hypocenter Depth')}
              value={event.depthKm.toFixed(1)}
              unit="km"
            />
            <MetricBlock
              label={t('P-Wave Arrival')}
              value={activeLink ? activeLink.pArrivalSec.toFixed(1) : '--'}
              unit="sec"
              accent="#A3E635"
            />
            <MetricBlock
              label={t('S–P Travel Lag')}
              value={activeLink ? spLagSec.toFixed(1) : '--'}
              unit="sec"
              accent="#22D3EE"
            />
            <MetricBlock
              label={t('Est. Peak Accel')}
              value={activeLink ? activeLink.estimatedPgaPctG.toFixed(2) : '--'}
              unit="%g"
              accent="#F59E0B"
            />
            <MetricBlock
              label={t('Station Distance')}
              value={activeLink ? formatNumber(Math.round(activeLink.distanceKm)) : '--'}
              unit="km"
            />
            <MetricBlock
              label={t('Back Azimuth')}
              value={activeLink ? Math.round(activeLink.azimuthDeg).toString() : '--'}
              unit="deg"
            />
          </div>

          <div className="pt-2 border-t border-slate-400/12 flex items-center justify-between text-[11px]">
            <span className="font-mono text-slate-400">
              {activeLink ? activeLink.station.id : 'FDSN'}
            </span>
            <a
              href={event.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 transition-colors"
            >
              <span>USGS</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

function MetricBlock({
  label,
  value,
  unit,
  accent,
}: {
  label: string;
  value: string;
  unit: string;
  accent?: string;
}) {
  return (
    <div className="px-2.5 py-2 rounded-lg bg-[#0b101b]/80 border border-slate-400/10">
      <div className="text-[10px] text-slate-400 truncate">{label}</div>
      <div className="mt-0.5 flex items-baseline gap-1 font-mono tabular-nums">
        <span
          className="text-lg font-semibold leading-none tracking-tight"
          style={{ color: accent ?? '#F1F5F9' }}
        >
          {value}
        </span>
        <span className="text-[10px] text-slate-500">{unit}</span>
      </div>
    </div>
  );
}
