import Link from "next/link"
import { ClipboardCheck, MessageSquareText, Star, Target, UserCheck, Users } from "lucide-react"
import { requirePageRole } from "@/lib/access"
import { GOAL_HR_ROLES, goalProgress } from "@/lib/goals"
import { getOrgSettings } from "@/lib/settings"
import { orgToday } from "@/lib/dates"
import { getMyGoals, getTeamGoals } from "@/server/goals"
import { AddGoal } from "@/components/performance/add-goal"
import { GoalCards, GoalRows, GoalsEmpty, goalState } from "@/components/performance/goal-list"
import { cn } from "@/lib/utils"

export const metadata = { title: "Performance" }

export default async function PerformancePage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>
  searchParams: Promise<{ tab?: string }>
}) {
  const { orgSlug } = await params
  const sp = await searchParams
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER", "MANAGER", "EMPLOYEE"])
  const tab = sp.tab === "reviews" ? "reviews" : "goals"

  const [goalsData, settings] = await Promise.all([
    tab === "goals" ? Promise.all([getMyGoals(actor), getTeamGoals(actor)]) : null,
    getOrgSettings(actor.orgId),
  ])
  const todayIso = orgToday(settings.timezone).toISOString().slice(0, 10)

  const TABS = [
    { id: "goals", label: "Goals", icon: Target, href: `/${orgSlug}/performance` },
    { id: "reviews", label: "Reviews and appraisals", icon: ClipboardCheck, href: `/${orgSlug}/performance?tab=reviews` },
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">Performance</h1>
          <p className="mt-1 text-sm text-muted">Set goals, track progress and keep your manager in the loop.</p>
        </div>
        {tab === "goals" && actor.employeeId && <AddGoal orgSlug={orgSlug} />}
      </div>

      <nav aria-label="Performance sections" className="-mx-4 overflow-x-auto overflow-y-hidden border-b border-line px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
        <ul className="flex min-w-max gap-1">
          {TABS.map(({ id, label, icon: Icon, href }) => {
            const on = id === tab
            return (
              <li key={id}>
                <Link
                  href={href}
                  aria-current={on ? "page" : undefined}
                  className={cn("relative inline-flex h-11 items-center gap-2 px-3 text-sm", on ? "font-semibold text-ink" : "font-medium text-muted hover:text-ink")}
                >
                  <Icon className={cn("h-4 w-4", on && "text-brand")} aria-hidden /> {label}
                  {on && <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-brand" aria-hidden />}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>

      {tab === "reviews" && <ReviewsSoon />}

      {goalsData && (() => {
        const [mine, team] = goalsData
        const pcts = mine.map((g) => goalProgress(g.currentValue, g.targetValue)).filter((p): p is number => p !== null)
        const avg = pcts.length ? Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length) : 0
        const states = mine.map((g) => goalState(g, todayIso).key)
        const done = states.filter((s) => s === "done").length
        const attention = states.filter((s) => s === "overdue" || s === "soon").length
        const teamTitle = GOAL_HR_ROLES.includes(actor.role) ? "Goals across the workspace" : "My team's goals"

        return (
          <>
            <section aria-label="My goals summary" className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line lg:grid-cols-4">
              {[
                { label: "My goals", value: String(mine.length), sub: "Active and completed" },
                { label: "Average progress", value: `${avg}%`, sub: pcts.length ? `Across ${pcts.length} with a target` : "No targets yet", bar: avg },
                { label: "Completed", value: String(done), sub: "Target reached" },
                { label: "Need attention", value: String(attention), sub: "Overdue or due in 2 weeks" },
              ].map((f) => (
                <div key={f.label} className="bg-white px-5 py-4">
                  <span className="block text-[28px] font-semibold leading-none text-ink tabular-nums">{f.value}</span>
                  <span className="mt-2 block text-sm text-ink">{f.label}</span>
                  <span className="block text-xs text-muted">{f.sub}</span>
                  {f.bar !== undefined && (
                    <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-page">
                      <span className="block h-full rounded-full bg-brand" style={{ width: `${f.bar}%` }} />
                    </span>
                  )}
                </div>
              ))}
            </section>

            <div className={cn("grid grid-cols-1 gap-5", team.show && "xl:grid-cols-[minmax(0,1fr)_24rem] xl:items-start")}>
              <section aria-labelledby="my-goals" className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 id="my-goals" className="text-[15px] font-semibold text-ink">
                    My goals <span className="ml-1 font-normal text-muted">{mine.length}</span>
                  </h2>
                </div>
                {mine.length === 0 ? (
                  <div className="rounded-xl border border-line bg-white">
                    <GoalsEmpty title="Set your first goal" text="A good goal has a number to reach and a date, for example “Close 20 tickets by 31 Jan”.">
                      {actor.employeeId && <AddGoal orgSlug={orgSlug} variant="outline" />}
                    </GoalsEmpty>
                  </div>
                ) : (
                  <GoalCards goals={mine} orgSlug={orgSlug} todayIso={todayIso} />
                )}
              </section>

              {team.show && (
                <section aria-labelledby="team-goals" className="overflow-hidden rounded-xl border border-line bg-white xl:sticky xl:top-20">
                  <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
                    <h2 id="team-goals" className="flex items-center gap-2 text-[15px] font-semibold text-ink">
                      <Users className="h-[18px] w-[18px] text-brand" aria-hidden /> {teamTitle}
                    </h2>
                    <span className="text-xs text-muted tabular-nums">{team.goals.length}</span>
                  </div>
                  {team.goals.length === 0 ? (
                    <GoalsEmpty title="No goals yet" text="Nobody else has added a goal yet. They will show here as people add them." />
                  ) : (
                    <div className="max-h-[32rem] overflow-y-auto xl:max-h-[calc(100dvh-16rem)]">
                      <GoalRows goals={team.goals} orgSlug={orgSlug} todayIso={todayIso} />
                    </div>
                  )}
                  {team.capped && <p className="border-t border-line px-5 py-2.5 text-xs text-muted">Showing the 200 most recent goals.</p>}
                </section>
              )}
            </div>
          </>
        )
      })()}
    </div>
  )
}

function ReviewsSoon() {
  const steps = [
    { icon: UserCheck, title: "Self review", text: "Rate yourself against your goals." },
    { icon: MessageSquareText, title: "Manager review", text: "Your manager adds ratings and feedback." },
    { icon: Users, title: "Calibration", text: "HR keeps ratings fair across teams." },
    { icon: Star, title: "Final rating", text: "Share the result and plan the next cycle." },
  ]
  return (
    <section aria-labelledby="reviews-heading" className="rounded-xl border border-line bg-white p-6 sm:p-8">
      <span className="inline-flex rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">Coming soon</span>
      <h2 id="reviews-heading" className="mt-3 text-lg font-semibold text-ink">Reviews and appraisals</h2>
      <p className="mt-1 max-w-xl text-sm text-muted">Review cycles are being built. Here is how each cycle will work once it is ready.</p>
      <ol className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {steps.map(({ icon: Icon, title, text }, i) => (
          <li key={title} className="relative rounded-xl border border-line bg-page/40 p-4">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-brand ring-1 ring-line" aria-hidden>
                <Icon className="h-[18px] w-[18px]" />
              </span>
              <span className="text-xs font-semibold text-muted">Step {i + 1}</span>
            </div>
            <p className="mt-3 text-sm font-semibold text-ink">{title}</p>
            <p className="mt-0.5 text-sm text-muted">{text}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}
