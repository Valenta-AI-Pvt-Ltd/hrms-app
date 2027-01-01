import "server-only"
import type { Actor } from "@/lib/access"
import { attendanceDay } from "@/lib/attendance"
import { audit, AUDIT_ACTIONS } from "@/lib/audit"
import { DAY_MS, isoDay, orgToday } from "@/lib/dates"
import { UserError } from "@/lib/employee-edit"
import { contextFor, dayOff, loadCalendar } from "@/lib/holidays"
import { everyoneUnder } from "@/lib/it-assets"
import {
  dayCount, leaveOnDay, lopOfDay, lopShare, lopTotals, MAX_ADJUST, readMonth, type LopDay, type LopLine,
} from "@/lib/loss-of-pay"
import { notifyEmployee } from "@/lib/notify"
import { unscopedPrisma } from "@/lib/prisma"
import { getOrgSettings } from "@/lib/settings"
import { isHr, userNames } from "@/server/it-assets"
import { checkLossOfPayOpen } from "@/server/payroll/months"

/**
 * Loss of pay for one month, for payroll. A day is not paid when it is unpaid leave, paid leave
 * beyond the balance, an absence, or a day checked in without a check-out. HR can add days or
 * give days back for the month. HR sees everyone, a manager the people under them, others themselves.
 */

const TRACKED_DAYS = 30 // people who checked in at least once in this many days before the month's end use attendance
const nameOf = (p: { firstName: string; lastName: string; displayName?: string | null }) => p.displayName ?? `${p.firstName} ${p.lastName}`.trim()

export type LopAdjustmentRow = { id: string; employeeId: string; days: number; reason: string; by: string; at: string }
export type LopDayRow = { date: string; state: string; detail: string | null; lop: LopDay }

export type LopReport = {
  month: string
  monthText: string
  todayIso: string
  scope: "all" | "team" | "own"
  hr: boolean
  lines: LopLine[]
  adjustments: LopAdjustmentRow[]
  departments: string[]
}

async function whoCanBeSeen(actor: Actor): Promise<{ scope: LopReport["scope"]; ids: Set<string> | null }> {
  if (isHr(actor)) return { scope: "all", ids: null }
  if (!actor.employeeId) return { scope: "own", ids: new Set() }
  const people = await unscopedPrisma.employee.findMany({ where: { orgId: actor.orgId }, select: { id: true, managerId: true } })
  const team = everyoneUnder(people, actor.employeeId)
  return team.size ? { scope: "team", ids: new Set([...team, actor.employeeId]) } : { scope: "own", ids: new Set([actor.employeeId]) }
}

/** Everything for one month: each person's figures and, when asked, their days. */
async function compute(actor: Actor, month: string | undefined, only?: string) {
  const may = await whoCanBeSeen(actor)
  if (only && may.ids && !may.ids.has(only)) throw new UserError("You cannot see this person's loss of pay")
  return { ...(await computeFor(actor.orgId, month, only ? [only] : may.ids && [...may.ids])), scope: may.scope }
}

/** For the payroll job, which has no signed-in person and has checked its own permission. */
export async function unpaidDaysFor(orgId: string, month: string, employeeIds: string[] | null = null) {
  const c = await computeFor(orgId, month, employeeIds)
  return new Map(c.perPerson.map((p) => [p.line.employeeId, {
    unpaid: p.days.map((d) => ({ date: d.row.date, days: d.lop.unpaidLeave + d.lop.overBalance + d.lop.absent + d.lop.noCheckout })).filter((d) => d.days > 0),
    adjusted: p.line.adjusted, working: p.days.filter((d) => !d.off).map((d) => d.row.date),
  }]))
}

/** ids: null for everybody. The caller checks who may see them. */
async function computeFor(orgId: string, month: string | undefined, ids: string[] | null) {
  const tz = (await getOrgSettings(orgId)).timezone
  const today = orgToday(tz)
  const todayIso = isoDay(today)
  const m = readMonth(month, todayIso)
  const people = await unscopedPrisma.employee.findMany({
    where: {
      orgId,
      ...(ids ? { id: { in: ids } } : {}),
      OR: [{ joinDate: null }, { joinDate: { lte: m.to } }],
      AND: [{ OR: [{ exitDate: null }, { exitDate: { gte: m.from } }] }],
    },
    select: {
      id: true, firstName: true, lastName: true, displayName: true, employeeCode: true, joinDate: true, exitDate: true, locationId: true, status: true,
      department: { select: { name: true } },
      manager: { select: { firstName: true, lastName: true, displayName: true } },
    },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  })
  const found = people.map((p) => p.id)
  const [records, leaves, checkedIn, adjustments] = await Promise.all([
    unscopedPrisma.attendanceRecord.findMany({ where: { orgId, employeeId: { in: found }, date: { gte: m.from, lte: m.to } } }),
    unscopedPrisma.leaveRequest.findMany({
      where: { orgId, employeeId: { in: found }, status: { in: ["APPROVED", "AUTO_APPROVED"] }, fromDate: { lte: m.to }, toDate: { gte: m.from } },
      select: { id: true, employeeId: true, fromDate: true, toDate: true, isHalfDay: true, fromHalf: true, toHalf: true, lopDays: true, leaveType: { select: { name: true, isPaid: true } } },
      orderBy: { createdAt: "asc" },
    }),
    unscopedPrisma.attendanceRecord.findMany({
      where: { orgId, employeeId: { in: found }, checkIn: { not: null }, date: { gte: new Date(m.from.getTime() - TRACKED_DAYS * DAY_MS), lte: m.to } },
      select: { employeeId: true }, distinct: ["employeeId"],
    }),
    unscopedPrisma.lopAdjustment.findMany({ where: { orgId, employeeId: { in: found }, month: m.from }, orderBy: { createdAt: "asc" } }),
  ])
  // Loss of pay is the last working days of a leave, so the calendar covers the whole leave
  const first = Math.min(m.from.getTime(), ...leaves.map((l) => l.fromDate.getTime()))
  const last = Math.max(m.to.getTime(), ...leaves.map((l) => l.toDate.getTime()))
  const calendar = await loadCalendar(orgId, new Date(first), new Date(last))
  const tracked = new Set(checkedIn.map((c) => c.employeeId))
  const record = new Map(records.map((r) => [`${r.employeeId}|${r.date.getTime()}`, r]))
  const by = await userNames(orgId, adjustments.map((a) => a.createdById))

  const length = Math.round((m.to.getTime() - m.from.getTime()) / DAY_MS) + 1
  const perPerson = people.map((p) => {
    const ctx = contextFor(calendar, p.locationId)
    const mine = leaves.filter((l) => l.employeeId === p.id)
    const shares = new Map(mine.map((l) => [l.id, l.lopDays && l.leaveType.isPaid ? lopShare(ctx, l) : undefined]))
    const days = Array.from({ length }, (_, i) => {
      const date = new Date(m.from.getTime() + i * DAY_MS)
      const bits = mine.filter((l) => l.fromDate <= date && l.toDate >= date).flatMap((l) => leaveOnDay(ctx, l, date, shares.get(l.id)))
      const off = dayOff(ctx, date)
      const row = attendanceDay({ date, today, off, record: record.get(`${p.id}|${date.getTime()}`), leaves: bits, joined: p.joinDate, left: p.exitDate })
      return { row, off: !!off, lop: lopOfDay(row, bits, tracked.has(p.id), !!off, date.getTime() < today.getTime()) }
    })
    const adjusted = adjustments.filter((a) => a.employeeId === p.id).reduce((a, x) => a + x.days, 0)
    const line: LopLine = {
      employeeId: p.id, name: nameOf(p), code: p.employeeCode, department: p.department?.name ?? null, manager: p.manager ? nameOf(p.manager) : null,
      tracked: tracked.has(p.id), ...lopTotals(days, adjusted),
    }
    return { line, days }
  })
  const fmt = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })
  return {
    month: m.month, monthText: fmt.format(m.from), from: m.from, todayIso, perPerson,
    adjustments: adjustments.map((a) => ({ id: a.id, employeeId: a.employeeId, days: a.days, reason: a.reason, by: by(a.createdById), at: a.createdAt.toISOString() })),
  }
}

export async function lopReport(actor: Actor, asked: { month?: string }): Promise<LopReport> {
  const c = await compute(actor, asked.month)
  return {
    month: c.month, monthText: c.monthText, todayIso: c.todayIso, scope: c.scope, hr: isHr(actor),
    lines: c.perPerson.map((p) => p.line),
    adjustments: c.adjustments,
    departments: [...new Set(c.perPerson.map((p) => p.line.department).filter((d) => d !== null))].sort(),
  }
}

/** One person's days that are not paid in the month, for the detail panel. */
export async function lopDays(actor: Actor, employeeId: string, month: string): Promise<{ line: LopLine; days: LopDayRow[] } | null> {
  const c = await compute(actor, month, employeeId)
  const p = c.perPerson[0]
  if (!p) return null
  const days = p.days
    .filter((d) => d.lop.unpaidLeave + d.lop.overBalance + d.lop.absent + d.lop.noCheckout > 0)
    .map((d) => ({ date: d.row.date, state: d.row.state, detail: d.row.detail, lop: d.lop }))
  return { line: p.line, days }
}

const OWN = () => new UserError("You cannot change your own loss of pay. Ask another HR person.")

/** HR adds loss of pay days (above 0) or gives days back (below 0) for one person and month. */
export async function addLopAdjustment(actor: Actor, v: { employeeId: string; month: string; days: number; reason: string }): Promise<string> {
  if (!isHr(actor)) throw new UserError("Only HR can change loss of pay")
  if (v.employeeId === actor.employeeId) throw OWN()
  if (!v.days || Math.abs(v.days) > MAX_ADJUST) throw new UserError(`Enter between 0.5 and ${MAX_ADJUST} days, above or below 0`)
  const m = readMonth(v.month, v.month)
  if (m.month !== v.month) throw new UserError("Choose the month")
  const person = await unscopedPrisma.employee.findFirst({ where: { id: v.employeeId, orgId: actor.orgId }, select: { id: true, firstName: true, lastName: true, displayName: true } })
  if (!person) throw new UserError("Employee not found")
  await checkLossOfPayOpen(actor.orgId, v.month)
  const now = await compute(actor, v.month, v.employeeId)
  const line = now.perPerson[0]?.line
  if (!line) throw new UserError(`${nameOf(person)} did not work here in this month`)
  if (line.lop + v.days < 0 && v.days < 0) throw new UserError(`${nameOf(person)} has ${dayCount(line.lop)} of loss of pay in ${now.monthText}, so you can give back at most that`)
  await unscopedPrisma.$transaction(async (tx) => {
    const a = await tx.lopAdjustment.create({ data: { orgId: actor.orgId, employeeId: person.id, month: m.from, days: v.days, reason: v.reason, createdById: actor.userId } })
    await audit(tx, actor, { action: AUDIT_ACTIONS.lossOfPayAdjusted, entity: "lop_adjustment", entityId: a.id, after: { employeeId: person.id, month: v.month, days: v.days, reason: v.reason } })
  })
  await notifyEmployee({
    orgId: actor.orgId, employeeId: person.id, type: "leave", link: `/${actor.orgSlug}/leave/loss-of-pay?month=${v.month}`,
    title: v.days > 0 ? `${dayCount(v.days)} of loss of pay added for ${now.monthText}` : `${dayCount(-v.days)} of loss of pay given back for ${now.monthText}`,
    body: `Reason: ${v.reason}`,
  })
  return v.days > 0 ? `${dayCount(v.days)} of loss of pay added for ${nameOf(person)}` : `${dayCount(-v.days)} given back to ${nameOf(person)}`
}

export async function removeLopAdjustment(actor: Actor, id: string): Promise<string> {
  if (!isHr(actor)) throw new UserError("Only HR can change loss of pay")
  const adj = await unscopedPrisma.lopAdjustment.findFirst({
    where: { id, orgId: actor.orgId },
    select: { id: true, employeeId: true, month: true, days: true, reason: true },
  })
  if (!adj) throw new UserError("This change was already removed")
  if (adj.employeeId === actor.employeeId) throw OWN()
  await checkLossOfPayOpen(actor.orgId, isoDay(adj.month).slice(0, 7))
  await unscopedPrisma.$transaction(async (tx) => {
    if (!(await tx.lopAdjustment.deleteMany({ where: { id: adj.id, orgId: actor.orgId } })).count) throw new UserError("This change was already removed")
    await audit(tx, actor, { action: AUDIT_ACTIONS.lossOfPayRemoved, entity: "lop_adjustment", entityId: adj.id, before: { employeeId: adj.employeeId, month: isoDay(adj.month).slice(0, 7), days: adj.days, reason: adj.reason } })
  })
  const monthText = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(adj.month)
  const monthIso = `${adj.month.getUTCFullYear()}-${String(adj.month.getUTCMonth() + 1).padStart(2, "0")}`
  // The employee was told when the change was made, so tell them it was taken back too
  await notifyEmployee({
    orgId: actor.orgId, employeeId: adj.employeeId, type: "leave",
    link: `/${actor.orgSlug}/leave/loss-of-pay?month=${monthIso}`,
    title: `A loss of pay change was removed for ${monthText}`,
    body: adj.days > 0 ? `${dayCount(adj.days)} that had been added was removed.` : `${dayCount(-adj.days)} that had been given back was removed.`,
  })
  return "Change removed"
}
