import "server-only"
import type { Prisma } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { DAY_MS, isoDay, mondayOf, orgToday } from "@/lib/dates"
import { SHORT_DATE } from "@/lib/display"
import { UserError } from "@/lib/employee-edit"
import { dayOff, employeeContext } from "@/lib/holidays"
import { notifyEmployee, notifyHr, SENT_BACK } from "@/lib/notify"
import { getDisplay } from "@/lib/preferences"
import { unscopedPrisma } from "@/lib/prisma"
import { getOrgSettings } from "@/lib/settings"
import { BREAK, clockMinutes, clockOf, DAY_MINUTES, duration, momentAt, overlaps, WEEKS_BACK } from "@/lib/time-log"
import { approvalsFor, approverFor, canAct, loadRouting, needsNoApproval, approvedOnSend } from "@/server/approvals"
import { pageUrl } from "@/lib/app-url"
import { queueEmail } from "@/server/emails"
import { me } from "@/server/run"
import { canAddProjects, projectChoices, projectNotes, type ProjectNote } from "@/server/projects"
import { withJob } from "@/server/time-logs"
import { lockOpenDay, SENT } from "@/server/timesheet-lock"

/*
 * Timesheets: the work of one day, sent to the manager. The entries are the person's time logs of
 * that day, so a timer and a typed entry are the same thing. Old timesheets of a whole week keep
 * their own rows; they can only be read, approved or sent back.
 */

const toDay = (iso: string) => new Date(`${iso}T00:00:00Z`)
const plus = (day: Date, days: number) => new Date(day.getTime() + days * DAY_MS)
const isDay = (v: string | undefined): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(toDay(v).getTime())
const nameOf = (e: { firstName: string; lastName: string; displayName: string | null }) => e.displayName ?? `${e.firstName} ${e.lastName}`
const person = { firstName: true, lastName: true, displayName: true } as const
const SHORT_DAY = { weekday: "short", day: "numeric", month: "short" } as const


// A Super Admin with no reporting manager: nobody approves their requests
export const NO_APPROVER = "Not needed"
const NO_APPROVER_NOTE = "Approved when sent: a Super Admin with no reporting manager"

export type DayState = "none" | "draft" | "sent_back" | "submitted" | "approved"
export type EntryRow = {
  id: string; client: string; project: string; task: string; billable: boolean; from: string | null; to: string | null; minutes: number
  projectNote: ProjectNote | null // who added the project and whether it is approved
}
export type SheetEvent = { id: string; action: string; by: string; at: string; note: string | null }

type Log = { id: string; client: string | null; project: string; task: string | null; billable: boolean; startedAt: Date | null; minutes: number | null }
const minutesOf = (list: { minutes: number | null }[]) => list.reduce((a, l) => a + (l.minutes ?? 0), 0)
function toRow(l: Log, timeZone: string): EntryRow {
  const start = l.startedAt && Math.floor(l.startedAt.getTime() / 60000) * 60000
  return {
    id: l.id, client: l.client ?? "", project: l.project, task: l.task ?? "", billable: l.billable, minutes: l.minutes ?? 0, projectNote: null,
    from: start === null ? null : clockOf(new Date(start), timeZone),
    to: start === null ? null : clockOf(new Date(start + (l.minutes ?? 0) * 60000), timeZone),
  }
}
/** Adds to each entry who added its project and whether the project is approved. */
async function withNotes(orgId: string, rows: EntryRow[]): Promise<EntryRow[]> {
  const notes = await projectNotes(orgId, rows.map((r) => r.project))
  return rows.map((r) => ({ ...r, projectNote: notes.get(r.project.toLowerCase()) ?? null }))
}

// In the order the day went; typed hours without a start come last
const NEVER = Number.MAX_SAFE_INTEGER
const inOrder = (a: Log, b: Log) => (a.startedAt?.getTime() ?? NEVER) - (b.startedAt?.getTime() ?? NEVER) || a.id.localeCompare(b.id)

async function eventRows(orgId: string, timesheetId: string): Promise<SheetEvent[]> {
  const events = await unscopedPrisma.timesheetEvent.findMany({ where: { orgId, timesheetId }, orderBy: { createdAt: "desc" } })
  const people = await unscopedPrisma.employee.findMany({ where: { orgId, userId: { in: events.map((e) => e.byId) } }, select: { userId: true, ...person } })
  const show = await getDisplay()
  return events.map((e) => {
    const by = people.find((p) => p.userId === e.byId)
    return { id: e.id, action: e.action, by: by ? nameOf(by) : "HR", at: show.at(e.createdAt), note: e.note }
  })
}

/* ---------------- My timesheet ---------------- */

export type MyWeek = {
  week: string
  prev: string | null
  next: string | null
  today: string
  approver: string
  days: { date: string; minutes: number; billable: number; state: DayState; holiday: string | null; weekend: boolean; future: boolean }[]
  day: { date: string; state: DayState; note: string; canEdit: boolean; running: boolean; entries: EntryRow[]; events: SheetEvent[] }
  clients: string[]
  projects: string[] // the project list and the person's open jobs
  waiting: string[] // of those, their own project requests that are not approved yet
  canAddProjects: boolean // a new project is added straight away, without a request
  old: { status: string; hours: number; rows: { id: string; project: string; date: string; hours: number }[] } | null
}

/** One week of the person's own work, with one day opened. */
export async function myWeek(actor: Actor, asked: { week?: string; day?: string }): Promise<MyWeek | null> {
  const { orgId, employeeId } = actor
  if (!employeeId) return null
  const { timezone } = await getOrgSettings(orgId)
  const today = orgToday(timezone)
  const last = mondayOf(today)
  const first = plus(last, -WEEKS_BACK * 7)
  const wanted = isDay(asked.day) ? mondayOf(toDay(asked.day)) : isDay(asked.week) ? mondayOf(toDay(asked.week)) : last
  const monday = wanted < first || wanted > last ? last : wanted
  const sunday = plus(monday, 6)
  const own = { orgId, employeeId }

  const [logs, sheets, calendar, routing, choices, clients] = await Promise.all([
    unscopedPrisma.timeLog.findMany({ where: { ...own, date: { gte: monday, lte: sunday } } }),
    unscopedPrisma.timesheet.findMany({ where: { ...own, weekStart: monday }, include: { entries: { orderBy: { date: "asc" } }, events: { orderBy: { createdAt: "desc" }, take: 1 } } }),
    employeeContext(orgId, employeeId, monday, sunday),
    loadRouting(unscopedPrisma, orgId),
    projectChoices(actor),
    unscopedPrisma.timeLog.findMany({ where: { ...own, date: { gte: first }, client: { not: null } }, select: { client: true }, distinct: ["client"], take: 50 }),
  ])
  const to = approverFor(routing, "timesheet", employeeId)
  const approver = to && (await unscopedPrisma.employee.findFirst({ where: { id: to, orgId }, select: person }))
  const week = sheets.find((s) => !s.day)

  const days = Array.from({ length: 7 }, (_, i) => {
    const date = plus(monday, i)
    const mine = logs.filter((l) => l.date.getTime() === date.getTime())
    const sheet = sheets.find((s) => s.day?.getTime() === date.getTime())
    const state: DayState =
      sheet && SENT.includes(sheet.status) ? (sheet.status as DayState) : sheet?.events[0]?.action === "sent_back" ? "sent_back" : mine.length ? "draft" : "none"
    const off = dayOff(calendar, date)
    return {
      date: isoDay(date), minutes: minutesOf(mine), billable: minutesOf(mine.filter((l) => l.billable)), state,
      holiday: off?.kind === "holiday" ? off.name : null, weekend: calendar.weekend.has(date.getUTCDay()), future: date > today,
    }
  })
  const open = days.find((d) => d.date === asked.day && !d.future) ?? days.find((d) => d.date === isoDay(today)) ?? days.find((d) => d.minutes > 0) ?? days[0]
  const sheet = sheets.find((s) => s.day && isoDay(s.day) === open.date)
  const ofDay = logs.filter((l) => isoDay(l.date) === open.date).sort(inOrder)

  return {
    week: isoDay(monday),
    prev: monday > first ? isoDay(plus(monday, -7)) : null,
    next: monday < last ? isoDay(plus(monday, 7)) : null,
    today: isoDay(today),
    approver: approver ? nameOf(approver) : needsNoApproval(routing, employeeId) ? NO_APPROVER : "HR",
    days,
    day: {
      date: open.date, state: open.state, note: sheet?.note ?? "",
      canEdit: !SENT.includes(open.state) && !(week && SENT.includes(week.status)),
      running: ofDay.some((l) => l.minutes === null),
      entries: await withNotes(orgId, ofDay.filter((l) => l.minutes !== null).map((l) => toRow(l, timezone))),
      events: sheet ? await eventRows(orgId, sheet.id) : [],
    },
    clients: clients.map((c) => c.client!),
    projects: choices.map((c) => c.name),
    waiting: choices.filter((c) => c.waiting).map((c) => c.name),
    canAddProjects: await canAddProjects(actor),
    old: week?.entries.length
      ? { status: week.status, hours: week.totalHours, rows: week.entries.map((e) => ({ id: e.id, project: e.project ?? "Other", date: isoDay(e.date), hours: e.hours })) }
      : null,
  }
}

async function openDay(actor: Actor, iso: string) {
  const { timezone, timesheetMaxRows } = await getOrgSettings(actor.orgId)
  const day = toDay(iso)
  const today = orgToday(timezone)
  if (day > today) throw new UserError("That day has not come yet")
  if (day < plus(mondayOf(today), -WEEKS_BACK * 7)) throw new UserError("That day is too long ago")
  return { day, timezone, maxRows: timesheetMaxRows }
}

export type EntryInput = { client: string; project: string; task: string; billable: boolean; isBreak: boolean; from: string; to: string }

/** Adds a piece of work with its times, or changes one that is there. */
export async function saveEntry(actor: Actor, iso: string, input: EntryInput, id?: string) {
  const employeeId = me(actor)
  const { orgId } = actor
  const { day, timezone, maxRows } = await openDay(actor, iso)
  const from = clockMinutes(input.from)
  const to = clockMinutes(input.to)
  if (from === null || to === null) throw new UserError("Enter when it started and ended")
  const end = to === 0 ? DAY_MINUTES : to // until midnight
  if (end <= from) throw new UserError("The end must be after the start. For work past midnight, add the rest to the next day.")
  const task = input.task || null
  const what = input.isBreak
    ? { client: null, project: BREAK, task, billable: false }
    : { client: input.client || null, project: input.project, task, billable: input.billable }
  if (!what.project) throw new UserError("Enter a project")
  const span = { startedAt: momentAt(day, from, timezone), minutes: end - from }

  await unscopedPrisma.$transaction(async (tx) => {
    await lockOpenDay(tx, orgId, employeeId, day)
    const logs = await tx.timeLog.findMany({ where: { orgId, employeeId, date: day } })
    if (id && !logs.some((l) => l.id === id && l.minutes !== null)) throw new UserError("This entry is no longer there. Reload the page.")
    const others = logs.filter((l) => l.id !== id)
    const clash = others.find((l) => overlaps(span, l, new Date()))
    if (clash) {
      if (clash.minutes === null) throw new UserError(`This overlaps with your running timer, started at ${clockOf(clash.startedAt!, timezone)}. Stop it first.`)
      const c = toRow(clash, timezone)
      throw new UserError(`This overlaps with ${c.project}, ${c.from} – ${c.to}`)
    }
    if (minutesOf(others) + span.minutes > DAY_MINUTES) throw new UserError("A day cannot have more than 24 hours")
    if (!id && logs.length >= maxRows) throw new UserError(`A day can have up to ${maxRows} entries`)
    const data = { ...(await withJob(tx, orgId, employeeId, what, logs.find((l) => l.id === id)?.project)), ...span }
    if (id) await tx.timeLog.update({ where: { id }, data })
    else await tx.timeLog.create({ data: { orgId, employeeId, date: day, ...data } })
  })
}

export type BlockInput = { from: string; to: string; lines: { project: string; task: string; billable: boolean; minutes: number }[] }
export const MAX_LINES = 6

/**
 * One block of time shared by several projects, for work on more than one project at the same time.
 * The block is split into entries one after another, in the order of the lines, so no time is
 * counted twice: 09:00 – 13:00 with two lines of 2 hours becomes 09:00 – 11:00 and 11:00 – 13:00.
 */
export async function saveBlock(actor: Actor, iso: string, input: BlockInput) {
  const employeeId = me(actor)
  const { orgId } = actor
  const { day, timezone, maxRows } = await openDay(actor, iso)
  const from = clockMinutes(input.from)
  const to = clockMinutes(input.to)
  if (from === null || to === null) throw new UserError("Enter when it started and ended")
  const end = to === 0 ? DAY_MINUTES : to
  if (end <= from) throw new UserError("The end must be after the start. For work past midnight, add the rest to the next day.")
  const { lines } = input
  if (!lines.length) throw new UserError("Add at least one project")
  if (lines.length > MAX_LINES) throw new UserError(`Add up to ${MAX_LINES} projects at once`)
  if (lines.some((l) => !l.project)) throw new UserError("Choose a project on every line")
  if (new Set(lines.map((l) => l.project.toLowerCase())).size !== lines.length) throw new UserError("The same project is there twice. Put its time on one line.")
  if (lines.length === 1) lines[0].minutes = end - from
  if (lines.some((l) => !Number.isInteger(l.minutes) || l.minutes < 1)) throw new UserError("Give every project some time")
  const shared = lines.reduce((n, l) => n + l.minutes, 0)
  if (shared !== end - from) throw new UserError(`The projects add up to ${duration(shared)}, but ${input.from} – ${input.to} is ${duration(end - from)}. Share out all of it.`)
  const span = { startedAt: momentAt(day, from, timezone), minutes: end - from }

  await unscopedPrisma.$transaction(async (tx) => {
    await lockOpenDay(tx, orgId, employeeId, day)
    const logs = await tx.timeLog.findMany({ where: { orgId, employeeId, date: day } })
    const clash = logs.find((l) => overlaps(span, l, new Date()))
    if (clash) {
      if (clash.minutes === null) throw new UserError(`This overlaps with your running timer, started at ${clockOf(clash.startedAt!, timezone)}. Stop it first.`)
      const c = toRow(clash, timezone)
      throw new UserError(`This overlaps with ${c.project}, ${c.from} – ${c.to}`)
    }
    if (minutesOf(logs) + span.minutes > DAY_MINUTES) throw new UserError("A day cannot have more than 24 hours")
    if (logs.length + lines.length > maxRows) throw new UserError(`A day can have up to ${maxRows} entries`)
    let at = from
    for (const l of lines) {
      const what = await withJob(tx, orgId, employeeId, { client: null, project: l.project, task: l.task || null, billable: l.billable })
      await tx.timeLog.create({ data: { orgId, employeeId, date: day, ...what, startedAt: momentAt(day, at, timezone), minutes: l.minutes } })
      at += l.minutes
    }
  })
}

/** Keeps the note for the approver. The entries are saved already. */
export async function saveDayNote(actor: Actor, iso: string, note: string) {
  const employeeId = me(actor)
  const { day } = await openDay(actor, iso)
  await unscopedPrisma.$transaction(async (tx) => {
    const sheet = await lockOpenDay(tx, actor.orgId, employeeId, day)
    await tx.timesheet.update({ where: { id: sheet.id }, data: { note: note || null } })
  })
}

export async function submitDay(actor: Actor, iso: string, text: string) {
  const employeeId = me(actor)
  const { orgId, userId } = actor
  const { day } = await openDay(actor, iso)
  const note = text || null
  const { minutes, atOnce } = await unscopedPrisma.$transaction(async (tx) => {
    const sheet = await lockOpenDay(tx, orgId, employeeId, day)
    const logs = await tx.timeLog.findMany({ where: { orgId, employeeId, date: day }, select: { minutes: true } })
    if (logs.some((l) => l.minutes === null)) throw new UserError("A timer is running on this day. Stop it first.")
    const total = minutesOf(logs)
    if (!total) throw new UserError("Add your time before you submit")
    const number = sheet.number ?? (await nextNumber(tx, orgId))
    // A Super Admin with no reporting manager has no approver: the day is approved as it is sent
    const atOnce = await approvedOnSend(tx, orgId, employeeId)
    // A day sent back and submitted again waits afresh, so it can remind again
    await tx.timesheet.update({ where: { id: sheet.id }, data: { status: atOnce ? "approved" : "submitted", totalHours: total / 60, note, number, remindedAt: null } })
    await tx.timesheetEvent.create({ data: { orgId, timesheetId: sheet.id, action: "submitted", byId: userId, note } })
    if (atOnce) await tx.timesheetEvent.create({ data: { orgId, timesheetId: sheet.id, action: "approved", byId: userId, note: NO_APPROVER_NOTE } })
    return { minutes: total, atOnce }
  })
  if (!atOnce) await tellApprover(actor, employeeId, day, minutes)
  return { approved: atOnce }
}

// Two people sending at the same moment wait for each other here, so no number is given twice
async function nextNumber(tx: Prisma.TransactionClient, orgId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${orgId}:timesheet`}))`
  const { _max } = await tx.timesheet.aggregate({ where: { orgId }, _max: { number: true } })
  return (_max.number ?? 0) + 1
}

// Best effort: the timesheet is sent already. Same type as the reminders, which cannot be switched off.
async function tellApprover(actor: Actor, employeeId: string, day: Date, minutes: number) {
  try {
    const [routing, who, show] = await Promise.all([
      loadRouting(unscopedPrisma, actor.orgId),
      unscopedPrisma.employee.findFirstOrThrow({ where: { id: employeeId, orgId: actor.orgId }, select: person }),
      getDisplay(),
    ])
    const notice = {
      orgId: actor.orgId, title: "Timesheet to approve", type: "approval", link: `/${actor.orgSlug}/timesheets?tab=approvals`,
      body: `${nameOf(who)} sent ${duration(minutes)} hours for ${show.day(day, SHORT_DATE)}.`,
    }
    if (needsNoApproval(routing, employeeId)) return // approved at once
    const approver = approverFor(routing, "timesheet", employeeId)
    if (approver) await notifyEmployee({ ...notice, employeeId: approver })
    else await notifyHr({ ...notice, exceptUserId: actor.userId })
    await queueEmail(actor.orgId, "timesheet-submitted", {
      to: approver ? { employeeId: approver } : { hrExcept: actor.userId }, about: employeeId,
      vars: { hours: duration(minutes), day: show.day(day, SHORT_DATE), link: pageUrl(notice.link) },
    })
  } catch (e) {
    console.error("[timesheet] the approver was not told", e)
  }
}

/* ---------------- Deciding ---------------- */

/**
 * Approves a submitted timesheet, or sends it back to the employee to change. `seen` is the
 * version the approver had on the screen: one that was sent again meanwhile is not decided blindly.
 */
export async function decideTimesheet(actor: Actor, id: string, approve: boolean, comment: string, seen: string) {
  const { orgId, orgSlug } = actor
  if (!approve && comment.length < 3) throw new UserError("Please give a reason (at least 3 characters)")
  const sheet = await unscopedPrisma.$transaction(async (tx) => {
    const found = await tx.timesheet.findFirst({ where: { id, orgId, status: "submitted" } })
    if (!found) throw new UserError("Timesheet not found or already handled")
    if (actor.employeeId && found.employeeId === actor.employeeId) throw new UserError(`You cannot ${approve ? "approve" : "reject"} your own timesheet`)
    // Approval routing decides who may act: the routed approver, or HR
    if (!canAct(await loadRouting(tx, orgId), actor, "timesheet", found.employeeId)) throw new UserError("This timesheet is not waiting for you")
    if (seen !== found.updatedAt.toISOString()) throw new UserError("This timesheet was changed. Reload the page and check it again.")
    const { count } = await tx.timesheet.updateMany({ where: { id, orgId, status: "submitted", updatedAt: found.updatedAt }, data: { status: approve ? "approved" : "draft" } })
    if (!count) throw new UserError("Timesheet not found or already handled")
    await tx.timesheetEvent.create({ data: { orgId, timesheetId: id, action: approve ? "approved" : "sent_back", byId: actor.userId, note: comment || null } })
    return found
  })
  const date = (d: Date) => d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" })
  const period = sheet.day ? date(sheet.day) : `the week of ${date(sheet.weekStart)}`
  const what = `Your timesheet for ${period}`
  const link = `/${orgSlug}/timesheets?${sheet.day ? `day=${isoDay(sheet.day)}` : `week=${isoDay(sheet.weekStart)}`}`
  await notifyEmployee({
    orgId,
    employeeId: sheet.employeeId,
    type: SENT_BACK.timesheet.type,
    title: approve ? "Timesheet approved" : SENT_BACK.timesheet.title,
    body: approve ? `${what} was approved.${comment ? ` Comment: ${comment}` : ""}` : `${what} needs changes. Reason: ${comment}`,
    link,
  })
  await queueEmail(orgId, approve ? "timesheet-approved" : "timesheet-sent-back", { to: { employeeId: sheet.employeeId }, about: sheet.employeeId, vars: { period, comment, approval_status: approve ? "Approved" : "Sent back", link: pageUrl(link) } })
}

export type Waiting = { id: string; name: string; image: string | null; when: string; minutes: number }
export type Review = Waiting & {
  seen: string
  number: number | null
  title: string
  work: string // "IA – HS – Enhancement · Hood Sweeney"
  note: string | null
  entries: EntryRow[]
  events: SheetEvent[]
}

/** The timesheets waiting for this person, oldest first, with one of them opened. */
export async function teamApprovals(actor: Actor, openId?: string): Promise<{ waiting: Waiting[]; open: Review | null }> {
  const { orgId } = actor
  const all = (await approvalsFor(actor)).mine.timesheet.map((p) => p.id)
  // One that a link points to is shown even when it is further down the list
  const ids = all.filter((id, i) => i < 50 || id === openId)
  const sheets = await unscopedPrisma.timesheet.findMany({
    where: { orgId, id: { in: ids }, status: "submitted" },
    include: { entries: { orderBy: { date: "asc" } }, employee: { select: { ...person, user: { select: { image: true } } } } },
    orderBy: { updatedAt: "asc" },
  })
  const show = await getDisplay()
  const row = (s: (typeof sheets)[number]): Waiting => ({
    id: s.id, name: nameOf(s.employee), image: s.employee.user.image, minutes: Math.round(s.totalHours * 60),
    when: s.day ? show.day(s.day, SHORT_DAY) : show.range(s.weekStart, plus(s.weekStart, 6)),
  })
  const waiting = sheets.map(row)
  const s = sheets.find((x) => x.id === openId) ?? sheets[0]
  if (!s) return { waiting, open: null }

  const { timezone } = await getOrgSettings(orgId)
  const [logs, events] = await Promise.all([
    s.day ? unscopedPrisma.timeLog.findMany({ where: { orgId, employeeId: s.employeeId, date: s.day } }) : [],
    eventRows(orgId, s.id),
  ])
  const entries: EntryRow[] = s.day
    ? await withNotes(orgId, logs.sort(inOrder).map((l) => toRow(l, timezone)))
    : s.entries.map((e) => ({ id: e.id, client: e.project ?? "Other", project: show.day(e.date, SHORT_DAY), task: e.task ?? "", billable: true, from: null, to: null, minutes: Math.round(e.hours * 60), projectNote: null }))
  const main = s.day && entries.filter((e) => e.project !== BREAK).sort((a, b) => b.minutes - a.minutes)[0]
  return {
    waiting,
    open: {
      ...row(s), seen: s.updatedAt.toISOString(), number: s.number, note: s.note, entries, events,
      title: s.day ? `Timesheet for ${show.day(s.day, { ...SHORT_DAY, year: "numeric" })}` : `Timesheet for the week ${row(s).when}`,
      work: main ? [main.project, main.client].filter(Boolean).join(" · ") : "",
    },
  }
}
