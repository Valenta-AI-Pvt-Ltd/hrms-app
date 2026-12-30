"use server"

import { UserError } from "@/lib/employee-edit"
import { allowCall, clientIp } from "@/lib/rate-limit"
import { checkCode, sendCode, type LinkKind } from "@/server/link-code"

type Result = { ok: boolean; message?: string; ticket?: string }
const WINDOW_MS = 15 * 60 * 1000

/** Nobody is signed in here: the link itself is what gives access, and every call is limited by address. */
async function open(kind: LinkKind, limit: string, max: number, work: (kind: LinkKind) => Promise<Result>): Promise<Result> {
  try {
    if (kind !== "invite" && kind !== "reset") return { ok: false, message: "This link is invalid" }
    if (!allowCall(`${limit}:${await clientIp()}`, max, WINDOW_MS)) return { ok: false, message: "Too many attempts. Try again in a few minutes." }
    return await work(kind)
  } catch (e) {
    if (e instanceof UserError) return { ok: false, message: e.message }
    console.error("[link-code]", e)
    return { ok: false, message: "Something went wrong. Please try again." }
  }
}

export async function sendLinkCode(kind: LinkKind, token: string): Promise<Result> {
  return open(kind, "link-code-send", 30, async (k) => ({ ok: true, message: await sendCode(k, token) }))
}

export async function checkLinkCode(kind: LinkKind, token: string, code: string): Promise<Result> {
  return open(kind, "link-code-check", 60, async (k) => ({ ok: true, ticket: await checkCode(k, token, code) }))
}
