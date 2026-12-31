import { headers } from "next/headers"

// These counters live in this server's memory. They reset when the server restarts and
// are not shared between servers. A shared store (Redis) is the real fix for that.
// Kept on globalThis: Next.js may load this file more than once in one server (the sign-in route and the
// pages' actions are built apart), and every copy must count the same tries
type Fails = Map<string, { count: number; resetAt: number }>
type Hits = Map<string, { times: number[]; windowMs: number }>
const store = globalThis as typeof globalThis & { __rateFails?: Fails; __rateHits?: Hits }
const fails: Fails = (store.__rateFails ??= new Map())
const hits: Hits = (store.__rateHits ??= new Map())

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

export function isBlocked(key: string, max = MAX) {
  const e = fails.get(key)
  if (!e) return false
  if (Date.now() > e.resetAt) {
    fails.delete(key)
    return false
  }
  return e.count >= max
}

/** Minutes until a blocked key may try again (at least 1) */
export function minutesLeft(key: string): number {
  const e = fails.get(key)
  return e ? Math.max(1, Math.ceil((e.resetAt - Date.now()) / 60_000)) : 0
}

/*
 * Sign-in tries. Two counters: one for this email from this address (5 wrong tries), and one for the email
 * alone (20 wrong tries), so changing addresses, or a header that names one, does not give endless tries.
 * Both last 15 minutes from the first wrong try.
 */
export const ACCOUNT_MAX = 20
const loginKeys = (email: string, ip: string) => {
  const e = email.trim().toLowerCase()
  return { pair: `login:${e}:${ip}`, account: `login-account:${e}` }
}
/** Null when this email may try to sign in from this address; else the minutes to wait */
export function loginLocked(email: string, ip: string): number | null {
  const k = loginKeys(email, ip)
  if (isBlocked(k.account, ACCOUNT_MAX)) return minutesLeft(k.account)
  if (isBlocked(k.pair)) return minutesLeft(k.pair)
  return null
}
export function loginFailed(email: string, ip: string) {
  const k = loginKeys(email, ip)
  recordFailure(k.pair)
  recordFailure(k.account)
}
export function loginWorked(email: string, ip: string) {
  const k = loginKeys(email, ip)
  clearFailures(k.pair)
  clearFailures(k.account)
}
/** After a password reset the person may sign in again at once */
export const unlockAccount = (email: string) => clearFailures(loginKeys(email, "").account)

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