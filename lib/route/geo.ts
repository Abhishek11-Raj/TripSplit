import type { TravelMode } from './order';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface TravelEstimate {
  km: number;
  minutes: number;
}

const EARTH_RADIUS_KM = 6371;

/** Coordinates are usable only when both values are finite and inside valid ranges. */
export function isValidCoord(c: { lat: number; lng: number } | null | undefined): c is LatLng {
  return (
    !!c &&
    Number.isFinite(c.lat) &&
    Number.isFinite(c.lng) &&
    c.lat >= -90 &&
    c.lat <= 90 &&
    c.lng >= -180 &&
    c.lng <= 180
  );
}

export function haversineKm(a: LatLng, b: LatLng): number {
  if (!isValidCoord(a) || !isValidCoord(b)) return NaN;
  const rad = (d: number) => (d * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

const SPEED: Record<TravelMode, number> = { car: 45, bus: 40, train: 55, flight: 700, bike: 30, walk: 4.5 };
const DETOUR: Record<TravelMode, number> = { car: 1.3, bus: 1.3, train: 1.25, flight: 1, bike: 1.3, walk: 1.3 };
const OVERHEAD_MIN: Record<TravelMode, number> = { car: 0, bus: 15, train: 30, flight: 150, bike: 0, walk: 0 };

/** Rough road-adjusted distance and time. Labelled as an estimate in the UI, never used for money. */
export function estimateLeg(straightKm: number, mode: TravelMode): TravelEstimate | null {
  if (!Number.isFinite(straightKm) || straightKm < 0) return null;
  const km = straightKm * DETOUR[mode];
  return {
    km: Math.round(km),
    minutes: Math.round((km / SPEED[mode]) * 60) + OVERHEAD_MIN[mode],
  };
}

/** Estimate for a leg only when both endpoints have valid coordinates. */
export function estimateBetween(
  a: { lat: number; lng: number } | null | undefined,
  b: { lat: number; lng: number } | null | undefined,
  mode: TravelMode
): TravelEstimate | null {
  if (!isValidCoord(a) || !isValidCoord(b)) return null;
  return estimateLeg(haversineKm(a, b), mode);
}

const GEOCODE_MIN_INTERVAL_MS = 1000;
let lastGeocodeAt = 0;
let geocodeQueue: Promise<unknown> = Promise.resolve();

/**
 * Nominatim lookup, called only from an explicit "Find on map" action.
 * Requests are serialised and spaced at least one second apart. Any failure
 * (missing result, timeout, rate limit, offline) returns null so the app carries on.
 */
export async function geocode(query: string): Promise<LatLng | null> {
  const q = query.trim();
  if (!q) return null;

  const request = geocodeQueue.then(async () => {
    const wait = GEOCODE_MIN_INTERVAL_MS - (Date.now() - lastGeocodeAt);
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    lastGeocodeAt = Date.now();

    try {
      const res = await fetch(
        'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=' + encodeURIComponent(q),
        { headers: { 'Accept-Language': 'en' }, signal: AbortSignal.timeout(6000) }
      );
      if (!res.ok) return null;
      const rows = (await res.json()) as { lat: string; lon: string }[];
      const row = rows[0];
      if (!row) return null;
      const coord = { lat: Number(row.lat), lng: Number(row.lon) };
      return isValidCoord(coord) ? coord : null;
    } catch {
      return null;
    }
  });

  geocodeQueue = request.then(
    () => undefined,
    () => undefined
  );
  return request;
}
