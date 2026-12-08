import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type GeoModule = typeof import('@/lib/route/geo');
let geocode: GeoModule['geocode'];

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

beforeEach(async () => {
  vi.resetModules();
  ({ geocode } = await import('@/lib/route/geo'));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('geocode fallbacks', () => {
  it('never calls the network for blank input (explicit action only)', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(geocode('   ')).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('parses the first valid Nominatim result', async () => {
    const fetchMock = vi.fn(async () => jsonResponse([{ lat: '28.6139', lon: '77.2090' }]));
    vi.stubGlobal('fetch', fetchMock);
    await expect(geocode('Delhi')).resolves.toEqual({ lat: 28.6139, lng: 77.209 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('returns null when Nominatim rate-limits or errors', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({}, 429)));
    await expect(geocode('Delhi')).resolves.toBeNull();
  });

  it('returns null when the request fails (offline or timeout)', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))));
    await expect(geocode('Delhi')).resolves.toBeNull();
  });

  it('returns null for an empty result set', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse([])));
    await expect(geocode('Nowhere')).resolves.toBeNull();
  });

  it('returns null for out-of-range coordinates', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse([{ lat: '999', lon: '0' }])));
    await expect(geocode('Bad place')).resolves.toBeNull();
  });
});
