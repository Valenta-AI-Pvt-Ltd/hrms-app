"use server"

import { z } from "zod"
import { revalidatePath } from "next/cache"
import type { Prisma, Role } from "@prisma/client"
import { unscopedPrisma } from "@/lib/prisma"
import { requireActor, type Actor } from "@/lib/access"
import { audit, AUDIT_ACTIONS } from "@/lib/audit"
import { changedFields, pickFields } from "@/lib/audit-values"
import { getOrgSettings } from "@/lib/settings"
import { orgYear } from "@/lib/dates"
import { blockedByAllowance, ensureBalances, syncCredits } from "@/lib/leave-balances"
import { COMP_OFF_CODE } from "@/lib/leave-credits"
import { available, availableToKeep, canApplyAllowance } from "@/lib/leave-math"
import { ACCRUALS } from "@/lib/leave-accrual"

// Leave policy is a settings change; balance adjustments are day-to-day HR work
const POLICY_ROLES: Role[] = ["SUPER_ADMIN", "HR_ADMIN"]
const ADJUST_ROLES: Role[] = ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"]

export type LeaveTypeResult =
  | { ok: true; message?: string; skipped?: string[] }
  | { ok: false; message: string }

class UserError extends Error {}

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

// Half days are the smallest unit the leave pages use
const days = z
  .number()
  .finite()
  .min(0)
  .max(365)
  .refine((n) => Number.isInteger(n * 2), "Use whole or half days")

const typeInput = z
  .object({
    name: z.string().trim().min(1, "Enter a name").max(60),
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{1,10}$/, "Code must be 1 to 10 letters or numbers"),
    description: z.string().trim().max(200).optional().transform((s) => s || null),
    daysAllowed: days,
    isPaid: z.boolean(),
    lopWhenShort: z.boolean().optional().default(false),
    carryForward: z.boolean(),
    maxCarry: days.nullable(),
    accrual: z.enum(ACCRUALS).optional().default("YEARLY"),
    lapseEachPeriod: z.boolean().optional().default(false),
    color: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, "Colour must look like #3A5A8C")
      .nullable()
      .optional()
      .transform((c) => c ?? null),
  })
  .transform((t) => ({ ...t, maxCarry: t.carryForward ? t.maxCarry : null, lopWhenShort: t.isPaid && t.lopWhenShort, lapseEachPeriod: t.accrual === "HALF_YEARLY" && t.lapseEachPeriod }))

export type LeaveTypeInput = z.input<typeof typeInput>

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

// The app's own comp off type is not in Settings, so its code needs its own message
async function codeIsFree(tx: Tx, orgId: string, code: string) {
  if (code === COMP_OFF_CODE && (await tx.leaveType.count({ where: { orgId, code, madeByApp: true } })))
    throw new UserError(`The app already uses the code ${code} for comp off. Choose another code.`)
}

const POLICY_FIELDS = ["name", "code", "description", "daysAllowed", "isPaid", "lopWhenShort", "carryForward", "maxCarry", "accrual", "lapseEachPeriod", "color", "isActive"] as const

function policyFields(t: { [K in (typeof POLICY_FIELDS)[number]]: string | number | boolean | null }) {
  return pickFields(t, POLICY_FIELDS)
}

function refresh(orgSlug: string) {
  revalidatePath(`/${orgSlug}/settings/leave`)
  revalidatePath(`/${orgSlug}/leave`)
  revalidatePath(`/${orgSlug}/people`, "layout")
}

export async function createLeaveType(orgSlug: string, input: LeaveTypeInput): Promise<LeaveTypeResult> {
  try {
    const actor = await requireActor(orgSlug, POLICY_ROLES)
    const data = parse(typeInput, input)
    await locked(actor, POLICY_ROLES, async (tx) => {
      await codeIsFree(tx, actor.orgId, data.code)
      const created = await tx.leaveType.create({ data: { ...data, orgId: actor.orgId } })
      await audit(tx, actor, {
        action: AUDIT_ACTIONS.leaveTypeCreated,
        entity: "leave_type",
        entityId: created.id,
        after: policyFields(created),
      })
    })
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
    const data = parse(typeInput, input)
    const { timezone } = await getOrgSettings(actor.orgId)
    const year = orgYear(timezone)

    const outcome = await locked(actor, POLICY_ROLES, async (tx) => {
      const before = await tx.leaveType.findFirst({ where: { id: typeId, orgId: actor.orgId, madeByApp: false } })
      if (!before) throw new UserError("Leave type not found")
      await codeIsFree(tx, actor.orgId, data.code)

      const after = await tx.leaveType.update({ where: { id: before.id }, data })
      const delta = after.daysAllowed - before.daysAllowed

      let applied = 0
      let skipped: string[] = []
      // The checks below count the extra days people have taken, so those figures must be up to date
      const syncExtra = async () => {
        const withExtra = await tx.leaveCredit.findMany({ where: { orgId: actor.orgId, leaveTypeId: before.id, status: "APPROVED" }, select: { employeeId: true }, distinct: ["employeeId"] })
        await syncCredits(tx, actor.orgId, withExtra.map((c) => c.employeeId))
      }
      const parted = after.accrual !== "YEARLY"
      const partsChanged = parted && (before.accrual !== after.accrual || before.lapseEachPeriod !== after.lapseEachPeriod || delta !== 0)
      if (partsChanged) {
        // Types given in parts work their balances out again each time they are read, so a new rule reaches
        // everyone at once. Refuse it when it would give someone fewer days than they already used or asked for.
        await syncExtra()
        const blocked = await blockedByAllowance(tx, actor.orgId, before.id, year)
        if (blocked.length) {
          const list = blocked.length > 5 ? `${blocked.slice(0, 5).join(", ")} and ${blocked.length - 5} more` : blocked.join(", ")
          throw new UserError(`Not saved: ${list} already used or asked for more ${after.name} days than this would give them so far. Change their leave or give them extra days first.`)
        }
        // Rows of this year and later now follow the parts started so far
        const rows = await tx.leaveBalance.findMany({ where: { orgId: actor.orgId, leaveTypeId: before.id, year: { gte: year } }, select: { employeeId: true, year: true } })
        for (const y of [...new Set(rows.map((r) => r.year))]) await ensureBalances(tx, actor.orgId, [...new Set(rows.filter((r) => r.year === y).map((r) => r.employeeId))], y)
      }
      // Back to once a year: rows hold a part of the year, so they get the whole allowance again
      const backToYearly = !parted && before.accrual !== "YEARLY"
      const applying = !parted && (backToYearly || (applyToExisting && delta !== 0))
      if (applying) {
        await syncExtra()
        const rows = await tx.leaveBalance.findMany({
          where: { orgId: actor.orgId, leaveTypeId: before.id, year: { gte: year }, allocated: { not: after.daysAllowed } },
          select: {
            id: true, allocated: true, adjusted: true, carried: true, creditUsed: true, used: true, pending: true, year: true,
            employee: { select: { firstName: true, lastName: true, displayName: true } },
          },
        })
        const ok = rows.filter((r) => canApplyAllowance(r, after.daysAllowed))
        const blocked = rows.filter((r) => !canApplyAllowance(r, after.daysAllowed))
        if (ok.length > 0) {
          const res = await tx.leaveBalance.updateMany({
            where: { id: { in: ok.map((r) => r.id) } },
            data: { allocated: after.daysAllowed },
          })
          applied = res.count
        }
        skipped = blocked.map((r) => {
          const e = r.employee
          const name = e.displayName || `${e.firstName} ${e.lastName}`.trim()
          return r.year === year ? name : `${name} (${r.year})`
        })
      }

      const diff = changedFields(policyFields(before), policyFields(after))
      if (diff || applied > 0 || skipped.length > 0) {
        await audit(tx, actor, {
          action: AUDIT_ACTIONS.leaveTypeUpdated,
          entity: "leave_type",
          entityId: before.id,
          before: diff?.before ?? null,
          after: {
            ...(diff?.after ?? {}),
            ...(applying ? { balancesUpdated: applied, balancesLeftUnchanged: skipped.length, fromYear: year } : {}),
          },
        })
      }
      return { applied, skipped, delta, backToYearly }
    })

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
    const name = await locked(actor, POLICY_ROLES, async (tx) => {
      const t = await tx.leaveType.findFirst({ where: { id: typeId, orgId: actor.orgId, madeByApp: false }, select: { id: true, name: true, isActive: true } })
      if (!t) throw new UserError("Leave type not found")
      if (t.isActive === active) return t.name
      await tx.leaveType.update({ where: { id: t.id }, data: { isActive: active } })
      await audit(tx, actor, {
        action: active ? AUDIT_ACTIONS.leaveTypeRestored : AUDIT_ACTIONS.leaveTypeArchived,
        entity: "leave_type",
        entityId: t.id,
        before: { isActive: t.isActive },
        after: { isActive: active },
      })
      return t.name
    })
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
