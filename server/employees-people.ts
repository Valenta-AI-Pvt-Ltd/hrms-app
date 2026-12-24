import { unscopedPrisma as prisma } from "@/lib/prisma"
import { leftAfterPending } from "@/lib/load-credits"
import { loadCalendar, contextFor, dayOff } from "@/lib/holidays"
import type { Prisma } from "@prisma/client"
import { requireActor } from "@/lib/access"
import { approvalsFor, canSeeApprovals, remindOverdue } from "@/server/approvals"
import type { ApproveInput } from "@/server/actions/dashboard"
import { daysWaiting } from "@/lib/approval-routing"
import type { Role } from "@prisma/client"
import { getOrgSettings } from "@/lib/settings"
import { SHORT_DATE } from "@/lib/display"
import { getDisplay } from "@/lib/preferences"
import { orgToday } from "@/lib/dates"
import { onLeaveTodayWhere } from "@/lib/leave-today"
import { duration } from "@/lib/time-log"

export type Viewer = { userId?: string | null; orgId?: string | null }
export type LiveStatus = "office" | "wfh" | "leave" | "pending" | "off" | "exited"

const WFH_STATUS = "wfh"
const SUBMITTED = "submitted"
const WEEKLY_HOURS = 40
const MAX_DAY_HOURS = 12 // a longer day is worth a look before approving
const DAY = 86400000
export const ACTIVE_STATUSES = ["ACTIVE", "ON_LEAVE", "NOTICE_PERIOD"] as const
const ci = "insensitive" as const

// Today in the workspace's time zone, as midnight UTC
async function todayFor(orgId: string) {
  const { timezone } = await getOrgSettings(orgId)
  return orgToday(timezone)
}

// "15 Dec", the way the signed-in person wants it
async function shortDay() {
  const show = await getDisplay()
  return (d: Date) => show.day(d, SHORT_DATE)
}

const fullName = (e: { firstName: string; lastName: string; displayName: string | null }) =>
  e.displayName ?? `${e.firstName} ${e.lastName}`.trim()

// Search by words: "Sonu Goyal" finds Sonu (first name) and Goyal (last name).
// Every word must match something: a name, role, code or department.
function searchWhere(q: string): Prisma.EmployeeWhereInput {
  const words = q.trim().split(/\s+/).filter(Boolean).slice(0, 5)
  return {
    AND: words.map((w) => ({
      OR: [
        { firstName: { contains: w, mode: ci } },
        { lastName: { contains: w, mode: ci } },
        { designation: { contains: w, mode: ci } },
        { employeeCode: { contains: w, mode: ci } },
        { department: { name: { contains: w, mode: ci } } },
      ],
    })),
  }
}

// Name suggestions while typing. Only the details every colleague already sees in the Directory.
export async function suggestPeople(orgId: string, q: string) {
  const text = q.trim()
  if (text.length < 2) return []
  const people = await prisma.employee.findMany({
    where: { orgId, status: { in: [...ACTIVE_STATUSES] }, ...searchWhere(text) },
    select: { id: true, firstName: true, lastName: true, displayName: true, designation: true },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    take: 8,
  })
  return people.map((p) => ({
    id: p.id,
    name: fullName(p),
    designation: p.designation ?? "No designation",
  }))
}

async function requireOrg(orgSlug: string, _viewer?: Viewer, roles?: Role[]) {
  const actor = await requireActor(orgSlug, roles)
  const org = await prisma.organization.findUnique({ where: { id: actor.orgId } })
  if (!org) throw new Error("Not found")
  return org
}

function scopeFilter(f: { department?: string; location?: string }): Prisma.EmployeeWhereInput {
  return {
    ...(f.department ? { department: { name: f.department } } : {}),
    ...(f.location ? { location: { name: f.location } } : {}),
  }
}

/* Live status today: on leave > checked in (office / home) > not checked in */
/**
 * Who is off today because of the weekend or a holiday. Workspace-wide days off apply to
 * everyone; a location's holiday only to people at that location. Optional holidays don't count.
 */
export async function daysOffToday(orgId: string, today: Date) {
  const cal = await loadCalendar(orgId, today, today)
  const wide = contextFor(cal, null)
  const everyone = dayOff(wide, today)
  const byLocation = new Map<string, string>()
  for (const h of cal.holidays) if (h.locationId && !h.isOptional) byLocation.set(h.locationId, h.name)
  return {
    everyone,
    locationIds: [...byLocation.keys()],
    // Why this person is off today, or null when it is a working day for them
    reason(locationId: string | null): string | null {
      if (everyone) return everyone.kind === "weekend" ? "Weekend" : `Holiday: ${everyone.name}`
      const name = locationId ? byLocation.get(locationId) : undefined
      return name ? `Holiday: ${name}` : null
    },
  }
}

export { onLeaveTodayWhere }

export async function liveStatus(orgId: string, today: Date) {
  const [leaves, att, off] = await Promise.all([
    prisma.leaveRequest.findMany({
      where: onLeaveTodayWhere(orgId, today),
      select: { employeeId: true, toDate: true },
    }),
    prisma.attendanceRecord.findMany({
      where: { orgId, date: today },
      select: { employeeId: true, checkIn: true, status: true },
    }),
    daysOffToday(orgId, today),
  ])
  // Locations only matter when some location has a holiday today
  const atHolidayLocation = new Map<string, string | null>()
  if (!off.everyone && off.locationIds.length > 0) {
    const emps = await prisma.employee.findMany({
      where: { orgId, locationId: { in: off.locationIds } },
      select: { id: true, locationId: true },
    })
    for (const e of emps) atHolidayLocation.set(e.id, e.locationId)
  }
  const leaveUntil = new Map<string, Date>()
  for (const l of leaves) {
    const cur = leaveUntil.get(l.employeeId)
    if (!cur || l.toDate > cur) leaveUntil.set(l.employeeId, l.toDate)
  }
  const attMap = new Map(att.map((a) => [a.employeeId, a] as const))

  return (id: string): { status: LiveStatus; label: string } => {
    const until = leaveUntil.get(id)
    if (until) {
      const day = until.toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" })
      return { status: "leave", label: `On leave until ${day}` }
    }
    const a = attMap.get(id)
    if (a?.checkIn) {
      return a.status === WFH_STATUS
        ? { status: "wfh", label: "Work from home" }
        : { status: "office", label: "Work from office" }
    }
    const reason = off.reason(off.everyone ? null : (atHolidayLocation.get(id) ?? null))
    if (reason) return { status: "off", label: reason }
    return { status: "pending", label: "Yet to check in" }
  }
}

/* Pending leave that overlaps someone else's leave in the same department */
export async function clashMap(
  orgId: string,
  today: Date,
  pending: { id: string; employeeId: string; fromDate: Date; toDate: Date; employee: { departmentId: string | null } }[]
) {
  const others = await prisma.leaveRequest.findMany({
    where: { orgId, status: { in: ["PENDING", "APPROVED", "AUTO_APPROVED"] }, toDate: { gte: today } },
    include: { employee: { select: { firstName: true, lastName: true, displayName: true, departmentId: true } } },
  })
  const result = new Map<string, string>()
  for (const p of pending) {
    if (!p.employee.departmentId) continue
    const hit = others.find(
      (o) =>
        o.employeeId !== p.employeeId &&
        o.employee.departmentId === p.employee.departmentId &&
        o.fromDate <= p.toDate &&
        o.toDate >= p.fromDate
    )
    if (hit) result.set(p.id, fullName(hit.employee))
  }
  return result
}

/* ---------------- Directory ---------------- */

export type PersonCard = {
  id: string
  code: string
  name: string
  initials: string
  image: string | null
  designation: string
  department: string
  location: string
  status: LiveStatus
  statusLabel: string
}

export async function getDirectory(
  orgSlug: string,
  viewer: Viewer,
  f: { q?: string; view?: string; department?: string; location?: string; status?: string },
  // limit: most rows read from the database. show: how many matching people to send back (paging).
  opts: { limit?: number; show?: number } = {}
) {
  const org = await requireOrg(orgSlug, viewer)
  const today = await todayFor(org.id)
  const ex = f.view === "ex"

  const where: Prisma.EmployeeWhereInput = {
    orgId: org.id,
    status: ex ? "SEPARATED" : { in: [...ACTIVE_STATUSES] },
    ...scopeFilter(f),
    ...(f.q ? searchWhere(f.q) : {}),
  }

  const [people, statusOf, depts, locs, exCount, activeCount, dept, perDept] = await Promise.all([
    prisma.employee.findMany({
      where,
      include: { department: { select: { name: true } }, location: { select: { name: true } }, user: { select: { image: true } } },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
      take: opts.limit ?? 5000,
    }),
    liveStatus(org.id, today),
    prisma.department.findMany({ where: { orgId: org.id }, select: { id: true, name: true } }),
    prisma.location.findMany({ where: { orgId: org.id }, select: { name: true } }),
    prisma.employee.count({ where: { orgId: org.id, status: "SEPARATED" } }),
    prisma.employee.count({ where: { orgId: org.id, status: { in: [...ACTIVE_STATUSES] } } }),
    // The chosen department and its head, for the header bar
    f.department
      ? prisma.department.findFirst({
          where: { orgId: org.id, name: f.department },
          select: {
            name: true,
            head: { select: { id: true, firstName: true, lastName: true, displayName: true, employeeCode: true, designation: true, user: { select: { image: true } } } },
          },
        })
      : Promise.resolve(null),
    // Active people per department, whatever filter is on (for the sidebar)
    prisma.employee.groupBy({
      by: ["departmentId"],
      where: { orgId: org.id, status: ex ? "SEPARATED" : { in: [...ACTIVE_STATUSES] } },
      _count: { _all: true },
    }),
  ])

  const fmtDay = await shortDay()
  const all: PersonCard[] = people.map((p) => {
    const live = ex
      ? { status: "exited" as LiveStatus, label: p.exitDate ? `Left ${fmtDay(p.exitDate)}` : "Former employee" }
      : statusOf(p.id)
    return {
      id: p.id,
      code: p.employeeCode,
      name: fullName(p),
      initials: `${p.firstName[0] ?? ""}${p.lastName[0] ?? ""}`.toUpperCase(),
      image: p.user.image,
      designation: p.designation ?? "No designation",
      department: p.department?.name ?? "No department",
      location: p.location?.name ?? "No location",
      status: live.status,
      statusLabel: live.label,
    }
  })

  const pendingCount = all.filter((c) => c.status === "pending").length
  // How many people have each live status (before any status filter), for the filter chips
  const statusCounts: Partial<Record<LiveStatus, number>> = {}
  for (const card of all) statusCounts[card.status] = (statusCounts[card.status] ?? 0) + 1
  const matching = f.status && !ex ? all.filter((c) => c.status === f.status) : all
  const cards = opts.show ? matching.slice(0, opts.show) : matching

  return {
    cards,
    total: matching.length,
    hasMore: cards.length < matching.length,
    pendingCount,
    statusCounts,
    activeCount,
    exCount,
    department: dept
      ? {
          name: dept.name,
          head: dept.head
            ? {
                id: dept.head.id,
                name: fullName(dept.head),
                code: dept.head.employeeCode,
                initials: `${dept.head.firstName[0] ?? ""}${dept.head.lastName[0] ?? ""}`.toUpperCase(),
                image: dept.head.user.image,
              }
            : null,
        }
      : null,
    departments: depts.map((d) => d.name).sort(),
    departmentCounts: perDept
      .map((g) => ({ name: depts.find((d) => d.id === g.departmentId)?.name ?? "No department", count: g._count._all }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    locations: locs.map((l) => l.name).sort(),
  }
}

/* ---------------- Approvals ---------------- */

export type ApprovalRow = ApproveInput & {
  employeeName: string
  employeeImage: string | null
  request: string
  details: string
  safe: boolean
  checkLabel: string
  waiting: string // "Waiting 4 days"
  overdue: boolean // waiting longer than the workspace's reminder days
}

// The Approvals page lists up to this many of each kind
export const APPROVAL_PAGE_LIMIT = 50

/**
 * The requests this person may approve, as rows for the Approvals page. Who sees what is decided
 * by the workspace's approval routing (server/approvals.ts), the same rule the actions check.
 * The page is "not found" for someone who is not HR and has nobody reporting to them.
 */
export async function getApprovalRows(orgSlug: string, viewer: Viewer, type?: string) {
  const actor = await requireActor(orgSlug)
  const org = await prisma.organization.findUnique({ where: { id: actor.orgId } })
  if (!org) throw new Error("Not found")
  const now = new Date()
  const { routing, pending, mine } = await approvalsFor(actor, now)
  if (!canSeeApprovals(routing, actor)) throw new Error("Not found")
  // Reminders go out when anyone with approvals opens this page or Home
  await remindOverdue(org.id, org.slug, routing, pending, now)

  const today = await todayFor(org.id)
  const ids = (list: { id: string }[]) => list.slice(0, APPROVAL_PAGE_LIMIT).map((p) => p.id)

  const [leaves, sheets] = await Promise.all([
    prisma.leaveRequest.findMany({
      where: { orgId: org.id, status: "PENDING", id: { in: ids(mine.leave) } },
      include: { employee: { include: { user: { select: { image: true } } } }, leaveType: { select: { name: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.timesheet.findMany({
      where: { orgId: org.id, status: SUBMITTED, id: { in: ids(mine.timesheet) } },
      include: { employee: { include: { user: { select: { image: true } } } } },
      orderBy: { updatedAt: "asc" },
    }),
  ])
  const waitingLabel = (since: Date) => {
    const d = daysWaiting(since, now)
    return { waiting: d === 0 ? "Sent today" : `Waiting ${d} day${d === 1 ? "" : "s"}`, overdue: d > routing.reminderDays }
  }

  const [clashes, leftAfter] = await Promise.all([
    clashMap(org.id, today, leaves),
    leftAfterPending(prisma, org.id, leaves),
  ])

  const fmtDay = await shortDay()
  const rows: ApprovalRow[] = []

  for (const t of sheets) {
    // Breaks are part of a day, so it may be somewhat longer than the schedule
    const [expected, most] = t.day ? [WEEKLY_HOURS / 5, MAX_DAY_HOURS] : [WEEKLY_HOURS, WEEKLY_HOURS]
    const minutes = Math.round(t.totalHours * 60)
    const diff = minutes < expected * 60 ? minutes - expected * 60 : Math.max(0, minutes - most * 60)
    const safe = diff === 0
    rows.push({
      kind: "Timesheet",
      id: t.id,
      seen: t.updatedAt.toISOString(),
      employeeName: fullName(t.employee),
      employeeImage: t.employee.user.image,
      request: t.day ? `Timesheet, ${fmtDay(t.day)}` : `Timesheet, week of ${fmtDay(t.weekStart)}`,
      details: safe
        ? `${duration(minutes)} hrs`
        : diff < 0 ? `${duration(minutes)} hrs, ${duration(-diff)} under schedule` : `${duration(minutes)} hrs, ${duration(diff)} more than ${most} hours`,
      safe,
      checkLabel: safe ? "Safe to approve" : "Check hours",
      ...waitingLabel(t.updatedAt),
    })
  }

  for (const l of leaves) {
    const left = leftAfter.get(l.id) ?? null
    const clash = clashes.get(l.id)
    const range =
      l.fromDate.getTime() === l.toDate.getTime()
        ? fmtDay(l.fromDate)
        : `${fmtDay(l.fromDate)} to ${fmtDay(l.toDate)}`

    let details = range
    let safe = true
    let checkLabel = "Safe to approve"
    if (left !== null) details += left < 0 ? `, ${-left} days more than the balance` : `, ${left} days left after`
    if (clash) {
      details += `, clashes with ${clash}`
      safe = false
      checkLabel = "Team clash"
    } else if (left !== null && left < 0) {
      safe = false
      checkLabel = "Not enough balance"
    }
    rows.push({
      kind: "Leave",
      id: l.id,
      employeeName: fullName(l.employee),
      employeeImage: l.employee.user.image,
      request: `${l.leaveType.name}, ${l.days} day${l.days === 1 ? "" : "s"}`,
      details,
      safe,
      checkLabel,
      ...waitingLabel(l.createdAt),
    })
  }

  return type === "Leave" || type === "Timesheet" ? rows.filter((r) => r.kind === type) : rows
}

/* ---------------- Reports (team space) ---------------- */

function tenure(from: Date | null, to: Date | null) {
  if (!from || !to) return "-"
  const months = Math.max(
    0,
    (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + (to.getUTCMonth() - from.getUTCMonth())
  )
  if (months < 1) return "< 1 mo"
  if (months < 12) return `${months} mo`
  return `${Math.floor(months / 12)} yr`
}

export async function getTeamReport(
  orgSlug: string,
  viewer: Viewer,
  f: { department?: string; location?: string }
) {
  const org = await requireOrg(orgSlug, viewer, ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER", "MANAGER"])
  const today = await todayFor(org.id)
  const yearAgo = new Date(today.getTime() - 365 * DAY)
  const scope = scopeFilter(f)
  const empWhere: Prisma.EmployeeWhereInput = { orgId: org.id, status: { in: [...ACTIVE_STATUSES] }, ...scope }

  const [emps, statusOf, stuckSheets, pendingLeaves, exits, depts, locs] = await Promise.all([
    prisma.employee.findMany({
      where: empWhere,
      select: { id: true, location: { select: { name: true } } },
    }),
    liveStatus(org.id, today),
    prisma.timesheet.count({ where: { orgId: org.id, status: SUBMITTED, employee: empWhere } }),
    prisma.leaveRequest.findMany({
      where: { orgId: org.id, status: "PENDING", employee: empWhere },
      include: { employee: true },
    }),
    prisma.employee.findMany({
      where: { orgId: org.id, status: "SEPARATED", exitDate: { gte: yearAgo }, ...scope },
      include: { user: { select: { image: true } } },
      orderBy: { exitDate: "desc" },
    }),
    prisma.department.findMany({ where: { orgId: org.id }, select: { name: true } }),
    prisma.location.findMany({ where: { orgId: org.id }, select: { name: true } }),
  ])

  const clashes = await clashMap(org.id, today, pendingLeaves)

  const availability = { office: 0, wfh: 0, pending: 0, leave: 0 }
  const byLocation = new Map<string, number>()
  for (const e of emps) {
    const s = statusOf(e.id).status
    if (s === "office" || s === "wfh" || s === "pending" || s === "leave") availability[s]++
    const loc = e.location?.name ?? "No location"
    byLocation.set(loc, (byLocation.get(loc) ?? 0) + 1)
  }

  const fmtDay = await shortDay()
  const alerts: string[] = []
  if (availability.pending > 0) alerts.push(`${availability.pending} yet to check in`)
  if (stuckSheets > 0) alerts.push(`${stuckSheets} timesheet${stuckSheets === 1 ? "" : "s"} waiting for approval`)
  if (clashes.size > 0) alerts.push(`${clashes.size} leave request${clashes.size === 1 ? "" : "s"} clash with teammates`)
  if (exits.length > 0) alerts.push(`${exits.length} exit${exits.length === 1 ? "" : "s"} in 12 months`)

  return {
    title: f.department ?? "All teams",
    total: emps.length,
    availability,
    locations: [...byLocation.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count),
    alerts,
    exits: exits.slice(0, 5).map((e) => ({
      name: fullName(e),
      image: e.user.image,
      date: e.exitDate ? fmtDay(e.exitDate) : "-",
      tenure: tenure(e.joinDate, e.exitDate),
    })),
    departments: depts.map((d) => d.name).sort(),
    locationNames: locs.map((l) => l.name).sort(),
  }
}

/* ---------------- Org chart ---------------- */

export type OrgCard = {
  id: string
  name: string
  image: string | null
  designation: string
  department: string
  location: string
  status: LiveStatus
  statusLabel: string
  size: number // everyone under this person, at any depth
  direct: number // people reporting straight to this person
}

export type OrgColumn = { title: string; selectedId: string | null; cards: OrgCard[] }

/** A person with everyone reporting to them, for the full org tree. */
export type OrgNode = OrgCard & { children: OrgNode[] }

export async function getOrgChart(
  orgSlug: string,
  viewer: Viewer,
  sel: { root?: string; path?: string }
) {
  const org = await requireOrg(orgSlug, viewer)
  const today = await todayFor(org.id)

  const [emps, statusOf] = await Promise.all([
    prisma.employee.findMany({
      where: { orgId: org.id, status: { in: [...ACTIVE_STATUSES] } },
      select: {
        id: true, firstName: true, lastName: true, displayName: true,
        designation: true, managerId: true,
        department: { select: { name: true } },
        location: { select: { name: true } },
        user: { select: { image: true } },
      },
    }),
    liveStatus(org.id, today),
  ])

  const byId = new Map(emps.map((e) => [e.id, e] as const))
  const kids = new Map<string, typeof emps>()
  for (const e of emps) {
    if (e.managerId && byId.has(e.managerId)) {
      const arr = kids.get(e.managerId) ?? []
      arr.push(e)
      kids.set(e.managerId, arr)
    }
  }

  // people under someone, at any depth (depth guard protects against loops)
  const size = (id: string, depth = 0): number =>
    depth > 20 ? 0 : (kids.get(id) ?? []).reduce((n, k) => n + 1 + size(k.id, depth + 1), 0)

  const toCard = (e: (typeof emps)[number]): OrgCard => {
    const s = statusOf(e.id)
    return {
      id: e.id,
      name: fullName(e),
      image: e.user.image,
      designation: e.designation ?? "No designation",
      department: e.department?.name ?? "",
      location: e.location?.name ?? "",
      status: s.status,
      statusLabel: s.label,
      size: size(e.id),
      direct: (kids.get(e.id) ?? []).length,
    }
  }
  const sorted = (list: typeof emps) =>
    list.map(toCard).sort((a, b) => b.size - a.size || a.name.localeCompare(b.name))

  const roots = sorted(emps.filter((e) => !e.managerId || !byId.has(e.managerId)))
  const root = roots.find((r) => r.id === sel.root) ?? roots[0] ?? null
  // The whole organisation, top people first (depth guard protects against loops)
  const nodeOf = (c: OrgCard, depth = 0): OrgNode => ({ ...c, children: depth > 20 ? [] : sorted(kids.get(c.id) ?? []).map((k) => nodeOf(k, depth + 1)) })
  const tree = roots.map((r) => nodeOf(r))

  if (!root) {
    return {
      root: null,
      columns: [] as OrgColumn[],
      path: [] as string[],
      summary: "No employees yet.",
      otherRoots: [] as OrgCard[],
      tree,
    }
  }

  // The chosen chain of people, each one must report to the one before it
  const wanted = (sel.path ?? "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 12)
  const path: string[] = []
  let parent = root.id
  for (const id of wanted) {
    const child = (kids.get(parent) ?? []).find((k) => k.id === id)
    if (!child) break
    path.push(id)
    parent = id
  }
  // Nothing chosen yet: open the first manager who has a team (path=top keeps the top person open instead)
  if (path.length === 0 && sel.path !== "top") {
    const first = sorted(kids.get(root.id) ?? []).find((r) => r.size > 0)
    if (first) path.push(first.id)
  }

  // One column for the top person, then one for every level of the chain
  const columns: OrgColumn[] = [{ title: "Top", selectedId: root.id, cards: [root] }]
  let current = root.id
  let currentName = root.name
  for (let i = 0; i <= path.length; i++) {
    columns.push({
      title: i === 0 ? "Direct reports" : `${currentName}'s team`,
      selectedId: path[i] ?? null,
      cards: sorted(kids.get(current) ?? []),
    })
    if (i < path.length) {
      current = path[i]
      currentName = fullName(byId.get(path[i])!)
    }
  }

  const last = columns[columns.length - 1]
  const onLeave = last.cards.filter((m) => m.status === "leave")
  const summary =
    path.length === 0
      ? `${root.name} has ${last.cards.length} direct report${last.cards.length === 1 ? "" : "s"}.`
      : onLeave.length > 0
        ? `${onLeave.length} ${onLeave.length === 1 ? "person" : "people"} in ${currentName}'s team ${onLeave.length === 1 ? "is" : "are"} on leave today: ${onLeave.map((m) => m.name).join(", ")}.`
        : `Nobody in ${currentName}'s team is on leave today.`

  return {
    root,
    columns,
    path,
    summary,
    otherRoots: roots.filter((r) => r.id !== root.id),
    tree,
    // The next level down for each person in the shown team (for "expand" on their card)
    teamOf: Object.fromEntries(last.cards.map((m) => [m.id, sorted(kids.get(m.id) ?? [])])) as Record<string, OrgCard[]>,
  }
}