import Link from "next/link"
import { CalendarClock } from "lucide-react"
import { notFound } from "next/navigation"
import { requireActor } from "@/lib/access"
import { unscopedPrisma } from "@/lib/prisma"
import { TimesheetTabs, type TimesheetTab } from "@/components/timesheets/timesheet-tabs"
import { MyTimesheet } from "@/components/timesheets/my-timesheet"
import { TeamApprovals } from "@/components/timesheets/team-approvals"
import { TimeLogs } from "@/components/timesheets/time-logs"
import { Jobs } from "@/components/timesheets/jobs"
import { Projects } from "@/components/timesheets/projects"
import { cn } from "@/lib/utils"
import { approvalsFor, canSeeApprovals } from "@/server/approvals"
import { assignable, jobRows } from "@/server/jobs"
import { projectsPage } from "@/server/projects"
import { timeLogData } from "@/server/time-logs"
import { myWeek, teamApprovals } from "@/server/timesheets"

export const metadata = { title: "Timesheets" }

const TABS: TimesheetTab[] = ["logs", "timesheet", "approvals", "jobs", "projects"]

type Search = { week?: string; tab?: string; month?: string; view?: string; day?: string; id?: string; open?: string }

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
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-ink text-white" aria-hidden>
              <CalendarClock className="h-6 w-6" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm text-muted">Time{me && ` · ${me.displayName ?? `${me.firstName} ${me.lastName}`}`}</p>
              <h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">{tab === "approvals" ? "Timesheets to approve" : tab === "timesheet" ? "My timesheet" : "Timesheets"}</h1>
            </div>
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
  const { orgSlug } = actor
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

  const { canAdd, approver, rows } = await projectsPage(actor)
  return <Projects orgSlug={orgSlug} rows={rows} canAdd={canAdd} approver={approver} opened={sp.open} />
}
