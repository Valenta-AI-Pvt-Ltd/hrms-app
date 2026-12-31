import { notFound } from "next/navigation"
import { AnalyticsHeader } from "@/components/analytics/header"
import { Dashboard } from "@/components/analytics/dashboard"
import { requireActor, isServiceError } from "@/lib/access"
import type { Asked } from "@/lib/analytics/period"
import { isoDay } from "@/lib/dates"
import { filterOptions, isActive, loadScope, may, NotAllowed } from "@/server/analytics/scope"
import { loadView, VIEWS, type ViewName } from "@/server/analytics/views"

export const PAYROLL_OFF = "payroll"
export const TABS: { id: ViewName; label: string; permission: string }[] = [
  { id: "overview", label: "Overview", permission: "analytics.view" },
  { id: "workforce", label: "Workforce", permission: "analytics.workforce.view" },
  { id: "attendance", label: "Attendance", permission: "analytics.attendance.view" },
  { id: "leave", label: "Leave", permission: "analytics.leave.view" },
  { id: "recruitment", label: "Recruitment", permission: "analytics.recruitment.view" },
  { id: "payroll", label: "Payroll", permission: "analytics.payroll.view" },
  { id: "performance", label: "Performance", permission: "analytics.performance.view" },
]

const NO_FILTERS = { department: "", location: "", type: "", manager: "" } as const

async function load(orgSlug: string, view: ViewName, asked: Asked) {
  try {
    const actor = await requireActor(orgSlug)
    const s = await loadScope(actor, asked)
    return { actor, s, page: await loadView(s, view) }
  } catch (e) {
    // Not allowed looks the same as not existing. A database failure goes to the error page
    if (e instanceof NotAllowed || (e instanceof Error && e.name === "AuthError" && !isServiceError(e))) notFound()
    throw e
  }
}

/** Every page of Analytics: the same frame, with what this person may see of it. */
export async function ViewPage({ orgSlug, name, asked }: { orgSlug: string; name: string; asked: Asked }) {
  // Payroll is switched off until there are pay runs: its tab is greyed out and a direct link finds nothing
  if (!Object.hasOwn(VIEWS, name) || name === PAYROLL_OFF) notFound()
  const view = name as ViewName
  const { actor, s, page } = await load(orgSlug, view, asked)
  const count = s.all.filter(isActive).length
  // Candidates have no reporting line or team yet, so that page has only the period
  const grouped = view !== "recruitment"
  const people = `${count.toLocaleString("en-IN")} ${count === 1 ? "person" : "people"}`
  return (
    <div className="space-y-5">
      <AnalyticsHeader
        orgSlug={orgSlug} role={actor.role} view={view} scope={`${s.company ? "Whole company" : "Your team"}, ${people}. Updated ${s.show.time(s.now)}`}
        tabs={TABS.filter((t) => t.id === "payroll" || may(actor, t.permission)).map(({ id, label }) => ({ id, label }))} canExport={may(actor, "analytics.export")} canConfigure={may(actor, "analytics.configure")} hasOwn={!!actor.employeeId}
      />
      {s.all.length
        ? <Dashboard key={view} orgSlug={orgSlug} page={page} period={{ preset: s.period.preset, from: isoDay(s.period.from), to: isoDay(s.period.to) }} today={isoDay(s.today)} filters={grouped ? s.filters : NO_FILTERS} options={grouped ? filterOptions(s) : { departments: [], locations: [], managers: [], types: [] }} />
        : <p className="rounded-2xl border border-dashed border-line bg-white px-6 py-14 text-center text-sm text-muted">{s.company ? "Analytics starts when there are employees." : "Nobody reports to you yet. HR sets this on each person’s profile."}</p>}
    </div>
  )
}
