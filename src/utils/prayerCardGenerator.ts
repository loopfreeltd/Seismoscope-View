import type { EarthquakeEvent } from '../types/seismic';
import { formatCoords } from './seismicPhysics';
import { translate } from '../i18n';

export interface PrayerShareAssets {
  dataUrl: string;
  blob: Blob | null;
  shareText: string;
  shareUrl: string;
  xIntentUrl: string;
  fileName: string;
}

function canvasFontFamily(locale: string): string {
  switch (locale) {
    case 'zh-CN':
      return '"SZN SC", "Noto Sans SC", "Plus Jakarta Sans", sans-serif';
    case 'zh-TW':
      return '"SZN TC", "Noto Sans TC", "Plus Jakarta Sans", sans-serif';
    case 'ja':
      return '"SZN JP", "Noto Sans JP", "Plus Jakarta Sans", sans-serif';
    case 'ko':
      return '"SZN KR", "Noto Sans KR", "Plus Jakarta Sans", sans-serif';
    case 'hi':
      return '"SZN Devanagari", "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif';
    default:
      return '"Plus Jakarta Sans", -apple-system, sans-serif';
  }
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

function ellipsize(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let line = `${text.slice(0, -2)}…`;
  while (ctx.measureText(line).width > maxWidth && line.length > 2) {
    line = `${line.slice(0, -2)}…`;
  }
  return line;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  // CJK text has no spaces: wrap per character instead of per word.
  const isCjk = /[぀-ヿ㐀-鿿가-힯]/.test(text);
  const words = isCjk ? Array.from(text) : text.split(/\s+/);
  const joiner = isCjk ? '' : ' ';
  const lines: string[] = [];
  let index = 0;

  while (index < words.length && lines.length < maxLines) {
    const isLastLine = lines.length === maxLines - 1;
    let line = words[index];
    index += 1;
    // Fill the line greedily; on the last allowed line, keep appending until
    // the next word would overflow, then ellipsize the remainder.
    while (index < words.length) {
      const candidate = `${line}${joiner}${words[index]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        line = candidate;
        index += 1;
      } else {
        break;
      }
    }
    lines.push(
      isLastLine && index < words.length
        ? ellipsize(ctx, `${line}…`, maxWidth)
        : ellipsize(ctx, line, maxWidth),
    );
  }

  return lines;
}

export function buildPrayerShareCopy(
  event: EarthquakeEvent,
  globalTotal: number,
  locale = 'en',
): string {
  const mag = event.magnitude.toFixed(1);
  const location = event.regionShort || event.place;
  const tag = sanitizeHashtag(location);
  const countPhrase =
    globalTotal > 1
      ? translate(locale, '{count} people worldwide', {
          count: globalTotal.toLocaleString(locale),
        })
      : translate(locale, 'others around the world');

  return translate(
    locale,
    'A magnitude {mag} earthquake struck {location} in the last 24 hours. I just lit a white candle in solidarity with everyone affected. Join {count} in sending strength and prayers for safety. #PrayFor{tag} #Earthquake #Seismoscope',
    { mag, location, count: countPhrase, tag },
  );
}

export function buildXShareUrl(text: string, appUrl: string): string {
  const params = new URLSearchParams({
    text,
    url: appUrl,
  });
  return `https://x.com/intent/tweet?${params.toString()}`;
}

export async function generatePrayerShareAssets(
  event: EarthquakeEvent,
  globalTotal: number,
  appUrl: string,
  locale = 'en',
): Promise<PrayerShareAssets> {
  const width = 1200;
  const height = 675;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  const family = canvasFontFamily(locale);
  if (typeof document !== 'undefined' && document.fonts?.load) {
    // Include every weight the card draws with, and a locale sample string so
    // unicode-range subsets (e.g. Vietnamese) actually resolve before drawing.
    const sample = 'Seismoscope 0123 地震 ế';
    await Promise.all(
      ['400 16px', '500 16px', '600 16px', '700 16px'].map((spec) =>
        document.fonts.load(`${spec} ${family}`, sample).catch(() => null),
      ),
    );
  }

  const shareText = buildPrayerShareCopy(event, globalTotal, locale);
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

  // 5. Photorealistic white pillar candle with melted rim, wax drips and ceramic saucer
  const candleW = 112;
  const candleH = 248;
  const candleTopY = 300;
  const candleBottomY = candleTopY + candleH;
  const rimY = candleTopY + 2;
  const plateY = candleBottomY + 16;
  const topHalf = candleW / 2;
  const botHalf = candleW / 2 + 5;

  // 5a. Ambient pool of warm light around the candle base
  const baseGlow = ctx.createRadialGradient(
    candleCenterX,
    plateY - 40,
    10,
    candleCenterX,
    plateY - 40,
    200,
  );
  baseGlow.addColorStop(0, 'rgba(255, 226, 170, 0.28)');
  baseGlow.addColorStop(1, 'rgba(255, 226, 170, 0)');
  ctx.fillStyle = baseGlow;
  ctx.fillRect(candleCenterX - 210, plateY - 200, 420, 240);

  // 5b. Ceramic saucer under the candle
  const saucerShadow = ctx.createRadialGradient(
    candleCenterX,
    plateY + 20,
    14,
    candleCenterX,
    plateY + 20,
    170,
  );
  saucerShadow.addColorStop(0, 'rgba(0, 0, 0, 0.5)');
  saucerShadow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = saucerShadow;
  ctx.beginPath();
  ctx.ellipse(candleCenterX, plateY + 18, 168, 36, 0, 0, Math.PI * 2);
  ctx.fill();

  const saucerGrad = ctx.createLinearGradient(
    candleCenterX - 140,
    plateY - 26,
    candleCenterX + 140,
    plateY + 26,
  );
  saucerGrad.addColorStop(0, '#8b9bb0');
  saucerGrad.addColorStop(0.24, '#f8fafc');
  saucerGrad.addColorStop(0.55, '#ffffff');
  saucerGrad.addColorStop(0.84, '#e2e8f0');
  saucerGrad.addColorStop(1, '#8798ac');
  ctx.beginPath();
  ctx.ellipse(candleCenterX, plateY, 140, 36, 0, 0, Math.PI * 2);
  ctx.fillStyle = saucerGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  const dishGrad = ctx.createLinearGradient(candleCenterX, plateY - 24, candleCenterX, plateY + 16);
  dishGrad.addColorStop(0, '#d5dee8');
  dishGrad.addColorStop(1, '#f4f7fb');
  ctx.beginPath();
  ctx.ellipse(candleCenterX, plateY - 4, 101, 24, 0, 0, Math.PI * 2);
  ctx.fillStyle = dishGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // 5c. Slightly tapered wax body
  const bodyPath = () => {
    ctx.beginPath();
    ctx.moveTo(candleCenterX - topHalf, candleTopY);
    ctx.lineTo(candleCenterX - botHalf, candleBottomY - 8);
    ctx.quadraticCurveTo(candleCenterX - botHalf, candleBottomY, candleCenterX - botHalf + 8, candleBottomY);
    ctx.lineTo(candleCenterX + botHalf - 8, candleBottomY);
    ctx.quadraticCurveTo(candleCenterX + botHalf, candleBottomY, candleCenterX + botHalf, candleBottomY - 8);
    ctx.lineTo(candleCenterX + topHalf, candleTopY);
    ctx.closePath();
  };

  const waxGrad = ctx.createLinearGradient(
    candleCenterX - topHalf,
    candleTopY,
    candleCenterX + topHalf,
    candleTopY,
  );
  waxGrad.addColorStop(0, '#b6c2d2');
  waxGrad.addColorStop(0.22, '#eef3f9');
  waxGrad.addColorStop(0.5, '#ffffff');
  waxGrad.addColorStop(0.78, '#e9eef5');
  waxGrad.addColorStop(1, '#a4b1c3');

  ctx.save();
  bodyPath();
  ctx.fillStyle = waxGrad;
  ctx.fill();
  ctx.clip();

  // Subtle vertical wax striations for a hand-poured texture
  for (let i = 0; i < 15; i++) {
    const sx = candleCenterX - topHalf + (i / 14) * candleW;
    const a = 0.05 + (i % 3) * 0.04;
    ctx.strokeStyle = i % 2 ? `rgba(255, 255, 255, ${a})` : `rgba(148, 163, 184, ${a})`;
    ctx.lineWidth = 1 + (i % 2);
    ctx.beginPath();
    ctx.moveTo(sx, candleTopY + 14);
    ctx.bezierCurveTo(sx + 2, candleTopY + 90, sx - 2, candleTopY + 170, sx + 1, candleBottomY - 6);
    ctx.stroke();
  }

  // Warm translucency near the flame
  const waxWarm = ctx.createLinearGradient(candleCenterX, candleTopY, candleCenterX, candleTopY + 165);
  waxWarm.addColorStop(0, 'rgba(255, 214, 140, 0.55)');
  waxWarm.addColorStop(0.4, 'rgba(251, 191, 36, 0.16)');
  waxWarm.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = waxWarm;
  ctx.fillRect(candleCenterX - topHalf - 12, candleTopY, candleW + 24, 175);
  ctx.restore();

  // 5d. Melted wax rim and pool
  ctx.beginPath();
  ctx.ellipse(candleCenterX, rimY, topHalf, 12, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();

  const poolGrad = ctx.createRadialGradient(candleCenterX, rimY, 2, candleCenterX, rimY, topHalf);
  poolGrad.addColorStop(0, 'rgba(255, 228, 170, 0.95)');
  poolGrad.addColorStop(0.62, 'rgba(255, 244, 216, 0.9)');
  poolGrad.addColorStop(1, 'rgba(241, 245, 249, 0.92)');
  ctx.beginPath();
  ctx.ellipse(candleCenterX, rimY, topHalf - 4, 9, 0, 0, Math.PI * 2);
  ctx.fillStyle = poolGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // 5e. Wax drips running over the rim
  const drawDrip = (dx: number, len: number, w: number) => {
    const x = candleCenterX + dx;
    const g = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
    g.addColorStop(0, '#d7e1ec');
    g.addColorStop(0.42, '#ffffff');
    g.addColorStop(1, '#c2cddd');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x - w / 2, rimY);
    ctx.bezierCurveTo(x - w / 2, rimY + len * 0.72, x - w * 0.78, rimY + len * 0.86, x, rimY + len);
    ctx.bezierCurveTo(x + w * 0.78, rimY + len * 0.86, x + w / 2, rimY + len * 0.72, x + w / 2, rimY);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.lineWidth = 1;
    ctx.stroke();
  };
  drawDrip(-44, 36, 13);
  drawDrip(-19, 62, 11);
  drawDrip(14, 27, 9);
  drawDrip(39, 48, 12);

  // 5f. Wick
  ctx.strokeStyle = '#262626';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(candleCenterX, rimY);
  ctx.quadraticCurveTo(candleCenterX + 3, rimY - 9, candleCenterX + 1, rimY - 17);
  ctx.stroke();

  // 5g. Layered flame with soft ambient glow
  const flameBaseY = rimY - 12;
  const flameGlow = ctx.createRadialGradient(
    candleCenterX,
    flameBaseY - 42,
    4,
    candleCenterX,
    flameBaseY - 42,
    125,
  );
  flameGlow.addColorStop(0, 'rgba(255, 240, 200, 0.55)');
  flameGlow.addColorStop(0.45, 'rgba(251, 191, 36, 0.18)');
  flameGlow.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = flameGlow;
  ctx.fillRect(candleCenterX - 135, flameBaseY - 175, 270, 220);

  ctx.beginPath();
  ctx.moveTo(candleCenterX, flameBaseY);
  ctx.bezierCurveTo(
    candleCenterX - 31,
    flameBaseY - 35,
    candleCenterX - 23,
    flameBaseY - 80,
    candleCenterX,
    flameBaseY - 110,
  );
  ctx.bezierCurveTo(
    candleCenterX + 23,
    flameBaseY - 80,
    candleCenterX + 31,
    flameBaseY - 35,
    candleCenterX,
    flameBaseY,
  );
  const outerFlameGrad = ctx.createLinearGradient(
    candleCenterX,
    flameBaseY - 110,
    candleCenterX,
    flameBaseY,
  );
  outerFlameGrad.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
  outerFlameGrad.addColorStop(0.45, 'rgba(251, 191, 36, 0.98)');
  outerFlameGrad.addColorStop(1, 'rgba(234, 88, 12, 0.95)');
  ctx.fillStyle = outerFlameGrad;
  ctx.fill();

  // Inner bright white-gold core
  ctx.beginPath();
  ctx.moveTo(candleCenterX, flameBaseY - 12);
  ctx.bezierCurveTo(
    candleCenterX - 13,
    flameBaseY - 32,
    candleCenterX - 9,
    flameBaseY - 60,
    candleCenterX,
    flameBaseY - 78,
  );
  ctx.bezierCurveTo(
    candleCenterX + 9,
    flameBaseY - 60,
    candleCenterX + 13,
    flameBaseY - 32,
    candleCenterX,
    flameBaseY - 12,
  );
  ctx.fillStyle = '#fffbeb';
  ctx.fill();

  // Cool blue base at the wick
  ctx.beginPath();
  ctx.ellipse(candleCenterX, flameBaseY - 7, 9, 5, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(96, 165, 250, 0.5)';
  ctx.fill();

  // Rising warm sparks
  const sparks = [
    { x: -26, y: -142, r: 2.2, a: 0.7 },
    { x: 19, y: -168, r: 1.8, a: 0.55 },
    { x: -8, y: -196, r: 1.4, a: 0.4 },
    { x: 34, y: -122, r: 1.6, a: 0.5 },
  ];
  for (const sp of sparks) {
    ctx.fillStyle = `rgba(253, 224, 71, ${sp.a})`;
    ctx.beginPath();
    ctx.arc(candleCenterX + sp.x, flameBaseY + sp.y, sp.r, 0, Math.PI * 2);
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
  ctx.font = `600 15px ${family}`;
  const eyebrow = wrapTextLines(
    ctx,
    translate(locale, 'GLOBAL SEISMIC VIGIL  ·  SEISMOSCOPE'),
    600,
    1,
  )[0];
  ctx.fillText(eyebrow ?? '', leftX, 94);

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
  ctx.font = `700 24px ${family}`;
  ctx.fillText(magText, leftX + 20, 153);

  // Event UTC date & coordinates
  const evDate = new Date(event.time);
  const dateLabel = `${new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'UTC',
  }).format(evDate)} UTC`;
  ctx.fillStyle = '#cbd5e1';
  ctx.font = `500 16px ${family}`;
  ctx.fillText(`${dateLabel}  ·  ${formatCoords(event.latitude, event.longitude)}`, leftX + 126, 151);

  // Main Headline
  ctx.fillStyle = '#fbbf24';
  ctx.font = `500 26px ${family}`;
  ctx.fillText(translate(locale, 'Standing in solidarity with'), leftX, 232);

  ctx.fillStyle = '#f8fafc';
  ctx.font = `700 50px ${family}`;
  const regionLines = wrapTextLines(ctx, event.regionShort || event.place, 640, 2);
  regionLines.forEach((line, i) => {
    ctx.fillText(line, leftX, 294 + i * 60);
  });

  const subY = 294 + regionLines.length * 60 + 18;
  ctx.fillStyle = '#94a3b8';
  ctx.font = `400 21px ${family}`;
  const subLines = wrapTextLines(
    ctx,
    translate(locale, 'A white candle has been lit for everyone affected.'),
    600,
    regionLines.length > 1 ? 1 : 2,
  );
  subLines.forEach((line, i) => ctx.fillText(line, leftX, subY + i * 28));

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
  ctx.font = `700 44px ${family}`;
  ctx.fillText(Math.max(globalTotal, 1).toLocaleString(locale), leftX, divY + 62);

  ctx.fillStyle = '#94a3b8';
  ctx.font = `600 14px ${family}`;
  const litLabel = wrapTextLines(ctx, translate(locale, 'WHITE CANDLES LIT WORLDWIDE'), 600, 1)[0];
  ctx.fillText(litLabel ?? '', leftX, divY + 90);

  // Bottom App URL bar
  const cleanHost = appUrl.replace(/^https?:\/\//, '');
  ctx.fillStyle = '#64748b';
  ctx.font = `500 15px ${family}`;
  const footerLine = wrapTextLines(
    ctx,
    translate(locale, 'Light a candle: {host}', { host: cleanHost }),
    600,
    1,
  )[0];
  ctx.fillText(footerLine ?? '', leftX, height - 48);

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
