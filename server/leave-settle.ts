import "server-only"
import type { Prisma } from "@prisma/client"
import { UserError } from "@/lib/employee-edit"
import { syncCredits } from "@/lib/leave-balances"
import { entitled } from "@/lib/leave-math"
import { fromBalance } from "@/lib/loss-of-pay"

type Tx = Prisma.TransactionClient

const round2 = (n: number) => Math.round(n * 100) / 100

/**
 * Re-splits a person's open requests of one paid "loss of pay when short" leave type between the
 * balance and loss of pay, in the order they were asked for, and rewrites the balance to match.
 * Needed because approving, rejecting or cancelling one request frees or uses balance that the
 * others were measured against, so their lopDays can be stale. No-op for other types.
 */
export async function rebalanceLop(tx: Tx, req: { orgId: string; employeeId: string; leaveTypeId: string; fromDate: Date }) {
  const type = await tx.leaveType.findFirst({ where: { id: req.leaveTypeId }, select: { isPaid: true, lopWhenShort: true } })
  if (!type?.isPaid || !type.lopWhenShort) return // unpaid: no balance; non-lop: never over the balance
  const year = req.fromDate.getUTCFullYear()
  const balance = await tx.leaveBalance.findFirst({ where: { employeeId: req.employeeId, leaveTypeId: req.leaveTypeId, year } })
  if (!balance) return
  const cap = entitled(balance) // days the balance can cover this year
  const reqs = await tx.leaveRequest.findMany({
    where: { orgId: req.orgId, employeeId: req.employeeId, leaveTypeId: req.leaveTypeId, status: { in: ["PENDING", "APPROVED", "AUTO_APPROVED"] } },
    select: { id: true, days: true, lopDays: true, status: true, fromDate: true },
    orderBy: [{ createdAt: "asc" }, { fromDate: "asc" }, { id: "asc" }],
  })
  let drawn = 0
  let used = 0
  let pending = 0
  for (const r of reqs) {
    if (r.fromDate.getUTCFullYear() !== year) continue // a different year uses a different balance row
    const take = Math.min(r.days, Math.max(0, cap - drawn))
    const lop = round2(r.days - take)
    drawn += take
    if (lop !== r.lopDays) await tx.leaveRequest.update({ where: { id: r.id }, data: { lopDays: lop } })
    if (r.status === "PENDING") pending += take
    else used += take
  }
  await tx.leaveBalance.update({ where: { id: balance.id }, data: { used: round2(used), pending: round2(pending) } })
  await syncCredits(tx, req.orgId, [req.employeeId])
}

/** One decision at a time per person, so leave and work from home cannot both be approved for a day. */
export async function lockPerson(tx: Tx, employeeId: string) {
  await tx.$queryRaw`SELECT "id" FROM "employees" WHERE "id" = ${employeeId} FOR NO KEY UPDATE`
}

/** Before approving leave: the person may have been given work from home for these days. */
export async function notAtHome(tx: Tx, l: { orgId: string; employeeId: string; fromDate: Date; toDate: Date }) {
  const home = await tx.wfhRequest.count({ where: { orgId: l.orgId, employeeId: l.employeeId, status: "APPROVED", fromDate: { lte: l.toDate }, toDate: { gte: l.fromDate } } })
  if (home) throw new UserError("Work from home is already approved on some of these days. The employee has to cancel it first.")
}

/**
 * Moves days out of "pending" (and optionally into "used") for the request's year. The database does
 * the arithmetic itself, so two requests at the same moment cannot overwrite each other's numbers.
 * Call it after the request has its new status: the extra days are worked out from that.
 */
export async function settleBalance(tx: Tx, req: { orgId: string; employeeId: string; leaveTypeId: string; fromDate: Date; days: number; lopDays: number }, addToUsed: boolean) {
  // Days of loss of pay were never taken from the balance, and unpaid leave never touches one at all
  const type = await tx.leaveType.findFirst({ where: { id: req.leaveTypeId }, select: { isPaid: true } })
  const days = type?.isPaid ? fromBalance(req) : 0
  const balance = await tx.leaveBalance.findFirst({
    where: { employeeId: req.employeeId, leaveTypeId: req.leaveTypeId, year: req.fromDate.getUTCFullYear() },
    select: { id: true },
  })
  if (balance) {
    await tx.leaveBalance.update({
      where: { id: balance.id },
      data: { pending: { decrement: days }, ...(addToUsed ? { used: { increment: days } } : {}) },
    })
    // Never leave a negative pending number behind
    await tx.leaveBalance.updateMany({ where: { id: balance.id, pending: { lt: 0 } }, data: { pending: 0 } })
  }
  await syncCredits(tx, req.orgId, [req.employeeId])
}
