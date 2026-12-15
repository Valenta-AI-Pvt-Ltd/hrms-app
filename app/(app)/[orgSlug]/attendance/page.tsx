import { getDisplay } from "@/lib/preferences"
import { notFound } from "next/navigation"
import { unscopedPrisma } from "@/lib/prisma"
import { requireActor } from "@/lib/access"
import { AttendancePanel, type AttendanceView } from "@/components/attendance/attendance-panel"
import { getOrgSettings } from "@/lib/settings"
import { orgToday } from "@/lib/dates"
import { employeeContext, dayOff } from "@/lib/holidays"
import { parseShift } from "@/lib/shift"

export const metadata = { title: "Attendance" }

const DAY = 86400000
const VIEWS: AttendanceView[] = ["timeline", "table", "calendar"]

/** "2026-12-08" as a UTC date, or null when it isn't a real day. */
function parseDay(s: string | string[] | undefined): Date | null {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
  const d = new Date(s + "T00:00:00Z")
  return Number.isNaN(d.getTime()) ? null : d
}

export default async function AttendancePage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>
  searchParams: Promise<{ view?: string; at?: string }>
}) {
  const { orgSlug } = await params
  const sp = await searchParams

  let actor
  try {
    actor = await requireActor(orgSlug)
  } catch {
    notFound()
  }

  if (!actor.employeeId) {
    return <p className="py-20 text-center text-gray-500">No employee record found for your account.</p>
  }

  const { timezone } = await getOrgSettings(actor.orgId)
  const today = orgToday(timezone)
  const mondayIndex = (today.getUTCDay() + 6) % 7          // Monday = 0
  const start = new Date(today.getTime() - (mondayIndex + 21) * DAY)  // four week rows, last row is this week

  // The period the user is looking at: a Monday-to-Sunday week, or a whole month for the calendar
  const view: AttendanceView = VIEWS.includes(sp.view as AttendanceView) ? (sp.view as AttendanceView) : "timeline"
  let at = parseDay(sp.at) ?? today
  if (Math.abs(at.getTime() - today.getTime()) > 400 * DAY) at = today
  let periodFrom: Date
  let periodTo: Date
  if (view === "calendar") {
    periodFrom = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), 1))
    periodTo = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 0))
  } else {
    periodFrom = new Date(at.getTime() - ((at.getUTCDay() + 6) % 7) * DAY)
    periodTo = new Date(periodFrom.getTime() + 6 * DAY)
  }

  const from = new Date(Math.min(start.getTime(), periodFrom.getTime()))
  const to = new Date(Math.max(today.getTime(), periodTo.getTime()))

  const [records, leaves, calendar, me] = await Promise.all([
    unscopedPrisma.attendanceRecord.findMany({
      where: { orgId: actor.orgId, employeeId: actor.employeeId, date: { gte: from, lte: to } },
    }),
    unscopedPrisma.leaveRequest.findMany({
      where: {
        orgId: actor.orgId,
        employeeId: actor.employeeId,
        status: { in: ["APPROVED", "AUTO_APPROVED"] },
        fromDate: { lte: to },
        toDate: { gte: from },
      },
      select: { fromDate: true, toDate: true },
    }),
    // Weekend days from settings, holidays for this person's location and workspace-wide ones
    employeeContext(actor.orgId, actor.employeeId, from, to),
    unscopedPrisma.employee.findFirst({ where: { id: actor.employeeId, orgId: actor.orgId }, select: { shiftTimings: true } }),
  ])

  const byDate = new Map(records.map((r) => [r.date.getTime(), r]))

  function dayAt(d: Date) {
    const t = d.getTime()
    const off = dayOff(calendar, d)
    const rec = byDate.get(t)
    const onLeave = leaves.some((l) => l.fromDate.getTime() <= t && l.toDate.getTime() >= t)

    let kind: string
    if (t > today.getTime()) kind = "future"
    else if (off && !rec?.checkIn) kind = off.kind
    else if (rec?.checkIn) kind = rec.status === "wfh" ? "wfh" : "present"
    else if (onLeave) kind = "leave"
    else if (t === today.getTime()) kind = "today"
    else kind = "missed"

    const label = off?.kind === "holiday" ? off.name : calendar.optional.get(d.toISOString().slice(0, 10))
    return {
      date: d.toISOString().slice(0, 10),
      num: d.getUTCDate(),
      kind,
      label,
      off: off?.kind ?? (onLeave ? "leave" : null),
      checkIn: rec?.checkIn ? rec.checkIn.toISOString() : null,
      checkOut: rec?.checkOut ? rec.checkOut.toISOString() : null,
      hours: rec?.hoursWorked ?? null,
    }
  }

  const days = Array.from({ length: 28 }, (_, i) => dayAt(new Date(start.getTime() + i * DAY)))
  const present = days.filter((d) => d.kind === "present").length
  const wfh = days.filter((d) => d.kind === "wfh").length
  const missed = days.filter((d) => d.kind === "missed").length

  const periodLength = Math.round((periodTo.getTime() - periodFrom.getTime()) / DAY) + 1
  const period = Array.from({ length: periodLength }, (_, i) => dayAt(new Date(periodFrom.getTime() + i * DAY)))

  const rec = byDate.get(today.getTime())

  return (
    <AttendancePanel
      orgSlug={orgSlug}
      todayLabel={(await getDisplay()).day(today, { weekday: "long", day: "2-digit", month: "short" })}
      todayIso={today.toISOString().slice(0, 10)}
      checkInAt={rec?.checkIn ? rec.checkIn.toISOString() : null}
      checkOutAt={rec?.checkOut ? rec.checkOut.toISOString() : null}
      mode={rec?.status ?? null}
      hours={rec?.hoursWorked ?? null}
      days={days}
      present={present}
      wfh={wfh}
      missed={missed}
      shift={parseShift(me?.shiftTimings)}
      view={view}
      at={at.toISOString().slice(0, 10)}
      period={period}
    />
  )
}
