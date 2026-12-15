"use server"

import { z } from "zod"
import { revalidatePath } from "next/cache"
import { isAuthError, requireActor } from "@/lib/access"
import { UserError } from "@/lib/employee-edit"
import { notifyEmployee } from "@/lib/notify"
import { unscopedPrisma } from "@/lib/prisma"
import { allowCall } from "@/lib/rate-limit"
import { decide, PROFILE_REVIEWERS, withdraw } from "@/server/profile-requests"

export type RequestResult = { ok: boolean; message?: string }

function failure(e: unknown): RequestResult {
  if (e instanceof UserError) return { ok: false, message: e.message }
  if (isAuthError(e)) return { ok: false, message: "You do not have permission to do this" }
  console.error("[profile-requests]", e) // the real error stays in the server log
  return { ok: false, message: "Something went wrong. Please try again." }
}

const target = z.object({ id: z.string().min(1).max(100), version: z.string().min(1).max(40) })
const why = z.string().trim().min(3, "Write a short reason").max(500, "The reason is too long")

async function settle(orgSlug: string, input: unknown, reason: string | null): Promise<RequestResult> {
  try {
    const actor = await requireActor(orgSlug, PROFILE_REVIEWERS)
    if (!allowCall(`profile-request:${actor.userId}`, 120, 60 * 60 * 1000)) throw new UserError("Too many changes. Try again later.")
    const t = target.safeParse(input)
    if (!t.success) throw new UserError("Request not found")
    const done = await unscopedPrisma.$transaction((tx) =>
      decide(tx, actor, t.data.id, t.data.version, reason === null ? { approve: true } : { approve: false, reason })
    )
    await notifyEmployee({
      orgId: actor.orgId,
      employeeId: done.employeeId,
      title: reason === null ? "Profile changes approved" : "Profile changes rejected",
      body: reason === null ? `Your profile is updated: ${done.labels.join(", ")}.` : `HR did not approve: ${done.labels.join(", ")}. Reason: ${reason}`,
      type: "profile",
      link: `/${actor.orgSlug}/people/${done.employeeId}`,
    })
    revalidatePath(`/${actor.orgSlug}`, "layout")
    return { ok: true, message: reason === null ? "Approved. The profile is updated." : "Rejected. The employee was told why." }
  } catch (e) {
    return failure(e)
  }
}

export async function approveProfileRequest(orgSlug: string, input: { id: string; version: string }): Promise<RequestResult> {
  return settle(orgSlug, input, null)
}

export async function rejectProfileRequest(orgSlug: string, input: { id: string; version: string }, reason: string): Promise<RequestResult> {
  const r = why.safeParse(reason)
  if (!r.success) return { ok: false, message: r.error.issues[0]?.message }
  return settle(orgSlug, input, r.data)
}

/** The employee takes back their own waiting request. */
export async function withdrawMyProfileRequest(orgSlug: string): Promise<RequestResult> {
  try {
    const actor = await requireActor(orgSlug)
    const employeeId = actor.employeeId
    if (!employeeId) throw new UserError("You do not have an employee record")
    await unscopedPrisma.$transaction((tx) => withdraw(tx, actor, employeeId))
    revalidatePath(`/${actor.orgSlug}`, "layout")
    return { ok: true, message: "Request withdrawn" }
  } catch (e) {
    return failure(e)
  }
}
