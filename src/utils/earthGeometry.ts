import * as THREE from 'three';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import countriesAtlas from 'world-atlas/countries-110m.json';

interface GeoPolygon {
  type: 'Polygon';
  coordinates: number[][][];
}

interface GeoMultiPolygon {
  type: 'MultiPolygon';
  coordinates: number[][][][];
}

interface GeoFeature {
  type: 'Feature';
  geometry: GeoPolygon | GeoMultiPolygon | null;
}

interface GeoFeatureCollection {
  type: 'FeatureCollection';
  features: GeoFeature[];
}

export interface RealisticEarthTextures {
  albedoMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  nightLightsMap: THREE.CanvasTexture;
  cloudsMap: THREE.CanvasTexture;
}

/**
 * Convert geographic latitude / longitude (degrees) to Three.js sphere position.
 */
export function latLonToVec3(
  latDeg: number,
  lonDeg: number,
  radius: number,
  target = new THREE.Vector3(),
): THREE.Vector3 {
  const phi = THREE.MathUtils.degToRad(90 - latDeg);
  const theta = THREE.MathUtils.degToRad(lonDeg + 180);

  const x = -radius * Math.sin(phi) * Math.cos(theta);
  const y = radius * Math.cos(phi);
  const z = radius * Math.sin(phi) * Math.sin(theta);

  return target.set(x, y, z);
}

let cachedCountries: GeoFeatureCollection | null = null;

function getCountriesGeoJson(): GeoFeatureCollection {
  if (cachedCountries) return cachedCountries;
  const topology = countriesAtlas as unknown as Topology<{ countries: GeometryCollection }>;
  cachedCountries = feature(topology, topology.objects.countries) as unknown as GeoFeatureCollection;
  return cachedCountries;
}

function iterateRings(geojson: GeoFeatureCollection, cb: (ring: number[][]) => void): void {
  for (const feat of geojson.features) {
    const geom = feat.geometry;
    if (!geom) continue;
    if (geom.type === 'Polygon') {
      for (const ring of geom.coordinates) cb(ring);
    } else if (geom.type === 'MultiPolygon') {
      for (const poly of geom.coordinates) {
        for (const ring of poly) cb(ring);
      }
    }
  }
}

// Fast seeded PRNG for reproducible pinpoint city constellations & highway networks
function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Fast seamless 3D value noise for clouds & oceanic bathymetry
function hash3(ix: number, iy: number, iz: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(iz, 1274126177);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

function noise3D(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = smoothstep(x - ix);
  const fy = smoothstep(y - iy);
  const fz = smoothstep(z - iz);

  const c000 = hash3(ix, iy, iz);
  const c100 = hash3(ix + 1, iy, iz);
  const c010 = hash3(ix, iy + 1, iz);
  const c110 = hash3(ix + 1, iy + 1, iz);
  const c001 = hash3(ix, iy, iz + 1);
  const c101 = hash3(ix + 1, iy, iz + 1);
  const c011 = hash3(ix, iy + 1, iz + 1);
  const c111 = hash3(ix + 1, iy + 1, iz + 1);

  const x00 = c000 + (c100 - c000) * fx;
  const x10 = c010 + (c110 - c010) * fx;
  const x01 = c001 + (c101 - c001) * fx;
  const x11 = c011 + (c111 - c011) * fx;

  const y0 = x00 + (x10 - x00) * fy;
  const y1 = x01 + (x11 - x01) * fy;

  return y0 + (y1 - y0) * fz;
}

function fbm3D(x: number, y: number, z: number, octaves: number): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    value += amp * noise3D(x * freq, y * freq, z * freq);
    freq *= 2.05;
    amp *= 0.5;
  }
  return value;
}

/**
 * Dense real-world urban & regional population hubs [lat, lon, spreadDeg, densityWeight]
 * calibrated to match NASA Black Marble night-light geography worldwide.
 */
const GLOBAL_CITY_HUBS: Array<[number, number, number, number]> = [
  // Japan, Korea, Taiwan (ultra-bright coastal arcs)
  [35.68, 139.75, 2.2, 1.4], [35.18, 136.9, 1.8, 1.2], [34.69, 135.5, 2.0, 1.35],
  [33.59, 130.4, 2.0, 1.15], [38.26, 140.87, 1.8, 0.95], [43.06, 141.35, 1.8, 0.85],
  [37.56, 126.97, 2.0, 1.35], [35.18, 129.07, 1.8, 1.15], [35.87, 128.6, 1.6, 0.95],
  [25.03, 121.56, 1.3, 1.25], [22.62, 120.3, 1.2, 1.05],

  // China (Eastern seaboard, Yangtze, Pearl River, Sichuan, Manchuria)
  [39.9, 116.4, 4.5, 1.4], [39.13, 117.2, 3.2, 1.2], [36.65, 117.0, 4.2, 1.15],
  [34.75, 113.62, 4.8, 1.15], [31.23, 121.47, 4.6, 1.45], [32.06, 118.79, 4.0, 1.25],
  [30.27, 120.15, 3.6, 1.2], [30.59, 114.3, 4.5, 1.15], [28.22, 112.93, 4.0, 1.0],
  [23.13, 113.26, 4.2, 1.45], [22.54, 114.06, 2.8, 1.35], [24.48, 118.08, 3.0, 1.1],
  [30.57, 104.06, 4.2, 1.15], [29.56, 106.55, 3.8, 1.1], [34.34, 108.94, 3.6, 1.0],
  [41.8, 123.43, 4.2, 1.1], [43.82, 125.32, 3.6, 0.9], [45.8, 126.53, 3.6, 0.85],
  [25.04, 102.71, 3.4, 0.75], [22.82, 108.36, 3.4, 0.85], [43.82, 87.61, 3.2, 0.65],

  // India, Pakistan, Bangladesh (dense subcontinental constellation)
  [28.61, 77.2, 5.8, 1.5], [26.85, 80.95, 5.5, 1.3], [25.6, 85.13, 4.8, 1.2],
  [22.57, 88.36, 4.6, 1.35], [23.81, 90.41, 3.6, 1.15], [19.07, 72.87, 4.8, 1.45],
  [18.52, 73.85, 4.2, 1.2], [23.02, 72.57, 4.6, 1.3], [26.91, 75.78, 4.6, 1.15],
  [17.38, 78.48, 4.8, 1.25], [12.97, 77.59, 4.6, 1.35], [13.08, 80.27, 4.2, 1.25],
  [9.93, 76.26, 3.4, 1.1], [21.14, 79.08, 4.5, 1.05], [31.55, 74.35, 4.4, 1.3],
  [24.86, 67.0, 3.6, 1.1], [33.68, 73.04, 3.8, 1.05], [6.92, 79.86, 2.2, 0.85],

  // Southeast Asia & Maritime Continent
  [13.75, 100.5, 4.0, 1.25], [10.82, 106.63, 3.4, 1.15], [21.02, 105.83, 3.2, 1.15],
  [3.13, 101.68, 3.2, 1.15], [1.35, 103.82, 2.2, 1.3], [-6.2, 106.84, 3.6, 1.25],
  [-7.25, 112.75, 3.5, 1.15], [3.59, 98.67, 2.8, 0.8], [14.6, 120.98, 2.8, 1.2],
  [10.31, 123.88, 2.4, 0.85], [16.84, 96.17, 3.0, 0.75],

  // Middle East, Caucasus & Central Asia
  [30.04, 31.23, 3.4, 1.4], [26.0, 32.6, 2.2, 0.95], [31.78, 35.21, 2.8, 1.2],
  [33.89, 35.5, 2.6, 1.05], [41.0, 28.97, 4.0, 1.3], [39.93, 32.86, 4.2, 1.1],
  [38.42, 27.14, 3.2, 1.0], [33.31, 44.36, 3.8, 1.1], [35.68, 51.38, 4.4, 1.25],
  [29.59, 52.58, 3.6, 0.95], [25.2, 55.27, 3.4, 1.35], [24.71, 46.67, 4.0, 1.15],
  [21.48, 39.19, 3.2, 1.05], [29.37, 47.97, 2.8, 1.15], [41.3, 69.24, 3.8, 0.95],
  [43.22, 76.85, 3.4, 0.8], [40.4, 49.86, 3.0, 0.9],

  // Europe & Russia (dense Western Europe + Moscow + Trans-Siberian belt)
  [51.5, -0.12, 4.2, 1.45], [53.48, -2.24, 3.6, 1.25], [48.85, 2.35, 4.8, 1.4],
  [50.85, 4.35, 4.0, 1.45], [52.37, 4.89, 3.4, 1.35], [51.45, 7.01, 4.5, 1.4],
  [52.52, 13.4, 4.6, 1.3], [48.13, 11.58, 4.4, 1.25], [45.46, 9.19, 4.2, 1.45],
  [41.9, 12.49, 3.8, 1.3], [40.41, -3.7, 4.4, 1.25], [41.38, 2.17, 3.6, 1.2],
  [38.72, -9.14, 3.0, 1.05], [52.23, 21.01, 4.8, 1.25], [50.07, 14.43, 4.2, 1.2],
  [47.5, 19.04, 4.0, 1.15], [44.42, 26.1, 3.8, 1.05], [37.98, 23.72, 3.2, 1.05],
  [59.33, 18.06, 3.6, 1.0], [55.67, 12.56, 3.2, 1.1], [60.17, 24.93, 3.0, 0.95],
  [55.75, 37.61, 6.2, 1.45], [59.93, 30.33, 4.0, 1.15], [50.45, 30.52, 4.6, 1.15],
  [47.23, 39.7, 4.6, 1.05], [56.83, 60.6, 4.5, 0.95], [55.0, 82.93, 4.5, 0.85],
  [56.01, 92.85, 3.8, 0.72], [52.28, 104.3, 3.5, 0.68], [43.11, 131.88, 2.8, 0.75],

  // Africa
  [36.75, 3.05, 3.8, 1.05], [33.57, -7.58, 3.6, 1.0], [36.8, 10.18, 2.8, 0.95],
  [32.88, 13.19, 2.8, 0.85], [6.52, 3.37, 3.8, 1.05], [9.07, 7.39, 3.8, 0.85],
  [-1.29, 36.82, 3.2, 0.75], [9.03, 38.74, 3.2, 0.7], [-26.2, 28.04, 4.0, 1.15],
  [-33.92, 18.42, 2.6, 0.85], [-29.85, 31.02, 2.8, 0.85],

  // North & Central America
  [40.71, -74.0, 5.2, 1.5], [42.36, -71.06, 3.8, 1.3], [38.9, -77.03, 4.5, 1.35],
  [33.74, -84.38, 5.2, 1.25], [25.76, -80.19, 3.8, 1.25], [28.53, -81.37, 3.8, 1.15],
  [41.87, -87.62, 5.6, 1.4], [42.33, -83.04, 4.6, 1.25], [43.65, -79.38, 4.4, 1.3],
  [45.5, -73.56, 3.8, 1.15], [32.77, -96.79, 5.2, 1.35], [29.76, -95.36, 4.8, 1.35],
  [39.73, -104.99, 4.0, 1.05], [33.44, -112.07, 3.8, 1.15], [34.05, -118.24, 4.6, 1.45],
  [37.77, -122.41, 3.8, 1.3], [47.6, -122.33, 3.4, 1.15], [49.28, -123.12, 3.0, 1.05],
  [19.43, -99.13, 4.5, 1.3], [20.65, -103.35, 3.6, 1.05], [25.68, -100.31, 3.4, 1.05],
  [23.11, -82.36, 2.8, 0.8], [18.46, -66.1, 2.0, 0.9], [21.3, -157.85, 1.4, 0.8],

  // South America
  [-23.55, -46.63, 4.8, 1.35], [-22.9, -43.17, 3.6, 1.25], [-19.91, -43.93, 4.0, 1.0],
  [-12.97, -38.5, 3.4, 0.9], [-8.04, -34.87, 3.2, 0.9], [-30.03, -51.21, 3.6, 1.0],
  [-34.6, -58.38, 4.2, 1.35], [-33.44, -70.66, 3.0, 1.15], [-12.04, -77.04, 2.8, 1.0],
  [4.71, -74.07, 3.4, 1.0], [10.48, -66.9, 3.2, 0.95], [-0.18, -78.46, 2.4, 0.8],

  // Australia & New Zealand
  [-33.86, 151.2, 3.2, 1.2], [-37.81, 144.96, 3.0, 1.15], [-27.47, 153.02, 2.8, 1.0],
  [-31.95, 115.86, 2.4, 0.85], [-34.92, 138.6, 2.2, 0.8], [-36.84, 174.76, 2.2, 0.9],
];

// Real-world illuminated transport / river / rail corridors [lat1, lon1, lat2, lon2, dotCount]
const LIGHT_CORRIDORS: Array<[number, number, number, number, number]> = [
  // Trans-Siberian & Russian arteries
  [55.75, 37.61, 56.83, 60.6, 75],
  [56.83, 60.6, 55.0, 82.93, 70],
  [55.0, 82.93, 52.28, 104.3, 60],
  [52.28, 104.3, 43.11, 131.88, 65],
  [55.75, 37.61, 59.93, 30.33, 40],
  [55.75, 37.61, 47.23, 39.7, 50],
  // Nile Valley & Delta
  [31.2, 30.8, 24.08, 32.89, 55],
  // Japan Honshu coastal spine
  [40.8, 140.7, 35.68, 139.75, 45],
  [35.68, 139.75, 34.69, 135.5, 50],
  [34.69, 135.5, 33.59, 130.4, 45],
  // China East Coast & Yangtze River
  [39.9, 116.4, 31.23, 121.47, 85],
  [31.23, 121.47, 23.13, 113.26, 85],
  [31.23, 121.47, 30.59, 114.3, 60],
  [30.59, 114.3, 30.57, 104.06, 65],
  [39.9, 116.4, 45.8, 126.53, 60],
  [39.9, 116.4, 34.34, 108.94, 55],
  // India Golden Quadrilateral & Indo-Gangetic Plain
  [28.61, 77.2, 22.57, 88.36, 95],
  [28.61, 77.2, 19.07, 72.87, 85],
  [19.07, 72.87, 12.97, 77.59, 65],
  [12.97, 77.59, 13.08, 80.27, 45],
  [13.08, 80.27, 22.57, 88.36, 70],
  [31.55, 74.35, 24.86, 67.0, 65],
  // Java & Malay Peninsula
  [-6.2, 106.84, -7.25, 112.75, 55],
  [13.75, 100.5, 1.35, 103.82, 65],
  // European corridors
  [51.5, -0.12, 45.46, 9.19, 80],
  [48.85, 2.35, 40.41, -3.7, 60],
  [52.52, 13.4, 55.75, 37.61, 80],
  [45.46, 9.19, 41.9, 12.49, 45],
  [48.13, 11.58, 41.0, 28.97, 70],
  // North America interstates
  [42.36, -71.06, 25.76, -80.19, 90],
  [40.71, -74.0, 41.87, -87.62, 75],
  [41.87, -87.62, 29.76, -95.36, 70],
  [37.77, -122.41, 32.71, -117.16, 55],
  [47.6, -122.33, 37.77, -122.41, 45],
  [33.74, -84.38, 32.77, -96.79, 55],
  // South America coast
  [-22.9, -43.17, -34.6, -58.38, 65],
];

/**
 * Synthesize high-resolution (2048x1024) NASA Black Marble / Night-Orbital Blue Earth textures
 * matching the reference attachment: deep midnight-sapphire oceans, dark indigo continents,
 * crisp pinpoint golden-white city light networks clipped strictly to real world coastlines,
 * and translucent moonlight-lit cobalt-cyan cloud swirls.
 */
export function createRealisticEarthTextures(maxAnisotropy: number): RealisticEarthTextures {
  const width = 2048;
  const height = 1024;
  const countries = getCountriesGeoJson();

  const lonToX = (lon: number) => ((lon + 180) / 360) * width;
  const latToY = (lat: number) => ((90 - lat) / 180) * height;

  const traceAllLand = (ctx: CanvasRenderingContext2D) => {
    ctx.beginPath();
    iterateRings(countries, (ring) => {
      if (ring.length < 2) return;
      let prevLon = ring[0][0];
      ctx.moveTo(lonToX(ring[0][0]), latToY(ring[0][1]));
      for (let i = 1; i < ring.length; i++) {
        const [lon, lat] = ring[i];
        const x = lonToX(lon);
        const y = latToY(lat);
        if (Math.abs(lon - prevLon) > 180) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        prevLon = lon;
      }
      ctx.closePath();
    });
  };

  // =========================================================================
  // 1. ALBEDO MAP (2048x1024): Midnight Sapphire Oceans + Deep Cobalt Continents
  // =========================================================================
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = width;
  albedoCanvas.height = height;
  const aCtx = albedoCanvas.getContext('2d')!;

  // Deep midnight-blue ocean base
  const oceanGrad = aCtx.createLinearGradient(0, 0, 0, height);
  oceanGrad.addColorStop(0, '#041230');
  oceanGrad.addColorStop(0.5, '#020b22');
  oceanGrad.addColorStop(1, '#041230');
  aCtx.fillStyle = oceanGrad;
  aCtx.fillRect(0, 0, width, height);

  // Subtle oceanic cobalt depth variation (upscaled smooth noise pass for crisp performance)
  const lowW = 512;
  const lowH = 256;
  const noiseCanvas = document.createElement('canvas');
  noiseCanvas.width = lowW;
  noiseCanvas.height = lowH;
  const nCtx = noiseCanvas.getContext('2d')!;
  const nImg = nCtx.createImageData(lowW, lowH);
  const nd = nImg.data;

  // Also build volumetric moonlight-blue cloud field in the same fast spherical pass!
  const cloudLowCanvas = document.createElement('canvas');
  cloudLowCanvas.width = lowW;
  cloudLowCanvas.height = lowH;
  const cLowCtx = cloudLowCanvas.getContext('2d')!;
  const cLowImg = cLowCtx.createImageData(lowW, lowH);
  const cd = cLowImg.data;

  for (let y = 0; y < lowH; y++) {
    const latRad = ((90 - ((y + 0.5) / lowH) * 180) * Math.PI) / 180;
    const cosLat = Math.cos(latRad);
    const sinLat = Math.sin(latRad);
    for (let x = 0; x < lowW; x++) {
      const lonRad = (((x + 0.5) / lowW) * 360 - 180) * (Math.PI / 180);
      const sx = cosLat * Math.cos(lonRad);
      const sy = sinLat;
      const sz = cosLat * Math.sin(lonRad);

      const idx = (y * lowW + x) * 4;
      const bathy = fbm3D(sx * 3.8 + 1.2, sy * 3.8 - 0.9, sz * 3.8 + 2.1, 4);
      nd[idx] = Math.round(4 + bathy * 14);
      nd[idx + 1] = Math.round(18 + bathy * 42);
      nd[idx + 2] = Math.round(54 + bathy * 86);
      nd[idx + 3] = 175;

      // Swirling moonlight-lit cobalt/cyan clouds matching the reference image
      const wx = fbm3D(sx * 2.4 + 4.8, sy * 2.4, sz * 2.4 - 1.9, 3) - 0.5;
      const wz = fbm3D(sx * 2.4 - 3.7, sy * 2.4 + 2.5, sz * 2.4 + 1.3, 3) - 0.5;
      const cloudN = fbm3D(sx * 4.5 + wx * 1.45, sy * 5.6 + wx * 0.55, sz * 4.5 + wz * 1.45, 4);
      const cAlpha = Math.max(0, Math.min(1, (cloudN - 0.5) * 2.85));
      cd[idx] = Math.round(28 + cAlpha * 95);
      cd[idx + 1] = Math.round(118 + cAlpha * 112);
      cd[idx + 2] = Math.round(205 + cAlpha * 50);
      cd[idx + 3] = Math.round(cAlpha * 162);
    }
  }
  nCtx.putImageData(nImg, 0, 0);
  cLowCtx.putImageData(cLowImg, 0, 0);

  aCtx.drawImage(noiseCanvas, 0, 0, width, height);

  // Subtle brighter sapphire continental shelf glow around coastlines
  aCtx.save();
  aCtx.filter = 'blur(8px)';
  aCtx.fillStyle = 'rgba(14, 72, 148, 0.45)';
  traceAllLand(aCtx);
  aCtx.fill();
  aCtx.restore();

  // Deep royal-indigo continents clipped to exact TopoJSON land
  aCtx.save();
  traceAllLand(aCtx);
  aCtx.clip();

  aCtx.fillStyle = '#071b45';
  aCtx.fillRect(0, 0, width, height);

  // Overlay subtle terrain relief texture inside land
  aCtx.globalAlpha = 0.55;
  aCtx.drawImage(noiseCanvas, 0, 0, width, height);
  aCtx.globalAlpha = 1;

  // Subtle dark mountain interior depth
  aCtx.fillStyle = 'rgba(2, 9, 26, 0.42)';
  aCtx.fillRect(0, 0, width, height);
  aCtx.restore();

  // Delicate crisp shoreline contour separating land & ocean
  aCtx.save();
  traceAllLand(aCtx);
  aCtx.strokeStyle = 'rgba(30, 118, 210, 0.36)';
  aCtx.lineWidth = 1.0;
  aCtx.stroke();
  aCtx.restore();

  // =========================================================================
  // 2. NIGHT CITY LIGHTS EMISSIVE MAP (2048x1024) — Razor-Sharp Golden Pinpoints
  // =========================================================================
  const nightCanvas = document.createElement('canvas');
  nightCanvas.width = width;
  nightCanvas.height = height;
  const lCtx = nightCanvas.getContext('2d')!;
  lCtx.fillStyle = '#000000';
  lCtx.fillRect(0, 0, width, height);

  // Clip strictly to exact real world land polygons so coastlines stay razor-sharp!
  lCtx.save();
  traceAllLand(lCtx);
  lCtx.clip();

  const rng = createRng(20261210);

  // Pass A: Soft warm amber metropolitan skyglow underlays
  for (const [lat, lon, spread, weight] of GLOBAL_CITY_HUBS) {
    const cx = lonToX(lon);
    const cy = latToY(lat);
    const radPx = (spread / 360) * width * 0.9;
    const grad = lCtx.createRadialGradient(cx, cy, 0, cx, cy, radPx);
    grad.addColorStop(0, `rgba(255, 205, 112, ${Math.min(0.42, 0.24 * weight)})`);
    grad.addColorStop(0.45, `rgba(224, 134, 28, ${Math.min(0.22, 0.11 * weight)})`);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    lCtx.fillStyle = grad;
    lCtx.beginPath();
    lCtx.arc(cx, cy, radPx, 0, Math.PI * 2);
    lCtx.fill();
  }

  // Pass B: Luminous intercity highway / river / railway pinpoint filaments
  for (const [lat1, lon1, lat2, lon2, count] of LIGHT_CORRIDORS) {
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const jitterLat = (rng() - 0.5) * 1.15;
      const jitterLon = (rng() - 0.5) * 1.15;
      const lat = lat1 + (lat2 - lat1) * t + jitterLat;
      const lon = lon1 + (lon2 - lon1) * t + jitterLon;
      const px = lonToX(lon);
      const py = latToY(lat);
      const bright = rng();
      const size = bright > 0.78 ? 1.55 : bright > 0.4 ? 1.05 : 0.75;
      lCtx.fillStyle =
        bright > 0.75
          ? 'rgba(255, 246, 205, 0.92)'
          : bright > 0.35
            ? 'rgba(255, 204, 102, 0.78)'
            : 'rgba(235, 152, 48, 0.58)';
      lCtx.fillRect(px - size * 0.5, py - size * 0.5, size, size);
    }
  }

  // Pass C: Dense crisp pinpoint urban constellations (Gaussian clustered city cores + suburbs)
  for (const [lat, lon, spread, weight] of GLOBAL_CITY_HUBS) {
    const numPoints = Math.round(55 + weight * 115);
    for (let i = 0; i < numPoints; i++) {
      // Box-Muller Gaussian radial falloff for organic city density
      const u1 = Math.max(0.0001, rng());
      const u2 = rng();
      const r = Math.sqrt(-2 * Math.log(u1)) * 0.38;
      const ang = u2 * Math.PI * 2;
      const pLat = lat + Math.sin(ang) * r * spread * 0.85;
      const pLon = lon + Math.cos(ang) * r * spread * 1.05;
      const px = lonToX(pLon);
      const py = latToY(pLat);

      const coreProximity = Math.exp(-r * r * 1.4);
      const spark = rng();

      if (coreProximity > 0.65 && spark > 0.45) {
        // Incandescent ivory-white city core pinpoint
        lCtx.fillStyle = 'rgba(255, 250, 224, 0.98)';
        lCtx.fillRect(px - 1.0, py - 1.0, 2.1, 2.1);
      } else if (spark > 0.3) {
        // Crisp warm golden town pinpoint
        lCtx.fillStyle = 'rgba(255, 214, 118, 0.88)';
        lCtx.fillRect(px - 0.65, py - 0.65, 1.35, 1.35);
      } else {
        // Fine amber settlement dot
        lCtx.fillStyle = 'rgba(240, 158, 44, 0.68)';
        lCtx.fillRect(px, py, 1.0, 1.0);
      }
    }
  }

  // Pass D: Subtle coastal settlement rim lights (gives Japan, Java, Italy, India coasts that authentic bright outline!)
  lCtx.save();
  traceAllLand(lCtx);
  lCtx.strokeStyle = 'rgba(255, 210, 115, 0.12)';
  lCtx.lineWidth = 2.0;
  lCtx.stroke();
  lCtx.restore();

  lCtx.restore();

  // =========================================================================
  // 3. BUMP & ROUGHNESS MAPS (1024x512 — glossy oceans, matte land relief)
  // =========================================================================
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 1024;
  bumpCanvas.height = 512;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#181818';
  bCtx.fillRect(0, 0, 1024, 512);
  bCtx.save();
  bCtx.scale(0.5, 0.5);
  traceAllLand(bCtx);
  bCtx.fillStyle = '#888888';
  bCtx.fill();
  bCtx.restore();
  bCtx.globalCompositeOperation = 'multiply';
  bCtx.drawImage(noiseCanvas, 0, 0, 1024, 512);
  bCtx.globalCompositeOperation = 'source-over';

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 1024;
  roughCanvas.height = 512;
  const rCtx = roughCanvas.getContext('2d')!;
  // Oceans moderately glossy for orbital blue specular sheen
  rCtx.fillStyle = '#484848';
  rCtx.fillRect(0, 0, 1024, 512);
  // Continents matte
  rCtx.save();
  rCtx.scale(0.5, 0.5);
  traceAllLand(rCtx);
  rCtx.fillStyle = '#d4d4d4';
  rCtx.fill();
  rCtx.restore();

  // =========================================================================
  // 4. VOLUMETRIC BLUE-LIT CLOUDS MAP (1024x512)
  // =========================================================================
  const cloudCanvas = document.createElement('canvas');
  cloudCanvas.width = 1024;
  cloudCanvas.height = 512;
  const cCtx = cloudCanvas.getContext('2d')!;
  cCtx.drawImage(cloudLowCanvas, 0, 0, 1024, 512);

  const configureTex = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = maxAnisotropy;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    albedoMap: configureTex(albedoCanvas, true),
    bumpMap: configureTex(bumpCanvas, false),
    roughnessMap: configureTex(roughCanvas, false),
    nightLightsMap: configureTex(nightCanvas, true),
    cloudsMap: configureTex(cloudCanvas, true),
  };
}

/**
 * Cheap placeholder textures shown for the brief moment before the real WebP
 * satellite maps decode. Unlike createRealisticEarthTextures (2048x1024 canvas,
 * per-pixel noise passes and city-light loops), this runs in a few milliseconds
 * and never blocks input on phones.
 */
export function createPlaceholderEarthTextures(maxAnisotropy: number): RealisticEarthTextures {
  const make = (
    width: number,
    height: number,
    isColor: boolean,
    paint: (ctx: CanvasRenderingContext2D) => void,
  ): THREE.CanvasTexture => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    paint(ctx);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = Math.min(maxAnisotropy, 8);
    tex.wrapS = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    return tex;
  };

  const albedoMap = make(256, 128, true, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, '#0a1f3d');
    g.addColorStop(0.5, '#061426');
    g.addColorStop(1, '#0a1f3d');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = 'rgba(90, 150, 210, 0.10)';
    ctx.lineWidth = 1;
    for (let y = 16; y < 128; y += 16) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(256, y + 0.5);
      ctx.stroke();
    }
  });

  const nightLightsMap = make(256, 128, true, (ctx) => {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 256, 128);
    let seed = 987654321;
    const rand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 160; i++) {
      ctx.fillStyle = `rgba(255, 214, 140, ${(0.25 + rand() * 0.5).toFixed(2)})`;
      ctx.fillRect(rand() * 256, 28 + rand() * 72, 1, 1);
    }
  });

  const solid = (color: string) =>
    make(2, 2, false, (ctx) => {
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 2, 2);
    });

  return {
    albedoMap,
    bumpMap: solid('#808080'),
    roughnessMap: solid('#b0b0b0'),
    nightLightsMap,
    cloudsMap: solid('#000000'),
  };
}

/**
 * Build fine precision lat/long graticule (optional overlay toggle).
 */
export function createGraticuleGeometry(radius: number): {
  regular: THREE.BufferGeometry;
  major: THREE.BufferGeometry;
} {
  const regularPos: number[] = [];
  const majorPos: number[] = [];
  const p1 = new THREE.Vector3();
  const p2 = new THREE.Vector3();

  for (let lat = -75; lat <= 75; lat += 15) {
    const targetArr = lat === 0 ? majorPos : regularPos;
    const step = 4;
    for (let lon = -180; lon < 180; lon += step) {
      latLonToVec3(lat, lon, radius, p1);
      latLonToVec3(lat, lon + step, radius, p2);
      targetArr.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
    }
  }

  for (let lon = -180; lon < 180; lon += 15) {
    const targetArr = lon === 0 || lon === -180 ? majorPos : regularPos;
    const step = 4;
    for (let lat = -84; lat < 84; lat += step) {
      latLonToVec3(lat, lon, radius, p1);
      latLonToVec3(lat + step, lon, radius, p2);
      targetArr.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
    }
  }

  const regular = new THREE.BufferGeometry();
  regular.setAttribute('position', new THREE.Float32BufferAttribute(regularPos, 3));

  const major = new THREE.BufferGeometry();
  major.setAttribute('position', new THREE.Float32BufferAttribute(majorPos, 3));

  return { regular, major };
}

/**
 * Create a smooth elevated great-circle geodesic curve between two surface coordinates.
 */
export function createGreatCircleCurve(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
  baseRadius: number,
  segments = 44,
): { points: THREE.Vector3[]; geometry: THREE.BufferGeometry } {
  const v1 = latLonToVec3(lat1, lon1, 1).normalize();
  const v2 = latLonToVec3(lat2, lon2, 1).normalize();
  const angle = Math.acos(THREE.MathUtils.clamp(v1.dot(v2), -1, 1));
  const arcAltitude = Math.min(0.28, Math.max(0.065, angle * 0.14));

  const points: THREE.Vector3[] = [];
  const sinAngle = Math.sin(angle);

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    let dir: THREE.Vector3;
    if (sinAngle < 0.001) {
      dir = v1.clone().lerp(v2, t).normalize();
    } else {
      const w1 = Math.sin((1 - t) * angle) / sinAngle;
      const w2 = Math.sin(t * angle) / sinAngle;
      dir = new THREE.Vector3(
        v1.x * w1 + v2.x * w2,
        v1.y * w1 + v2.y * w2,
        v1.z * w1 + v2.z * w2,
      ).normalize();
    }
    const lift = Math.sin(Math.PI * t) * arcAltitude;
    points.push(dir.multiplyScalar(baseRadius + 0.016 + lift));
  }

  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  return { points, geometry };
}

/**
 * Create concentric hatched seismic contour ring geometry around a hero epicenter.
 */
export function createSeismicContourHatchGeometry(innerR: number, outerR: number, ticks = 48): THREE.BufferGeometry {
  const positions: number[] = [];
  for (let i = 0; i < ticks; i++) {
    const a = (i / ticks) * Math.PI * 2;
    const isMajor = i % 4 === 0;
    const r0 = isMajor ? innerR * 0.9 : innerR;
    const r1 = isMajor ? outerR * 1.08 : outerR;
    positions.push(
      Math.cos(a) * r0, Math.sin(a) * r0, 0,
      Math.cos(a) * r1, Math.sin(a) * r1, 0,
    );
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return geom;
}
