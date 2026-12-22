import Link from "next/link"
import { notFound } from "next/navigation"
import { SHORT_DATE } from "@/lib/display"
import { getDisplay } from "@/lib/preferences"
import { requireActor } from "@/lib/access"
import { unscopedPrisma } from "@/lib/prisma"
import { TimesheetTabs, type TimesheetTab } from "@/components/timesheets/timesheet-tabs"
import { MyTimesheet } from "@/components/timesheets/my-timesheet"
import { TeamApprovals } from "@/components/timesheets/team-approvals"
import { TimeLogs } from "@/components/timesheets/time-logs"
import { Jobs } from "@/components/timesheets/jobs"
import { ProjectsView, ScheduleView } from "@/components/timesheets/work-views"
import { getOrgSettings } from "@/lib/settings"
import { DAY_MS, isoDay, orgToday, orgWeekStart } from "@/lib/dates"
import { WEEKS_BACK } from "@/lib/time-log"
import { cn } from "@/lib/utils"
import { approvalsFor, canSeeApprovals } from "@/server/approvals"
import { assignable, jobRows } from "@/server/jobs"
import { timeLogData } from "@/server/time-logs"
import { myWeek, teamApprovals } from "@/server/timesheets"
import { workBetween } from "@/server/work-totals"

export const metadata = { title: "Timesheets" }

const TABS: TimesheetTab[] = ["logs", "timesheet", "approvals", "jobs", "projects", "schedule"]

type Search = { week?: string; tab?: string; month?: string; view?: string; day?: string; id?: string }

export default async function TimesheetsPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<Search> }) {
  const { orgSlug } = await params
  const sp = await searchParams

  let actor
  try {
    actor = await requireActor(orgSlug)
  } catch {
    notFound()
  }

  const base = `/${orgSlug}/timesheets`
  const { routing, mine } = await approvalsFor(actor)
  const approves = canSeeApprovals(routing, actor)
  const wanted = TABS.find((t) => t === sp.tab) ?? "timesheet"
  if (wanted === "approvals" && !approves) notFound()
  // HR accounts without an employee record have no time of their own, but they can approve
  const tab = !actor.employeeId && approves ? "approvals" : wanted
  if (!actor.employeeId && !approves) return <p className="py-20 text-center text-gray-500">No employee record found for your account.</p>

  const me = actor.employeeId
    ? await unscopedPrisma.employee.findFirst({ where: { id: actor.employeeId, orgId: actor.orgId }, select: { firstName: true, lastName: true, displayName: true } })
    : null
  const switchTo = (href: string, label: string, on: boolean, count = 0) => (
    <Link href={href} aria-current={on ? "page" : undefined} className={cn("inline-flex h-9 items-center gap-2 rounded-full px-4 text-sm font-semibold", on ? "bg-ink text-white" : "text-ink hover:bg-page")}>
      {label}
      {count > 0 && <span className="rounded-full bg-orange-600 px-1.5 py-0.5 text-[11px] leading-none text-white">{count}</span>}
    </Link>
  )

  return (
    <div className="space-y-5">
      <div className="space-y-4 print:hidden">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm text-muted">Time{me && ` · ${me.displayName ?? `${me.firstName} ${me.lastName}`}`}</p>
            <h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">{tab === "approvals" ? "Timesheets to approve" : tab === "timesheet" ? "My timesheet" : "Timesheets"}</h1>
          </div>
          {approves && actor.employeeId && (
            <nav aria-label="Whose timesheets" className="flex rounded-full border border-line bg-white p-1">
              {switchTo(base, "My timesheet", tab !== "approvals")}
              {switchTo(`${base}?tab=approvals`, "Team approvals", tab === "approvals", mine.timesheet.length)}
            </nav>
          )}
        </div>
        {tab !== "approvals" && <TimesheetTabs active={tab} hrefOf={(t) => (t === "timesheet" ? base : `${base}?tab=${t}`)} />}
      </div>
      <Tab tab={tab} sp={sp} actor={actor} base={base} />
    </div>
  )
}

async function Tab({ tab, sp, actor, base }: { tab: TimesheetTab; sp: Search; actor: Awaited<ReturnType<typeof requireActor>>; base: string }) {
  const { orgSlug, orgId } = actor
  if (tab === "approvals") return <TeamApprovals orgSlug={orgSlug} {...(await teamApprovals(actor, sp.id))} />
  if (tab === "timesheet") {
    const data = await myWeek(actor, sp)
    // Another day starts with its own note
    return data && <MyTimesheet key={data.day.date} orgSlug={orgSlug} data={data} />
  }
  if (tab === "logs") {
    const data = await timeLogData(actor, sp)
    return data && <TimeLogs orgSlug={orgSlug} data={data} initialView={sp.month || sp.view === "calendar" ? "calendar" : "list"} base={`${base}?tab=logs`} timesheetHref={base} />
  }
  if (tab === "jobs") {
    const [rows, people] = await Promise.all([jobRows(actor), assignable(actor)])
    return <Jobs orgSlug={orgSlug} rows={rows} people={people} />
  }

  const { timezone, weekendDays } = await getOrgSettings(orgId)
  const today = orgToday(timezone).getTime()
  const thisMonday = orgWeekStart(timezone).getTime()
  const oldest = thisMonday - WEEKS_BACK * 7 * DAY_MS
  const iso = (t: number) => isoDay(new Date(t))
  const entries = await workBetween(orgId, actor.employeeId!, new Date(oldest), new Date(thisMonday + 6 * DAY_MS))
  if (tab === "projects") return <ProjectsView entries={entries} todayIso={iso(today)} thisMonday={iso(thisMonday)} />

  // The chosen week must be a Monday in the range, otherwise use this week
  const asked = sp.week && /^\d{4}-\d{2}-\d{2}$/.test(sp.week) ? Date.parse(`${sp.week}T00:00:00Z`) : NaN
  const week = asked >= oldest && asked <= thisMonday && new Date(asked).getUTCDay() === 1 ? asked : thisMonday
  const show = await getDisplay()
  return (
    <ScheduleView
      weekStart={iso(week)}
      weekLabel={`Week of ${show.day(iso(week), SHORT_DATE)} to ${show.day(iso(week + 6 * DAY_MS), SHORT_DATE)}`}
      todayIdx={week === thisMonday ? Math.round((today - week) / DAY_MS) : -1}
      weekendIdx={[0, 1, 2, 3, 4, 5, 6].filter((i) => weekendDays.includes((i + 1) % 7))}
      entries={entries}
      prevHref={week > oldest ? `${base}?tab=schedule&week=${iso(week - 7 * DAY_MS)}` : null}
      nextHref={week < thisMonday ? `${base}?tab=schedule&week=${iso(week + 7 * DAY_MS)}` : null}
    />
  )
}
