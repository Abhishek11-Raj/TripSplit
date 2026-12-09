/**
 * Best-effort per-user AI rate limiter: at most 10 generations per hour,
 * keyed by the verified authenticated user ID (never a JWT payload claim).
 *
 * Limitation: state lives in this server instance's memory. On serverless
 * platforms each warm instance has its own counter, so this is not a globally
 * shared quota — it bounds abuse per instance only. Provider-side quotas
 * remain the hard backstop.
 */

const HOUR_MS = 3_600_000;
export const AI_HOURLY_LIMIT = 10;

const hits = new Map<string, number[]>();

export function allowAiRequest(userId: string, now: number = Date.now(), limit: number = AI_HOURLY_LIMIT): boolean {
  const recent = (hits.get(userId) ?? []).filter((t) => now - t < HOUR_MS);
  if (recent.length >= limit) {
    hits.set(userId, recent);
    return false;
  }
  hits.set(userId, [...recent, now]);
  return true;
}

export function resetAiRateLimit(userId?: string): void {
  if (userId) hits.delete(userId);
  else hits.clear();
}
