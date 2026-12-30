import "server-only"
import type { Prisma } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { audit, AUDIT_ACTIONS, changedFields, pickFields } from "@/lib/audit"
import { UserError } from "@/lib/employee-edit"
import { blockedByAllowance, ensureBalances, syncCredits } from "@/lib/leave-balances"
import { COMP_OFF_CODE } from "@/lib/leave-credits"
import { canApplyAllowance } from "@/lib/leave-math"
import type { LeaveTypeValues } from "@/lib/leave-type-schema"

/*
 * Changing leave types. Used by Settings > Leave policy and by publishing from a sandbox, so both follow
 * the same rules. The caller has checked the role and holds the workspace lock in a Serializable transaction.
 */

type Tx = Prisma.TransactionClient

// The app's own comp off type is not in Settings, so its code needs its own message
async function codeIsFree(tx: Tx, orgId: string, code: string) {
  if (code === COMP_OFF_CODE && (await tx.leaveType.count({ where: { orgId, code, madeByApp: true } })))
    throw new UserError(`The app already uses the code ${code} for comp off. Choose another code.`)
}

const POLICY_FIELDS = ["name", "code", "description", "daysAllowed", "isPaid", "lopWhenShort", "carryForward", "maxCarry", "accrual", "lapseEachPeriod", "color", "isActive"] as const

function policyFields(t: { [K in (typeof POLICY_FIELDS)[number]]: string | number | boolean | null }) {
  return pickFields(t, POLICY_FIELDS)
}

export async function addLeaveType(tx: Tx, actor: Actor, data: LeaveTypeValues): Promise<string> {
  await codeIsFree(tx, actor.orgId, data.code)
  const created = await tx.leaveType.create({ data: { ...data, orgId: actor.orgId } })
  await audit(tx, actor, {
    action: AUDIT_ACTIONS.leaveTypeCreated,
    entity: "leave_type",
    entityId: created.id,
    after: policyFields(created),
  })
  return created.id
}

/** Saves the rules of a type and brings existing balances of this year and later in line; see updateLeaveType. */
export async function changeLeaveType(tx: Tx, actor: Actor, typeId: string, data: LeaveTypeValues, applyToExisting: boolean, year: number) {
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
}

/** Archives or restores a type. Returns its name. */
export async function switchLeaveType(tx: Tx, actor: Actor, typeId: string, active: boolean): Promise<string> {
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
}
