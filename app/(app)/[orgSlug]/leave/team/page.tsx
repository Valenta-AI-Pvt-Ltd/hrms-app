import Link from "next/link"
import { notFound } from "next/navigation"
import { CountBadge } from "@/components/leave/count-badge"
import { OnLeave, Reportees } from "@/components/leave/team"
import { TeamRequests } from "@/components/leave/team-requests"
import { requireActor, type Actor } from "@/lib/access"
import { isHrApprover } from "@/lib/approval-routing"
import { orgToday } from "@/lib/dates"
import { getDisplay } from "@/lib/preferences"
import { getOrgSettings } from "@/lib/settings"
import { cn } from "@/lib/utils"
import { canSeeApprovals } from "@/server/approvals"
import { awayRows, countAwayToday, decidedRequests, leaveApprovals, reportees, waitingRequests } from "@/server/leave-team"

export const metadata = { title: "Your team | Leave" }

const TABS = [
  { id: "reportees", label: "Reportees" },
  { id: "on-leave", label: "On leave" },
  { id: "requests", label: "Leave requests" },
] as const
const STATES = [
  { id: "waiting", label: "Waiting for me" },
  { id: "approved", label: "Approved" },
  { id: "rejected", label: "Rejected" },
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
  const state = STATES.find((s) => s.id === sp.status)?.id ?? "waiting"
  const waiting = mine.leave.length
  const away = await countAwayToday(actor, today)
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
          <nav aria-label="Filter requests" className="p-4">
            <ul className="flex flex-wrap gap-2">
              {STATES.map((s) => (
                <li key={s.id}>
                  <Link
                    href={`${base}?tab=requests${s.id === "waiting" ? "" : `&status=${s.id}`}`}
                    aria-current={s.id === state ? "page" : undefined}
                    className={cn("inline-flex h-9 items-center rounded-full border px-4 text-sm", s.id === state ? "border-ink bg-ink font-semibold text-white" : "border-gray-300 text-ink hover:bg-page")}
                  >
                    {s.label}
                    {s.id === "waiting" && waiting > 0 && ` ${waiting}`}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <TeamRequests key={state} orgSlug={orgSlug} state={state} rows={state === "waiting" ? await waitingRequests(actor, today) : await decidedRequests(actor, state)} />
        </section>
      )}
    </div>
  )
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
