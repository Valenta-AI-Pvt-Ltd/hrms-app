import "server-only"
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto"
import { cookies } from "next/headers"
import { seal, unseal } from "@/lib/secret-box"

// Access to a joiner's pre-onboarding form: a long link token, a short code emailed each sign-in, and
// a signed cookie set once the code is checked. Knowing the token is not enough to save anything.

const COOKIE = "jnr"
const CONTEXT = "joiner-session"
const OTP_MINUTES = 15
const SESSION_DAYS = 7

export const newToken = () => randomBytes(24).toString("base64url")
export const newOtp = () => String(randomInt(0, 1_000_000)).padStart(6, "0")
export const hashOtp = (code: string) => createHash("sha256").update(code.trim()).digest("hex")
export const otpExpiry = () => new Date(Date.now() + OTP_MINUTES * 60_000)

/** True when the typed code matches the stored hash and has not expired. Constant-time compare. */
export function otpOk(stored: string | null, expiry: Date | null, typed: string): boolean {
  if (!stored || !expiry || expiry.getTime() < Date.now()) return false
  const a = Buffer.from(stored, "hex")
  const b = Buffer.from(hashOtp(typed), "hex")
  return a.length === b.length && timingSafeEqual(a, b)
}

/** After the code is checked, remember this joiner in a signed, http-only cookie. */
export async function signInJoiner(joinerId: string) {
  const jar = await cookies()
  jar.set(COOKIE, seal(joinerId, CONTEXT), {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  })
}

/** The joiner id the cookie proves, or null. The caller still checks it matches the link's token. */
export async function joinerFromCookie(): Promise<string | null> {
  const raw = (await cookies()).get(COOKIE)?.value
  if (!raw) return null
  try {
    return unseal(raw, CONTEXT)
  } catch {
    return null
  }
}

export async function signOutJoiner() {
  ;(await cookies()).delete(COOKIE)
}
