import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { anon, hasSupabaseEnv } from './helpers/supabase';
import { GET as stopGuideGET, POST as stopGuidePOST } from '@/app/api/ai/stop-guide/route';
import { POST as expenseDraftPOST } from '@/app/api/ai/expense-draft/route';

// Vitest only forwards NEXT_PUBLIC_* vars from .env.local; the route handlers
// under test also need the server-only Gemini config. Load just those keys
// into this test process (values stay local and out of git).
function loadServerAiEnv() {
  try {
    const text = readFileSync('.env.local', 'utf8');
    for (const line of text.split(/\r?\n/)) {
      const m = /^([^#=]+)=(.*)$/.exec(line);
      if (!m) continue;
      const key = m[1].trim();
      if (['GEMINI_API_KEY', 'GEMINI_MODEL', 'NEXT_PUBLIC_AI_ENABLED'].includes(key) && !process.env[key]) {
        process.env[key] = m[2].trim();
      }
    }
  } catch {
    // No .env.local: routes stay disabled and the suite behaves accordingly.
  }
}
loadServerAiEnv();

const suite = hasSupabaseEnv ? describe : describe.skip;

const AUDIT_PREFIX = 'E4 security audit';

const GUIDE = {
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

const GUIDE_V2 = { ...GUIDE, summary: 'An updated relaxed beach town.' };

function geminiGuideResponse(guide: unknown = GUIDE): Response {
  return new Response(
    JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(guide) }] } }] }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
}

function geminiTextResponse(text: string): Response {
  return new Response(
    JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
}

suite('AI routes with mocked Gemini (live Supabase auth/RLS)', () => {
  type Client = Awaited<ReturnType<typeof anon>>;
  let alice: Client;
  let bob: Client;
  let stranger: Client;
  let tripId = '';
  let aliceId = '';
  let bobId = '';

  let geminiCalls = 0;
  let lastGeminiBody: unknown = null;
  let geminiResponder: () => Response | Promise<Response> = () => geminiGuideResponse();
  const realFetch = globalThis.fetch;

  async function tokenOf(client: Client): Promise<string> {
    const { data } = await client.auth.getSession();
    return data.session!.access_token;
  }

  function postGuide(stopId: string, token?: string, regenerate = false): Promise<Response> {
    return stopGuidePOST(
      new Request('http://localhost/api/ai/stop-guide', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ stopId, regenerate: regenerate || undefined }),
      })
    );
  }

  function getGuide(stopId: string, token?: string): Promise<Response> {
    return stopGuideGET(
      new Request(`http://localhost/api/ai/stop-guide?stopId=${encodeURIComponent(stopId)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      })
    );
  }

  function postDraft(body: unknown, token?: string): Promise<Response> {
    return expenseDraftPOST(
      new Request('http://localhost/api/ai/expense-draft', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
      })
    );
  }

  async function createStop(
    name: string,
    position: string,
    client: Client = alice,
    trip = tripId,
    extra: Record<string, unknown> = {}
  ) {
    const id = crypto.randomUUID();
    const { error } = await client
      .from('stops')
      .insert({ id, trip_id: trip, name, position, ...extra } as never);
    expect(error).toBeNull();
    return id;
  }

  async function memberIdByName(name: string) {
    const { data } = await alice.from('members').select('id, display_name').eq('trip_id', tripId);
    return (data ?? []).find((m) => m.display_name === name)!.id as string;
  }

  beforeAll(async () => {
    // Mock only Gemini traffic; delegate everything else (Supabase) for real.
    vi.stubGlobal('fetch', async (input: unknown, init?: unknown) => {
      const url = typeof input === 'string' ? input : (input as { url?: string })?.url ?? String(input);
      if (url.includes('generativelanguage.googleapis.com')) {
        geminiCalls += 1;
        try {
          lastGeminiBody = JSON.parse(String((init as { body?: string })?.body ?? ''));
        } catch {
          lastGeminiBody = null;
        }
        return geminiResponder();
      }
      return realFetch(input as never, init as never);
    });

    alice = await anon();
    bob = await anon();
    stranger = await anon();

    const t = await alice.rpc('create_trip', {
      p_name: `${AUDIT_PREFIX} main`,
      p_origin: 'A',
      p_destination: 'B',
      p_start: '2026-12-01',
      p_end: '2026-12-06',
      p_display_name: 'Alice',
    });
    expect(t.error).toBeNull();
    tripId = t.data as string;

    const code = (await alice.from('trips').select('join_code').eq('id', tripId).single()).data!.join_code;
    expect((await bob.rpc('join_trip', { p_code: code, p_display_name: 'Bob' })).error).toBeNull();

    aliceId = await memberIdByName('Alice');
    bobId = await memberIdByName('Bob');
    void aliceId;
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it('member generates a guide once, then it is served from cache to the group', async () => {
    geminiResponder = () => geminiGuideResponse();
    geminiCalls = 0;
    const stopId = await createStop('Candolim', 'a0V');

    const first = await postGuide(stopId, await tokenOf(alice));
    expect(first.status).toBe(200);
    const firstBody = await first.json();
    expect(firstBody.cached).toBe(false);
    expect(firstBody.guide.summary).toBe(GUIDE.summary);
    expect(geminiCalls).toBe(1);

    const stored = (await alice.from('stops').select('ai_guide_for').eq('id', stopId).single()).data!;
    expect(stored.ai_guide_for).toBe('Candolim');

    const second = await postGuide(stopId, await tokenOf(bob));
    expect(second.status).toBe(200);
    const secondBody = await second.json();
    expect(secondBody.cached).toBe(true);
    expect(geminiCalls).toBe(1);
  });

  it('renaming a stop invalidates the cached guide', async () => {
    geminiResponder = () => geminiGuideResponse();
    geminiCalls = 0;
    const stopId = await createStop('Old Name Beach', 'a1V');

    expect((await postGuide(stopId, await tokenOf(alice))).status).toBe(200);
    expect(geminiCalls).toBe(1);

    const upd = await alice.from('stops').update({ name: 'New Name Beach' }).eq('id', stopId);
    expect(upd.error).toBeNull();

    const again = await postGuide(stopId, await tokenOf(alice));
    expect(again.status).toBe(200);
    expect((await again.json()).cached).toBe(false);
    expect(geminiCalls).toBe(2);

    const stored = (await alice.from('stops').select('ai_guide_for').eq('id', stopId).single()).data!;
    expect(stored.ai_guide_for).toBe('New Name Beach');
  });

  it('GET retrieves a saved guide without calling Gemini', async () => {
    geminiResponder = () => geminiGuideResponse();
    geminiCalls = 0;
    const stopId = await createStop('Retrieved Bay', 'a6V');

    const before = await getGuide(stopId, await tokenOf(alice));
    expect(before.status).toBe(404);
    expect((await before.json()).error).toBe('not_generated');
    expect(geminiCalls).toBe(0);

    expect((await postGuide(stopId, await tokenOf(alice))).status).toBe(200);
    expect(geminiCalls).toBe(1);

    const got = await getGuide(stopId, await tokenOf(bob));
    expect(got.status).toBe(200);
    const body = await got.json();
    expect(body.cached).toBe(true);
    expect(body.guide.summary).toBe(GUIDE.summary);
    expect(body.guide.whyVisit).toBe(GUIDE.whyVisit);
    expect(body.guide.history).toBe(GUIDE.history);
    expect(geminiCalls).toBe(1);
  });

  it('explicit regeneration bypasses cache, sends stop/trip context, and updates storage', async () => {
    geminiResponder = () => geminiGuideResponse();
    geminiCalls = 0;
    const stopId = await createStop('Context Cove', 'a7V', alice, tripId, {
      notes: 'Quiet cove good for sunset',
      lat: 15.518,
      lng: 73.762,
    });

    expect((await postGuide(stopId, await tokenOf(alice))).status).toBe(200);
    const sentText = (
      lastGeminiBody as { contents: { parts: { text: string }[] }[] }
    ).contents[0].parts[0].text;
    const sent = JSON.parse(sentText) as {
      place: string;
      notes: string | null;
      coordinates: { lat: number; lng: number } | null;
      trip: { name: string; from: string } | null;
    };
    expect(sent.place).toBe('Context Cove');
    expect(sent.notes).toContain('Quiet cove');
    expect(sent.coordinates).toEqual({ lat: 15.518, lng: 73.762 });
    expect(sent.trip?.name).toContain(AUDIT_PREFIX);
    expect(sent.trip?.from).toBe('A');

    geminiResponder = () => geminiGuideResponse(GUIDE_V2);
    const regen = await postGuide(stopId, await tokenOf(alice), true);
    expect(regen.status).toBe(200);
    const regenBody = await regen.json();
    expect(regenBody.cached).toBe(false);
    expect(regenBody.guide.summary).toBe(GUIDE_V2.summary);
    expect(typeof regenBody.guide.model).toBe('string');
    expect(geminiCalls).toBe(2);

    const stored = (await alice.from('stops').select('ai_guide').eq('id', stopId).single()).data!;
    expect((stored.ai_guide as { summary: string }).summary).toBe(GUIDE_V2.summary);

    const cachedAgain = await postGuide(stopId, await tokenOf(alice));
    expect(cachedAgain.status).toBe(200);
    expect((await cachedAgain.json()).guide.summary).toBe(GUIDE_V2.summary);
    expect(geminiCalls).toBe(2);
  });

  it('GET and POST validate stop IDs and authorization', async () => {
    const stopId = await createStop('Guarded Bay', 'a8V');
    expect((await getGuide('not-a-uuid', await tokenOf(alice))).status).toBe(400);
    expect((await getGuide(stopId)).status).toBe(401);
    expect((await getGuide(stopId, await tokenOf(stranger))).status).toBe(404);
    expect((await postGuide('not-a-uuid', await tokenOf(alice))).status).toBe(400);
  });

  it('stranger cannot request a guide for another trip (404, no Gemini call)', async () => {
    geminiCalls = 0;
    const stopId = await createStop('Secret Cove', 'a2V');
    const res = await postGuide(stopId, await tokenOf(stranger));
    expect(res.status).toBe(404);
    expect(geminiCalls).toBe(0);
  });

  it('unauthorized callers are rejected by both AI routes', async () => {
    const stopId = await createStop('No Auth Bay', 'a3V');
    expect((await postGuide(stopId)).status).toBe(401);
    expect((await postGuide(stopId, 'not-a-real-token')).status).toBe(401);
    expect((await postDraft({ text: 'dinner', tripId })).status).toBe(401);
  });

  it('malformed Gemini output is rejected and timeouts map to 504', async () => {
    const stopId = await createStop('Glitch Point', 'a4V');

    geminiResponder = () => geminiTextResponse('this is not json');
    expect((await postGuide(stopId, await tokenOf(bob))).status).toBe(502);

    geminiResponder = () => {
      const e = new Error('timed out');
      e.name = 'TimeoutError';
      throw e;
    };
    expect((await postGuide(stopId, await tokenOf(bob))).status).toBe(504);

    geminiResponder = () => new Response('{}', { status: 429 });
    expect((await postGuide(stopId, await tokenOf(bob))).status).toBe(429);
  });

  it('guides still return on a closed trip even though the cache write is blocked', async () => {
    geminiResponder = () => geminiGuideResponse();
    const t2 = await alice.rpc('create_trip', {
      p_name: `${AUDIT_PREFIX} closed`,
      p_origin: 'A',
      p_destination: 'B',
      p_start: '2026-12-01',
      p_end: '2026-12-02',
      p_display_name: 'Alice',
    });
    const trip2 = t2.data as string;
    const stopId = await createStop('Closed Beach', 'a0V', alice, trip2);
    expect((await alice.rpc('close_trip', { p_trip: trip2 })).error).toBeNull();

    const res = await postGuide(stopId, await tokenOf(alice));
    expect(res.status).toBe(200);
    expect((await res.json()).guide.summary).toBe(GUIDE.summary);
  });

  it('expense draft: high-confidence text never calls Gemini', async () => {
    geminiResponder = () => {
      throw new Error('Gemini must not be called for deterministic drafts');
    };
    geminiCalls = 0;
    const res = await postDraft(
      { text: 'Bob paid 2400 dinner all three', tripId },
      await tokenOf(alice)
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.source).toBe('deterministic');
    expect(body.draft.payerId).toBe(bobId);
    expect(body.draft.amountText).toBe('2400');
    expect(body.draft.category).toBe('food');
    expect(body.draft.everyone).toBe(true);
    expect(geminiCalls).toBe(0);
  });

  it('expense draft: low-confidence text uses Gemini and resolves names without saving', async () => {
    const before = (await alice.from('expenses').select('id').eq('trip_id', tripId)).data ?? [];

    geminiResponder = () =>
      geminiTextResponse(
        JSON.stringify({
          amountText: null,
          payerName: 'Bob',
          title: 'Dinner',
          category: 'food',
          participantNames: [],
          everyone: true,
        })
      );
    geminiCalls = 0;

    const res = await postDraft(
      { text: 'Dinner with the gang, Bob covered it', tripId },
      await tokenOf(alice)
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.source).toBe('ai');
    expect(body.draft.payerId).toBe(bobId);
    expect(body.draft.everyone).toBe(true);
    expect(body.draft.participantIds).toContain(aliceId);
    expect(geminiCalls).toBe(1);

    const after = (await alice.from('expenses').select('id').eq('trip_id', tripId)).data ?? [];
    expect(after).toHaveLength(before.length);
  });

  it('expense draft: stranger is forbidden and malformed AI output fails safely', async () => {
    const forbidden = await postDraft({ text: 'dinner', tripId }, await tokenOf(stranger));
    expect(forbidden.status).toBe(403);

    geminiResponder = () => geminiTextResponse('{"nope": true}');
    const bad = await postDraft(
      { text: 'Dinner, someone covered it somehow', tripId },
      await tokenOf(bob)
    );
    expect(bad.status).toBe(502);
  });

  it('missing Gemini key disables both routes with 501', async () => {
    const saved = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const stopId = await createStop('No Key Bay', 'a5V');
      expect((await postGuide(stopId, await tokenOf(alice))).status).toBe(501);
      expect((await postDraft({ text: 'dinner', tripId }, await tokenOf(alice))).status).toBe(501);
    } finally {
      if (saved !== undefined) process.env.GEMINI_API_KEY = saved;
    }
  });

  it('per-user hourly rate limit returns 429 after 10 generations', async () => {
    geminiResponder = () => geminiGuideResponse();
    const eve = await anon();
    const code = (await alice.from('trips').select('join_code').eq('id', tripId).single()).data!.join_code;
    expect((await eve.rpc('join_trip', { p_code: code, p_display_name: 'Eve' })).error).toBeNull();
    const eveToken = await tokenOf(eve);

    for (let i = 0; i < 10; i++) {
      const stopId = await createStop(`Rate Stop ${i}`, `r${i}V`);
      const res = await postGuide(stopId, eveToken);
      expect(res.status, `generation ${i + 1}`).toBe(200);
    }
    const eleventh = await createStop('Rate Stop overflow', 'r9V');
    expect((await postGuide(eleventh, eveToken)).status).toBe(429);
  });
});
