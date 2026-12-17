import { unscopedPrisma as prisma } from "@/lib/prisma"
import { daysOffToday } from "@/server/employees-people"
import { approvalsFor } from "@/server/approvals"
import type { ApproveInput } from "@/server/actions/dashboard"
import { recentJoiners, upcomingBirthdays } from "@/lib/celebrations"
import { requireActor } from "@/lib/access"
import type { Prisma } from "@prisma/client"
import { getOrgSettings } from "@/lib/settings"
import { SHORT_DATE } from "@/lib/display"
import { getDisplay } from "@/lib/preferences"
import { orgMonthStart, orgToday } from "@/lib/dates"

const WFH_STATUS = "wfh"
const SUBMITTED = "submitted"

export type DashboardData = {
  headcount: number
  newThisMonth: number
  workingToday: number
  workingFromHome: number
  onLeave: number
  onLeaveInMyTeam: number
  yetToCheckIn: number
  asOf: string
  approvals: (ApproveInput & { employeeName: string; employeeImage: string | null; detail: string })[]
  headcountByDepartment: { name: string; count: number }[]
  celebrations: { birthdays: string[]; newHires: string[] }
  departments: string[]
  locations: string[]
}

const nameOf = (e: { firstName: string; lastName: string; displayName: string | null }) =>
  e.displayName ?? `${e.firstName} ${e.lastName}`

export async function getEmployeesDashboard(
  orgSlug: string,
  filters: { department?: string; location?: string }
): Promise<DashboardData> {
  // Who is asking, and which workspace they belong to, comes from the database
  const actor = await requireActor(orgSlug)
  const org = await prisma.organization.findUnique({ where: { id: actor.orgId } })
  if (!org) throw new Error("Not found")

  // The same routing as the Approvals page: only requests this person may act on
  const { mine } = await approvalsFor(actor)
  const leaveIds = mine.leave.slice(0, 10).map((p) => p.id)
  const sheetIds = mine.timesheet.slice(0, 10).map((p) => p.id)

  const { timezone } = await getOrgSettings(org.id)
  const now = new Date()
  const today = orgToday(timezone, now)
  const monthStart = orgMonthStart(timezone, now)

  const empWhere: Prisma.EmployeeWhereInput = {
    orgId: org.id,
    status: { in: ["ACTIVE", "ON_LEAVE", "NOTICE_PERIOD"] },
    ...(filters.department && { department: { name: filters.department } }),
    ...(filters.location && { location: { name: filters.location } }),
  }

  const me = actor.employeeId ? { id: actor.employeeId } : null

  const onLeaveWhere: Prisma.LeaveRequestWhereInput = {
    orgId: org.id,
    status: { in: ["APPROVED", "AUTO_APPROVED"] },
    fromDate: { lte: today },
    toDate: { gte: today },
    employee: empWhere,
  }

  // Nobody is "yet to check in" on their weekend or a holiday (theirs or the whole workspace's)
  const off = await daysOffToday(org.id, today)
  const yetToCheckInP = off.everyone
    ? Promise.resolve(0)
    : prisma.employee.count({
        where: {
          AND: [
            empWhere,
            off.locationIds.length > 0
              ? { OR: [{ locationId: null }, { locationId: { notIn: off.locationIds } }] }
              : {},
            { attendance: { none: { date: today, checkIn: { not: null } } } },
            {
              leaveRequests: {
                none: { status: { in: ["APPROVED", "AUTO_APPROVED"] }, fromDate: { lte: today }, toDate: { gte: today } },
              },
            },
          ],
        },
      })

  const [
    yetToCheckIn,
    headcount, newThisMonth, checkedIn, wfh, onLeave, onLeaveTeam,
    pendingLeaves, pendingSheets, byDept, people, depts, locs,
  ] = await Promise.all([
    yetToCheckInP,
    prisma.employee.count({ where: empWhere }),
    prisma.employee.count({ where: { ...empWhere, joinDate: { gte: monthStart } } }),
    prisma.attendanceRecord.count({
      where: { orgId: org.id, date: today, checkIn: { not: null }, employee: empWhere },
    }),
    prisma.attendanceRecord.count({
      where: { orgId: org.id, date: today, status: WFH_STATUS, employee: empWhere },
    }),
    prisma.leaveRequest.count({ where: onLeaveWhere }),
    me
      ? prisma.leaveRequest.count({
          where: { ...onLeaveWhere, employee: { ...empWhere, managerId: me.id } },
        })
      : Promise.resolve(0),
    leaveIds.length
      ? prisma.leaveRequest.findMany({
          where: { orgId: org.id, status: "PENDING", id: { in: leaveIds } },
          include: { employee: { include: { user: { select: { image: true } } } } },
          orderBy: { createdAt: "asc" },
          take: 10,
        })
      : Promise.resolve([]),
    sheetIds.length
      ? prisma.timesheet.findMany({
          where: { orgId: org.id, status: SUBMITTED, id: { in: sheetIds } },
          include: { employee: { include: { user: { select: { image: true } } } } },
          orderBy: { createdAt: "asc" },
          take: 10,
        })
      : Promise.resolve([]),
    prisma.employee.groupBy({ by: ["departmentId"], where: empWhere, _count: { _all: true } }),
    prisma.employee.findMany({
      where: empWhere,
      select: { firstName: true, lastName: true, displayName: true, dateOfBirth: true, joinDate: true },
    }),
    prisma.department.findMany({ where: { orgId: org.id }, select: { id: true, name: true } }),
    prisma.location.findMany({ where: { orgId: org.id }, select: { name: true } }),
  ])

  const show = await getDisplay()
  const fmt = (d: Date) => show.day(d, SHORT_DATE)

  return {
    headcount,
    newThisMonth,
    workingToday: checkedIn,
    workingFromHome: wfh,
    onLeave,
    onLeaveInMyTeam: onLeaveTeam,
    yetToCheckIn,
    asOf: show.time(now),
    approvals: [
      ...pendingSheets.map((t) => ({
        id: t.id, seen: t.updatedAt.toISOString(), employeeName: nameOf(t.employee), employeeImage: t.employee.user.image, kind: "Timesheet" as const, detail: t.day ? fmt(t.day) : `week of ${fmt(t.weekStart)}`,
      })),
      ...pendingLeaves.map((l) => ({
        id: l.id, employeeName: nameOf(l.employee), employeeImage: l.employee.user.image, kind: "Leave" as const,
        detail: `${l.days} day${l.days === 1 ? "" : "s"}, ${fmt(l.fromDate)}`,
      })),
    ],
    headcountByDepartment: byDept
      .map((g) => ({
        name: depts.find((d) => d.id === g.departmentId)?.name ?? "Other departments",
        count: g._count._all,
      }))
      .sort((a, b) => b.count - a.count),
    celebrations: {
      birthdays: upcomingBirthdays(people, today).map((b) => nameOf(b.person)),
      newHires: recentJoiners(people, today).map(nameOf),
    },
    departments: depts.map((d) => d.name).sort(),
    locations: locs.map((l) => l.name).sort(),
  }
}