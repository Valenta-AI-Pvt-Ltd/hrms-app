import "server-only"
import type { Prisma } from "@prisma/client"
import { mondayOf } from "@/lib/dates"
import { UserError } from "@/lib/employee-edit"

export const SENT = ["submitted", "approved"]

/** The timesheet of one day, created when it is missing, and locked until the transaction ends. */
export async function lockDay(tx: Prisma.TransactionClient, orgId: string, employeeId: string, day: Date) {
  const weekStart = mondayOf(day)
  await tx.timesheet.createMany({ data: [{ orgId, employeeId, weekStart, day }], skipDuplicates: true })
  const { id } = await tx.timesheet.findUniqueOrThrow({ where: { employeeId_day: { employeeId, day } }, select: { id: true } })
  const [sheet] = await tx.$queryRaw<{ id: string; status: string; number: number | null }[]>`SELECT "id", "status", "number" FROM "timesheets" WHERE "id" = ${id} FOR UPDATE`
  return sheet
}

/**
 * Locks a day that can still be changed. Everything that changes the work of a day calls this
 * first, so a day cannot be sent and changed at the same moment. Throws when it was sent already.
 */
export async function lockOpenDay(tx: Prisma.TransactionClient, orgId: string, employeeId: string, day: Date) {
  const sheet = await lockDay(tx, orgId, employeeId, day)
  if (sheet.status === "submitted") throw new UserError("This day is waiting for approval and cannot be changed")
  if (sheet.status === "approved") throw new UserError("This day is approved and cannot be changed")
  // From before timesheets were per day: the whole week was sent at once
  const week = await tx.timesheet.findFirst({ where: { orgId, employeeId, weekStart: mondayOf(day), day: null, status: { in: SENT } }, select: { id: true } })
  if (week) throw new UserError("This week was already sent as one timesheet and cannot be changed")
  return sheet
}
