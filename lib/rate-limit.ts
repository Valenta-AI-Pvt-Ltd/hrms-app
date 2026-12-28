import { headers } from "next/headers"

// These counters live in this server's memory. They reset when the server restarts and
// are not shared between servers. A shared store (Redis) is the real fix for that.
const fails = new Map<string, { count: number; resetAt: number }>()
const hits = new Map<string, { times: number[]; windowMs: number }>()

const MAX = 5
const WINDOW_MS = 15 * 60 * 1000
const SWEEP_EVERY_MS = 60 * 1000
const MAX_KEYS = 20000 // safety net so memory cannot grow without limit
let lastSweep = 0

// Removes expired entries, at most once a minute
function sweep(now: number) {
  if (now - lastSweep < SWEEP_EVERY_MS) return
  lastSweep = now

  for (const [key, e] of fails) {
    if (now > e.resetAt) fails.delete(key)
  }
  for (const [key, e] of hits) {
    const recent = e.times.filter((t) => now - t < e.windowMs)
    if (recent.length === 0) hits.delete(key)
    else e.times = recent
  }

  // If it is still too big, drop the oldest keys
  while (fails.size > MAX_KEYS) {
    const oldest = fails.keys().next().value
    if (oldest === undefined) break
    fails.delete(oldest)
  }
  while (hits.size > MAX_KEYS) {
    const oldest = hits.keys().next().value
    if (oldest === undefined) break
    hits.delete(oldest)
  }
}

export function isBlocked(key: string) {
  const e = fails.get(key)
  if (!e) return false
  if (Date.now() > e.resetAt) {
    fails.delete(key)
    return false
  }
  return e.count >= MAX
}

export function recordFailure(key: string) {
  const now = Date.now()
  sweep(now)
  const e = fails.get(key)
  if (!e || now > e.resetAt) {
    fails.set(key, { count: 1, resetAt: now + WINDOW_MS })
  } else {
    e.count++
  }
}

export function clearFailures(key: string) {
  fails.delete(key)
}

// Allows `max` calls per `windowMs`. Returns false when the limit is reached.
export function allowCall(key: string, max: number, windowMs: number) {
  const now = Date.now()
  sweep(now)
  const recent = (hits.get(key)?.times ?? []).filter((t) => now - t < windowMs)
  if (recent.length >= max) {
    hits.set(key, { times: recent, windowMs })
    return false
  }
  recent.push(now)
  hits.set(key, { times: recent, windowMs })
  return true
}

/**
 * The caller's address. Railway and Vercel both set x-real-ip themselves, so it comes first: a caller can
 * add their own x-forwarded-for entries to get a fresh limit. Behind another proxy (nginx for example),
 * that proxy must set x-real-ip, replacing any value the caller sent.
 */
export function ipFrom(h: Headers): string {
  const real = h.get("x-real-ip")?.trim()
  if (real) return real
  return h.get("x-forwarded-for")?.split(",").map((s) => s.trim()).filter(Boolean).pop() ?? "unknown"
}

export const clientIp = async (): Promise<string> => ipFrom(await headers())