import Link from "next/link"
import { CountBadge } from "@/components/leave/count-badge"
import { FilterPills } from "@/components/leave/filter-pills"
import { MyWfh } from "@/components/leave/my-wfh"
import { TeamRequests } from "@/components/leave/team-requests"
import { requireActor } from "@/lib/access"
import { isoDay, orgToday } from "@/lib/dates"
import { requestState } from "@/lib/request-state"
import { getOrgSettings } from "@/lib/settings"
import { cn } from "@/lib/utils"
import { canSeeApprovals } from "@/server/approvals"
import { leaveApprovals } from "@/server/leave-team"
import { myWfh, waitingWfh, wfhTeamRows } from "@/server/wfh"

export const metadata = { title: "Work from home" }

export default async function WorkFromHomePage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>
  searchParams: Promise<{ view?: string; status?: string }>
}) {
  const { orgSlug } = await params
  const sp = await searchParams
  const actor = await requireActor(orgSlug)
  const [{ routing }, waiting, { timezone }] = await Promise.all([leaveApprovals(actor), waitingWfh(actor), getOrgSettings(actor.orgId)])
  const approver = canSeeApprovals(routing, actor)
  // An account without an employee record has no requests of its own
  const team = approver && (sp.view === "team" || !actor.employeeId)
  const base = `/${orgSlug}/leave/work-from-home`
  const state = requestState(sp.status)
  const tabs = [
    ...(actor.employeeId ? [{ label: "My requests", href: base, on: !team, count: 0 }] : []),
    { label: "Team requests", href: `${base}?view=team`, on: team, count: waiting.length },
  ]

  return (
    <div className="space-y-5">
      {approver && (
        <nav aria-label="Work from home" className="border-b border-line">
          <ul className="flex gap-4">
            {tabs.map((t) => (
              <li key={t.href}>
                <Link href={t.href} aria-current={t.on ? "page" : undefined} className={cn("relative flex h-11 items-center gap-2 px-1 text-sm font-semibold", t.on ? "text-ink" : "text-muted hover:text-ink")}>
                  {t.label}
                  <CountBadge count={t.count} label="waiting for you" />
                  {t.on && <span className="absolute inset-x-0 bottom-0 h-[3px] rounded-t bg-brand" aria-hidden />}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
      {team ? (
        <section aria-label="Team requests" className="overflow-hidden rounded-2xl border border-line bg-white">
          <FilterPills state={state} waiting={waiting.length} href={`${base}?view=team`} />
          <TeamRequests key={state} kind="wfh" orgSlug={orgSlug} state={state} rows={await wfhTeamRows(actor, state)} />
        </section>
      ) : actor.employeeId ? (
        <MyWfh orgSlug={orgSlug} today={isoDay(orgToday(timezone))} rows={await myWfh(actor)} />
      ) : (
        <p className="rounded-2xl border border-line bg-white px-6 py-14 text-center text-sm text-muted">Your account is not linked to an employee record.</p>
      )}
    </div>
  )
}
