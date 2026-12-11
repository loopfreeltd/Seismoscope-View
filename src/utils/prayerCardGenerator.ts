import type { EarthquakeEvent } from '../types/seismic';
import { formatCoords } from './seismicPhysics';

export interface PrayerShareAssets {
  dataUrl: string;
  blob: Blob | null;
  shareText: string;
  shareUrl: string;
  xIntentUrl: string;
  fileName: string;
}

function sanitizeHashtag(region: string): string {
  const cleaned = region
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 3)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join('');
  return cleaned || 'EarthquakeRelief';
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    let finalLine = current;
    while (ctx.measureText(finalLine).width > maxWidth && finalLine.length > 4) {
      finalLine = `${finalLine.slice(0, -2)}…`;
    }
    lines.push(finalLine);
  }
  return lines;
}

export function buildPrayerShareCopy(event: EarthquakeEvent, globalTotal: number): string {
  const mag = event.magnitude.toFixed(1);
  const location = event.regionShort || event.place;
  const tag = sanitizeHashtag(location);
  const countPhrase =
    globalTotal > 1
      ? `${globalTotal.toLocaleString()} people worldwide`
      : 'others around the world';

  return `A magnitude ${mag} earthquake struck ${location} today. I just lit a white candle in solidarity with everyone affected. Join ${countPhrase} in sending strength and prayers for safety. #PrayFor${tag} #Earthquake #Seismoscope`;
}

export function buildXShareUrl(text: string, appUrl: string): string {
  const params = new URLSearchParams({
    text,
    url: appUrl,
  });
  return `https://twitter.com/intent/tweet?${params.toString()}`;
}

export async function generatePrayerShareAssets(
  event: EarthquakeEvent,
  globalTotal: number,
  appUrl: string,
): Promise<PrayerShareAssets> {
  const width = 1200;
  const height = 675;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  const shareText = buildPrayerShareCopy(event, globalTotal);
  const xIntentUrl = buildXShareUrl(shareText, appUrl);
  const slug = (event.regionShort || 'earthquake')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 32);
  const fileName = `seismoscope-prayer-m${event.magnitude.toFixed(1)}-${slug || 'vigil'}.png`;

  if (!ctx) {
    return {
      dataUrl: '',
      blob: null,
      shareText,
      shareUrl: appUrl,
      xIntentUrl,
      fileName,
    };
  }

  // 1. Deep orbital obsidian-to-navy backdrop
  const bg = ctx.createRadialGradient(880, 290, 40, 620, 340, 820);
  bg.addColorStop(0, '#101b33');
  bg.addColorStop(0.45, '#060c1a');
  bg.addColorStop(1, '#02040a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // 2. Subtle starfield
  let seed = 48271;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 140; i++) {
    const sx = rand() * width;
    const sy = rand() * height;
    const sr = 0.5 + rand() * 1.25;
    const alpha = 0.14 + rand() * 0.45;
    ctx.fillStyle = `rgba(214, 232, 255, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3. Delicate seismic concentric hairline rings around candle focal center
  const candleCenterX = 915;
  const flameY = 264;
  ctx.save();
  for (let r = 85; r <= 340; r += 58) {
    ctx.beginPath();
    ctx.arc(candleCenterX, flameY + 70, r, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(251, 191, 36, ${(0.14 - (r / 340) * 0.11).toFixed(3)})`;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.restore();

  // 4. Warm candlelight atmospheric halo
  const halo = ctx.createRadialGradient(candleCenterX, flameY, 8, candleCenterX, flameY, 270);
  halo.addColorStop(0, 'rgba(255, 244, 214, 0.48)');
  halo.addColorStop(0.22, 'rgba(251, 191, 36, 0.24)');
  halo.addColorStop(0.55, 'rgba(234, 88, 12, 0.08)');
  halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(candleCenterX - 300, flameY - 300, 600, 600);

  // 5. Sculpted White Pillar Candle
  const candleW = 86;
  const candleH = 228;
  const candleX = candleCenterX - candleW / 2;
  const candleTopY = flameY + 46;

  // Soft shadow pedestal under candle
  const baseGlow = ctx.createRadialGradient(
    candleCenterX,
    candleTopY + candleH + 8,
    12,
    candleCenterX,
    candleTopY + candleH + 8,
    120,
  );
  baseGlow.addColorStop(0, 'rgba(255, 235, 190, 0.22)');
  baseGlow.addColorStop(1, 'rgba(255, 235, 190, 0)');
  ctx.fillStyle = baseGlow;
  ctx.fillRect(candleCenterX - 130, candleTopY + candleH - 22, 260, 64);

  // White wax cylinder gradient
  const waxGrad = ctx.createLinearGradient(candleX, candleTopY, candleX + candleW, candleTopY);
  waxGrad.addColorStop(0, '#cbd5e1');
  waxGrad.addColorStop(0.28, '#f8fafc');
  waxGrad.addColorStop(0.58, '#ffffff');
  waxGrad.addColorStop(0.86, '#e2e8f0');
  waxGrad.addColorStop(1, '#94a3b8');

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(candleX, candleTopY, candleW, candleH, [10, 10, 6, 6]);
  ctx.fillStyle = waxGrad;
  ctx.fill();

  // Warm upper wax translucency glow from flame
  const waxWarm = ctx.createLinearGradient(candleX, candleTopY, candleX, candleTopY + 115);
  waxWarm.addColorStop(0, 'rgba(254, 215, 130, 0.52)');
  waxWarm.addColorStop(0.45, 'rgba(251, 191, 36, 0.14)');
  waxWarm.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = waxWarm;
  ctx.fill();
  ctx.restore();

  // Candle top rim ellipse
  ctx.beginPath();
  ctx.ellipse(candleCenterX, candleTopY + 3, candleW / 2, 10, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#fef3c7';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Wax drip highlight
  ctx.beginPath();
  ctx.roundRect(candleX + 18, candleTopY + 8, 9, 34, 4.5);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.fill();

  // Wick
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(candleCenterX, candleTopY + 2);
  ctx.lineTo(candleCenterX, candleTopY - 14);
  ctx.stroke();

  // Outer golden teardrop flame
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(candleCenterX, candleTopY - 11);
  ctx.bezierCurveTo(
    candleCenterX - 24,
    candleTopY - 26,
    candleCenterX - 18,
    candleTopY - 64,
    candleCenterX,
    candleTopY - 88,
  );
  ctx.bezierCurveTo(
    candleCenterX + 18,
    candleTopY - 64,
    candleCenterX + 24,
    candleTopY - 26,
    candleCenterX,
    candleTopY - 11,
  );
  const outerFlameGrad = ctx.createLinearGradient(
    candleCenterX,
    candleTopY - 88,
    candleCenterX,
    candleTopY - 10,
  );
  outerFlameGrad.addColorStop(0, '#fef08a');
  outerFlameGrad.addColorStop(0.5, '#f59e0b');
  outerFlameGrad.addColorStop(1, '#ea580c');
  ctx.fillStyle = outerFlameGrad;
  ctx.fill();

  // Inner bright white-gold core
  ctx.beginPath();
  ctx.moveTo(candleCenterX, candleTopY - 15);
  ctx.bezierCurveTo(
    candleCenterX - 11,
    candleTopY - 26,
    candleCenterX - 8,
    candleTopY - 50,
    candleCenterX,
    candleTopY - 66,
  );
  ctx.bezierCurveTo(
    candleCenterX + 8,
    candleTopY - 50,
    candleCenterX + 11,
    candleTopY - 26,
    candleCenterX,
    candleTopY - 15,
  );
  ctx.fillStyle = '#fffbeb';
  ctx.fill();
  ctx.restore();

  // Rising warm sparks
  const sparks = [
    { x: -24, y: -115, r: 2.2, a: 0.7 },
    { x: 18, y: -138, r: 1.8, a: 0.55 },
    { x: -8, y: -162, r: 1.4, a: 0.4 },
    { x: 32, y: -96, r: 1.6, a: 0.5 },
  ];
  for (const sp of sparks) {
    ctx.fillStyle = `rgba(253, 224, 71, ${sp.a})`;
    ctx.beginPath();
    ctx.arc(candleCenterX + sp.x, candleTopY + sp.y, sp.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // 6. Subtle outer frame border
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(24, 24, width - 48, height - 48);

  // 7. Editorial Left-Side Typography
  const leftX = 76;

  // Eyebrow header
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 15px "JetBrains Mono", monospace';
  ctx.fillText('GLOBAL SEISMIC VIGIL  ·  SEISMOSCOPE', leftX, 94);

  // Magnitude pill badge
  const magText = `M ${event.magnitude.toFixed(1)}`;
  ctx.fillStyle = 'rgba(220, 38, 38, 0.22)';
  ctx.strokeStyle = 'rgba(248, 113, 113, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(leftX, 124, 108, 42, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#fca5a5';
  ctx.font = '700 24px "JetBrains Mono", monospace';
  ctx.fillText(magText, leftX + 20, 153);

  // Event UTC date & coordinates
  const evDate = new Date(event.time);
  const dateLabel = `${evDate.toUTCString().slice(5, 22)} UTC`;
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '500 16px "JetBrains Mono", monospace';
  ctx.fillText(`${dateLabel}  ·  ${formatCoords(event.latitude, event.longitude)}`, leftX + 126, 151);

  // Main Headline
  ctx.fillStyle = '#fbbf24';
  ctx.font = '500 26px "Plus Jakarta Sans", -apple-system, sans-serif';
  ctx.fillText('Standing in solidarity with', leftX, 232);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 50px "Plus Jakarta Sans", -apple-system, sans-serif';
  const regionLines = wrapTextLines(ctx, event.regionShort || event.place, 640, 2);
  regionLines.forEach((line, i) => {
    ctx.fillText(line, leftX, 294 + i * 60);
  });

  const subY = 294 + regionLines.length * 60 + 18;
  ctx.fillStyle = '#94a3b8';
  ctx.font = '400 21px "Plus Jakarta Sans", -apple-system, sans-serif';
  ctx.fillText('A white candle has been lit for everyone affected.', leftX, subY);

  // Hairline divider
  const divY = 468;
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(leftX, divY);
  ctx.lineTo(680, divY);
  ctx.stroke();

  // Global lit count stat
  ctx.fillStyle = '#fef3c7';
  ctx.font = '700 44px "JetBrains Mono", monospace';
  ctx.fillText(Math.max(globalTotal, 1).toLocaleString(), leftX, divY + 62);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 14px "JetBrains Mono", monospace';
  ctx.fillText('WHITE CANDLES LIT WORLDWIDE', leftX, divY + 90);

  // Bottom App URL bar
  const cleanHost = appUrl.replace(/^https?:\/\//, '');
  ctx.fillStyle = '#64748b';
  ctx.font = '500 15px "JetBrains Mono", monospace';
  ctx.fillText(`Light a candle: ${cleanHost}`, leftX, height - 48);

  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((b) => resolve(b), 'image/png');
  });

  return {
    dataUrl,
    blob,
    shareText,
    shareUrl: appUrl,
    xIntentUrl,
    fileName,
  };
}
