import type { Prisma } from "@prisma/client"

/** Leave that has someone off today: approved and covering today's date. */
export function onLeaveTodayWhere(orgId: string, today: Date): Prisma.LeaveRequestWhereInput {
  return {
    orgId,
    status: { in: ["APPROVED", "AUTO_APPROVED"] },
    fromDate: { lte: today },
    toDate: { gte: today },
  }
}
