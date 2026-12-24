import "server-only"
import { workAsOn, type WorkAs } from "@/server/work-mode"
import { unscopedPrisma } from "@/lib/prisma"
import { orgToday, DAY_MS } from "@/lib/dates"
import { employeeContext, dayOff } from "@/lib/holidays"
import { balancesFor, available, entitled } from "@/lib/leave-balances"
import { parseShift, type Shift } from "@/lib/shift"
import { daysToSend, weekTotals } from "@/server/work-totals"

/** How someone's day is going, for the coloured status line under their name. */
export type DayStatus = "office" | "wfh" | "leave" | "pending" | "off" | "done"

export type SpacePerson = { id: string; code: string; name: string; image: string | null; designation: string | null; status: DayStatus }

export type SpaceDay = {
  date: string
  kind: "worked" | "off" | "leave" | "missed" | "today" | "future"
  label: string | null // "Weekend", holiday name, "On leave"
  checkIn: string | null
  checkOut: string | null
  hours: number | null
  mode: string | null
}

export type MySpace = {
  me: {
    id: string
    code: string
    name: string
    image: string | null
    designation: string | null
    email: string
    phone: string | null
    personalEmail: string | null
    department: string | null
    departmentId: string | null
    location: string | null
    workLocation: string | null
    workMode: string | null
    joinDate: string | null
    aboutMe: string | null
    employeeRole: string | null
  }
  shift: Shift
  today: { checkIn: string | null; checkOut: string | null; mode: string | null; workAs: WorkAs; status: DayStatus }
  manager: SpacePerson | null
  members: SpacePerson[]
  memberCount: number
  week: SpaceDay[]
  balances: { id: string; name: string; code: string; color: string | null; available: number; booked: number; entitled: number }[]
  timesheet: { toSend: string[]; minutes: number } // days not sent yet, and the work of this week
  courses: { id: string; title: string; progress: number; url: string | null; due: string | null }[]
  holidays: { id: string; name: string; date: string; optional: boolean }[]
}

const nameOf = (e: { firstName: string; lastName: string; displayName: string | null }) =>
  e.displayName || `${e.firstName} ${e.lastName}`.trim()

/** Everything the Overview needs for one employee, scoped to their organisation. */
export async function getMySpace(orgId: string, employeeId: string, timezone: string): Promise<MySpace | null> {
  const today = orgToday(timezone)
  const monday = new Date(today.getTime() - ((today.getUTCDay() + 6) % 7) * DAY_MS)
  const sunday = new Date(monday.getTime() + 6 * DAY_MS)
  const person = { id: true, employeeCode: true, firstName: true, lastName: true, displayName: true, designation: true, user: { select: { image: true } } }

  const me = await unscopedPrisma.employee.findFirst({
    where: { id: employeeId, orgId },
    select: {
      ...person,
      phone: true,
      personalEmail: true,
      departmentId: true,
      locationId: true,
      workLocation: true,
      workMode: true,
      shiftTimings: true,
      joinDate: true,
      aboutMe: true,
      employeeRole: true,
      user: { select: { email: true, image: true } },
      department: { select: { name: true } },
      location: { select: { name: true } },
      manager: { select: person },
    },
  })
  if (!me) return null

  const memberWhere = me.departmentId
    ? { orgId, departmentId: me.departmentId, status: "ACTIVE" as const, id: { not: me.id } }
    : null

  const [members, memberCount, week, calendar, balances, [sheet], toSend, enrollments, holidays] = await Promise.all([
    memberWhere
      ? unscopedPrisma.employee.findMany({ where: memberWhere, select: person, orderBy: { firstName: "asc" }, take: 4 })
      : Promise.resolve([]),
    memberWhere ? unscopedPrisma.employee.count({ where: memberWhere }) : Promise.resolve(0),
    unscopedPrisma.attendanceRecord.findMany({
      where: { orgId, employeeId, date: { gte: monday, lte: sunday } },
      select: { date: true, checkIn: true, checkOut: true, hoursWorked: true, status: true },
    }),
    employeeContext(orgId, employeeId, monday, sunday),
    balancesFor(orgId, employeeId, today.getUTCFullYear()),
    weekTotals(orgId, employeeId, [monday]),
    daysToSend(orgId, employeeId, today),
    // Courses I still have to finish
    unscopedPrisma.courseEnrollment.findMany({
      where: { orgId, employeeId, completedAt: null, status: { not: "completed" }, course: { isActive: true } },
      select: { id: true, progress: true, dueDate: true, course: { select: { title: true, url: true } } },
      orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
      take: 3,
    }),
    // Next holidays for everyone, or for my location
    unscopedPrisma.holiday.findMany({
      where: { orgId, date: { gte: today }, OR: [{ locationId: null }, ...(me.locationId ? [{ locationId: me.locationId }] : [])] },
      select: { id: true, name: true, date: true, isOptional: true },
      orderBy: { date: "asc" },
      take: 4,
    }),
  ])

  // Today's status for me, my manager and the people shown from my department
  const ids = [me.id, ...(me.manager ? [me.manager.id] : []), ...members.map((m) => m.id)]
  const [todayRecords, leaveToday, plannedWorkAs] = await Promise.all([
    unscopedPrisma.attendanceRecord.findMany({
      where: { orgId, employeeId: { in: ids }, date: today },
      select: { employeeId: true, checkIn: true, checkOut: true, status: true },
    }),
    unscopedPrisma.leaveRequest.findMany({
      where: { orgId, employeeId: { in: ids }, status: { in: ["APPROVED", "AUTO_APPROVED"] }, fromDate: { lte: today }, toDate: { gte: today } },
      select: { employeeId: true, fromDate: true, toDate: true },
    }),
    workAsOn(orgId, me.id, today),
  ])
  const off = dayOff(calendar, today)
  const statusOf = (id: string): DayStatus => {
    const r = todayRecords.find((x) => x.employeeId === id)
    if (r?.checkIn) return r.checkOut ? "done" : r.status === "wfh" ? "wfh" : "office"
    if (leaveToday.some((l) => l.employeeId === id)) return "leave"
    return off ? "off" : "pending"
  }
  const toPerson = (e: typeof members[number]): SpacePerson => ({
    id: e.id,
    code: e.employeeCode,
    name: nameOf(e),
    image: e.user.image,
    designation: e.designation,
    status: statusOf(e.id),
  })

  // My week, Monday to Sunday
  const myLeave = await unscopedPrisma.leaveRequest.findMany({
    where: { orgId, employeeId, status: { in: ["APPROVED", "AUTO_APPROVED"] }, fromDate: { lte: sunday }, toDate: { gte: monday } },
    select: { fromDate: true, toDate: true },
  })
  const days: SpaceDay[] = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday.getTime() + i * DAY_MS)
    const t = d.getTime()
    const rec = week.find((r) => r.date.getTime() === t)
    const o = dayOff(calendar, d)
    const leave = myLeave.some((l) => l.fromDate.getTime() <= t && l.toDate.getTime() >= t)
    let kind: SpaceDay["kind"]
    if (rec?.checkIn) kind = "worked"
    else if (o) kind = "off"
    else if (leave) kind = "leave"
    else if (t > today.getTime()) kind = "future"
    else if (t === today.getTime()) kind = "today"
    else kind = "missed"
    return {
      date: d.toISOString().slice(0, 10),
      kind,
      label: o ? (o.kind === "holiday" ? o.name : "Weekend") : leave ? "On leave" : null,
      checkIn: rec?.checkIn?.toISOString() ?? null,
      checkOut: rec?.checkOut?.toISOString() ?? null,
      hours: rec?.hoursWorked ?? null,
      mode: rec?.status ?? null,
    }
  })

  const mine = todayRecords.find((r) => r.employeeId === me.id)

  return {
    me: {
      id: me.id,
      code: me.employeeCode,
      name: nameOf(me),
      image: me.user.image,
      designation: me.designation,
      email: me.user.email,
      phone: me.phone,
      personalEmail: me.personalEmail,
      department: me.department?.name ?? null,
      departmentId: me.departmentId,
      location: me.location?.name ?? null,
      workLocation: me.workLocation,
      workMode: me.workMode,
      joinDate: me.joinDate ? me.joinDate.toISOString().slice(0, 10) : null,
      aboutMe: me.aboutMe,
      employeeRole: me.employeeRole,
    },
    shift: parseShift(me.shiftTimings),
    today: {
      checkIn: mine?.checkIn?.toISOString() ?? null,
      checkOut: mine?.checkOut?.toISOString() ?? null,
      mode: mine?.status ?? null,
      // what a check-in records: decided by the backend, or what was recorded already
      workAs: mine?.checkIn ? (mine.status === "wfh" ? "wfh" : "office") : plannedWorkAs,
      status: statusOf(me.id),
    },
    manager: me.manager ? toPerson(me.manager) : null,
    members: members.map(toPerson),
    memberCount,
    week: days,
    balances: balances
      .filter((b) => b.isActive)
      .map((b) => ({
        id: b.leaveTypeId,
        name: b.name,
        code: b.code,
        color: b.color,
        available: available(b),
        booked: b.used + b.pending,
        entitled: entitled(b),
      })),
    timesheet: { toSend, minutes: sheet.minutes },
    courses: enrollments.map((e) => ({
      id: e.id,
      title: e.course.title,
      progress: Math.round(e.progress),
      url: e.course.url,
      due: e.dueDate ? e.dueDate.toISOString().slice(0, 10) : null,
    })),
    holidays: holidays.map((h) => ({ id: h.id, name: h.name, date: h.date.toISOString().slice(0, 10), optional: h.isOptional })),
  }
}
