import type { Env } from '../env';

const localCounters = new Map<string, { count: number; expiresAt: number }>();

/**
 * Fixed-window rate limiter backed by KV when available, falling back to isolate memory.
 */
export async function checkRateLimit(
  env: Env,
  bucketKey: string,
  limit: number,
  windowSeconds: number,
): Promise<{ allowed: boolean; remaining: number }> {
  const nowSec = Math.floor(Date.now() / 1000);
  const slot = Math.floor(nowSec / windowSeconds);
  const fullKey = `rl:${bucketKey}:${slot}`;

  if (env.CACHE_KV) {
    try {
      const currentRaw = await env.CACHE_KV.get(fullKey);
      const current = currentRaw ? Number(currentRaw) : 0;
      if (current >= limit) {
        return { allowed: false, remaining: 0 };
      }
      await env.CACHE_KV.put(fullKey, String(current + 1), {
        expirationTtl: Math.max(60, windowSeconds * 2),
      });
      return { allowed: true, remaining: Math.max(0, limit - current - 1) };
    } catch {
      // Fallback to isolate memory
    }
  }

  const nowMs = Date.now();
  const entry = localCounters.get(fullKey);
  if (!entry || entry.expiresAt <= nowMs) {
    localCounters.set(fullKey, { count: 1, expiresAt: nowMs + windowSeconds * 1000 });
    if (localCounters.size > 5000) {
      for (const [k, v] of localCounters.entries()) {
        if (v.expiresAt <= nowMs) localCounters.delete(k);
      }
    }
    return { allowed: true, remaining: Math.max(0, limit - 1) };
  }

  if (entry.count >= limit) {
    return { allowed: false, remaining: 0 };
  }
  entry.count += 1;
  return { allowed: true, remaining: Math.max(0, limit - entry.count) };
}
