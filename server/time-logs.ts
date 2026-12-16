import "server-only"
import type { Prisma } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { DAY_MS, isoDay, mondayOf, orgToday } from "@/lib/dates"
import { UserError } from "@/lib/employee-edit"
import { unscopedPrisma } from "@/lib/prisma"
import { getOrgSettings } from "@/lib/settings"
import { BREAK, DAY_MINUTES, minutesBetween, WEEKS_BACK } from "@/lib/time-log"
import { me } from "@/server/run"
import { lockOpenDay, SENT } from "@/server/timesheet-lock"

const toDay = (iso: string) => new Date(`${iso}T00:00:00Z`)
const todayOf = async (actor: Actor) => orgToday((await getOrgSettings(actor.orgId)).timezone)
const firstDay = (today: Date) => new Date(mondayOf(today).getTime() - WEEKS_BACK * 7 * DAY_MS)

export type TimeLogRow = { id: string; client: string; project: string; task: string; billable: boolean; startedAt: string | null; minutes: number | null }
export type TimeLogData = {
  today: string
  day: string // the day in the list
  firstDay: string // the oldest day that can be opened
  month: string // "2026-12", of the calendar
  locked: boolean // that day was sent for approval
  logs: TimeLogRow[]
  running: (TimeLogRow & { startedAt: string }) | null
  monthLogs: { date: string; project: string; hours: number; submitted: boolean }[]
  projects: string[] // own open jobs first, then earlier projects
  weekend: number[]
}

const isDay = (v: string | undefined): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(toDay(v).getTime())

/** One person's own time logs: a day for the list and a month for the calendar. */
export async function timeLogData(actor: Actor, asked: { day?: string; month?: string }): Promise<TimeLogData | null> {
  const { orgId, employeeId } = actor
  if (!employeeId) return null
  const { weekendDays } = await getOrgSettings(orgId)
  const today = await todayOf(actor)
  const oldest = firstDay(today)
  const day = isDay(asked.day) && toDay(asked.day) >= oldest && toDay(asked.day) <= today ? toDay(asked.day) : today
  const months = [isoDay(oldest).slice(0, 7), isoDay(today).slice(0, 7)]
  const month = asked.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(asked.month) && asked.month >= months[0] && asked.month <= months[1] ? asked.month : isoDay(day).slice(0, 7)
  const from = toDay(`${month}-01`)
  const to = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 0))

  const own = { orgId, employeeId }
  const [logs, running, monthLogs, sheets, jobs, earlier] = await Promise.all([
    unscopedPrisma.timeLog.findMany({ where: { ...own, date: day }, orderBy: { createdAt: "desc" } }),
    unscopedPrisma.timeLog.findUnique({ where: { runningFor: employeeId } }),
    unscopedPrisma.timeLog.findMany({ where: { ...own, date: { gte: from, lte: to }, minutes: { not: null } }, select: { date: true, project: true, minutes: true } }),
    unscopedPrisma.timesheet.findMany({ where: { ...own, OR: [{ weekStart: { gte: mondayOf(from), lte: to } }, { weekStart: mondayOf(day) }], status: { in: SENT } }, select: { weekStart: true, day: true } }),
    unscopedPrisma.workJob.findMany({ where: { orgId, done: false, members: { some: { employeeId } } }, select: { name: true }, orderBy: { name: "asc" } }),
    unscopedPrisma.timeLog.findMany({
      where: { ...own, date: { gte: oldest }, project: { not: BREAK } },
      select: { project: true },
      distinct: ["project"],
      take: 50,
    }),
  ])
  const toRow = (l: (typeof logs)[number]): TimeLogRow => ({
    id: l.id, client: l.client ?? "", project: l.project, task: l.task ?? "", billable: l.billable, startedAt: l.startedAt?.toISOString() ?? null, minutes: l.minutes,
  })
  // A timesheet without a day is an older one, of the whole week
  const isSent = (d: Date) => sheets.some((s) => (s.day ?? d).getTime() === d.getTime() && s.weekStart.getTime() === mondayOf(d).getTime())
  return {
    today: isoDay(today),
    day: isoDay(day),
    firstDay: isoDay(oldest),
    month,
    locked: isSent(day),
    logs: logs.map(toRow),
    running: running?.startedAt ? { ...toRow(running), startedAt: running.startedAt.toISOString() } : null,
    monthLogs: monthLogs.map((l) => ({ date: isoDay(l.date), project: l.project, hours: l.minutes! / 60, submitted: isSent(l.date) })),
    projects: [...new Set([...jobs.map((j) => j.name), ...earlier.map((e) => e.project)])],
    weekend: weekendDays,
  }
}

type What = { client: string | null; project: string; task: string | null; billable: boolean }

// A project with the name of one of the person's open jobs counts for that job
export async function withJob(tx: Prisma.TransactionClient, orgId: string, employeeId: string, w: What) {
  const job = await tx.workJob.findFirst({
    where: { orgId, done: false, name: { equals: w.project, mode: "insensitive" }, members: { some: { employeeId } } },
    select: { id: true, name: true },
  })
  return { ...w, project: job?.name ?? w.project, jobId: job?.id ?? null }
}

// A timer left running gets only what is left of its day, so the day never has more than 24 hours
async function stopRunning(tx: Prisma.TransactionClient, employeeId: string) {
  const r = await tx.timeLog.findUnique({ where: { runningFor: employeeId } })
  if (!r) return false
  const { _sum } = await tx.timeLog.aggregate({ where: { orgId: r.orgId, employeeId, date: r.date }, _sum: { minutes: true } })
  const left = Math.max(0, DAY_MINUTES - (_sum.minutes ?? 0))
  await tx.timeLog.update({ where: { id: r.id }, data: { runningFor: null, minutes: Math.min(left, minutesBetween(r.startedAt ?? r.createdAt, new Date())) } })
  return true
}

/** Starts a timer. One that is still running is stopped and kept. */
export async function startTimer(actor: Actor, w: What) {
  const employeeId = me(actor)
  const { orgId } = actor
  const date = await todayOf(actor)
  try {
    await unscopedPrisma.$transaction(async (tx) => {
      await lockOpenDay(tx, orgId, employeeId, date)
      await stopRunning(tx, employeeId)
      await tx.timeLog.create({ data: { orgId, employeeId, date, ...(await withJob(tx, orgId, employeeId, w)), startedAt: new Date(), runningFor: employeeId } })
    })
  } catch (e) {
    if ((e as { code?: string })?.code === "P2002") throw new UserError("A timer was just started in another tab. Reload the page.")
    throw e
  }
}

export async function stopTimer(actor: Actor) {
  const employeeId = me(actor)
  if (!(await unscopedPrisma.$transaction((tx) => stopRunning(tx, employeeId)))) throw new UserError("No timer is running. Reload the page.")
}

export async function addTime(actor: Actor, day: string, minutes: number, w: What) {
  const employeeId = me(actor)
  const { orgId } = actor
  const date = toDay(day)
  const today = await todayOf(actor)
  if (date > today) throw new UserError("You cannot log time for a day that has not come yet")
  if (date < firstDay(today)) throw new UserError("That day is too long ago")
  await unscopedPrisma.$transaction(async (tx) => {
    await lockOpenDay(tx, orgId, employeeId, date)
    const { _sum } = await tx.timeLog.aggregate({ where: { orgId, employeeId, date }, _sum: { minutes: true } })
    if ((_sum.minutes ?? 0) + minutes > DAY_MINUTES) throw new UserError("A day cannot have more than 24 hours")
    await tx.timeLog.create({ data: { orgId, employeeId, date, ...(await withJob(tx, orgId, employeeId, w)), minutes } })
  })
}

export async function deleteTime(actor: Actor, id: string) {
  const own = { orgId: actor.orgId, employeeId: me(actor) }
  await unscopedPrisma.$transaction(async (tx) => {
    const log = await tx.timeLog.findFirst({ where: { id, ...own }, select: { date: true } })
    if (log) await lockOpenDay(tx, own.orgId, own.employeeId, log.date)
    const { count } = await tx.timeLog.deleteMany({ where: { id, ...own } })
    if (!count) throw new UserError("This was already deleted. Reload the page.")
  })
}
