import "server-only"
import type { Prisma } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { DAY_MS, isoDay, mondayOf, orgToday } from "@/lib/dates"
import { UserError } from "@/lib/employee-edit"
import { unscopedPrisma } from "@/lib/prisma"
import { getOrgSettings } from "@/lib/settings"
import { BREAK, clockOf, DAY_MINUTES, endOf, momentAt, overlaps, stoppedTimer, WEEKS_BACK } from "@/lib/time-log"
import { canAddProjects, chosenProject, projectApprover, projectChoices, projectNotes, type ProjectNote } from "@/server/projects"
import { me } from "@/server/run"
import { lockDay, lockOpenDay, SENT } from "@/server/timesheet-lock"

const toDay = (iso: string) => new Date(`${iso}T00:00:00Z`)
const todayOf = async (actor: Actor) => orgToday((await getOrgSettings(actor.orgId)).timezone)
const firstDay = (today: Date) => new Date(mondayOf(today).getTime() - WEEKS_BACK * 7 * DAY_MS)

export type TimeLogRow = {
  id: string; client: string; project: string; task: string; billable: boolean; startedAt: string | null; minutes: number | null
  projectNote: ProjectNote | null // who added the project and whether it is approved
  sharedWith: string[] // a running timer: the other projects it is shared with
}
export type TimeLogData = {
  today: string
  day: string // the day in the list
  firstDay: string // the oldest day that can be opened
  month: string // "2026-12", of the calendar
  locked: boolean // that day was sent for approval
  logs: TimeLogRow[]
  running: (TimeLogRow & { startedAt: string }) | null
  monthLogs: { date: string; project: string; hours: number; submitted: boolean }[]
  projects: string[] // the project list and the person's open jobs, A to Z
  waiting: string[] // of those, their own project requests that are not approved yet
  canAddProjects: boolean // a new project is added straight away, without a request
  approver: string | null // who approves their project requests; null when nobody needs to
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
  const [logs, running, monthLogs, sheets, choices, adds, approver] = await Promise.all([
    unscopedPrisma.timeLog.findMany({ where: { ...own, date: day }, orderBy: { createdAt: "desc" } }),
    unscopedPrisma.timeLog.findUnique({ where: { runningFor: employeeId } }),
    unscopedPrisma.timeLog.findMany({ where: { ...own, date: { gte: from, lte: to }, minutes: { not: null } }, select: { date: true, project: true, minutes: true } }),
    unscopedPrisma.timesheet.findMany({ where: { ...own, OR: [{ weekStart: { gte: mondayOf(from), lte: to } }, { weekStart: mondayOf(day) }], status: { in: SENT } }, select: { weekStart: true, day: true } }),
    projectChoices(actor),
    canAddProjects(actor),
    projectApprover(orgId, employeeId),
  ])
  const notes = await projectNotes(orgId, [...logs.map((l) => l.project), ...(running ? [running.project] : [])])
  const toRow = (l: (typeof logs)[number]): TimeLogRow => ({
    id: l.id, client: l.client ?? "", project: l.project, task: l.task ?? "", billable: l.billable, startedAt: l.startedAt?.toISOString() ?? null, minutes: l.minutes,
    projectNote: notes.get(l.project.toLowerCase()) ?? null,
    sharedWith: l.sharedWith,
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
    projects: choices.map((c) => c.name),
    waiting: choices.filter((c) => c.waiting).map((c) => c.name),
    canAddProjects: adds,
    approver,
    weekend: weekendDays,
  }
}

type What = { client: string | null; project: string; task: string | null; billable: boolean }

/**
 * The project must be in the list (or be one of the person's open jobs); `keep` is the project an
 * entry already has, which can stay. A project with the name of an open job counts for that job.
 * The project's client is used when none is given.
 */
export async function withJob(tx: Prisma.TransactionClient, orgId: string, employeeId: string, w: What, keep?: string | null) {
  const chosen = w.project === BREAK ? { name: BREAK, client: null } : await chosenProject(tx, orgId, employeeId, w.project, keep)
  const job = await tx.workJob.findFirst({
    where: { orgId, done: false, name: { equals: chosen.name, mode: "insensitive" }, members: { some: { employeeId } } },
    select: { id: true, name: true },
  })
  return { ...w, client: w.client ?? chosen.client, project: job?.name ?? chosen.name, jobId: job?.id ?? null }
}

const CUT = {
  midnight: "The timer was saved until midnight. Add the rest to the next day.",
  entry: "The timer was saved until your next entry of that day starts.",
}

/**
 * Stops the running timer, if there is one. It never counts past midnight or into another entry, and
 * gets only what is left of its day. Returns what the person should know, or null without a timer.
 */
async function stopRunning(tx: Prisma.TransactionClient, employeeId: string, timeZone: string): Promise<string | null> {
  const find = () => tx.timeLog.findUnique({ where: { runningFor: employeeId } })
  const seen = await find()
  if (!seen) return null
  // No entry can be added to its day while it is stopped
  await lockDay(tx, seen.orgId, employeeId, seen.date)
  const r = await find()
  if (!r) return null
  const others = await tx.timeLog.findMany({ where: { orgId: r.orgId, employeeId, date: r.date, id: { not: r.id } }, select: { startedAt: true, minutes: true } })
  const left = Math.max(0, DAY_MINUTES - others.reduce((a, l) => a + (l.minutes ?? 0), 0))
  const { minutes, cut } = stoppedTimer(r.startedAt ?? r.createdAt, new Date(), momentAt(r.date, DAY_MINUTES, timeZone), others)
  const total = Math.min(left, minutes)
  // Shared with other projects: the time is split evenly, one project after another, the first ones get the odd minutes
  const n = 1 + r.sharedWith.length
  const share = (i: number) => Math.floor(total / n) + (i < total % n ? 1 : 0)
  await tx.timeLog.update({ where: { id: r.id }, data: { runningFor: null, sharedWith: [], minutes: share(0) } })
  let start = (r.startedAt ?? r.createdAt).getTime() + share(0) * 60000
  for (const [i, project] of r.sharedWith.entries()) {
    const m = share(i + 1)
    if (m > 0) {
      const w = await withJob(tx, r.orgId, employeeId, { client: null, project, task: r.task, billable: r.billable }, project)
      await tx.timeLog.create({ data: { orgId: r.orgId, employeeId, date: r.date, ...w, startedAt: new Date(start), minutes: m } })
    }
    start += m * 60000
  }
  if (n === 1) return cut ? CUT[cut] : "Saved"
  return `${cut ? CUT[cut] : "Saved."} The time was split evenly over ${n} projects; change the hours in the timesheet if needed.`
}

// A timer that was just stopped counts whole minutes, so it can end a moment from now
const SOON = 2 * 60000

/** When a new timer can start: now, or as soon as the entry that is about to end is over. */
function freeFrom(logs: { project: string; startedAt: Date | null; minutes: number | null }[], now: Date, timeZone: string): Date {
  let start = now
  for (;;) {
    const busy = logs.find((l) => l.startedAt && overlaps({ startedAt: start, minutes: 1 }, l, now))
    if (!busy) return start
    const end = endOf({ startedAt: busy.startedAt!, minutes: busy.minutes }, now)
    if (end.getTime() - now.getTime() > SOON) throw new UserError(`You already have ${busy.project} until ${clockOf(end, timeZone)}. Change that entry first.`)
    start = end
  }
}

/** Starts a timer, on one project or shared by several. One that is still running is stopped and kept. */
export async function startTimer(actor: Actor, w: What, also: string[] = []): Promise<string> {
  const employeeId = me(actor)
  const { orgId } = actor
  const date = await todayOf(actor)
  const { timezone } = await getOrgSettings(orgId)
  try {
    return await unscopedPrisma.$transaction(async (tx) => {
      await lockOpenDay(tx, orgId, employeeId, date)
      const stopped = await stopRunning(tx, employeeId, timezone)
      const logs = await tx.timeLog.findMany({ where: { orgId, employeeId, date }, select: { project: true, startedAt: true, minutes: true } })
      const startedAt = freeFrom(logs, new Date(), timezone)
      const first = await withJob(tx, orgId, employeeId, w)
      // The other projects must be in the list too; they are saved by the names in the list
      const others: string[] = []
      for (const project of also) {
        const o = await withJob(tx, orgId, employeeId, { ...w, client: null, project })
        if ([first.project, ...others].some((x) => x.toLowerCase() === o.project.toLowerCase())) throw new UserError("Each project can be chosen once")
        others.push(o.project)
      }
      await tx.timeLog.create({ data: { orgId, employeeId, date, ...first, sharedWith: others, startedAt, runningFor: employeeId } })
      return stopped && stopped !== "Saved" ? `Timer started. ${stopped}` : "Timer started"
    })
  } catch (e) {
    if ((e as { code?: string })?.code === "P2002") throw new UserError("A timer was just started in another tab. Reload the page.")
    throw e
  }
}

export async function stopTimer(actor: Actor): Promise<string> {
  const employeeId = me(actor)
  const { timezone } = await getOrgSettings(actor.orgId)
  const said = await unscopedPrisma.$transaction((tx) => stopRunning(tx, employeeId, timezone))
  if (!said) throw new UserError("No timer is running. Reload the page.")
  return said
}

/** Typed hours on one or more projects of a day, saved together. */
export async function addTime(actor: Actor, day: string, items: { minutes: number; w: What }[]) {
  const employeeId = me(actor)
  const { orgId } = actor
  const date = toDay(day)
  const today = await todayOf(actor)
  if (date > today) throw new UserError("You cannot log time for a day that has not come yet")
  if (date < firstDay(today)) throw new UserError("That day is too long ago")
  await unscopedPrisma.$transaction(async (tx) => {
    await lockOpenDay(tx, orgId, employeeId, date)
    const { _sum } = await tx.timeLog.aggregate({ where: { orgId, employeeId, date }, _sum: { minutes: true } })
    if ((_sum.minutes ?? 0) + items.reduce((n, i) => n + i.minutes, 0) > DAY_MINUTES) throw new UserError("A day cannot have more than 24 hours")
    for (const { minutes, w } of items) await tx.timeLog.create({ data: { orgId, employeeId, date, ...(await withJob(tx, orgId, employeeId, w)), minutes } })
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
