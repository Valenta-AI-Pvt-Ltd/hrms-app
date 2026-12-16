import "server-only"
import type { Prisma } from "@prisma/client"

/**
 * The timesheet of one week, created when it is missing, and locked until the transaction ends.
 * Everything that rewrites the rows of a timesheet calls this before it reads anything, so two
 * changes at the same moment run one after the other and the second one sees the first.
 */
export async function lockTimesheet(tx: Prisma.TransactionClient, orgId: string, employeeId: string, weekStart: Date) {
  await tx.timesheet.createMany({ data: [{ orgId, employeeId, weekStart }], skipDuplicates: true })
  const { id } = await tx.timesheet.findUniqueOrThrow({ where: { employeeId_weekStart: { employeeId, weekStart } }, select: { id: true } })
  const [sheet] = await tx.$queryRaw<{ id: string; status: string }[]>`SELECT "id", "status" FROM "timesheets" WHERE "id" = ${id} FOR UPDATE`
  return sheet
}
