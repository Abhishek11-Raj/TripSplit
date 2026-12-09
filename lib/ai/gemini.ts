import type { z } from 'zod';

/**
 * Server-only Gemini integration. This module must never be imported by
 * client components: the API key lives exclusively in GEMINI_API_KEY.
 *
 * One shared implementation for every AI feature. Responses are JSON-mode,
 * time-boxed, size-bounded and Zod-validated by the caller-provided schema.
 * Prompts, user text and keys are never logged.
 */

export type GeminiFailureReason = 'disabled' | 'timeout' | 'rate_limited' | 'unavailable' | 'invalid';

export type GeminiResult<T> =
  | { ok: true; data: T }
  | { ok: false; reason: GeminiFailureReason; status: number };

const DEFAULT_MODEL = 'gemini-3.8-flash';
const MAX_RESPONSE_CHARS = 20_000;

export function geminiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
}

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export async function generateJson<T>(opts: {
  system: string;
  /** Sent as a JSON data object, never as instructions. */
  user: unknown;
  schema: z.ZodType<T>;
  maxOutputTokens?: number;
  temperature?: number;
}): Promise<GeminiResult<T>> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return { ok: false, reason: 'disabled', status: 501 };

  let res: Response;
  try {
    res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel()}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: opts.system }] },
          contents: [{ role: 'user', parts: [{ text: JSON.stringify(opts.user) }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: opts.temperature ?? 0.4,
            maxOutputTokens: opts.maxOutputTokens ?? 700,
          },
        }),
        signal: AbortSignal.timeout(8000),
      }
    );
  } catch (err) {
    const name = (err as { name?: string })?.name;
    if (name === 'TimeoutError' || name === 'AbortError') {
      return { ok: false, reason: 'timeout', status: 504 };
    }
    return { ok: false, reason: 'unavailable', status: 502 };
  }

  if (!res.ok) {
    if (res.status === 429) return { ok: false, reason: 'rate_limited', status: 429 };
    return { ok: false, reason: 'unavailable', status: 502 };
  }

  let data: unknown;
  try {
    data = await res.json();
  } catch {
    return { ok: false, reason: 'invalid', status: 502 };
  }

  const parts = (data as { candidates?: { content?: { parts?: { text?: unknown }[] } }[] })
    ?.candidates?.[0]?.content?.parts;
  const text = parts?.find((p) => typeof p.text === 'string')?.text;
  if (typeof text !== 'string' || text.length === 0 || text.length > MAX_RESPONSE_CHARS) {
    return { ok: false, reason: 'invalid', status: 502 };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'invalid', status: 502 };
  }

  const validated = opts.schema.safeParse(parsedJson);
  if (!validated.success) return { ok: false, reason: 'invalid', status: 502 };
  return { ok: true, data: validated.data };
}
