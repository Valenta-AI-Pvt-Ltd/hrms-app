import "server-only"
import type { Prisma, PrismaClient } from "@prisma/client"
import { unscopedPrisma } from "@/lib/prisma"
import { openIn, takenIn } from "@/lib/leave-credits"
import { canApplyAllowance, carryFor, entitled, type BalanceNumbers } from "@/lib/leave-math"
import { loadCredits } from "@/lib/load-credits"
import { allocatedSoFar, asAccrual } from "@/lib/leave-accrual"
import { orgToday } from "@/lib/dates"
import { getOrgSettings } from "@/lib/settings"

export { available, entitled, carryFor } from "@/lib/leave-math"

type Db = PrismaClient | Prisma.TransactionClient

/**
 * Makes sure each employee has a balance row for every active leave type in `year`,
 * and that carried-forward days match last year's figures.
 *
 * This is the only place balance rows are created, so the apply form, the profile page
 * and the chat always show the same numbers. It is safe to call repeatedly and at the
 * same moment from two requests: rows are created with skipDuplicates and the carry is
 * one UPDATE that only touches rows whose value differs.
 *
 * Carry forward: for types with carryForward on, carried = the lower of last year's
 * unused days (allocated + adjusted + carried + creditUsed - used - pending, never below 0) and maxCarry
 * (no limit when maxCarry is empty). Other types carry nothing. Because pending days are
 * excluded, approving last year's pending leave does not change the carry; applying for
 * more of last year's leave, or having it rejected or cancelled, does.
 *
 * Allowance: types given in parts (every 6 months, every month) get only the parts that have started,
 * worked out again on every call. Last year's rows are first brought up to the full year (a row last
 * read in October has only 10 months), so the days carried from them are right. See lib/leave-accrual.ts.
 */
export async function ensureBalances(db: Db, orgId: string, employeeIds: string[], year: number) {
  if (employeeIds.length === 0) return

  const types = await db.leaveType.findMany({
    where: { orgId, isActive: true },
    select: { id: true, daysAllowed: true, carryForward: true, maxCarry: true, madeByApp: true, accrual: true, lapseEachPeriod: true },
  })
  if (types.some((t) => asAccrual(t.accrual) !== "YEARLY")) {
    await followAllowance(db, orgId, employeeIds, year - 1, types, await allowanceOf(db, orgId, employeeIds, year - 1, types))
  }
  const previous = await db.leaveBalance.findMany({
    where: { orgId, employeeId: { in: employeeIds }, year: year - 1 },
    select: { employeeId: true, leaveTypeId: true, allocated: true, adjusted: true, carried: true, creditUsed: true, used: true, pending: true },
  })

  // The app's own comp off type is only for people who were given some
  const own = types.filter((t) => t.madeByApp).map((t) => t.id)
  const given = own.length
    ? await db.leaveCredit.findMany({ where: { orgId, employeeId: { in: employeeIds }, leaveTypeId: { in: own }, status: "APPROVED" }, select: { employeeId: true, leaveTypeId: true } })
    : []
  const has = new Set(given.map((c) => `${c.employeeId}:${c.leaveTypeId}`))

  const allowance = await allowanceOf(db, orgId, employeeIds, year, types)

  if (types.length > 0) {
    const prev = new Map(previous.map((b) => [`${b.employeeId}:${b.leaveTypeId}`, b] as const))
    await db.leaveBalance.createMany({
      data: employeeIds.flatMap((employeeId) =>
        types.filter((lt) => !lt.madeByApp || has.has(`${employeeId}:${lt.id}`)).map((lt) => ({
          orgId,
          employeeId,
          leaveTypeId: lt.id,
          year,
          allocated: allowance(employeeId, lt),
          used: 0,
          pending: 0,
          carried: carryFor(lt, prev.get(`${employeeId}:${lt.id}`) ?? null),
        }))
      ),
      skipDuplicates: true,
    })
  }

  await syncCredits(db, orgId, employeeIds)

  // Rows that already existed (for example January leave booked in December) follow
  // last year's figures as they change. Same formula as carryFor().
  await db.$executeRaw`
    UPDATE "leave_balances" AS b
    SET "carried" = x.c
    FROM (
      SELECT cur."id",
        CASE WHEN lt."carryForward" THEN
          LEAST(
            COALESCE(lt."maxCarry", 'Infinity'::float8),
            GREATEST(0, COALESCE(prev."allocated" + prev."adjusted" + prev."carried" + prev."creditUsed" - prev."used" - prev."pending", 0))
          )
        ELSE 0 END AS c
      FROM "leave_balances" cur
      JOIN "leave_types" lt ON lt."id" = cur."leaveTypeId"
      LEFT JOIN "leave_balances" prev
        ON prev."employeeId" = cur."employeeId"
       AND prev."leaveTypeId" = cur."leaveTypeId"
       AND prev."year" = cur."year" - 1
      WHERE cur."orgId" = ${orgId}
        AND cur."year" = ${year}
        AND cur."employeeId" = ANY(${employeeIds})
    ) AS x
    WHERE b."id" = x."id" AND b."carried" IS DISTINCT FROM x.c`

  // Last: the allowance of rows that already existed, with this year's carried and extra days in place
  if (types.some((t) => asAccrual(t.accrual) !== "YEARLY")) {
    await followAllowance(db, orgId, employeeIds, year, types, await allowanceOf(db, orgId, employeeIds, year, types))
  }
}

type AccrualType = { id: string; daysAllowed: number; accrual: string; lapseEachPeriod: boolean }

/**
 * Before a type given in parts changes its rule: the people whose balance (this year or later) would
 * then give fewer days than they have already used or asked for. Their names, with the year when it is
 * not `fromYear`. The type must already hold its new settings (inside the saving transaction), or pass
 * them as `rule` to ask what would happen without saving anything.
 */
export async function blockedByAllowance(db: Db, orgId: string, leaveTypeId: string, fromYear: number, rule?: { daysAllowed: number; accrual: string; lapseEachPeriod: boolean }): Promise<string[]> {
  const saved = await db.leaveType.findFirst({ where: { id: leaveTypeId, orgId }, select: { id: true, daysAllowed: true, accrual: true, lapseEachPeriod: true } })
  if (!saved) return []
  const type = { ...saved, ...rule }
  const rows = await db.leaveBalance.findMany({
    where: { orgId, leaveTypeId, year: { gte: fromYear } },
    select: {
      employeeId: true, year: true, allocated: true, adjusted: true, carried: true, creditUsed: true, used: true, pending: true,
      employee: { select: { firstName: true, lastName: true, displayName: true } },
    },
  })
  const names: string[] = []
  for (const y of [...new Set(rows.map((r) => r.year))].sort()) {
    const inYear = rows.filter((r) => r.year === y)
    const allowance = await allowanceOf(db, orgId, inYear.map((r) => r.employeeId), y, [type])
    for (const r of inYear) {
      if (canApplyAllowance(r, allowance(r.employeeId, type))) continue
      const name = r.employee.displayName || `${r.employee.firstName} ${r.employee.lastName}`.trim()
      names.push(y === fromYear ? name : `${name} (${y})`)
    }
  }
  return names
}

/**
 * The allowance each person has so far this year for each type. Types given in parts need today and the
 * joining date; with a lapse at 30 June they also need the paid days booked in the first half.
 */
async function allowanceOf(db: Db, orgId: string, employeeIds: string[], year: number, types: AccrualType[]) {
  const parted = types.filter((t) => asAccrual(t.accrual) !== "YEARLY")
  if (!parted.length) return (_: string, t: AccrualType) => t.daysAllowed
  const today = orgToday((await getOrgSettings(orgId)).timezone)
  const lapsing = parted.filter((t) => asAccrual(t.accrual) === "HALF_YEARLY" && t.lapseEachPeriod).map((t) => t.id)
  const [people, firstHalf, rows] = await Promise.all([
    db.employee.findMany({ where: { orgId, id: { in: employeeIds } }, select: { id: true, joinDate: true } }),
    lapsing.length
      ? db.leaveRequest.findMany({
          where: {
            orgId, employeeId: { in: employeeIds }, leaveTypeId: { in: lapsing },
            status: { in: ["PENDING", "APPROVED", "AUTO_APPROVED"] },
            fromDate: { gte: new Date(Date.UTC(year, 0, 1)), lte: new Date(Date.UTC(year, 5, 30)) },
          },
          select: { employeeId: true, leaveTypeId: true, days: true, lopDays: true },
        })
      : [],
    lapsing.length
      ? db.leaveBalance.findMany({
          where: { orgId, year, employeeId: { in: employeeIds }, leaveTypeId: { in: lapsing } },
          select: { employeeId: true, leaveTypeId: true, carried: true, adjusted: true, creditUsed: true },
        })
      : [],
  ])
  const joined = new Map(people.map((p) => [p.id, p.joinDate]))
  // Days on the row that are not the year's own allowance: first-half leave is paid from these first
  const notOwn = new Map(rows.map((r) => [`${r.employeeId}:${r.leaveTypeId}`, r.carried + Math.max(0, r.adjusted) + r.creditUsed]))
  return (employeeId: string, t: AccrualType) =>
    allocatedSoFar({ accrual: asAccrual(t.accrual), daysAllowed: t.daysAllowed, lapseEachPeriod: t.lapseEachPeriod }, {
      year, today, joined: joined.get(employeeId) ?? null,
      takenFirstHalf: firstHalf.filter((r) => r.employeeId === employeeId && r.leaveTypeId === t.id).reduce((n, r) => n + r.days - r.lopDays, 0),
      notOwn: notOwn.get(`${employeeId}:${t.id}`) ?? 0,
    })
}

/**
 * Rows that already exist follow the allowance as parts start (1 July, the 1st of each month) and as
 * first-half leave changes. A past year's rows only go up, to the full year they missed while nobody
 * read them; they never lose days after the year is over.
 */
async function followAllowance(db: Db, orgId: string, employeeIds: string[], year: number, types: AccrualType[], allowance: (employeeId: string, t: AccrualType) => number) {
  const parted = types.filter((t) => asAccrual(t.accrual) !== "YEARLY")
  if (!parted.length) return
  const past = year < orgToday((await getOrgSettings(orgId)).timezone).getUTCFullYear()
  const rows = await db.leaveBalance.findMany({
    where: { orgId, year, employeeId: { in: employeeIds }, leaveTypeId: { in: parted.map((t) => t.id) } },
    select: { id: true, employeeId: true, leaveTypeId: true, allocated: true },
  })
  const changed = rows.flatMap((r) => {
    const a = allowance(r.employeeId, parted.find((t) => t.id === r.leaveTypeId)!)
    return a === r.allocated || (past && a < r.allocated) ? [] : [{ id: r.id, a }]
  })
  if (!changed.length) return
  await db.$executeRaw`
    UPDATE "leave_balances" AS b SET "allocated" = x.a
    FROM unnest(${changed.map((c) => c.id)}::text[], ${changed.map((c) => c.a)}::float8[]) AS x(id, a)
    WHERE b."id" = x.id`
}

/**
 * Writes the extra days of these people into their balances: what each year's leave has taken, and
 * what is still open. Every change to leave, grants or allowances calls this. Days that expired stop
 * counting the next time it runs; everything that shows a balance runs it first or works it out itself.
 */
export async function syncCredits(db: Db, orgId: string, employeeIds: string[]) {
  const { credits, thisYear } = await loadCredits(db, orgId, employeeIds)
  if (!credits.length) return
  const rows = await db.leaveBalance.findMany({
    where: { orgId, employeeId: { in: [...new Set(credits.map((c) => c.employeeId))] } },
    select: { id: true, employeeId: true, leaveTypeId: true, year: true, creditUsed: true, creditLeft: true },
  })
  for (const r of rows) {
    const creditUsed = takenIn(credits, r, r.year)
    const creditLeft = r.year < thisYear ? 0 : openIn(credits, r, r.year)
    if (creditUsed !== r.creditUsed || creditLeft !== r.creditLeft) await db.leaveBalance.update({ where: { id: r.id }, data: { creditUsed, creditLeft } })
  }
}

export type BalanceView = Required<BalanceNumbers> & {
  id: string
  leaveTypeId: string
  name: string
  code: string
  isPaid: boolean
  color: string | null
  isActive: boolean
}

/**
 * One employee's balances for a year, after ensureBalances. Active types first, then
 * archived types that still have a row, so old balances stay visible.
 */
export async function balancesFor(orgId: string, employeeId: string, year: number): Promise<BalanceView[]> {
  await ensureBalances(unscopedPrisma, orgId, [employeeId], year)
  const rows = await unscopedPrisma.leaveBalance.findMany({
    where: { orgId, employeeId, year },
    include: { leaveType: { select: { name: true, code: true, isPaid: true, color: true, isActive: true, madeByApp: true } } },
  })
  return rows
    .filter((b) => !b.leaveType.madeByApp || entitled(b) > 0) // comp off: only while there is some
    .map((b) => ({
      id: b.id,
      leaveTypeId: b.leaveTypeId,
      name: b.leaveType.name,
      code: b.leaveType.code,
      isPaid: b.leaveType.isPaid,
      color: b.leaveType.color,
      isActive: b.leaveType.isActive,
      allocated: b.allocated,
      adjusted: b.adjusted,
      creditUsed: b.creditUsed,
      creditLeft: b.creditLeft,
      carried: b.carried,
      used: b.used,
      pending: b.pending,
    }))
    .sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.name.localeCompare(b.name))
}
