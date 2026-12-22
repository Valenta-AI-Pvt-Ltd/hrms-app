import "server-only"
import type { Prisma, PrismaClient } from "@prisma/client"
import { contextFor, loadCalendar } from "@/lib/holidays"
import { orgToday } from "@/lib/dates"
import { leaveDays, openIn, shareCredits, takenIn, type Credit, type CreditState } from "@/lib/leave-credits"
import { availableToKeep } from "@/lib/leave-math"
import { getOrgSettings } from "@/lib/settings"

type Db = PrismaClient | Prisma.TransactionClient
type Ask = { employeeId: string; leaveTypeId: string; fromDate: Date; toDate: Date; days: number; fromHalf?: string | null; toHalf?: string | null; isHalfDay?: boolean }

/** The approved extra days of these people, and a function that shares them out over their leave and a new request. */
async function read(db: Db, orgId: string, employeeIds: string[]) {
  const today = orgToday((await getOrgSettings(orgId)).timezone)
  const rows = await db.leaveCredit.findMany({
    where: { orgId, employeeId: { in: employeeIds }, status: "APPROVED", leaveTypeId: { not: null } },
    select: { id: true, employeeId: true, leaveTypeId: true, days: true, startsOn: true, validUntil: true },
  })
  if (!rows.length) return { today, share: async (): Promise<CreditState<Credit>[]> => [] }
  const given = rows.map((r) => ({ ...r, leaveTypeId: r.leaveTypeId! }))
  const who = [...new Set(given.map((c) => c.employeeId))]
  const leaves: Ask[] = await db.leaveRequest.findMany({
    where: {
      orgId,
      employeeId: { in: who },
      leaveTypeId: { in: [...new Set(given.map((c) => c.leaveTypeId))] },
      status: { in: ["PENDING", "APPROVED", "AUTO_APPROVED"] },
      // Leave that began before a grant can still use it for its later days
      toDate: { gte: new Date(Math.min(...given.map((c) => c.startsOn.getTime()))) },
    },
    select: { employeeId: true, leaveTypeId: true, fromDate: true, toDate: true, days: true, fromHalf: true, toHalf: true, isHalfDay: true },
  })
  return {
    today,
    share: async (more: Ask[] = []) => {
      const all = [...leaves, ...more]
      if (!all.length) return shareCredits(given, [], today)
      const [calendar, people] = await Promise.all([
        loadCalendar(orgId, new Date(Math.min(...all.map((l) => l.fromDate.getTime()))), new Date(Math.max(...all.map((l) => l.toDate.getTime()))), db),
        db.employee.findMany({ where: { orgId, id: { in: who } }, select: { id: true, locationId: true } }),
      ])
      const days = new Map(people.map((p) => [p.id, contextFor(calendar, p.locationId)]))
      const none = contextFor(calendar, null)
      return shareCredits(given, all.map((l) => ({ ...l, days: leaveDays(days.get(l.employeeId) ?? none, l.fromDate, l.toDate, l.days, l) })), today)
    },
  }
}

/** The approved extra days of these people, with what was taken and what is left. */
export async function loadCredits(db: Db, orgId: string, employeeIds: string[]) {
  const { today, share } = await read(db, orgId, employeeIds)
  return { credits: await share(), today, thisYear: today.getUTCFullYear() }
}

/**
 * How many days this request can use. Extra days count only for the days they are valid on; the
 * rest comes from the normal balance. notThen: open extra days that do not help on these dates.
 * otherYear: a year whose leave would lose extra days it cannot do without.
 */
export async function daysFor(db: Db, orgId: string, ask: Ask, balance: Parameters<typeof availableToKeep>[0]) {
  const { share } = await read(db, orgId, [ask.employeeId])
  const [before, after] = [await share(), await share([ask])]
  const year = ask.fromDate.getUTCFullYear()
  const gain = takenIn(after, ask, year) - takenIn(before, ask, year)
  let otherYear: number | null = null
  for (const y of new Set(before.flatMap((c) => [...c.takenIn.keys()]))) {
    if (y === year || takenIn(after, ask, y) >= takenIn(before, ask, y)) continue
    const other = await db.leaveBalance.findFirst({ where: { orgId, employeeId: ask.employeeId, leaveTypeId: ask.leaveTypeId, year: y } })
    if (other && availableToKeep({ ...other, creditUsed: takenIn(after, ask, y) }) < 0) otherYear = y
  }
  return {
    left: availableToKeep({ ...balance, creditUsed: takenIn(before, ask, year) }) + gain,
    notThen: Math.max(0, openIn(before, ask, year) - gain),
    otherYear,
  }
}

/**
 * For the people who approve: the days left in the balance of each request once everything that
 * waits is approved, this request included. Below 0 means there are not enough. Extra days count
 * only where they are valid, and are worked out now, so days that expired last night are gone.
 */
export async function leftAfterPending(db: Db, orgId: string, requests: ({ id: string } & Ask)[]): Promise<Map<string, number>> {
  const left = new Map<string, number>()
  if (!requests.length) return left
  const ids = [...new Set(requests.map((r) => r.employeeId))]
  const [{ credits }, balances, unpaid] = await Promise.all([
    loadCredits(db, orgId, ids),
    db.leaveBalance.findMany({ where: { orgId, employeeId: { in: ids } } }),
    db.leaveType.findMany({ where: { orgId, id: { in: [...new Set(requests.map((r) => r.leaveTypeId))] }, isPaid: false }, select: { id: true } }),
  ])
  // Unpaid leave (loss of pay) has no limit, so it never runs short
  const noLimit = new Set(unpaid.map((t) => t.id))
  for (const r of requests) {
    if (noLimit.has(r.leaveTypeId)) continue
    const year = r.fromDate.getUTCFullYear()
    const b = balances.find((x) => x.employeeId === r.employeeId && x.leaveTypeId === r.leaveTypeId && x.year === year)
    if (b) left.set(r.id, availableToKeep({ ...b, creditUsed: takenIn(credits, r, year) }))
  }
  return left
}
