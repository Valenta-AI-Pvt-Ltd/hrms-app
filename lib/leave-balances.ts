import "server-only"
import type { Prisma, PrismaClient } from "@prisma/client"
import { unscopedPrisma } from "@/lib/prisma"
import { openIn, takenIn } from "@/lib/leave-credits"
import { carryFor, entitled, type BalanceNumbers } from "@/lib/leave-math"
import { loadCredits } from "@/lib/load-credits"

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
 */
export async function ensureBalances(db: Db, orgId: string, employeeIds: string[], year: number) {
  if (employeeIds.length === 0) return

  const [types, previous] = await Promise.all([
    db.leaveType.findMany({
      where: { orgId, isActive: true },
      select: { id: true, daysAllowed: true, carryForward: true, maxCarry: true, madeByApp: true },
    }),
    db.leaveBalance.findMany({
      where: { orgId, employeeId: { in: employeeIds }, year: year - 1 },
      select: { employeeId: true, leaveTypeId: true, allocated: true, adjusted: true, carried: true, creditUsed: true, used: true, pending: true },
    }),
  ])

  // The app's own comp off type is only for people who were given some
  const own = types.filter((t) => t.madeByApp).map((t) => t.id)
  const given = own.length
    ? await db.leaveCredit.findMany({ where: { orgId, employeeId: { in: employeeIds }, leaveTypeId: { in: own }, status: "APPROVED" }, select: { employeeId: true, leaveTypeId: true } })
    : []
  const has = new Set(given.map((c) => `${c.employeeId}:${c.leaveTypeId}`))

  if (types.length > 0) {
    const prev = new Map(previous.map((b) => [`${b.employeeId}:${b.leaveTypeId}`, b] as const))
    await db.leaveBalance.createMany({
      data: employeeIds.flatMap((employeeId) =>
        types.filter((lt) => !lt.madeByApp || has.has(`${employeeId}:${lt.id}`)).map((lt) => ({
          orgId,
          employeeId,
          leaveTypeId: lt.id,
          year,
          allocated: lt.daysAllowed,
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
