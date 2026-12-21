import "server-only"
import type { Prisma } from "@prisma/client"
import { UserError } from "@/lib/employee-edit"
import { syncCredits } from "@/lib/leave-balances"
import { fromBalance } from "@/lib/loss-of-pay"

type Tx = Prisma.TransactionClient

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
  // Days of loss of pay were never taken from the balance
  const days = fromBalance(req)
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
