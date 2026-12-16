import Link from "next/link"
import { notFound } from "next/navigation"
import { CompOffTable } from "@/components/leave/comp-off-table"
import { CountBadge } from "@/components/leave/count-badge"
import { FilterPills } from "@/components/leave/filter-pills"
import { GrantLeave } from "@/components/leave/grant-leave"
import { OnLeave, Reportees } from "@/components/leave/team"
import { TeamRequests } from "@/components/leave/team-requests"
import { requestState } from "@/lib/request-state"
import { requireActor, type Actor } from "@/lib/access"
import { isHrApprover } from "@/lib/approval-routing"
import { isoDay, orgToday } from "@/lib/dates"
import { getDisplay } from "@/lib/preferences"
import { getOrgSettings } from "@/lib/settings"
import { cn } from "@/lib/utils"
import { canSeeApprovals } from "@/server/approvals"
import { compOffRows, grantOptions, grantRows, waitingCompOff } from "@/server/leave-credits"
import { awayRows, countAwayToday, decidedRequests, leaveApprovals, reportees, waitingRequests } from "@/server/leave-team"

export const metadata = { title: "Your team | Leave" }

const TABS = [
  { id: "reportees", label: "Reportees" },
  { id: "on-leave", label: "On leave" },
  { id: "requests", label: "Leave requests" },
  { id: "comp-off", label: "Comp off requests" },
  { id: "grant", label: "Leave grant" },
] as const

export default async function LeaveTeamPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>
  searchParams: Promise<{ tab?: string; status?: string }>
}) {
  const { orgSlug } = await params
  const sp = await searchParams
  const actor = await requireActor(orgSlug)
  const { routing, mine } = await leaveApprovals(actor)
  if (!canSeeApprovals(routing, actor)) notFound()

  const { timezone } = await getOrgSettings(actor.orgId)
  const today = orgToday(timezone)
  const tab = TABS.find((t) => t.id === sp.tab)?.id ?? "reportees"
  const state = requestState(sp.status)
  const waiting = mine.leave.length
  const [away, compOff] = await Promise.all([countAwayToday(actor, today), waitingCompOff(actor)])
  const base = `/${orgSlug}/leave/team`

  return (
    <div className="space-y-5">
      <nav aria-label="Team" className="overflow-x-auto overflow-y-hidden border-b border-line [scrollbar-width:none]">
        <ul className="flex min-w-max gap-2 sm:gap-4">
          {TABS.map((t) => {
            const on = t.id === tab
            return (
              <li key={t.id}>
                <Link
                  href={t.id === "reportees" ? base : `${base}?tab=${t.id}`}
                  aria-current={on ? "page" : undefined}
                  className={cn("relative flex h-11 items-center gap-2 px-1 text-sm font-semibold", on ? "text-ink" : "text-muted hover:text-ink")}
                >
                  {t.label}
                  {t.id === "on-leave" && <CountBadge count={away} label="away today" />}
                  {t.id === "requests" && <CountBadge count={waiting} label="waiting for you" />}
                  {t.id === "comp-off" && <CountBadge count={compOff.length} label="waiting for you" />}
                  {on && <span className="absolute inset-x-0 bottom-0 h-[3px] rounded-t bg-brand" aria-hidden />}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>

      {tab === "reportees" && <Reportees people={await reportees(actor, today)} orgSlug={orgSlug} />}
      {tab === "on-leave" && <Away actor={actor} today={today} />}
      {tab === "requests" && (
        <section aria-label="Leave requests" className="overflow-hidden rounded-2xl border border-line bg-white">
          <FilterPills state={state} waiting={waiting} href={`${base}?tab=requests`} />
          <TeamRequests key={state} kind="leave" orgSlug={orgSlug} state={state} rows={state === "waiting" ? await waitingRequests(actor, today) : await decidedRequests(actor, state)} />
        </section>
      )}
      {tab === "comp-off" && <CompOffTable orgSlug={orgSlug} rows={await compOffRows(actor)} />}
      {tab === "grant" && <Grant actor={actor} today={today} />}
    </div>
  )
}

async function Grant({ actor, today }: { actor: Actor; today: Date }) {
  const [rows, options] = await Promise.all([grantRows(actor), grantOptions(actor)])
  return <GrantLeave {...options} orgSlug={actor.orgSlug} today={isoDay(today)} rows={rows} everyone={isHrApprover(actor.role)} />
}

async function Away({ actor, today }: { actor: Actor; today: Date }) {
  const [rows, show] = await Promise.all([awayRows(actor, today), getDisplay()])
  return (
    <OnLeave
      {...rows}
      orgSlug={actor.orgSlug}
      date={show.day(today, { weekday: "short", day: "numeric", month: "short" })}
      everyone={isHrApprover(actor.role)}
    />
  )
}
