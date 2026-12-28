import Link from "next/link"
import { AlarmClock, ClipboardCheck, Info, MessageSquareText, Sparkles, Star, Target, TrendingUp, Trophy, UserCheck, UserRound, Users } from "lucide-react"
import { requirePageRole } from "@/lib/access"
import { GOAL_HR_ROLES, goalProgress } from "@/lib/goals"
import { getOrgSettings } from "@/lib/settings"
import { orgToday } from "@/lib/dates"
import { getMyGoals, getTeamGoals } from "@/server/goals"
import { AddGoal } from "@/components/performance/add-goal"
import { GoalCards, GoalRows, GoalsEmpty, goalState, Ring } from "@/components/performance/goal-list"
import { cn } from "@/lib/utils"

export const metadata = { title: "Performance" }

export default async function PerformancePage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>
  searchParams: Promise<{ tab?: string; show?: string }>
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
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-ink text-white" aria-hidden>
            <TrendingUp className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">Performance</h1>
            <p className="mt-0.5 text-sm text-muted">Set goals, track progress and keep your manager in the loop.</p>
          </div>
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

      {tab === "reviews" && <ReviewsSoon orgSlug={orgSlug} />}

      {goalsData && (() => {
        const [mine, team] = goalsData
        const pcts = mine.map((g) => goalProgress(g.currentValue, g.targetValue)).filter((p): p is number => p !== null)
        const avg = pcts.length ? Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length) : 0
        const states = mine.map((g) => goalState(g, todayIso).key)
        const done = states.filter((s) => s === "done").length
        const attention = states.filter((s) => s === "overdue" || s === "soon").length
        const count = Object.fromEntries(STATES.map((st) => [st.key, states.filter((x) => x === st.key).length])) as Record<State, number>
        const filter = FILTERS.find((x) => x.id === sp.show) ?? FILTERS[0]
        const shown = mine.filter((g, i) => filter.keys.includes(states[i]))
        const teamTitle = GOAL_HR_ROLES.includes(actor.role) ? "Goals across the workspace" : "My team's goals"

        return (
          <>
            <section aria-label="My goals summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="relative col-span-2 overflow-hidden rounded-2xl bg-gradient-to-br from-ink via-[#123446] to-brand p-5 text-white shadow-lg shadow-ink/10">
                <span className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-white/5" aria-hidden />
                <div className="relative flex items-center gap-5">
                  <Ring pct={avg} size="h-24 w-24" light><Target className="h-8 w-8 text-white/90" /></Ring>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-white/70">Average progress</p>
                    <p className="text-3xl font-semibold tabular-nums">{avg}%</p>
                    <p className="mt-0.5 text-xs text-white/60">{pcts.length ? `Across ${pcts.length} ${pcts.length === 1 ? "goal" : "goals"} with a target` : "No targets yet"}</p>
                  </div>
                  <div className="hidden text-right sm:block">
                    <p className="text-3xl font-semibold tabular-nums">{mine.length}</p>
                    <p className="text-xs text-white/60">{mine.length === 1 ? "goal" : "goals"} in all</p>
                  </div>
                </div>
                {mine.length > 0 && (
                  <>
                    <span className="relative mt-4 flex h-2 overflow-hidden rounded-full bg-white/10" aria-hidden>
                      {STATES.map((s) => count[s.key] > 0 && <span key={s.key} className={s.bar} style={{ width: `${(count[s.key] / mine.length) * 100}%` }} />)}
                    </span>
                    <ul className="relative mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/75">
                      {STATES.filter((s) => count[s.key] > 0).map((s) => (
                        <li key={s.key} className="flex items-center gap-1.5"><span className={cn("h-2 w-2 rounded-full", s.bar)} aria-hidden />{count[s.key]} {s.label.toLowerCase()}</li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
              <Stat icon={Trophy} tone="bg-emerald-50 text-emerald-700" label="Completed" value={done} note="Target reached" />
              <Stat icon={AlarmClock} tone={attention ? "bg-amber-50 text-amber-700" : "bg-page text-muted"} label="Need attention" value={attention} note="Overdue or due in 2 weeks" alert={attention > 0} />
            </section>

            <div className={cn("grid grid-cols-1 gap-5", team.show && "xl:grid-cols-[minmax(0,1fr)_24rem] xl:items-start")}>
              <section aria-labelledby="my-goals" className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 id="my-goals" className="flex items-center gap-2 text-[15px] font-semibold text-ink">
                    <Target className="h-[18px] w-[18px] text-brand" aria-hidden /> My goals
                    <span className="rounded-full bg-page px-2 text-xs font-semibold tabular-nums text-muted">{mine.length}</span>
                  </h2>
                  {mine.length > 0 && (
                    <nav aria-label="Show goals" className="relative max-w-full overflow-x-auto [scrollbar-width:none]">
                      <ul className="flex gap-1.5">
                        {FILTERS.map((x) => {
                          const n = states.filter((k) => x.keys.includes(k)).length
                          const on = x.id === filter.id
                          return (
                            <li key={x.id}>
                              <Link href={x.id === "all" ? `/${orgSlug}/performance` : `/${orgSlug}/performance?show=${x.id}`} scroll={false} aria-current={on ? "page" : undefined}
                                className={cn("inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-semibold", on ? "border-ink bg-ink text-white" : "border-line bg-white text-muted hover:text-ink")}>
                                {x.label}<span className={cn("tabular-nums", on ? "text-white/70" : "text-gray-400")}>{n}</span>
                              </Link>
                            </li>
                          )
                        })}
                      </ul>
                    </nav>
                  )}
                </div>
                {mine.length === 0 ? (
                  <div className="rounded-2xl border border-line bg-white">
                    <GoalsEmpty title="Set your first goal" text="A good goal has a number to reach and a date, for example “Close 20 tickets by 31 Jan”.">
                      {actor.employeeId && <AddGoal orgSlug={orgSlug} variant="outline" />}
                    </GoalsEmpty>
                  </div>
                ) : (
                  shown.length === 0 ? (
                    <p className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-10 text-center text-sm text-muted">No goals here. <Link href={`/${orgSlug}/performance`} className="font-semibold text-brand hover:underline">Show all goals</Link></p>
                  ) : (
                    <GoalCards goals={shown} orgSlug={orgSlug} todayIso={todayIso} />
                  )
                )}
              </section>

              {team.show && (
                <section aria-labelledby="team-goals" className="overflow-hidden rounded-2xl border border-line bg-white xl:sticky xl:top-20">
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

type State = ReturnType<typeof goalState>["key"]
// The order and colours of the states in the summary bar
const STATES: { key: State; label: string; bar: string }[] = [
  { key: "done", label: "Completed", bar: "bg-emerald-400" },
  { key: "track", label: "On track", bar: "bg-brand-light" },
  { key: "soon", label: "Due soon", bar: "bg-amber-400" },
  { key: "overdue", label: "Overdue", bar: "bg-red-400" },
  { key: "none", label: "No target", bar: "bg-white/40" },
]
const FILTERS: { id: string; label: string; keys: State[] }[] = [
  { id: "all", label: "All", keys: ["done", "track", "soon", "overdue", "none"] },
  { id: "active", label: "In progress", keys: ["track", "soon", "overdue", "none"] },
  { id: "attention", label: "Need attention", keys: ["soon", "overdue"] },
  { id: "done", label: "Completed", keys: ["done"] },
]

function Stat({ icon: Icon, tone, label, value, note, alert }: { icon: typeof Target; tone: string; label: string; value: number; note: string; alert?: boolean }) {
  return (
    <div className={cn("rounded-2xl border bg-white p-4 sm:p-5", alert ? "border-amber-200" : "border-line")}>
      <p className="flex items-center gap-2.5 text-sm text-muted">
        <span className={cn("flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl", tone)} aria-hidden><Icon className="h-[18px] w-[18px]" /></span>
        <span className="min-w-0 leading-tight">{label}</span>
      </p>
      <p className="mt-3 text-3xl font-semibold tabular-nums text-ink">{value}</p>
      <p className={cn("mt-0.5 text-xs", alert ? "font-medium text-amber-800" : "text-muted")}>{note}</p>
    </div>
  )
}

function ReviewsSoon({ orgSlug }: { orgSlug: string }) {
  const steps = [
    { icon: UserCheck, title: "Self review", text: "Rate yourself against your goals.", who: "You", tone: "bg-brand-tint text-brand", ring: "ring-brand-light" },
    { icon: MessageSquareText, title: "Manager review", text: "Your manager adds ratings and feedback.", who: "Your manager", tone: "bg-violet-50 text-violet-700", ring: "ring-violet-200" },
    { icon: Users, title: "Calibration", text: "HR keeps ratings fair across teams.", who: "HR", tone: "bg-amber-50 text-amber-700", ring: "ring-amber-200" },
    { icon: Star, title: "Final rating", text: "Share the result and plan the next cycle.", who: "You and your manager", tone: "bg-emerald-50 text-emerald-700", ring: "ring-emerald-200" },
  ]
  return (
    <div className="space-y-4">
      <section aria-labelledby="reviews-heading" className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-ink via-[#123446] to-brand p-6 text-white shadow-lg shadow-ink/10 sm:p-8">
        <span className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/5" aria-hidden />
        <span className="pointer-events-none absolute -bottom-24 right-24 h-48 w-48 rounded-full bg-white/5" aria-hidden />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center">
          <span className="flex h-16 w-16 flex-shrink-0 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-inset ring-white/20" aria-hidden>
            <ClipboardCheck className="h-8 w-8" />
          </span>
          <div className="min-w-0 flex-1">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-300/20 px-2.5 py-1 text-xs font-semibold text-amber-200 ring-1 ring-inset ring-amber-200/30">
              <Sparkles className="h-3.5 w-3.5" aria-hidden /> Coming soon
            </span>
            <h2 id="reviews-heading" className="mt-2 text-xl font-semibold sm:text-2xl">Reviews and appraisals</h2>
            <p className="mt-1 max-w-xl text-sm text-white/75">Review cycles are being built. Here is how each cycle will work once it is ready.</p>
          </div>
          <Link href={`/${orgSlug}/performance`} className="inline-flex h-10 flex-shrink-0 items-center justify-center gap-2 self-start rounded-full bg-white px-5 text-sm font-semibold text-ink hover:bg-brand-tint sm:self-center">
            <Target className="h-4 w-4" aria-hidden /> Work on my goals
          </Link>
        </div>
      </section>

      <section aria-labelledby="cycle-heading" className="rounded-2xl border border-line bg-white p-5 sm:p-6">
        <h3 id="cycle-heading" className="text-[15px] font-semibold text-ink">How a review cycle works</h3>
        <p className="text-sm text-muted">Four steps, from your own review to the final rating.</p>
        <ol className="relative mt-6 grid grid-cols-1 gap-6 lg:grid-cols-4 lg:gap-4">
          {/* The line that joins the steps */}
          <span className="absolute bottom-6 left-6 top-6 w-0.5 bg-line lg:inset-x-[12.5%] lg:bottom-auto lg:top-6 lg:h-0.5 lg:w-auto" aria-hidden />
          {steps.map(({ icon: Icon, title, text, who, tone, ring }, i) => (
            <li key={title} className="relative flex gap-4 lg:flex-col lg:items-center lg:text-center">
              <span className={cn("relative z-10 flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl ring-4 ring-white", tone)} aria-hidden>
                <Icon className="h-5 w-5" />
                <span className={cn("absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-white text-[10px] font-bold text-ink ring-1", ring)}>{i + 1}</span>
              </span>
              <div className="min-w-0 flex-1 rounded-2xl border border-line bg-page/40 p-4 lg:mt-4 lg:w-full">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Step {i + 1}</p>
                <p className="mt-1 text-sm font-semibold text-ink">{title}</p>
                <p className="mt-0.5 text-sm text-muted">{text}</p>
                <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-xs font-medium text-ink ring-1 ring-line">
                  <UserRound className="h-3.5 w-3.5 text-muted" aria-hidden /> {who}
                </span>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <p className="flex gap-2.5 rounded-xl bg-brand-tint/50 px-4 py-3 text-sm text-brand-dark">
        <Info className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden />
        <span>Goals you set now will be the starting point of your self review, so keep their progress up to date.</span>
      </p>
    </div>
  )
}
