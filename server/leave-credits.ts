import "server-only"
import type { LeaveStatus, Prisma } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { AUDIT_ACTIONS, audit } from "@/lib/audit"
import { isHrApprover } from "@/lib/approval-routing"
import { DAY_MS, isoDay, orgToday } from "@/lib/dates"
import { UserError } from "@/lib/employee-edit"
import { dayOff, employeeContext } from "@/lib/holidays"
import { ensureBalances } from "@/lib/leave-balances"
import { COMP_OFF_ASK_DAYS, COMP_OFF_CODE, COMP_OFF_VALID_DAYS, MAX_GRANT_DAYS, MAX_GRANT_MONTHS } from "@/lib/leave-credits"
import { loadCredits } from "@/lib/load-credits"
import { getDisplay } from "@/lib/preferences"
import { unscopedPrisma } from "@/lib/prisma"
import { getOrgSettings } from "@/lib/settings"
import { canAct, loadRouting, needsNoApproval } from "@/server/approvals"
import { covered, leaveApprovals, person, toPerson, type Person } from "@/server/leave-team"
import { me } from "@/server/run"

type Tx = Prisma.TransactionClient
const MOST = 50
const todayOf = async (a: Actor) => orgToday((await getOrgSettings(a.orgId)).timezone)

export type CreditRow = {
  id: string
  kind: "GRANT" | "COMP_OFF"
  person: Person
  type: string
  days: number
  workedOn: string
  validUntil: string
  expired: boolean
  taken: number
  left: number
  reason: string
  note: string | null // comp off: what to look at before deciding
  status: LeaveStatus
  answer: string | null // why it was rejected
  by: string | null
  canDecide: boolean
}

const include = { leaveType: { select: { name: true } }, employee: { select: person } } as const

async function toRows(actor: Actor, found: Prisma.LeaveCreditGetPayload<{ include: typeof include }>[], canDecide: (employeeId: string) => boolean = () => false): Promise<CreditRow[]> {
  const { orgId } = actor
  const worked = found.filter((c) => c.kind === "COMP_OFF" && c.status === "PENDING")
  const [{ credits, today }, show, deciders, checkIns] = await Promise.all([
    loadCredits(unscopedPrisma, orgId, [...new Set(found.map((c) => c.employeeId))]),
    getDisplay(),
    unscopedPrisma.employee.findMany({ where: { orgId, id: { in: found.flatMap((c) => c.decidedById ?? []) } }, select: { id: true, firstName: true, lastName: true, displayName: true } }),
    unscopedPrisma.attendanceRecord.findMany({
      where: { orgId, OR: worked.map((c) => ({ employeeId: c.employeeId, date: c.startsOn })), checkIn: { not: null } },
      select: { employeeId: true, date: true },
    }),
  ])
  return found.map((c) => {
    const s = credits.find((x) => x.id === c.id)
    const by = deciders.find((d) => d.id === c.decidedById)
    const checkedIn = checkIns.some((a) => a.employeeId === c.employeeId && isoDay(a.date) === isoDay(c.startsOn))
    return {
      id: c.id,
      kind: c.kind,
      person: toPerson(c.employee),
      type: c.leaveType?.name ?? "Comp off",
      days: c.days,
      workedOn: show.day(c.startsOn),
      validUntil: show.day(c.validUntil),
      expired: c.validUntil < today,
      taken: s?.taken ?? 0,
      left: s?.left ?? 0,
      reason: c.reason,
      note: worked.includes(c) && !checkedIn ? "No check-in on that day" : null,
      status: c.status,
      answer: c.note,
      by: by ? (by.displayName ?? `${by.firstName} ${by.lastName}`.trim()) : null,
      canDecide: c.status === "PENDING" && canDecide(c.employeeId),
    }
  })
}

const working = { status: { not: "SEPARATED" as const } }

/** Comp off requests this person may decide on. Also the number next to the tab. */
export async function waitingCompOff(actor: Actor) {
  const [{ routing }, rows] = await Promise.all([
    leaveApprovals(actor),
    unscopedPrisma.leaveCredit.findMany({ where: { orgId: actor.orgId, kind: "COMP_OFF", status: "PENDING", employee: working }, select: { id: true, employeeId: true } }),
  ])
  return rows.filter((r) => canAct(routing, actor, "leave", r.employeeId))
}

/** Comp off of my team: what waits for me first, then the rest, newest first. */
export async function compOffRows(actor: Actor): Promise<CreditRow[]> {
  const mine = await waitingCompOff(actor)
  const ids = mine.map((r) => r.id)
  const [waiting, others] = await Promise.all([
    unscopedPrisma.leaveCredit.findMany({ where: { orgId: actor.orgId, id: { in: ids } }, include, orderBy: { createdAt: "asc" } }),
    unscopedPrisma.leaveCredit.findMany({
      where: {
        orgId: actor.orgId,
        kind: "COMP_OFF",
        id: { notIn: ids },
        employeeId: { not: actor.employeeId ?? "none" },
        status: { not: "CANCELLED" },
        OR: [{ employee: covered(actor) }, { decidedById: actor.employeeId ?? "none" }],
      },
      include,
      orderBy: { createdAt: "desc" },
      take: MOST,
    }),
  ])
  return toRows(actor, [...waiting, ...others], (e) => mine.some((r) => r.employeeId === e))
}

/** Leave granted to my team, newest first. */
export async function grantRows(actor: Actor): Promise<CreditRow[]> {
  const rows = await unscopedPrisma.leaveCredit.findMany({
    where: { orgId: actor.orgId, kind: "GRANT", employeeId: { not: actor.employeeId ?? "none" }, OR: [{ employee: covered(actor) }, { decidedById: actor.employeeId ?? "none" }] },
    include,
    orderBy: { createdAt: "desc" },
    take: MOST,
  })
  return toRows(actor, rows)
}

/** My own extra days: comp off requests and what was granted to me. */
export async function myCredits(actor: Actor): Promise<CreditRow[]> {
  const rows = await unscopedPrisma.leaveCredit.findMany({
    where: { orgId: actor.orgId, employeeId: me(actor), status: { not: "CANCELLED" } },
    include,
    orderBy: { createdAt: "desc" },
    take: MOST,
  })
  return toRows(actor, rows)
}

export async function grantOptions(actor: Actor) {
  const [people, types] = await Promise.all([
    unscopedPrisma.employee.findMany({ where: { ...covered(actor), id: { not: actor.employeeId ?? "none" } }, select: person, orderBy: [{ firstName: "asc" }, { lastName: "asc" }], take: 1000 }),
    unscopedPrisma.leaveType.findMany({ where: { orgId: actor.orgId, isActive: true, madeByApp: false }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ])
  return { people: people.map((p) => ({ id: p.id, name: `${toPerson(p).name} (${p.employeeCode})` })), types }
}

// Makes the balance row and puts the new days in it
const count = (tx: Tx, orgId: string, employeeId: string, from: Date) => ensureBalances(tx, orgId, [employeeId], from.getUTCFullYear())

/** Managers give days to the people who report to them, HR to everybody. Never to themselves. */
export async function grantLeave(actor: Actor, g: { employeeId: string; leaveTypeId: string; days: number; validUntil: Date; reason: string }) {
  const { orgId } = actor
  const today = await todayOf(actor)
  if (g.employeeId === actor.employeeId) throw new UserError("You cannot grant leave to yourself")
  if (g.days > MAX_GRANT_DAYS) throw new UserError(`At most ${MAX_GRANT_DAYS} days in one grant`)
  if (g.validUntil < today) throw new UserError("Valid until cannot be in the past")
  if (g.validUntil > new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + MAX_GRANT_MONTHS, today.getUTCDate()))) throw new UserError(`Valid until can be at most ${MAX_GRANT_MONTHS} months from today`)
  const type = await unscopedPrisma.$transaction(async (tx) => {
    const [emp, type] = await Promise.all([
      tx.employee.findFirst({ where: { ...covered(actor), id: g.employeeId }, select: { id: true } }),
      tx.leaveType.findFirst({ where: { id: g.leaveTypeId, orgId, isActive: true, madeByApp: false }, select: { id: true, name: true } }),
    ])
    if (!emp) throw new UserError(isHrApprover(actor.role) ? "Choose a person from the list" : "You can grant leave only to people who report to you")
    if (!type) throw new UserError("Choose a leave type from the list")
    const { id } = await tx.leaveCredit.create({ data: { orgId, ...g, kind: "GRANT", startsOn: today, status: "APPROVED", decidedById: actor.employeeId, decidedAt: new Date() } })
    await count(tx, orgId, g.employeeId, today)
    await audit(tx, actor, { action: AUDIT_ACTIONS.leaveGranted, entity: "leave_credit", entityId: id, after: { employeeId: g.employeeId, leaveType: type.name, days: g.days, validUntil: isoDay(g.validUntil), reason: g.reason } })
    return type.name
  })
  return { type }
}

/** Asks for comp off for a weekend day or holiday that was worked. */
export async function askCompOff(actor: Actor, c: { workedOn: Date; days: number; reason: string }) {
  const employeeId = me(actor)
  const { orgId } = actor
  const today = await todayOf(actor)
  if (c.workedOn > today) throw new UserError("Choose a day you have already worked")
  if (today.getTime() - c.workedOn.getTime() > COMP_OFF_ASK_DAYS * DAY_MS) throw new UserError(`Comp off can be asked for up to ${COMP_OFF_ASK_DAYS} days after the day`)
  if (!dayOff(await employeeContext(orgId, employeeId, c.workedOn, c.workedOn), c.workedOn)) throw new UserError("That was a normal working day. Comp off is for weekends and holidays.")
  return unscopedPrisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "employees" WHERE "id" = ${employeeId} FOR NO KEY UPDATE` // one request at a time per person
    if (await tx.leaveCredit.count({ where: { orgId, employeeId, kind: "COMP_OFF", startsOn: c.workedOn, status: { in: ["PENDING", "APPROVED"] } } })) throw new UserError("You already asked for comp off for this day")
    const validUntil = new Date(c.workedOn.getTime() + COMP_OFF_VALID_DAYS * DAY_MS)
    // A Super Admin with no reporting manager has no approver: approved as it is sent, like decideCompOff
    const atOnce = needsNoApproval(await loadRouting(tx, orgId), employeeId) && validUntil >= today
    const created = await tx.leaveCredit.create({
      data: {
        orgId, employeeId, kind: "COMP_OFF", days: c.days, startsOn: c.workedOn, validUntil, reason: c.reason,
        ...(atOnce ? { status: "APPROVED" as const, leaveTypeId: await compOffType(tx, orgId), decidedAt: new Date() } : {}),
      },
    })
    if (atOnce) {
      await count(tx, orgId, employeeId, today)
      await audit(tx, actor, { action: AUDIT_ACTIONS.compOffApproved, entity: "leave_credit", entityId: created.id, after: { employeeId, days: c.days, workedOn: isoDay(c.workedOn), validUntil: isoDay(validUntil), approvedWhenSent: true } })
    }
    return { approved: atOnce }
  })
}

export async function cancelCompOff(actor: Actor, id: string) {
  const { count } = await unscopedPrisma.leaveCredit.updateMany({ where: { id, orgId: actor.orgId, employeeId: me(actor), kind: "COMP_OFF", status: "PENDING" }, data: { status: "CANCELLED" } })
  if (!count) throw new UserError("This request was already handled. Reload the page.")
}

// The leave type for comp off: HR's own one when it has that name or code, or one the app makes without
// yearly days. HR's own one may carry days forward: only its yearly days are carried, never open comp off.
async function compOffType(tx: Tx, orgId: string) {
  const found = await tx.leaveType.findFirst({
    where: { orgId, OR: [{ madeByApp: true }, { code: COMP_OFF_CODE }, { name: { equals: "comp off", mode: "insensitive" } }] },
    orderBy: { madeByApp: "desc" },
    select: { id: true, isActive: true },
  })
  if (found && !found.isActive) throw new UserError("The Comp off leave type is archived. Ask HR to restore it in Settings.")
  if (found) return found.id
  await tx.leaveType.createMany({ data: [{ orgId, code: COMP_OFF_CODE, name: "Comp off", description: "Days off for working on a weekend or holiday", daysAllowed: 0, madeByApp: true }], skipDuplicates: true })
  return (await tx.leaveType.findUniqueOrThrow({ where: { orgId_code: { orgId, code: COMP_OFF_CODE } }, select: { id: true } })).id
}

/** Approves or rejects comp off, by the same routing as leave. */
export async function decideCompOff(actor: Actor, id: string, reject: string | null) {
  const { orgId } = actor
  const today = await todayOf(actor)
  return unscopedPrisma.$transaction(async (tx) => {
    const r = await tx.leaveCredit.findFirst({ where: { id, orgId, kind: "COMP_OFF", status: "PENDING" } })
    if (!r) throw new UserError("This request was already handled. Reload the page.")
    if (!canAct(await loadRouting(tx, orgId), actor, "leave", r.employeeId)) throw new UserError("This request is not waiting for you")
    if (reject === null && r.validUntil < today) throw new UserError("These days have already expired. Reject the request, or ask HR to grant leave instead.")
    const leaveTypeId = reject === null ? await compOffType(tx, orgId) : null
    const { count: claimed } = await tx.leaveCredit.updateMany({
      where: { id, status: "PENDING" },
      data: { status: reject === null ? "APPROVED" : "REJECTED", leaveTypeId, note: reject, decidedById: actor.employeeId, decidedAt: new Date() },
    })
    if (!claimed) throw new UserError("This request was already handled. Reload the page.")
    if (reject === null) {
      await count(tx, orgId, r.employeeId, today)
      await audit(tx, actor, { action: AUDIT_ACTIONS.compOffApproved, entity: "leave_credit", entityId: id, after: { employeeId: r.employeeId, days: r.days, workedOn: isoDay(r.startsOn), validUntil: isoDay(r.validUntil) } })
    }
    return r
  })
}
