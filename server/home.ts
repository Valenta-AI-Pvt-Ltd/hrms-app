import "server-only"
import type { Prisma, Role } from "@prisma/client"
import { unscopedPrisma as prisma } from "@/lib/prisma"
import type { Actor } from "@/lib/access"
import { DEFAULT_TIMEZONE, getOrgSettings } from "@/lib/settings"
import { DAY_MS, isoDay, mondayOf, orgMonthStart, orgToday } from "@/lib/dates"
import { available, balancesFor } from "@/lib/leave-balances"
import { SENT_BACK } from "@/lib/notify"
import { countProfileRequests } from "@/server/profile-requests"
import { countFormRequests } from "@/server/related-forms"
import { recentJoiners, upcomingAnniversaries, upcomingBirthdays } from "@/lib/celebrations"
import { ACTIVE_STATUSES, daysOffToday, onLeaveTodayWhere } from "@/server/employees-people"
import { approvalsFor, isOverdue, remindOverdue } from "@/server/approvals"

/*
 * Everything Home shows, for one signed-in person, in one call.
 *
 * - Every block applies the same visibility rules as the page it summarises, by calling the
 *   same scope functions (approvals, on leave today, celebrations, leave balances).
 * - The number of queries is fixed: nothing here loops over people or requests.
 * - The attention list holds counts, never rows, and leaves out anything at zero.
 * - A block whose query fails comes back empty and is named in `unavailable`; the other
 *   blocks still arrive, so Home never shows an error page because one figure failed.
 * - Nothing about another person's leave type, reason, balance, email or phone is returned.
 */

const HR_ROLES: Role[] = ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"]
// Users and roles (where invites live) is open to these two only
const USER_ADMIN_ROLES: Role[] = ["SUPER_ADMIN", "HR_ADMIN"]
const SUBMITTED_OR_APPROVED = ["submitted", "approved"]
const UNRESOLVED_TICKETS = ["OPEN", "IN_PROGRESS", "ON_HOLD"] as const
export const INVITE_STALE_DAYS = 3
export const HOME_LIST_LIMIT = 10

export type HomeBlock = "attendance" | "attention" | "snapshot" | "today"

export type AttentionKind =
  | "timesheet_due"
  | "leave_sent_back"
  | "timesheet_sent_back"
  | "ticket_updates"
  | "leave_approvals"
  | "timesheet_approvals"
  | "profile_approvals"
  | "form_approvals"
  | "overdue_approvals"
  | "stale_invites"
  | "no_manager"
  | "unassigned_tickets"

export type AttentionItem = { kind: AttentionKind; count: number; label: string; href: string }

export type HomeAttendance = {
  date: string // YYYY-MM-DD in the workspace's time zone
  checkIn: string | null // ISO time
  checkOut: string | null
  workMode: "office" | "wfh" | null
  dayOff: string | null // "Weekend" or "Holiday: Diwali" when today is not a working day for this person
}

export type HomeSnapshot = {
  balances: { leaveTypeId: string; name: string; code: string; available: number }[]
  hoursThisWeek: number
  daysPresentThisMonth: number
}

export type HomePerson = { id: string; name: string; image: string | null; designation: string | null; inTeam: boolean }

export type HomeToday = {
  onLeave: (HomePerson & { until: string })[]
  onLeaveCount: number
  birthdays: (HomePerson & { on: string })[]
  anniversaries: (HomePerson & { on: string; years: number })[]
  newJoiners: (HomePerson & { joined: string })[]
  // HR roles only
  headcount: { active: number; joinedThisMonth: number; onLeaveToday: number } | null
}

export type HomeData = {
  attendance: HomeAttendance | null
  attention: AttentionItem[]
  snapshot: HomeSnapshot | null
  today: HomeToday | null
  unavailable: HomeBlock[]
}

const nameOf = (e: { firstName: string; lastName: string; displayName: string | null }) =>
  e.displayName ?? `${e.firstName} ${e.lastName}`.trim()

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

// The people to list first: a manager's (or anyone's) direct reports
function teamFirst<T extends { inTeam: boolean }>(rows: T[]): T[] {
  return [...rows.filter((r) => r.inTeam), ...rows.filter((r) => !r.inTeam)]
}

type Ctx = {
  actor: Pick<Actor, "userId" | "orgId" | "orgSlug" | "role" | "employeeId">
  timezone: string
  now: Date
  today: Date
  weekStart: Date
  monthStart: Date
  base: string
  listLimit: number // how many people each Today list returns
}

/* ---------------- Attendance: my check-in today ---------------- */

async function attendanceBlock(c: Ctx): Promise<HomeAttendance | null> {
  const employeeId = c.actor.employeeId
  if (!employeeId) return null
  const [me, off] = await Promise.all([
    prisma.employee.findFirst({
      where: { id: employeeId, orgId: c.actor.orgId },
      select: {
        locationId: true,
        attendance: { where: { date: c.today }, select: { checkIn: true, checkOut: true, status: true }, take: 1 },
      },
    }),
    daysOffToday(c.actor.orgId, c.today),
  ])
  if (!me) return null
  const rec = me.attendance[0]
  return {
    date: isoDay(c.today),
    checkIn: rec?.checkIn?.toISOString() ?? null,
    checkOut: rec?.checkOut?.toISOString() ?? null,
    workMode: rec?.checkIn ? (rec.status === "wfh" ? "wfh" : "office") : null,
    dayOff: off.reason(me.locationId),
  }
}

/* ---------------- Needs attention: counts only ---------------- */

async function attentionBlock(c: Ctx): Promise<AttentionItem[]> {
  const { orgId, role, employeeId, userId } = c.actor
  const isHr = HR_ROLES.includes(role)
  const zero = Promise.resolve(0)
  const staleBefore = new Date(c.now.getTime() - INVITE_STALE_DAYS * DAY_MS)

  const [mySheet, notices, approvals, staleInvites, noManager, unassigned, profileApprovals, formApprovals] = await Promise.all([
    employeeId
      ? prisma.timesheet.findUnique({
          where: { employeeId_weekStart: { employeeId, weekStart: c.weekStart } },
          select: { status: true },
        })
      : Promise.resolve(undefined),
    // Unread notices that a request came back, and unread ticket updates, in one query
    prisma.notification.groupBy({
      by: ["type"],
      where: {
        orgId,
        userId,
        isRead: false,
        OR: [
          { type: SENT_BACK.leave.type, title: SENT_BACK.leave.title },
          { type: SENT_BACK.timesheet.type, title: SENT_BACK.timesheet.title },
          { type: "helpdesk" },
        ],
      },
      _count: { _all: true },
    }),
    // Same routing as the Approvals page and the approve/reject actions
    approvalsFor(c.actor, c.now),
    USER_ADMIN_ROLES.includes(role)
      ? prisma.organizationInvite.count({
          where: { orgId, usedAt: null, expiresAt: { gt: c.now }, createdAt: { lt: staleBefore } },
        })
      : zero,
    // Active people with no manager. The top of the tree (someone with reports) is expected to have none.
    isHr
      ? prisma.employee.count({
          where: { orgId, status: { in: [...ACTIVE_STATUSES] }, managerId: null, directReports: { none: {} } },
        })
      : zero,
    isHr
      ? prisma.helpDeskTicket.count({ where: { orgId, assignedToId: null, status: { in: [...UNRESOLVED_TICKETS] } } })
      : zero,
    isHr ? countProfileRequests(orgId) : zero,
    isHr ? countFormRequests(orgId) : zero,
  ])

  // Requests waiting too long remind their approver once; this runs on anyone's Home visit
  await remindOverdue(orgId, c.actor.orgSlug, approvals.routing, approvals.pending, c.now)
  const leaveApprovals = approvals.mine.leave.length
  const sheetApprovals = approvals.mine.timesheet.length
  const overdue = [...approvals.mine.leave, ...approvals.mine.timesheet].filter((p) => isOverdue(approvals.routing, p, c.now)).length
  const reminderDays = approvals.routing.reminderDays

  const noticeCount = (type: string) => notices.find((n) => n.type === type)?._count._all ?? 0
  const b = c.base
  const items: AttentionItem[] = []
  const add = (kind: AttentionKind, count: number, label: string, href: string) => {
    if (count > 0) items.push({ kind, count, label, href })
  }

  if (employeeId && (!mySheet || !SUBMITTED_OR_APPROVED.includes(mySheet.status))) {
    add("timesheet_due", 1, "This week's timesheet is not submitted", `${b}/timesheets`)
  }
  const leaveBack = noticeCount(SENT_BACK.leave.type)
  add("leave_sent_back", leaveBack, `${leaveBack} leave ${plural(leaveBack, "request was", "requests were")} rejected`, `${b}/leave`)
  const sheetBack = noticeCount(SENT_BACK.timesheet.type)
  add("timesheet_sent_back", sheetBack, `${sheetBack} ${plural(sheetBack, "timesheet was", "timesheets were")} sent back`, `${b}/timesheets`)
  const tickets = noticeCount("helpdesk")
  add("ticket_updates", tickets, `${tickets} unread ${plural(tickets, "update", "updates")} on your tickets`, `${b}/helpdesk`)
  add("leave_approvals", leaveApprovals, `${leaveApprovals} leave ${plural(leaveApprovals, "request", "requests")} waiting for you`, `${b}/people/approvals?type=Leave`)
  add("timesheet_approvals", sheetApprovals, `${sheetApprovals} ${plural(sheetApprovals, "timesheet", "timesheets")} waiting for you`, `${b}/people/approvals?type=Timesheet`)
  add("profile_approvals", profileApprovals, `${profileApprovals} profile ${plural(profileApprovals, "change", "changes")} waiting for you`, `${b}/people/approvals?type=Profile`)
  add("form_approvals", formApprovals, `${formApprovals} ${plural(formApprovals, "form", "forms")} waiting for you`, `${b}/people/approvals?type=Forms`)
  add("overdue_approvals", overdue, `${overdue} ${plural(overdue, "request has", "requests have")} waited more than ${reminderDays} ${plural(reminderDays, "day", "days")}`, `${b}/people/approvals`)
  add("stale_invites", staleInvites, `${staleInvites} ${plural(staleInvites, "invite has", "invites have")} not been accepted after ${INVITE_STALE_DAYS} days`, `${b}/settings/users`)
  add("no_manager", noManager, `${noManager} active ${plural(noManager, "employee has", "employees have")} no manager`, `${b}/people/directory`)
  add("unassigned_tickets", unassigned, `${unassigned} open ${plural(unassigned, "ticket has", "tickets have")} nobody assigned`, `${b}/helpdesk`)
  return items
}

/* ---------------- My snapshot: balances, hours, days present ---------------- */

async function snapshotBlock(c: Ctx): Promise<HomeSnapshot | null> {
  const employeeId = c.actor.employeeId
  if (!employeeId) return null
  const from = c.weekStart < c.monthStart ? c.weekStart : c.monthStart
  const [balances, days] = await Promise.all([
    balancesFor(c.actor.orgId, employeeId, c.today.getUTCFullYear()),
    prisma.attendanceRecord.findMany({
      where: { orgId: c.actor.orgId, employeeId, date: { gte: from, lte: c.today } },
      select: { date: true, checkIn: true, hoursWorked: true },
    }),
  ])
  let hours = 0
  let present = 0
  for (const d of days) {
    if (d.date >= c.weekStart) hours += d.hoursWorked ?? 0
    if (d.date >= c.monthStart && d.checkIn) present++
  }
  return {
    balances: balances
      .filter((b) => b.isActive)
      .map((b) => ({ leaveTypeId: b.leaveTypeId, name: b.name, code: b.code, available: available(b) })),
    hoursThisWeek: Math.round(hours * 100) / 100,
    daysPresentThisMonth: present,
  }
}

/* ---------------- Today: on leave, celebrations, headcount ---------------- */

async function todayBlock(c: Ctx): Promise<HomeToday> {
  const { orgId, role, employeeId } = c.actor
  const active: Prisma.EmployeeWhereInput = { orgId, status: { in: [...ACTIVE_STATUSES] } }
  const person = { id: true, firstName: true, lastName: true, displayName: true, designation: true, managerId: true, user: { select: { image: true } } } as const

  const [leaves, people] = await Promise.all([
    // Who is off today: names only, never the leave type or reason
    prisma.leaveRequest.findMany({
      where: { ...onLeaveTodayWhere(orgId, c.today), employee: active },
      select: { toDate: true, employee: { select: person } },
    }),
    prisma.employee.findMany({
      where: active,
      select: { ...person, dateOfBirth: true, joinDate: true },
    }),
  ])

  const inTeam = (managerId: string | null) => !!employeeId && managerId === employeeId
  const toPerson = (e: { id: string; firstName: string; lastName: string; displayName: string | null; designation: string | null; managerId: string | null; user: { image: string | null } }): HomePerson => ({
    id: e.id,
    name: nameOf(e),
    image: e.user.image,
    designation: e.designation,
    inTeam: inTeam(e.managerId),
  })

  // One row per person, with the last day of their current leave
  const until = new Map<string, { p: HomePerson; to: Date }>()
  for (const l of leaves) {
    const cur = until.get(l.employee.id)
    if (!cur || l.toDate > cur.to) until.set(l.employee.id, { p: toPerson(l.employee), to: l.toDate })
  }
  const onLeave = teamFirst(
    [...until.values()]
      .sort((a, b) => a.to.getTime() - b.to.getTime() || a.p.name.localeCompare(b.p.name))
      .map(({ p, to }) => ({ ...p, until: isoDay(to) }))
  )

  const birthdays = teamFirst(upcomingBirthdays(people, c.today).map((x) => ({ ...toPerson(x.person), on: isoDay(x.on) })))
  const anniversaries = teamFirst(
    upcomingAnniversaries(people, c.today).map((x) => ({ ...toPerson(x.person), on: isoDay(x.on), years: x.years }))
  )
  const newJoiners = teamFirst(recentJoiners(people, c.today).map((p) => ({ ...toPerson(p), joined: isoDay(p.joinDate!) })))

  return {
    onLeave: onLeave.slice(0, c.listLimit),
    onLeaveCount: onLeave.length,
    birthdays: birthdays.slice(0, c.listLimit),
    anniversaries: anniversaries.slice(0, c.listLimit),
    newJoiners: newJoiners.slice(0, c.listLimit),
    headcount: HR_ROLES.includes(role)
      ? {
          active: people.length,
          joinedThisMonth: people.filter((p) => p.joinDate && p.joinDate >= c.monthStart && p.joinDate <= c.today).length,
          onLeaveToday: onLeave.length,
        }
      : null,
  }
}

/* ---------------- The one entry point ---------------- */

async function settle<T>(name: HomeBlock, unavailable: HomeBlock[], run: () => Promise<T>, empty: T): Promise<T> {
  try {
    return await run()
  } catch (e) {
    console.error(`[home] ${name} could not be loaded`, e) // the real error stays in the server log
    unavailable.push(name)
    return empty
  }
}

/**
 * Home for one person. `actor` must come from requireActor / requirePageRole: everything is
 * scoped to actor.orgId, and role and employeeId decide what each block holds.
 */
export async function getHomeData(
  actor: Pick<Actor, "userId" | "orgId" | "orgSlug" | "role" | "employeeId">,
  now: Date = new Date(),
  // listLimit: the Celebrations page asks for everyone; Home keeps the short default
  opts: { listLimit?: number } = {}
): Promise<HomeData> {
  // Settings only give the time zone here. If they cannot be read, use the default zone
  // rather than failing the whole page.
  let timezone = DEFAULT_TIMEZONE
  try {
    timezone = (await getOrgSettings(actor.orgId)).timezone
  } catch (e) {
    console.error("[home] settings could not be loaded", e)
  }
  const today = orgToday(timezone, now)
  const c: Ctx = {
    actor,
    timezone,
    now,
    today,
    weekStart: mondayOf(today),
    monthStart: orgMonthStart(timezone, now),
    base: `/${actor.orgSlug}`,
    listLimit: opts.listLimit ?? HOME_LIST_LIMIT,
  }

  const unavailable: HomeBlock[] = []
  const [attendance, attention, snapshot, today_] = await Promise.all([
    settle("attendance", unavailable, () => attendanceBlock(c), null),
    settle("attention", unavailable, () => attentionBlock(c), []),
    settle("snapshot", unavailable, () => snapshotBlock(c), null),
    settle("today", unavailable, () => todayBlock(c), null),
  ])
  return { attendance, attention, snapshot, today: today_, unavailable }
}
