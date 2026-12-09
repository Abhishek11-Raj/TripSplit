import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { generateJson } from '@/lib/ai/gemini';
import {
  ExpenseDraftSchema,
  StopGuideSchema,
  validCachedGuide,
  type StopGuide,
} from '@/lib/ai/schemas';
import { allowAiRequest, resetAiRateLimit } from '@/lib/server/ai-rate-limit';

const GUIDE: StopGuide = {
  summary: 'A relaxed beach town.',
  whyVisit: 'Quiet beaches and Portuguese-era lanes.',
  bestTime: 'November to February',
  recommendedDuration: 'Half a day to two days',
  places: [{ name: 'Candolim Beach', why: 'Calm stretch of sand' }],
  activities: [{ name: 'Sunset walk', why: 'Best at golden hour' }],
  food: [{ name: 'Goan fish thali', why: 'Local and filling' }],
  history: 'A former Portuguese fishing village.',
  tips: ['Book shacks in advance'],
};

function geminiBody(text: string) {
  return { candidates: [{ content: { parts: [{ text }] } }] };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('StopGuideSchema bounds', () => {
  it('accepts a valid guide', () => {
    expect(StopGuideSchema.safeParse(GUIDE).success).toBe(true);
  });

  it('rejects oversized summary, places, food, tips and items', () => {
    expect(StopGuideSchema.safeParse({ ...GUIDE, summary: 'x'.repeat(401) }).success).toBe(false);
    expect(
      StopGuideSchema.safeParse({
        ...GUIDE,
        places: Array.from({ length: 7 }, (_, i) => ({ name: `P${i}`, why: 'w' })),
      }).success
    ).toBe(false);
    expect(
      StopGuideSchema.safeParse({
        ...GUIDE,
        food: [{ name: 'F', why: 'y'.repeat(161) }],
      }).success
    ).toBe(false);
    expect(StopGuideSchema.safeParse({ ...GUIDE, tips: ['a', 'b', 'c', 'd', 'e'] }).success).toBe(false);
    expect(StopGuideSchema.safeParse({ ...GUIDE, summary: '' }).success).toBe(false);
  });

  it('rejects oversized optional sections', () => {
    expect(StopGuideSchema.safeParse({ ...GUIDE, whyVisit: 'x'.repeat(401) }).success).toBe(false);
    expect(StopGuideSchema.safeParse({ ...GUIDE, history: 'x'.repeat(401) }).success).toBe(false);
    expect(StopGuideSchema.safeParse({ ...GUIDE, recommendedDuration: 'x'.repeat(121) }).success).toBe(false);
    expect(
      StopGuideSchema.safeParse({
        ...GUIDE,
        activities: Array.from({ length: 7 }, (_, i) => ({ name: `A${i}`, why: 'w' })),
      }).success
    ).toBe(false);
  });

  it('still accepts pre-E4-A cached guides without the new sections', () => {
    const legacy = {
      summary: 'Old cached summary.',
      places: [{ name: 'Beach', why: 'Sand' }],
      food: [{ name: 'Thali', why: 'Local' }],
      tips: ['Go early'],
    };
    expect(validCachedGuide(legacy, 'Goa', 'Goa')).toMatchObject({ summary: 'Old cached summary.' });
  });

  it('cache is only valid for the stop name it was generated for', () => {
    expect(validCachedGuide(GUIDE, 'Goa', 'Goa')).toEqual(GUIDE);
    expect(validCachedGuide(GUIDE, 'Goa', 'Panaji')).toBeNull();
    expect(validCachedGuide({ summary: 'x' }, 'Goa', 'Goa')).toBeNull();
    expect(validCachedGuide(null, 'Goa', 'Goa')).toBeNull();
  });
});

describe('ExpenseDraftSchema', () => {
  it('accepts text-only extraction with nulls', () => {
    const v = ExpenseDraftSchema.safeParse({
      amountText: '2400',
      payerName: 'Riya',
      title: 'Dinner',
      category: 'food',
      participantNames: ['Aman'],
      everyone: false,
    });
    expect(v.success).toBe(true);

    const empty = ExpenseDraftSchema.safeParse({
      amountText: null,
      payerName: null,
      title: null,
      category: null,
      participantNames: [],
      everyone: false,
    });
    expect(empty.success).toBe(true);
  });

  it('rejects invalid categories and oversized participant lists', () => {
    expect(
      ExpenseDraftSchema.safeParse({
        amountText: null,
        payerName: null,
        title: null,
        category: 'rent',
        participantNames: [],
        everyone: false,
      }).success
    ).toBe(false);
    expect(
      ExpenseDraftSchema.safeParse({
        amountText: null,
        payerName: null,
        title: null,
        category: null,
        participantNames: Array.from({ length: 13 }, (_, i) => `P${i}`),
        everyone: false,
      }).success
    ).toBe(false);
  });
});

describe('generateJson (mocked Gemini transport)', () => {
  const savedKey = process.env.GEMINI_API_KEY;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    process.env.GEMINI_API_KEY = 'unit-test-key';
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (savedKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = savedKey;
  });

  const call = () =>
    generateJson({ system: 'sys', user: { place: 'Goa' }, schema: StopGuideSchema });

  it('parses and validates a good response and sends key header + timeout signal', async () => {
    fetchMock.mockResolvedValue(jsonResponse(geminiBody(JSON.stringify(GUIDE))));
    const r = await call();
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data.summary).toBe(GUIDE.summary);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('generativelanguage.googleapis.com');
    expect(url).toContain(process.env.GEMINI_MODEL?.trim() || 'gemini-3.8-flash');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('unit-test-key');
    expect(init.signal).toBeInstanceOf(AbortSignal);
    const body = JSON.parse(String(init.body)) as { generationConfig: Record<string, unknown> };
    expect(body.generationConfig.responseMimeType).toBe('application/json');
  });

  it('rejects invalid JSON text', async () => {
    fetchMock.mockResolvedValue(jsonResponse(geminiBody('not json at all')));
    const r = await call();
    expect(r).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('rejects schema-invalid and oversized responses', async () => {
    fetchMock.mockResolvedValue(jsonResponse(geminiBody(JSON.stringify({ summary: 'x'.repeat(500) }))));
    expect(await call()).toMatchObject({ ok: false, reason: 'invalid' });

    fetchMock.mockResolvedValue(jsonResponse(geminiBody('x'.repeat(20_001))));
    expect(await call()).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('handles empty responses', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ candidates: [] }));
    expect(await call()).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('maps timeouts, provider 429s and provider errors', async () => {
    const timeoutError = new Error('timed out');
    timeoutError.name = 'TimeoutError';
    fetchMock.mockRejectedValueOnce(timeoutError);
    expect(await call()).toMatchObject({ ok: false, reason: 'timeout', status: 504 });

    fetchMock.mockResolvedValueOnce(jsonResponse({}, 429));
    expect(await call()).toMatchObject({ ok: false, reason: 'rate_limited', status: 429 });

    fetchMock.mockResolvedValueOnce(jsonResponse({}, 500));
    expect(await call()).toMatchObject({ ok: false, reason: 'unavailable', status: 502 });
  });

  it('is disabled without a key and never calls the provider', async () => {
    delete process.env.GEMINI_API_KEY;
    const r = await call();
    expect(r).toMatchObject({ ok: false, reason: 'disabled', status: 501 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('allowAiRequest hourly limiter', () => {
  afterEach(() => resetAiRateLimit());

  it('allows 10 requests per hour per user, then blocks', () => {
    const t0 = 1_700_000_000_000;
    for (let i = 0; i < 10; i++) expect(allowAiRequest('user-1', t0 + i)).toBe(true);
    expect(allowAiRequest('user-1', t0 + 10)).toBe(false);
  });

  it('is per-user and the window slides', () => {
    const t0 = 1_700_000_000_000;
    for (let i = 0; i < 10; i++) allowAiRequest('user-1', t0);
    expect(allowAiRequest('user-2', t0)).toBe(true);
    expect(allowAiRequest('user-1', t0 + 3_600_001)).toBe(true);
  });
});
