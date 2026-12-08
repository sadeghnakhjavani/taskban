/**
 * Server-side rate limiting, sliding-window log per key, in process memory (one app container).
 * Ported from Shopedia without its Redis backend; add it when TaskBan runs more than one instance.
 */
export type RateLimitResult = { allowed: boolean; remaining: number; retryAfterSeconds: number }

export type RateLimitRule = { limit: number; windowSeconds: number }

type Store = Map<string, number[]>

const globalStore = globalThis as unknown as { __taskbanRateLimit?: Store }
const store: Store = (globalStore.__taskbanRateLimit ??= new Map())

const MAX_KEYS = 50_000

export const rateLimit = async (
  key: string,
  { limit, windowSeconds }: RateLimitRule,
): Promise<RateLimitResult> => {
  const now = Date.now()
  const windowStart = now - windowSeconds * 1000
  const hits = (store.get(key) ?? []).filter((time) => time > windowStart)

  if (hits.length >= limit) {
    store.set(key, hits)
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((hits[0]! + windowSeconds * 1000 - now) / 1000)),
    }
  }

  hits.push(now)
  store.delete(key) // re-insert to keep Map order ≈ LRU
  store.set(key, hits)
  if (store.size > MAX_KEYS) {
    const oldest = store.keys().next().value
    if (oldest) store.delete(oldest)
  }
  return { allowed: true, remaining: limit - hits.length, retryAfterSeconds: 0 }
}

/** Hits in the window now, without adding one (for "how busy is it" checks). */
export const rateLimitCount = async (key: string, { windowSeconds }: RateLimitRule): Promise<number> => {
  const windowStart = Date.now() - windowSeconds * 1000
  return (store.get(key) ?? []).filter((time) => time > windowStart).length
}

/** Checks rules in order and stops at the first one that is exceeded. */
export const rateLimitAll = async (
  checks: [key: string, rule: RateLimitRule][],
): Promise<RateLimitResult> => {
  let remaining = Number.POSITIVE_INFINITY
  for (const [key, rule] of checks) {
    const result = await rateLimit(key, rule)
    if (!result.allowed) return result
    remaining = Math.min(remaining, result.remaining)
  }
  return { allowed: true, remaining, retryAfterSeconds: 0 }
}

/** Test helper. */
export const resetRateLimits = () => store.clear()
