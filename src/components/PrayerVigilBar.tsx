import { useState } from 'react';
import { Share2 } from 'lucide-react';
import type { EarthquakeEvent } from '../types/seismic';
import type { CandleStatus } from '../services/candleService';
import { useI18n } from '../i18n';

interface PrayerVigilBarProps {
  event: EarthquakeEvent;
  candleStatus: CandleStatus;
  onLightCandle: () => Promise<boolean>;
  onOpenShare: () => void;
  compact?: boolean;
}

/**
 * Compact, horizontally centered, transparent-background prayer vigil panel
 * rendered directly above the bottom seismograph waveform on days with an M > 6.0 quake.
 * Left: Global total lit candles + affected region context.
 * Right: Interactive white candle that ignites on click (1 per event, 1 per day).
 * Top-right corner: Share button launching prayer card + English copy + X share modal.
 */
export function PrayerVigilBar({
  event,
  candleStatus,
  onLightCandle,
  onOpenShare,
  compact = false,
}: PrayerVigilBarProps) {
  const { t, formatNumber } = useI18n();
  const [notice, setNotice] = useState<string | null>(null);
  const [justLit, setJustLit] = useState(false);
  const [lighting, setLighting] = useState(false);

  const isLitVisual = candleStatus.hasLitThisEvent || candleStatus.hasLitToday || justLit;

  const handleCandleClick = async () => {
    if (lighting) return;
    if (!candleStatus.canLight) {
      if (candleStatus.blockReason === 'already-lit-event') {
        setNotice(t('Already lit for this earthquake'));
      } else if (candleStatus.blockReason === 'already-lit-today') {
        setNotice(t('1 candle per day — your candle is already burning today'));
      }
      window.setTimeout(() => setNotice(null), 3800);
      return;
    }

    setLighting(true);
    try {
      const ok = await onLightCandle();
      if (ok) {
        setJustLit(true);
        setNotice(t('White candle lit in solidarity'));
        window.setTimeout(() => setNotice(null), 4000);
      }
    } finally {
      setLighting(false);
    }
  };

  const helperCopy =
    notice ??
    (isLitVisual
      ? t('Your candle is burning')
      : t('Click the white candle to pray'));

  return (
    <section
      aria-label={t('Earthquake prayer vigil')}
      className={`pointer-events-auto relative mx-auto bg-transparent border border-white/[0.14] ${
        compact
          ? 'w-full max-w-none rounded-none border-x-0 pl-3 pr-3 py-2'
          : 'w-fit max-w-[calc(100vw-2rem)] rounded-2xl pl-5 pr-5 py-2.5'
      }`}
      style={{
        boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.08)',
        textShadow: '0 1px 12px rgba(0, 2, 8, 0.96)',
      }}
    >

      <div className={compact ? 'flex items-center justify-center gap-2' : 'flex items-center gap-5'}>
        {/* LEFT: Global total lit candles + compact affected region */}
        <div className={`flex items-center min-w-0 ${compact ? 'gap-2' : 'gap-4'}`}>
          {/* LEFT: total candles lit worldwide */}
          <div className="shrink-0 flex flex-col">
            <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-amber-200/80 whitespace-nowrap">
              {t('Global Lit')}
            </span>
            <span
              className={`mt-0.5 font-mono font-bold tabular-nums leading-none tracking-tight transition-colors ${
                compact ? 'text-xl' : 'text-[26px]'
              } ${isLitVisual ? 'text-amber-100' : 'text-white'}`}
            >
              {formatNumber(candleStatus.globalTotal)}
            </span>
          </div>

          <div className="h-8 w-px bg-white/15 shrink-0" aria-hidden="true" />

          <div className={compact ? 'min-w-0' : 'min-w-0 max-w-[260px]'}>
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="font-mono text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded border border-red-400/50 bg-red-500/20 text-red-200 shrink-0">
                M{event.magnitude.toFixed(1)}
              </span>
              <span className="min-w-0 truncate text-xs sm:text-[13px] font-semibold text-white">
                {event.regionShort || event.place}
              </span>
            </div>
            <p
              className={`mt-0.5 truncate text-[11px] transition-colors ${
                notice ? 'text-amber-200' : 'text-slate-300/85'
              }`}
            >
              {helperCopy}
            </p>
          </div>
        </div>

        {/* RIGHT: Interactive White Candle + Share */}
        <div className={compact ? 'flex items-stretch gap-2.5' : 'flex items-stretch gap-4'}>
        <button
          type="button"
          onClick={handleCandleClick}
          aria-pressed={isLitVisual}
          aria-busy={lighting}
          disabled={lighting}
          aria-label={
            isLitVisual
              ? t('White candle lit')
              : candleStatus.canLight
                ? t('Light a white candle for {place}', { place: event.regionShort || event.place })
                : t('Daily candle limit reached')
          }
          className={`group relative shrink-0 flex items-center gap-2 px-2.5 py-1 rounded-xl border transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-amber-300/70 disabled:opacity-60 disabled:cursor-wait ${
            isLitVisual
              ? 'border-amber-300/45 bg-amber-300/[0.06]'
              : candleStatus.canLight
                ? 'border-white/18 bg-transparent hover:border-amber-200/50 hover:bg-white/[0.04] active:scale-[0.97]'
                : 'border-white/14 bg-transparent'
          }`}
        >
          {isLitVisual && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -top-3.5 right-1.5 w-12 h-12 rounded-full bg-amber-300/28 blur-lg candle-glow-pulse"
            />
          )}

          <div className="hidden sm:flex flex-col items-end text-right">
            <span
              className={`text-[11px] font-semibold tracking-tight whitespace-nowrap ${
                isLitVisual
                  ? 'text-amber-200'
                  : candleStatus.canLight
                    ? 'text-white group-hover:text-amber-100'
                    : 'text-slate-400'
              }`}
            >
              {isLitVisual
                ? t('Candle Lit')
                : candleStatus.canLight
                  ? t('Light Candle')
                  : t('Lit Today')}
            </span>
            <span className="font-mono text-[9px] text-slate-300/75 whitespace-nowrap">
              {isLitVisual ? t('In solidarity') : candleStatus.canLight ? t('Click to ignite') : t('1 / day')}
            </span>
          </div>

          <WhiteCandleSvg lit={isLitVisual} />
        </button>

        {/* Share: inline on every layout, stretched to the candle's height */}
        <button
          type="button"
          onClick={onOpenShare}
          title={t('Generate prayer card and share on X')}
          aria-label={t('Share prayer vigil on X')}
          className={`shrink-0 self-stretch flex items-center justify-center gap-1 rounded-xl border border-white/16 bg-transparent hover:bg-white/10 hover:border-amber-200/45 font-medium text-slate-200 hover:text-amber-100 transition-colors cursor-pointer whitespace-nowrap ${
            compact ? 'px-2 text-[11px]' : 'px-3 text-xs'
          }`}
        >
          <Share2 className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
          <span>{t('Share')}</span>
        </button>
        </div>
      </div>
    </section>
  );
}

function WhiteCandleSvg({ lit }: { lit: boolean }) {
  return (
    <svg
      width="36"
      height="50"
      viewBox="0 0 40 56"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0 overflow-visible drop-shadow-[0_3px_12px_rgba(0,0,0,0.75)]"
      aria-hidden="true"
    >
      <defs>
        {/* Solid opaque pure-white wax cylinder */}
        <linearGradient id="whiteWaxBody" x1="11" y1="22" x2="29" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#d4dae3" />
          <stop offset="18%" stopColor="#f3f6fa" />
          <stop offset="45%" stopColor="#ffffff" />
          <stop offset="76%" stopColor="#f8fafc" />
          <stop offset="100%" stopColor="#cfd6e0" />
        </linearGradient>

        {/* Solid opaque bright-white melted wax drips */}
        <linearGradient id="waxDripGrad" x1="12" y1="20" x2="28" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="68%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#e2e8f0" />
        </linearGradient>

        {/* Solid opaque porcelain/pewter candle holder saucer */}
        <linearGradient id="saucerGrad" x1="6" y1="48" x2="34" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#94a3b8" />
          <stop offset="32%" stopColor="#e2e8f0" />
          <stop offset="66%" stopColor="#cbd5e1" />
          <stop offset="100%" stopColor="#64748b" />
        </linearGradient>

        {/* Lit flame outer gradient */}
        <linearGradient id="flameOuter" x1="20" y1="2" x2="20" y2="18.5" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="52%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#ea580c" />
        </linearGradient>

        {/* Warm candlelight reflection on upper white wax when lit */}
        <linearGradient id="litWaxWarmth" x1="20" y1="19" x2="20" y2="35" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fef3c7" stopOpacity="0.92" />
          <stop offset="50%" stopColor="#fde68a" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Solid opaque candle holder saucer */}
      <path
        d="M6.5 47.6C6.5 50 12.5 51.8 20 51.8C27.5 51.8 33.5 50 33.5 47.6L32.2 46H7.8L6.5 47.6Z"
        fill="url(#saucerGrad)"
      />
      <ellipse
        cx="20"
        cy="46.8"
        rx="13.5"
        ry="2.8"
        fill={lit ? '#ede9dc' : '#dbe3ec'}
        stroke="#f8fafc"
        strokeWidth="0.9"
      />

      {/* Solid opaque white wax pillar cylinder */}
      <path
        d="M12.2 21.8C12.2 20.4 15.7 19.3 20 19.3C24.3 19.3 27.8 20.4 27.8 21.8V46.6C27.8 47.9 24.3 48.8 20 48.8C15.7 48.8 12.2 47.9 12.2 46.6V21.8Z"
        fill="url(#whiteWaxBody)"
      />

      {/* Warm glow tint on upper wax when lit */}
      {lit && (
        <path
          d="M12.2 21.8C12.2 20.4 15.7 19.3 20 19.3C24.3 19.3 27.8 20.4 27.8 21.8V35H12.2V21.8Z"
          fill="url(#litWaxWarmth)"
        />
      )}

      {/* Solid concave top wax pool */}
      <ellipse
        cx="20"
        cy="21.6"
        rx="7.8"
        ry="2.5"
        fill={lit ? '#fef3c7' : '#f1f5f9'}
        stroke="#ffffff"
        strokeWidth="1"
      />
      <ellipse
        cx="20"
        cy="21.8"
        rx="5.4"
        ry="1.4"
        fill={lit ? '#fde68a' : '#d5dde7'}
      />

      {/* Crisp solid shadow rim under melted drips for 3D wax relief */}
      <path
        d="M12.2 22.8C13.3 23.6 13.7 26.2 13.7 28.6C13.7 30.8 14.3 32.3 15.3 32.3C16.3 32.3 16.9 31 16.9 28.8C16.9 26.8 17.5 24.7 18.6 24.4C19.8 24.1 20.2 25.8 20.2 27C20.2 28.1 21 28.7 21.7 28.5C22.6 28.2 22.8 26.3 23.4 25.1C24.1 23.7 25.2 24.3 25.2 26.6C25.2 29.8 25.5 34.4 26.6 34.4C27.4 34.4 27.8 33.1 27.8 31.2V22.5"
        fill="#b8c4d4"
        transform="translate(0, 1.1)"
      />

      {/* Solid pure-white cascading melted wax drips */}
      <path
        d="M12.2 21.9C12.2 23.1 13.6 23.5 13.6 26.2V29.3C13.6 30.7 14.3 31.6 15.2 31.6C16.1 31.6 16.8 30.7 16.8 29.2V26.4C16.8 24.4 17.7 23.7 18.9 23.9C20 24.1 20.2 25.3 20.2 26.5C20.2 27.4 20.8 28 21.5 28C22.2 28 22.7 27.3 22.7 26.2C22.7 24.6 23.4 23.8 24.4 23.8C25.2 23.8 25.5 24.8 25.5 27.2V32.2C25.5 33.3 26.1 34 26.8 34C27.4 34 27.8 33.4 27.8 32.3V21.9C27.8 23.2 24.3 24.1 20 24.1C15.7 24.1 12.2 23.2 12.2 21.9Z"
        fill="url(#waxDripGrad)"
      />

      {/* Crisp bright highlights on wax drips */}
      <path
        d="M15.1 24.8V29.8"
        stroke="#ffffff"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
      <path
        d="M26.6 25.4V32.2"
        stroke="#ffffff"
        strokeWidth="1.1"
        strokeLinecap="round"
      />

      {/* Solid high-contrast braided wick */}
      <path
        d="M20 21.6C20 19.1 20.2 17.1 21.2 15.4"
        stroke="#f1f5f9"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <path
        d="M20 21.6C20 19.1 20.2 17.1 21.2 15.4"
        stroke={lit ? '#451a03' : '#1e293b'}
        strokeWidth="1.35"
        strokeLinecap="round"
      />

      {/* Subtle hover ember spark on unlit wick tip to invite clicking */}
      {!lit && (
        <g className="opacity-30 group-hover:opacity-95 transition-opacity">
          <circle cx="21.4" cy="14.6" r="2.2" fill="#fde68a" fillOpacity="0.4" />
          <circle cx="21.4" cy="14.6" r="1.1" fill="#fffbeb" />
        </g>
      )}

      {/* Lit flickering flame */}
      {lit && (
        <g className="candle-flame-flicker origin-[20px_17px]">
          <ellipse cx="20.4" cy="10.8" rx="11" ry="11" fill="#fbbf24" fillOpacity="0.26" />
          <path
            d="M20.4 2C17.2 6.8 15.6 10.6 15.6 13.4C15.6 16 17.7 18.1 20.4 18.1C23.1 18.1 25.2 16 25.2 13.4C25.2 10.6 23.6 6.8 20.4 2Z"
            fill="url(#flameOuter)"
          />
          <path
            d="M20.4 7C18.8 9.8 18.1 11.9 18.1 13.6C18.1 15 19.1 16.2 20.4 16.2C21.7 16.2 22.7 15 22.7 13.6C22.7 11.9 22 9.8 20.4 7Z"
            fill="#fffbeb"
          />
        </g>
      )}
    </svg>
  );
}
