import type { EarthquakeEvent, SeismicStation, SeverityTier, StationLink } from '../types/seismic';

/**
 * Strict 4-step epicenter scale (Edit 3):
 * Cyan (minor) -> Gold (moderate) -> Orange (strong) -> Deep Crimson (major)
 */
export const SEVERITY_PALETTE: Record<
  SeverityTier,
  {
    hex: string;
    rgb: [number, number, number];
    label: string;
    shortLabel: string;
    badgeBg: string;
    badgeText: string;
    badgeBorder: string;
  }
> = {
  minor: {
    hex: '#22D3EE',
    rgb: [34, 211, 238],
    label: 'Minor',
    shortLabel: 'MIN',
    badgeBg: 'rgba(34, 211, 238, 0.14)',
    badgeText: '#67E8F9',
    badgeBorder: 'rgba(34, 211, 238, 0.36)',
  },
  moderate: {
    hex: '#EAB308',
    rgb: [234, 179, 8],
    label: 'Moderate',
    shortLabel: 'MOD',
    badgeBg: 'rgba(234, 179, 8, 0.16)',
    badgeText: '#FDE047',
    badgeBorder: 'rgba(234, 179, 8, 0.42)',
  },
  strong: {
    hex: '#F97316',
    rgb: [249, 115, 22],
    label: 'Strong',
    shortLabel: 'STR',
    badgeBg: 'rgba(249, 115, 22, 0.18)',
    badgeText: '#FDBA74',
    badgeBorder: 'rgba(249, 115, 22, 0.48)',
  },
  major: {
    hex: '#DC2626',
    rgb: [220, 38, 38],
    label: 'Major',
    shortLabel: 'MAJ',
    badgeBg: 'rgba(220, 38, 38, 0.24)',
    badgeText: '#FCA5A5',
    badgeBorder: 'rgba(220, 38, 38, 0.6)',
  },
};

export function getSeverityTier(magnitude: number): SeverityTier {
  if (magnitude >= 6.0) return 'major';
  if (magnitude >= 5.0) return 'strong';
  if (magnitude >= 3.5) return 'moderate';
  return 'minor';
}

/**
 * Real IRIS / EarthScope FDSN Global Seismographic Network (GSN) broadband stations.
 */
export const GLOBAL_SEISMIC_STATIONS: SeismicStation[] = [
  { id: 'IU.ANMO', network: 'IU', code: 'ANMO', name: 'Albuquerque', region: 'New Mexico, USA', latitude: 34.9459, longitude: -106.4572, elevationM: 1850, channel: 'BHZ', sampleRateHz: 40 },
  { id: 'IU.MAJO', network: 'IU', code: 'MAJO', name: 'Matsushiro', region: 'Honshu, Japan', latitude: 36.5457, longitude: 138.2041, elevationM: 405, channel: 'BHZ', sampleRateHz: 40 },
  { id: 'IU.KIP', network: 'IU', code: 'KIP', name: 'Kipapa', region: 'Oahu, Hawaii', latitude: 21.4203, longitude: -158.0112, elevationM: 70, channel: 'BHZ', sampleRateHz: 40 },
  { id: 'IU.TATO', network: 'IU', code: 'TATO', name: 'Taipei', region: 'Taiwan', latitude: 24.9735, longitude: 121.4971, elevationM: 53, channel: 'BHZ', sampleRateHz: 40 },
  { id: 'IU.CHTO', network: 'IU', code: 'CHTO', name: 'Chiang Mai', region: 'Thailand', latitude: 18.8141, longitude: 98.9443, elevationM: 420, channel: 'BHZ', sampleRateHz: 40 },
  { id: 'IU.COLA', network: 'IU', code: 'COLA', name: 'College Outpost', region: 'Alaska, USA', latitude: 64.8736, longitude: -147.8616, elevationM: 84, channel: 'BHZ', sampleRateHz: 40 },
  { id: 'IU.COR', network: 'IU', code: 'COR', name: 'Corvallis', region: 'Oregon, USA', latitude: 44.5855, longitude: -123.3046, elevationM: 110, channel: 'BHZ', sampleRateHz: 40 },
  { id: 'IU.PAYG', network: 'IU', code: 'PAYG', name: 'Puerto Ayora', region: 'Galapagos, Ecuador', latitude: -0.6742, longitude: -90.2861, elevationM: 229, channel: 'BHZ', sampleRateHz: 40 },
  { id: 'II.NNA', network: 'II', code: 'NNA', name: 'Nana', region: 'Lima, Peru', latitude: -11.9875, longitude: -76.8422, elevationM: 575, channel: 'BHZ', sampleRateHz: 40 },
  { id: 'IU.TRQA', network: 'IU', code: 'TRQA', name: 'Tornquist', region: 'Argentina', latitude: -38.0568, longitude: -61.9787, elevationM: 570, channel: 'BHZ', sampleRateHz: 40 },
  { id: 'IU.HRV', network: 'IU', code: 'HRV', name: 'Adam Dziewonski Obs.', region: 'Massachusetts, USA', latitude: 42.5064, longitude: -71.5583, elevationM: 200, channel: 'BHZ', sampleRateHz: 40 },
  { id: 'II.BFO', network: 'II', code: 'BFO', name: 'Black Forest Obs.', region: 'Schiltach, Germany', latitude: 48.3301, longitude: 8.3296, elevationM: 589, channel: 'BHZ', sampleRateHz: 40 },
  { id: 'II.KIV', network: 'II', code: 'KIV', name: 'Kislovodsk', region: 'Caucasus, Russia', latitude: 43.9557, longitude: 42.6863, elevationM: 1054, channel: 'BHZ', sampleRateHz: 40 },
  { id: 'IU.KEV', network: 'IU', code: 'KEV', name: 'Kevo', region: 'Lapland, Finland', latitude: 69.7565, longitude: 27.0035, elevationM: 98, channel: 'BHZ', sampleRateHz: 40 },
  { id: 'II.AAK', network: 'II', code: 'AAK', name: 'Ala Archa', region: 'Kyrgyzstan', latitude: 42.6375, longitude: 74.4942, elevationM: 1633, channel: 'BHZ', sampleRateHz: 40 },
  { id: 'IU.MBWA', network: 'IU', code: 'MBWA', name: 'Marble Bar', region: 'Western Australia', latitude: -21.159, longitude: 119.7313, elevationM: 190, channel: 'BHZ', sampleRateHz: 40 },
  { id: 'II.TAU', network: 'II', code: 'TAU', name: 'Tasmania Univ.', region: 'Hobart, Australia', latitude: -42.9099, longitude: 147.3204, elevationM: 132, channel: 'BHZ', sampleRateHz: 40 },
  { id: 'IU.SNZO', network: 'IU', code: 'SNZO', name: 'South Karori', region: 'Wellington, NZ', latitude: -41.3087, longitude: 174.7043, elevationM: -10, channel: 'BHZ', sampleRateHz: 40 },
  { id: 'IU.PMG', network: 'IU', code: 'PMG', name: 'Port Moresby', region: 'Papua New Guinea', latitude: -9.4047, longitude: 147.1597, elevationM: 67, channel: 'BHZ', sampleRateHz: 40 },
  { id: 'IU.PET', network: 'IU', code: 'PET', name: 'Petropavlovsk', region: 'Kamchatka, Russia', latitude: 53.0233, longitude: 158.6499, elevationM: 25, channel: 'BHZ', sampleRateHz: 40 },
  { id: 'II.SUR', network: 'II', code: 'SUR', name: 'Sutherland', region: 'South Africa', latitude: -32.3797, longitude: 20.8117, elevationM: 1770, channel: 'BHZ', sampleRateHz: 40 },
  { id: 'IU.PAB', network: 'IU', code: 'PAB', name: 'San Pablo', region: 'Toledo, Spain', latitude: 39.5446, longitude: -4.3499, elevationM: 950, channel: 'BHZ', sampleRateHz: 40 },
  { id: 'IU.SBA', network: 'IU', code: 'SBA', name: 'Scott Base', region: 'Ross Island, Antarctica', latitude: -77.8491, longitude: 166.7572, elevationM: 40, channel: 'BHZ', sampleRateHz: 40 },
  { id: 'IU.SJG', network: 'IU', code: 'SJG', name: 'San Juan', region: 'Puerto Rico', latitude: 18.1091, longitude: -66.15, elevationM: 420, channel: 'BHZ', sampleRateHz: 40 },
];

const EARTH_RADIUS_KM = 6371;

export function haversineDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

export function calculateAzimuthDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dLambda = toRad(lon2 - lon1);
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/**
 * Compute nearest global FDSN stations and IASPEI91-approximated P, S, and Rayleigh arrival times.
 */
export function getNearestStationLinks(event: EarthquakeEvent, count = 5): StationLink[] {
  const links: StationLink[] = GLOBAL_SEISMIC_STATIONS.map((station) => {
    const distanceKm = haversineDistanceKm(
      event.latitude,
      event.longitude,
      station.latitude,
      station.longitude,
    );
    const distanceDeg = distanceKm / 111.195;
    const hypocentralKm = Math.sqrt(distanceKm * distanceKm + event.depthKm * event.depthKm);

    // Crustal + upper-mantle effective velocities increasing slightly with epicentral distance
    const vp = distanceKm < 1200 ? 6.8 + (distanceKm / 1200) * 1.4 : 8.2 + Math.min(distanceKm / 6000, 1) * 2.3;
    const vs = vp / 1.74;
    const vSurface = 3.45;

    const pArrivalSec = Math.max(1.2, hypocentralKm / vp);
    const sArrivalSec = Math.max(pArrivalSec + 1.5, hypocentralKm / vs);
    const surfaceArrivalSec = Math.max(sArrivalSec + 3.0, distanceKm / vSurface);

    // Simplified Joyner-Boore GMPE approximation for peak ground acceleration (%g)
    const rEff = Math.sqrt(distanceKm * distanceKm + Math.max(event.depthKm, 7) ** 2);
    const logPga = -1.02 + 0.52 * event.magnitude - Math.log10(Math.max(rEff, 8)) - 0.0022 * rEff;
    const estimatedPgaPctG = Math.min(180, Math.max(0.002, Math.pow(10, logPga) * 100));

    return {
      station,
      distanceKm,
      distanceDeg,
      azimuthDeg: calculateAzimuthDeg(event.latitude, event.longitude, station.latitude, station.longitude),
      pArrivalSec,
      sArrivalSec,
      surfaceArrivalSec,
      estimatedPgaPctG,
    };
  });

  return links.sort((a, b) => a.distanceKm - b.distanceKm).slice(0, count);
}

/**
 * Deterministic PRNG seeded by event id for repeatable sparklines & waveform envelopes.
 */
export function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

/**
 * Generate a 28-point normalized seismic envelope sparkline for compact event rows.
 */
export function generateEventSparkline(id: string, magnitude: number, depthKm: number): number[] {
  const seed = hashSeed(id);
  const points: number[] = [];
  const pIndex = 5 + Math.floor(seed * 3);
  const sIndex = pIndex + 4 + Math.floor((depthKm / 200) * 4);
  const ampScale = Math.min(1, Math.max(0.28, (magnitude - 0.8) / 6.5));

  for (let i = 0; i < 28; i++) {
    const noise = (Math.sin(i * 19.3 + seed * 100) * 0.5 + Math.cos(i * 7.7 + seed * 47) * 0.5) * 0.08;
    let envelope = 0.06;
    if (i >= pIndex) {
      const dtP = i - pIndex;
      envelope += 0.42 * ampScale * Math.exp(-dtP * 0.24) * Math.sin(dtP * 2.8 + seed * 6.28);
    }
    if (i >= sIndex) {
      const dtS = i - sIndex;
      envelope += 0.88 * ampScale * Math.exp(-dtS * 0.16) * Math.sin(dtS * 1.9 + seed * 12.5);
    }
    points.push(Math.max(-1, Math.min(1, envelope + noise)));
  }
  return points;
}

/**
 * Synthesize physically-inspired 3-channel broadband seismogram traces (P-wave, S-wave, Surface wave)
 * at normalized time t in [0, 1] across a 120-second inspection window.
 */
export function evaluateSeismicTraces(
  tNorm: number,
  seed: number,
  magnitude: number,
  depthKm: number,
  distanceKm: number,
  phaseShift = 0,
): { pWave: number; sWave: number; surfaceWave: number; velocityUmPerS: number } {
  const amp = Math.min(1.0, Math.max(0.22, (magnitude - 0.5) / 6.8));
  const distFactor = Math.min(1, distanceKm / 4500);
  const depthDamp = Math.max(0.45, 1 - depthKm / 700);

  const pOnset = 0.14;
  const sOnset = Math.min(0.54, pOnset + 0.14 + distFactor * 0.22);
  const surfOnset = Math.min(0.72, sOnset + 0.12 + distFactor * 0.12);

  // Background microseism
  const micro =
    Math.sin(tNorm * 92 + seed * 41 + phaseShift * 2.1) * 0.032 +
    Math.cos(tNorm * 148 + seed * 17 - phaseShift * 1.4) * 0.022;

  // P-wave (high-frequency compressional pulse, sharp onset, faster coda decay)
  let pWave = micro * 0.9;
  if (tNorm >= pOnset) {
    const dt = tNorm - pOnset;
    const env = Math.min(1, dt * 36) * Math.exp(-dt * 4.4);
    const carrier =
      Math.sin(dt * 195 + seed * 29 + phaseShift * 3.2) * 0.65 +
      Math.sin(dt * 310 + seed * 11) * 0.35;
    pWave += env * carrier * amp * 0.92;
  }

  // S-wave (stronger shear body wave, mid-frequency)
  let sWave = micro * 1.05;
  if (tNorm >= sOnset) {
    const dt = tNorm - sOnset;
    const env = Math.min(1, dt * 22) * Math.exp(-dt * 2.9);
    const carrier =
      Math.sin(dt * 112 + seed * 53 + phaseShift * 2.4) * 0.7 +
      Math.cos(dt * 168 + seed * 7) * 0.3;
    sWave += env * carrier * amp * 1.05;
  }

  // Surface wave (Rayleigh/Love dispersive wave train, lower frequency, deeper quakes excite less)
  let surfaceWave = micro * 0.85;
  if (tNorm >= surfOnset) {
    const dt = tNorm - surfOnset;
    const env = Math.min(1, dt * 14) * Math.exp(-dt * 1.85);
    const dispersiveFreq = 46 + dt * 42;
    const carrier =
      Math.sin(dt * dispersiveFreq + seed * 71 + phaseShift * 1.7) * 0.78 +
      Math.sin(dt * (dispersiveFreq * 1.48) + seed * 19) * 0.22;
    surfaceWave += env * carrier * amp * depthDamp * 1.02;
  }

  // Calibrated peak velocity scale (µm/s)
  const scaleUm = Math.pow(10, Math.max(0.5, magnitude - 2.6)) * (1 / (1 + distanceKm / 1200)) * 18;
  const velocityUmPerS = (pWave * 0.4 + sWave * 0.7 + surfaceWave * 0.9) * scaleUm;

  return {
    pWave: Math.max(-1, Math.min(1, pWave)),
    sWave: Math.max(-1, Math.min(1, sWave)),
    surfaceWave: Math.max(-1, Math.min(1, surfaceWave)),
    velocityUmPerS,
  };
}

export function formatRelativeTime(timestampMs: number, nowMs = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 48) return `${diffHr}h ${diffMin % 60}m ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

export function formatUtcClock(timestampMs: number): string {
  const d = new Date(timestampMs);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  const ss = String(d.getUTCSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function formatCoords(lat: number, lon: number): string {
  const latStr = `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'}`;
  const lonStr = `${Math.abs(lon).toFixed(2)}°${lon >= 0 ? 'E' : 'W'}`;
  return `${latStr}, ${lonStr}`;
}

export function extractShortRegion(place: string): string {
  if (!place) return 'Unknown Region';
  const ofIdx = place.indexOf(' of ');
  if (ofIdx !== -1 && ofIdx < 24) {
    return place.slice(ofIdx + 4).trim();
  }
  return place;
}
