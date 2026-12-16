import "server-only"
import type { Prisma, PrismaClient } from "@prisma/client"
import { orgToday } from "@/lib/dates"
import { coversDay, shareCredits, type CreditState, type Credit } from "@/lib/leave-credits"
import { getOrgSettings } from "@/lib/settings"

type Db = PrismaClient | Prisma.TransactionClient

/** The approved extra days of these people, with what was taken and what is left. */
export async function loadCredits(db: Db, orgId: string, employeeIds: string[]) {
  const today = orgToday((await getOrgSettings(orgId)).timezone)
  const thisYear = today.getUTCFullYear()
  const rows = await db.leaveCredit.findMany({
    where: { orgId, employeeId: { in: employeeIds }, status: "APPROVED", leaveTypeId: { not: null } },
    select: { id: true, employeeId: true, leaveTypeId: true, days: true, startsOn: true, validUntil: true },
  })
  if (!rows.length) return { credits: [] as CreditState<Credit>[], today, thisYear }
  const given = rows.map((r) => ({ ...r, leaveTypeId: r.leaveTypeId! }))
  const leaves = await db.leaveRequest.findMany({
    where: {
      orgId,
      employeeId: { in: [...new Set(given.map((c) => c.employeeId))] },
      leaveTypeId: { in: [...new Set(given.map((c) => c.leaveTypeId))] },
      status: { in: ["PENDING", "APPROVED", "AUTO_APPROVED"] },
      fromDate: { gte: new Date(Math.min(...given.map((c) => c.startsOn.getTime()))) },
    },
    select: { employeeId: true, leaveTypeId: true, fromDate: true, days: true },
  })
  return { credits: shareCredits(given, leaves, today), today, thisYear }
}

/** Open extra days that are in the balance but cannot be used for leave starting on this day. */
export async function creditsNotFor(db: Db, orgId: string, employeeId: string, leaveTypeId: string, day: Date) {
  const { credits } = await loadCredits(db, orgId, [employeeId])
  const year = day.getUTCFullYear()
  return credits
    .filter((c) => c.leaveTypeId === leaveTypeId && c.startsOn.getUTCFullYear() <= year && c.validUntil.getUTCFullYear() >= year && !coversDay(c, day))
    .reduce((n, c) => n + c.left, 0)
}
