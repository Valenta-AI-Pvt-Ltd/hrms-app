import { SHORT_DATE } from "@/lib/display"
import { getDisplay } from "@/lib/preferences"
import { notFound } from "next/navigation"
import { unscopedPrisma } from "@/lib/prisma"
import { requireActor } from "@/lib/access"
import { TimesheetsPanel } from "@/components/timesheets/timesheets-panel"
import { TimesheetTabs, type TimesheetTab } from "@/components/timesheets/timesheet-tabs"
import { TimeLogs } from "@/components/timesheets/time-logs"
import { JobsView, ProjectsView, ScheduleView } from "@/components/timesheets/work-views"
import { getOrgSettings } from "@/lib/settings"
import { employeeContext, dayOff, isWorkingDay } from "@/lib/holidays"
import { orgToday, orgWeekStart } from "@/lib/dates"

export const metadata = { title: "Timesheets" }

const DAY = 86400000
const DAYS = 7
const NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
const TABS: TimesheetTab[] = ["logs", "timesheet", "jobs", "projects", "schedule"]

const iso = (t: number) => new Date(t).toISOString().slice(0, 10)

export default async function TimesheetsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>
  searchParams: Promise<{ week?: string; tab?: string; month?: string; view?: string }>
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

  const tab: TimesheetTab = TABS.includes(sp.tab as TimesheetTab) ? (sp.tab as TimesheetTab) : "timesheet"
  const base = `/${orgSlug}/timesheets`
  const href = (q: Record<string, string>) => `${base}?${new URLSearchParams(q).toString()}`

  const { timezone, weeklyHours } = await getOrgSettings(actor.orgId)
  const thisMonday = orgWeekStart(timezone).getTime()
  const todayT = orgToday(timezone).getTime()
  const minWeek = thisMonday - 12 * 7 * DAY
  const maxWeek = thisMonday + 7 * DAY

  // The chosen week must be a Monday inside the allowed range, otherwise use this week
  let week = thisMonday
  if (sp.week && /^\d{4}-\d{2}-\d{2}$/.test(sp.week)) {
    const t = new Date(`${sp.week}T00:00:00Z`).getTime()
    if (!isNaN(t) && new Date(t).getUTCDay() === 1 && t >= minWeek && t <= maxWeek) week = t
  }
  const monday = new Date(week)
  const show = await getDisplay()
  const weekLabel = `Week of ${show.day(monday, SHORT_DATE)} to ${show.day(new Date(week + 6 * DAY), SHORT_DATE)}`
  const todayIdx = todayT >= week && todayT < week + DAYS * DAY ? Math.round((todayT - week) / DAY) : -1

  // Month for the time log calendar, kept inside the weeks the timesheet allows
  const today = new Date(todayT)
  let month = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1))
  if (sp.month && /^\d{4}-\d{2}$/.test(sp.month)) {
    const m = new Date(`${sp.month}-01T00:00:00Z`)
    const mEnd = Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 0)
    if (!isNaN(m.getTime()) && mEnd >= minWeek && m.getTime() <= maxWeek + 6 * DAY) month = m
  }
  const monthEnd = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0))
  const monthKey = (d: Date) => d.toISOString().slice(0, 7)
  const prevMonth = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() - 1, 1))
  const nextMonth = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 1))

  const historyFrom = new Date(Math.min(minWeek, month.getTime()))
  const historyTo = new Date(Math.max(maxWeek + 6 * DAY, monthEnd.getTime()))

  const [sheet, calendar, history] = await Promise.all([
    unscopedPrisma.timesheet.findUnique({
      where: { employeeId_weekStart: { employeeId: actor.employeeId, weekStart: monday } },
      include: { entries: { orderBy: { date: "asc" } } },
    }),
    // Weekend columns follow the workspace settings; holidays are labelled and lower the hours expected
    employeeContext(actor.orgId, actor.employeeId, monday, new Date(week + 6 * DAY)),
    // Every hour logged in the range, for the time logs, jobs, projects and schedule tabs
    tab === "timesheet"
      ? Promise.resolve([])
      : unscopedPrisma.timesheetEntry.findMany({
          where: {
            orgId: actor.orgId,
            timesheet: { employeeId: actor.employeeId },
            date: { gte: historyFrom, lte: historyTo },
            hours: { gt: 0 },
          },
          select: { date: true, project: true, hours: true, timesheet: { select: { status: true } } },
          orderBy: { date: "asc" },
        }),
  ])

  // Group entries by project into Monday to Sunday columns
  const byProject = new Map<string, number[]>()
  for (const e of sheet?.entries ?? []) {
    const idx = Math.round((e.date.getTime() - week) / DAY)
    if (idx < 0 || idx >= DAYS) continue
    const key = e.project ?? "Other"
    if (!byProject.has(key)) byProject.set(key, new Array<number>(DAYS).fill(0))
    byProject.get(key)![idx] += e.hours
  }
  const initialRows = Array.from(byProject.entries()).map(([project, hours]) => ({ project, hours }))

  const status = !sheet
    ? "none"
    : sheet.status === "submitted" || sheet.status === "approved"
      ? sheet.status
      : "draft"

  const weekendIdx = Array.from({ length: DAYS }, (_, i) => i).filter((i) => calendar.weekend.has(new Date(week + i * DAY).getUTCDay()))
  const workdaysPerWeek = DAYS - weekendIdx.length
  const workdaysThisWeek = Array.from({ length: DAYS }, (_, i) => new Date(week + i * DAY)).filter((d) => isWorkingDay(calendar, d)).length
  const scheduled = workdaysPerWeek > 0 ? Math.round((weeklyHours * workdaysThisWeek) / workdaysPerWeek * 4) / 4 : 0

  const dayLabels = Array.from({ length: DAYS }, (_, i) => {
    const d = new Date(week + i * DAY)
    const off = dayOff(calendar, d)
    return `${NAMES[i]} ${d.getUTCDate()}${off?.kind === "holiday" ? ` · ${off.name}` : ""}`
  })

  const entries = history.map((e) => ({
    date: e.date.toISOString().slice(0, 10),
    project: e.project ?? "Other",
    hours: e.hours,
    submitted: e.timesheet.status === "submitted" || e.timesheet.status === "approved",
  }))
  const weekendDays = [...calendar.weekend] // 0 = Sunday

  const header = (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">Timesheets</h1>
        <p className="mt-1 text-sm text-muted">Track your time, fill in your week and send it for approval.</p>
      </div>
      <TimesheetTabs active={tab} hrefOf={(t) => (t === "timesheet" ? base : href({ tab: t }))} />
    </div>
  )

  return (
    <div className="space-y-5">
      {header}

      {tab === "timesheet" && (
        <TimesheetsPanel
          key={iso(week)}
          orgSlug={orgSlug}
          weekStart={iso(week)}
          weekLabel={weekLabel}
          dayLabels={dayLabels}
          weekendIdx={weekendIdx}
          scheduled={scheduled}
          status={status}
          initialRows={initialRows}
          todayIdx={todayIdx}
          thisWeekHref={week !== thisMonday ? base : null}
          prevHref={week > minWeek ? href({ week: iso(week - 7 * DAY) }) : null}
          nextHref={week < maxWeek ? href({ week: iso(week + 7 * DAY) }) : null}
        />
      )}

      {tab === "logs" && (
        <TimeLogs
          todayIso={iso(todayT)}
          initialView={sp.view === "calendar" ? "calendar" : "list"}
          entries={entries}
          weekendDays={weekendDays}
          monthIso={monthKey(month)}
          prevMonthHref={prevMonth.getTime() + 31 * DAY >= minWeek ? href({ tab: "logs", view: "calendar", month: monthKey(prevMonth) }) : null}
          nextMonthHref={nextMonth.getTime() <= maxWeek + 6 * DAY ? href({ tab: "logs", view: "calendar", month: monthKey(nextMonth) }) : null}
          timesheetHref={base}
        />
      )}

      {tab === "jobs" && <JobsView entries={entries} todayIso={iso(todayT)} />}

      {tab === "projects" && <ProjectsView entries={entries} todayIso={iso(todayT)} thisMonday={iso(thisMonday)} />}

      {tab === "schedule" && (
        <ScheduleView
          weekStart={iso(week)}
          weekLabel={weekLabel}
          todayIdx={todayIdx}
          weekendIdx={weekendIdx}
          entries={entries}
          prevHref={week > minWeek ? href({ tab: "schedule", week: iso(week - 7 * DAY) }) : null}
          nextHref={week < maxWeek ? href({ tab: "schedule", week: iso(week + 7 * DAY) }) : null}
        />
      )}
    </div>
  )
}
