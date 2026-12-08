import { describe, expect, it } from 'vitest';
import { estimateBetween, estimateLeg, haversineKm, isValidCoord } from '@/lib/route/geo';
import type { TravelMode } from '@/lib/route';

const DELHI = { lat: 28.6139, lng: 77.209 };
const AGRA = { lat: 27.1767, lng: 78.0081 };

describe('haversineKm', () => {
  it('returns zero for identical points', () => {
    expect(haversineKm(DELHI, { ...DELHI })).toBe(0);
  });

  it('returns a plausible Delhi to Agra straight-line distance', () => {
    const km = haversineKm(DELHI, AGRA);
    expect(km).toBeGreaterThan(170);
    expect(km).toBeLessThan(200);
  });

  it('is symmetric', () => {
    expect(haversineKm(DELHI, AGRA)).toBeCloseTo(haversineKm(AGRA, DELHI), 10);
  });

  it('returns NaN for invalid coordinates', () => {
    expect(Number.isNaN(haversineKm({ lat: 999, lng: 0 }, AGRA))).toBe(true);
    expect(Number.isNaN(haversineKm({ lat: Number.NaN, lng: 0 }, AGRA))).toBe(true);
  });
});

describe('isValidCoord', () => {
  it('accepts in-range finite coordinates', () => {
    expect(isValidCoord(DELHI)).toBe(true);
    expect(isValidCoord({ lat: -90, lng: 180 })).toBe(true);
  });

  it('rejects missing or out-of-range coordinates', () => {
    expect(isValidCoord(null)).toBe(false);
    expect(isValidCoord(undefined)).toBe(false);
    expect(isValidCoord({ lat: 91, lng: 0 })).toBe(false);
    expect(isValidCoord({ lat: 0, lng: -181 })).toBe(false);
    expect(isValidCoord({ lat: Number.POSITIVE_INFINITY, lng: 0 })).toBe(false);
  });
});

describe('estimateLeg', () => {
  const cases: [TravelMode, number, number][] = [
    ['car', 130, 173],
    ['bus', 130, 210],
    ['train', 125, 166],
    ['flight', 100, 159],
    ['bike', 130, 260],
    ['walk', 130, 1733],
  ];

  it.each(cases)('estimates %s distance and time for 100 straight km', (mode, km, minutes) => {
    expect(estimateLeg(100, mode)).toEqual({ km, minutes });
  });

  it('applies each mode overhead even at zero distance', () => {
    expect(estimateLeg(0, 'car')).toEqual({ km: 0, minutes: 0 });
    expect(estimateLeg(0, 'bus')).toEqual({ km: 0, minutes: 15 });
    expect(estimateLeg(0, 'train')).toEqual({ km: 0, minutes: 30 });
    expect(estimateLeg(0, 'flight')).toEqual({ km: 0, minutes: 150 });
    expect(estimateLeg(0, 'bike')).toEqual({ km: 0, minutes: 0 });
    expect(estimateLeg(0, 'walk')).toEqual({ km: 0, minutes: 0 });
  });

  it('rejects invalid straight-line distances', () => {
    expect(estimateLeg(Number.NaN, 'car')).toBeNull();
    expect(estimateLeg(Number.POSITIVE_INFINITY, 'car')).toBeNull();
    expect(estimateLeg(-1, 'car')).toBeNull();
  });
});

describe('estimateBetween', () => {
  it('returns null when either endpoint is missing', () => {
    expect(estimateBetween(null, AGRA, 'car')).toBeNull();
    expect(estimateBetween(DELHI, undefined, 'car')).toBeNull();
    expect(estimateBetween(undefined, null, 'walk')).toBeNull();
  });

  it('returns null when either endpoint is invalid', () => {
    expect(estimateBetween({ lat: 999, lng: 0 }, AGRA, 'car')).toBeNull();
    expect(estimateBetween(DELHI, { lat: 0, lng: 999 }, 'train')).toBeNull();
  });

  it('derives distance and time from the haversine distance', () => {
    const straightKm = haversineKm(DELHI, AGRA);
    expect(estimateBetween(DELHI, AGRA, 'car')).toEqual(estimateLeg(straightKm, 'car'));
    expect(estimateBetween(DELHI, AGRA, 'train')).toEqual(estimateLeg(straightKm, 'train'));
  });
});
