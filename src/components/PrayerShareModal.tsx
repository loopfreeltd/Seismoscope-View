import { useEffect, useState } from 'react';
import { Check, Copy, Download, ExternalLink, Image as ImageIcon, X } from 'lucide-react';
import type { EarthquakeEvent } from '../types/seismic';
import {
  buildXShareUrl,
  generatePrayerShareAssets,
  type PrayerShareAssets,
} from '../utils/prayerCardGenerator';

interface PrayerShareModalProps {
  event: EarthquakeEvent;
  globalTotal: number;
  onClose: () => void;
}

export function PrayerShareModal({ event, globalTotal, onClose }: PrayerShareModalProps) {
  const [assets, setAssets] = useState<PrayerShareAssets | null>(null);
  const [customCopy, setCustomCopy] = useState('');
  const [copiedText, setCopiedText] = useState(false);
  const [copiedImage, setCopiedImage] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [copyImageError, setCopyImageError] = useState(false);

  const appUrl =
    typeof window !== 'undefined' ? window.location.origin + window.location.pathname : '';

  useEffect(() => {
    let active = true;
    generatePrayerShareAssets(event, globalTotal, appUrl).then((generated) => {
      if (!active) return;
      setAssets(generated);
      setCustomCopy(generated.shareText);
    });
    return () => {
      active = false;
    };
  }, [event, globalTotal, appUrl]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const liveXUrl = buildXShareUrl(customCopy || assets?.shareText || '', appUrl);

  const handleDownloadImage = () => {
    if (!assets?.dataUrl) return;
    const link = document.createElement('a');
    link.href = assets.dataUrl;
    link.download = assets.fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setDownloaded(true);
    window.setTimeout(() => setDownloaded(false), 2600);
  };

  const handleCopyImage = async () => {
    if (!assets?.blob) return;
    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': assets.blob })]);
        setCopiedImage(true);
        setCopyImageError(false);
        window.setTimeout(() => setCopiedImage(false), 2600);
        return;
      }
      setCopyImageError(true);
    } catch {
      setCopyImageError(true);
    }
  };

  const handleCopyText = async () => {
    const payload = `${customCopy || assets?.shareText || ''}\n${appUrl}`;
    try {
      await navigator.clipboard.writeText(payload);
      setCopiedText(true);
      window.setTimeout(() => setCopiedText(false), 2400);
    } catch {
      // Clipboard write unavailable in restricted context
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Share earthquake prayer tribute on X"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#02040a]/80"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[680px] rounded-2xl cmd-panel-dark overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-400/14 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-100">
              Share Prayer Tribute on X
            </h2>
            <p className="text-xs text-slate-400 truncate mt-0.5">
              M{event.magnitude.toFixed(1)} · {event.regionShort || event.place}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="w-8 h-8 rounded-lg cmd-tile flex items-center justify-center text-slate-400 hover:text-slate-100 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto cmd-scroll space-y-4">
          {/* Generated 16:9 Prayer Tribute Card Preview */}
          <div className="rounded-xl overflow-hidden border border-slate-400/18 bg-[#03060e] aspect-video flex items-center justify-center">
            {assets?.dataUrl ? (
              <img
                src={assets.dataUrl}
                alt={`Prayer tribute card for ${event.regionShort || event.place}`}
                className="w-full h-full object-contain block"
              />
            ) : (
              <span className="font-mono text-xs text-slate-500">
                Rendering prayer tribute card...
              </span>
            )}
          </div>

          {/* English Prayer Copy & App Link */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="prayer-share-copy"
                className="font-mono text-[11px] uppercase tracking-wider text-slate-400"
              >
                English Post Copy &amp; App Link
              </label>
              <button
                type="button"
                onClick={handleCopyText}
                className="text-[11px] font-medium text-cyan-300 hover:text-cyan-200 flex items-center gap-1 cursor-pointer"
              >
                {copiedText ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedText ? 'Copied' : 'Copy text + link'}</span>
              </button>
            </div>
            <textarea
              id="prayer-share-copy"
              rows={3}
              value={customCopy}
              onChange={(e) => setCustomCopy(e.target.value)}
              className="w-full rounded-xl bg-[#04070f] border border-slate-400/16 px-3.5 py-2.5 text-xs leading-relaxed text-slate-100 focus:outline-none focus:border-amber-300/45 resize-none"
            />
            <div className="font-mono text-[11px] text-slate-400 truncate">
              Link included: <span className="text-slate-300">{appUrl}</span>
            </div>
          </div>

          {/* Action Row */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleDownloadImage}
                disabled={!assets?.dataUrl}
                className="h-9 px-3.5 rounded-lg cmd-tile text-xs font-medium text-slate-200 hover:text-white hover:border-slate-300/35 flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40"
              >
                {downloaded ? (
                  <Check className="w-3.5 h-3.5 text-emerald-300" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>{downloaded ? 'Saved PNG' : 'Download Image'}</span>
              </button>

              <button
                type="button"
                onClick={handleCopyImage}
                disabled={!assets?.blob}
                className="h-9 px-3.5 rounded-lg cmd-tile text-xs font-medium text-slate-200 hover:text-white hover:border-slate-300/35 flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40"
              >
                {copiedImage ? (
                  <Check className="w-3.5 h-3.5 text-emerald-300" />
                ) : (
                  <ImageIcon className="w-3.5 h-3.5" />
                )}
                <span>{copiedImage ? 'Image Copied' : 'Copy Image'}</span>
              </button>
            </div>

            <a
              href={liveXUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="h-9 px-4 rounded-lg bg-slate-100 hover:bg-white text-slate-950 text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <XLogoSvg />
              <span>Share on X</span>
              <ExternalLink className="w-3.5 h-3.5 opacity-70" />
            </a>
          </div>

          <p className="text-[11px] text-slate-400 leading-relaxed">
            {copyImageError
              ? 'Your browser blocked direct image clipboard copy — click Download Image and attach the PNG to your X post.'
              : 'Tip: Download or Copy the image above, then paste or attach it directly inside the X composer alongside your pre-filled text and link.'}
          </p>
        </div>
      </div>
    </div>
  );
}

function XLogoSvg() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}
