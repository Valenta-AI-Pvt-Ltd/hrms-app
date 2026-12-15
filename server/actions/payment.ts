"use server"

import { z } from "zod"
import { isAuthError, requireActor } from "@/lib/access"
import { audit, AUDIT_ACTIONS } from "@/lib/audit"
import { UserError } from "@/lib/employee-edit"
import { describePayment, PAYMENT_FIELDS, type Payment } from "@/lib/payment-fields"
import type { ChangeLine } from "@/lib/profile-request"
import { unscopedPrisma } from "@/lib/prisma"
import { allowCall } from "@/lib/rate-limit"
import { openPayment, readPayment } from "@/server/payment-details"
import { PROFILE_REVIEWERS } from "@/server/profile-requests"

type Failed = { ok: false; message: string }

function failure(e: unknown): Failed {
  if (e instanceof UserError) return { ok: false, message: e.message }
  if (isAuthError(e)) return { ok: false, message: "You do not have permission to do this" }
  console.error("[payment]", e instanceof Error ? e.name : "error") // no details: they could hold a number
  return { ok: false, message: "Something went wrong. Please try again." }
}

const id = z.string().min(1).max(100)
const limit = (userId: string) => {
  if (!allowCall(`payment-view:${userId}`, 60, 60 * 60 * 1000)) throw new UserError("Too many requests. Try again later.")
}

/** The full numbers, for HR and the person. Written to the audit log before they are returned. */
export async function showPayment(orgSlug: string, employeeId: string): Promise<{ ok: true; values: Payment } | Failed> {
  try {
    const actor = await requireActor(orgSlug)
    const target = id.parse(employeeId)
    if (!PROFILE_REVIEWERS.includes(actor.role) && actor.employeeId !== target)
      throw new UserError("You do not have permission to do this")
    limit(actor.userId)
    const values = await unscopedPrisma.$transaction(async (tx) => {
      const all = await readPayment(tx, actor.orgId, target)
      const shown = PAYMENT_FIELDS.filter((f) => f.hidden && all[f.key]).map((f) => f.key)
      if (shown.length)
        await audit(tx, actor, { action: AUDIT_ACTIONS.paymentViewed, entity: "employee", entityId: target, after: { details: shown } })
      return Object.fromEntries(shown.map((k) => [k, all[k]]))
    })
    return { ok: true, values }
  } catch (e) {
    return failure(e)
  }
}

/** The full numbers in a waiting request, so HR can compare them with a document. */
export async function showRequestPayment(orgSlug: string, requestId: string): Promise<{ ok: true; lines: ChangeLine[] } | Failed> {
  try {
    const actor = await requireActor(orgSlug, PROFILE_REVIEWERS)
    const target = id.parse(requestId)
    limit(actor.userId)
    const lines = await unscopedPrisma.$transaction(async (tx) => {
      const r = await tx.profileChangeRequest.findFirst({
        where: { id: target, orgId: actor.orgId, status: "PENDING" },
        select: { employeeId: true, payment: true },
      })
      if (!r) throw new UserError("This request was already handled")
      const changes = openPayment("request", actor.orgId, r.employeeId, r.payment)
      await audit(tx, actor, {
        action: AUDIT_ACTIONS.paymentViewed,
        entity: "employee",
        entityId: r.employeeId,
        after: { details: Object.keys(changes), inRequest: true },
      })
      return describePayment(await readPayment(tx, actor.orgId, r.employeeId), changes, true)
    })
    return { ok: true, lines }
  } catch (e) {
    return failure(e)
  }
}
