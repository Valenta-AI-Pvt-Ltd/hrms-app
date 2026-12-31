"use server"

import { compare, hash } from "bcryptjs"
import { unscopedPrisma } from "@/lib/prisma"
import { requireActor } from "@/lib/access"
import { allowCall } from "@/lib/rate-limit"
import { auth } from "@/lib/auth"
import { closeOtherSignIns, closeSignIn } from "@/lib/sign-in-sessions"

export type PasswordResult = { ok: boolean; message?: string; others?: number }

export async function changePassword(
  orgSlug: string,
  current: string,
  next: string
): Promise<PasswordResult> {
  try {
    const actor = await requireActor(orgSlug)

    if (!allowCall(`pw:${actor.userId}`, 5, 15 * 60 * 1000))
      return { ok: false, message: "Too many attempts. Try again in 15 minutes." }

    if (typeof current !== "string" || typeof next !== "string" || !current || !next)
      return { ok: false, message: "Fill in both fields" }
    if (next.length < 10 || next.length > 72)
      return { ok: false, message: "New password must be between 10 and 72 characters" }
    if (next === current)
      return { ok: false, message: "New password must be different from the current one" }

    const user = await unscopedPrisma.user.findUnique({
      where: { id: actor.userId },
      select: { passwordHash: true },
    })
    if (!user?.passwordHash) return { ok: false, message: "This account has no password set" }

    const valid = await compare(current, user.passwordHash)
    if (!valid) return { ok: false, message: "Current password is incorrect" }

    const passwordHash = await hash(next, 12)
    await unscopedPrisma.user.update({ where: { id: actor.userId }, data: { passwordHash } })
    // Whoever knew the old password is signed out everywhere else; this browser stays signed in
    const { count } = await closeOtherSignIns(actor.userId, (await auth())?.user.sid)
    return { ok: true, others: count }
  } catch {
    return { ok: false, message: "Could not change the password. Try again." }
  }
}

export type DeviceResult = { ok: boolean; message?: string }

/** Signs out one of your other devices. This browser uses the normal Sign out. */
export async function signOutDevice(orgSlug: string, id: string): Promise<DeviceResult> {
  try {
    const actor = await requireActor(orgSlug)
    if (typeof id !== "string" || !id || id.length > 40) return { ok: false, message: "This device is no longer signed in" }
    if (id === (await auth())?.user.sid) return { ok: false, message: "Use Sign out in the menu for this device" }
    const { count } = await closeSignIn(id, actor.userId)
    return count ? { ok: true, message: "That device is signed out" } : { ok: false, message: "This device is no longer signed in" }
  } catch {
    return { ok: false, message: "Could not sign that device out. Try again." }
  }
}

/** Signs out everywhere except this browser. */
export async function signOutOtherDevices(orgSlug: string): Promise<DeviceResult> {
  try {
    const actor = await requireActor(orgSlug)
    const { count } = await closeOtherSignIns(actor.userId, (await auth())?.user.sid)
    return { ok: true, message: count ? `${count} other ${count === 1 ? "device is" : "devices are"} signed out` : "No other device was signed in" }
  } catch {
    return { ok: false, message: "Could not sign the other devices out. Try again." }
  }
}
