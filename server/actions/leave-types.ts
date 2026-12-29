"use server"

import { z } from "zod"
import { revalidatePath } from "next/cache"
import type { Prisma, Role } from "@prisma/client"
import { unscopedPrisma } from "@/lib/prisma"
import { requireActor, type Actor } from "@/lib/access"
import { audit, AUDIT_ACTIONS } from "@/lib/audit"
import { getOrgSettings } from "@/lib/settings"
import { orgYear } from "@/lib/dates"
import { UserError } from "@/lib/employee-edit"
import { ensureBalances } from "@/lib/leave-balances"
import { available, availableToKeep } from "@/lib/leave-math"
import { leaveDays as days, leaveTypeSchema, type LeaveTypeInput } from "@/lib/leave-type-schema"
import { addLeaveType, changeLeaveType, switchLeaveType } from "@/server/leave-types"

// Leave policy is a settings change; balance adjustments are day-to-day HR work
const POLICY_ROLES: Role[] = ["SUPER_ADMIN", "HR_ADMIN"]
const ADJUST_ROLES: Role[] = ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"]

export type LeaveTypeResult =
  | { ok: true; message?: string; skipped?: string[] }
  | { ok: false; message: string }

function failure(e: unknown): LeaveTypeResult {
  if (e instanceof UserError) return { ok: false, message: e.message }
  if (e instanceof Error && ["Not signed in", "Not allowed", "Not found"].includes(e.message))
    return { ok: false, message: "You do not have permission to do this" }
  const code = (e as { code?: string })?.code
  if (code === "P2002") return { ok: false, message: "Another leave type already uses this code" }
  if (code === "P2034") return { ok: false, message: "Another change was happening at the same moment. Please try again." }
  console.error("[leave-types]", e)
  return { ok: false, message: "Something went wrong. Please try again." }
}

const id = z.string().min(1).max(100)

type Tx = Prisma.TransactionClient

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const r = schema.safeParse(value)
  if (!r.success) throw new UserError(r.error.issues[0]?.message ?? "Check the form and try again")
  return r.data
}

/**
 * Serializable, so a change to allowances and an employee applying for leave at the same
 * moment cannot both pass their checks. The workspace advisory lock (shared with the import
 * and user changes) puts two admins' policy changes one after the other. One retry on conflict.
 */
async function locked<T>(actor: Actor, roles: Role[], fn: (tx: Tx) => Promise<T>): Promise<T> {
  const run = () =>
    unscopedPrisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${actor.orgId}))`
        const me = await tx.user.findFirst({
          where: { id: actor.userId, orgId: actor.orgId },
          select: { role: true, isActive: true },
        })
        if (!me || !me.isActive || !roles.includes(me.role)) throw new UserError("You do not have permission to do this")
        return fn(tx)
      },
      { isolationLevel: "Serializable", timeout: 15000 }
    )
  try {
    return await run()
  } catch (e) {
    if ((e as { code?: string })?.code === "P2034") return run()
    throw e
  }
}

function refresh(orgSlug: string) {
  revalidatePath(`/${orgSlug}/settings/leave`)
  revalidatePath(`/${orgSlug}/leave`)
  revalidatePath(`/${orgSlug}/people`, "layout")
}

export async function createLeaveType(orgSlug: string, input: LeaveTypeInput): Promise<LeaveTypeResult> {
  try {
    const actor = await requireActor(orgSlug, POLICY_ROLES)
    const data = parse(leaveTypeSchema, input)
    await locked(actor, POLICY_ROLES, (tx) => addLeaveType(tx, actor, data))
    refresh(orgSlug)
    return { ok: true, message: `${data.name} added. Balances are created as people next use leave.` }
  } catch (e) {
    return failure(e)
  }
}

/**
 * Saves a leave type. When the yearly allowance changes and applyToExisting is set, the new
 * allowance replaces the old one on every existing balance of this type for this year and later
 * (later rows exist when leave is booked ahead). Per-person HR adjustments are stored apart
 * (the adjusted column), so they are kept. A row is left unchanged when the new figure would
 * leave fewer days than are already used or pending; those people are returned so HR can
 * deal with them.
 */
export async function updateLeaveType(
  orgSlug: string,
  leaveTypeId: string,
  input: LeaveTypeInput,
  applyToExisting: boolean
): Promise<LeaveTypeResult> {
  try {
    const actor = await requireActor(orgSlug, POLICY_ROLES)
    const typeId = parse(id, leaveTypeId)
    const data = parse(leaveTypeSchema, input)
    const { timezone } = await getOrgSettings(actor.orgId)
    const year = orgYear(timezone)

    const outcome = await locked(actor, POLICY_ROLES, (tx) => changeLeaveType(tx, actor, typeId, data, applyToExisting, year))

    refresh(orgSlug)
    let message = "Saved."
    if (data.accrual !== "YEARLY") {
      message = "Saved. Balances follow the new rule from now on."
    } else if (outcome.backToYearly || (applyToExisting && outcome.delta !== 0)) {
      message = `Saved. ${outcome.applied} existing balance${outcome.applied === 1 ? "" : "s"} updated.`
      if (outcome.skipped.length > 0)
        message += ` ${outcome.skipped.length} left unchanged because they have already used or requested more than the new allowance.`
    } else if (outcome.delta !== 0) {
      message = "Saved. The new allowance applies to balances created from now on."
    }
    return { ok: true, message, skipped: outcome.skipped }
  } catch (e) {
    return failure(e)
  }
}

/**
 * Archives or restores a type. Archived types are hidden from new requests; existing
 * requests (including pending ones, which can still be approved) and balances keep them.
 */
export async function setLeaveTypeActive(orgSlug: string, leaveTypeId: string, active: boolean): Promise<LeaveTypeResult> {
  try {
    const actor = await requireActor(orgSlug, POLICY_ROLES)
    const typeId = parse(id, leaveTypeId)
    const name = await locked(actor, POLICY_ROLES, (tx) => switchLeaveType(tx, actor, typeId, active))
    refresh(orgSlug)
    return { ok: true, message: active ? `${name} restored.` : `${name} archived. Pending requests can still be approved.` }
  } catch (e) {
    return failure(e)
  }
}

const adjustInput = z.object({
  employeeId: id,
  leaveTypeId: id,
  days: z
    .number()
    .finite()
    .refine((n) => n !== 0, "Enter a number of days other than 0")
    .refine((n) => Math.abs(n) <= 365, "That is more than a year of leave")
    .refine((n) => Number.isInteger(n * 2), "Use whole or half days"),
  reason: z.string().trim().min(3, "Give a reason").max(500),
})

/**
 * Adds days to (or removes days from) one person's balance for this year, with a reason
 * that goes in the audit log. Cannot take a balance below what is used plus pending.
 */
export async function adjustLeaveBalance(
  orgSlug: string,
  input: z.input<typeof adjustInput>
): Promise<LeaveTypeResult> {
  try {
    const actor = await requireActor(orgSlug, ADJUST_ROLES)
    const data = parse(adjustInput, input)
    if (actor.employeeId && actor.employeeId === data.employeeId)
      throw new UserError("You cannot adjust your own balance")
    const { timezone } = await getOrgSettings(actor.orgId)
    const year = orgYear(timezone)

    const result = await locked(actor, ADJUST_ROLES, async (tx) => {
      const emp = await tx.employee.findFirst({
        where: { id: data.employeeId, orgId: actor.orgId },
        select: { id: true },
      })
      if (!emp) throw new UserError("Employee not found")
      const type = await tx.leaveType.findFirst({
        where: { id: data.leaveTypeId, orgId: actor.orgId },
        select: { id: true, name: true },
      })
      if (!type) throw new UserError("Leave type not found")

      await ensureBalances(tx, actor.orgId, [emp.id], year)
      const row = await tx.leaveBalance.findFirst({
        where: { orgId: actor.orgId, employeeId: emp.id, leaveTypeId: type.id, year },
      })
      if (!row) throw new UserError(`${type.name} is archived and this person has no balance for it this year`)
      if (availableToKeep(row) + data.days < 0)
        throw new UserError(
          `That would leave fewer days than are already used or pending. At most ${Math.max(0, availableToKeep(row))} can be removed.`
        )

      const updated = await tx.leaveBalance.update({
        where: { id: row.id },
        data: { adjusted: { increment: data.days } },
      })
      await audit(tx, actor, {
        action: AUDIT_ACTIONS.leaveBalanceAdjusted,
        entity: "leave_balance",
        entityId: row.id,
        before: { adjusted: row.adjusted },
        after: { adjusted: updated.adjusted, days: data.days, reason: data.reason, employeeId: emp.id, leaveType: type.name, year },
      })
      return { name: type.name, left: available(updated) }
    })

    revalidatePath(`/${orgSlug}/people/${data.employeeId}`)
    revalidatePath(`/${orgSlug}/leave`)
    return { ok: true, message: `${result.name} adjusted. ${result.left} days now available.` }
  } catch (e) {
    return failure(e)
  }
}
