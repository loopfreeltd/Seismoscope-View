export type SeverityTier = 'minor' | 'moderate' | 'strong' | 'major';

export type FeedTimeframe = 'all_hour' | 'all_day' | '2.5_week' | 'significant_month';

export interface EarthquakeEvent {
  id: string;
  magnitude: number;
  magType: string;
  place: string;
  regionShort: string;
  time: number; // epoch ms
  updated: number;
  latitude: number;
  longitude: number;
  depthKm: number;
  tsunami: boolean;
  alert: 'green' | 'yellow' | 'orange' | 'red' | null;
  significance: number;
  felt: number | null;
  cdi: number | null;
  mmi: number | null;
  status: string;
  url: string;
  severity: SeverityTier;
  sparkline: number[];
}

export interface SeismicStation {
  id: string;
  network: string;
  code: string;
  name: string;
  region: string;
  latitude: number;
  longitude: number;
  elevationM: number;
  channel: string;
  sampleRateHz: number;
}

export interface StationLink {
  station: SeismicStation;
  distanceKm: number;
  distanceDeg: number;
  azimuthDeg: number;
  pArrivalSec: number;
  sArrivalSec: number;
  surfaceArrivalSec: number;
  estimatedPgaPctG: number;
}

export interface FeedResponse {
  events: EarthquakeEvent[];
  fetchedAt: number;
  source: 'usgs-live' | 'snapshot-fallback';
  feedTitle: string;
}
