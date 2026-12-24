import { getDisplay } from "@/lib/preferences"
import Link from "next/link"
import { CalendarDays, ChevronRight, Target, Trophy } from "lucide-react"
import { goalProgress } from "@/lib/goals"
import { cn } from "@/lib/utils"
import { Avatar } from "@/components/ui/avatar"
import type { GoalRow } from "@/server/goals"

export function ProgressBar({ current, target }: { current: number; target: number | null }) {
  const pct = goalProgress(current, target)
  if (pct === null) return <span className="text-xs text-muted">No target</span>
  return (
    <div className="flex items-center gap-2">
      <div
        className="h-2 w-32 overflow-hidden rounded-full bg-page"
        role="progressbar"
        aria-label="Goal progress"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className={cn("h-full rounded-full", pct >= 100 ? "bg-emerald-500" : "bg-brand")} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs font-medium text-muted">{pct}%</span>
    </div>
  )
}

const DAY = 86400000

/** Where a goal stands, from its progress and due date. */
export function goalState(g: GoalRow, todayIso: string) {
  const pct = goalProgress(g.currentValue, g.targetValue)
  if (pct !== null && pct >= 100) return { label: "Completed", cls: "bg-emerald-50 text-emerald-700", dot: "bg-emerald-500", key: "done" as const }
  if (g.dueDate && g.dueDate < todayIso) return { label: "Overdue", cls: "bg-red-50 text-red-700", dot: "bg-red-500", key: "overdue" as const }
  if (g.dueDate && new Date(g.dueDate + "T00:00:00Z").getTime() - new Date(todayIso + "T00:00:00Z").getTime() <= 14 * DAY)
    return { label: "Due soon", cls: "bg-amber-50 text-amber-800", dot: "bg-amber-500", key: "soon" as const }
  if (pct === null) return { label: "No target", cls: "bg-page text-muted", dot: "bg-gray-400", key: "none" as const }
  return { label: "On track", cls: "bg-brand-tint text-brand-dark", dot: "bg-brand", key: "track" as const }
}

const amount = (g: GoalRow) =>
  g.targetValue !== null ? `${g.currentValue} of ${g.targetValue}${g.unit ? " " + g.unit : ""}` : "No target set"

/** My goals as cards. */
export async function GoalCards({ goals, orgSlug, todayIso }: { goals: GoalRow[]; orgSlug: string; todayIso: string }) {
  const show = await getDisplay()
  const today = new Date(todayIso + "T00:00:00Z").getTime()
  return (
    <ul className={cn("grid grid-cols-1 gap-4", goals.length > 1 && "md:grid-cols-2", goals.length > 2 && "3xl:grid-cols-3")}>
      {goals.map((g, i) => {
        const pct = goalProgress(g.currentValue, g.targetValue)
        const st = goalState(g, todayIso)
        const due = g.dueDate && show.day(g.dueDate)
        const days = g.dueDate ? Math.round((new Date(g.dueDate + "T00:00:00Z").getTime() - today) / DAY) : null
        const left = days === null ? null : days < 0 ? `${-days} ${days === -1 ? "day" : "days"} late` : days === 0 ? "Due today" : `${days} ${days === 1 ? "day" : "days"} left`
        const done = st.key === "done"
        return (
          <li key={g.id} className="motion-safe:animate-rise" style={{ animationDelay: `${i * 60}ms` }}>
            <Link
              href={`/${orgSlug}/performance/goals/${g.id}`}
              className="group flex h-full flex-col rounded-2xl border border-brand-light/40 bg-white p-5 transition-all hover:-translate-y-0.5 hover:border-brand-light hover:shadow-lg hover:shadow-ink/5"
            >
              <div className="flex items-start gap-3">
                <span className={cn("flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl", done ? "bg-emerald-50 text-emerald-700" : st.key === "overdue" ? "bg-red-50 text-red-600" : "bg-ink text-white")} aria-hidden>
                  {done ? <Trophy className="h-5 w-5" /> : <Target className="h-5 w-5" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-[15px] font-semibold leading-snug text-ink group-hover:text-brand">{g.title}</p>
                  <span className={cn("mt-1 inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ring-black/5", st.cls)}>
                    <span className={cn("h-1.5 w-1.5 rounded-full", st.dot)} aria-hidden /> {st.label}
                  </span>
                </div>
                <ChevronRight className="mt-1 h-4 w-4 flex-shrink-0 text-gray-300 transition-transform group-hover:translate-x-0.5 group-hover:text-brand" aria-hidden />
              </div>
              {g.description && <p className="mt-3 line-clamp-2 text-sm text-muted">{g.description}</p>}

              <div className="mt-auto pt-5">
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wide text-muted">Progress</p>
                    <p className="mt-0.5 text-sm font-semibold tabular-nums text-ink">{amount(g)}</p>
                  </div>
                  <span className={cn("text-2xl font-semibold tabular-nums", done ? "text-emerald-700" : "text-ink")}>{pct === null ? "—" : `${pct}%`}</span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-page" role="progressbar" aria-label="Goal progress" aria-valuenow={pct ?? 0} aria-valuemin={0} aria-valuemax={100}>
                  {pct !== null && pct > 0 && (
                    <div className={cn("h-full origin-left rounded-full motion-safe:animate-grow-x", done ? "bg-emerald-600" : "bg-gradient-to-r from-ink to-brand")} style={{ width: `${Math.max(3, pct)}%` }} />
                  )}
                </div>
                <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-3 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-muted">
                    <CalendarDays className="h-3.5 w-3.5 text-brand" aria-hidden /> {due ? `Due ${due}` : "No due date"}
                  </span>
                  {left && !done && (
                    <span className={cn("rounded-full px-2 py-0.5 font-semibold", days !== null && days < 0 ? "bg-red-50 text-red-700" : days !== null && days <= 14 ? "bg-amber-50 text-amber-800" : "bg-brand-tint text-brand")}>{left}</span>
                  )}
                </div>
              </div>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

/** Other people's goals as compact rows. */
export function GoalRows({ goals, orgSlug, todayIso }: { goals: GoalRow[]; orgSlug: string; todayIso: string }) {
  return (
    <ul className="divide-y divide-line">
      {goals.map((g) => {
        const pct = goalProgress(g.currentValue, g.targetValue)
        const st = goalState(g, todayIso)
        return (
          <li key={g.id}>
            <Link href={`/${orgSlug}/performance/goals/${g.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-page/60">
              <Avatar name={g.ownerName ?? "?"} image={g.ownerImage} className="h-9 w-9 text-xs" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-ink">{g.title}</span>
                <span className="block truncate text-xs text-muted">{g.ownerName ?? "Unknown"} · {st.label}</span>
              </span>
              <span className="flex w-20 flex-shrink-0 flex-col items-end gap-1">
                <span className="text-xs font-semibold text-ink tabular-nums">{pct === null ? "—" : `${pct}%`}</span>
                <span className="block h-1.5 w-full overflow-hidden rounded-full bg-page">
                  <span className={cn("block h-full rounded-full", st.dot)} style={{ width: `${pct ?? 0}%` }} />
                </span>
              </span>
              <ChevronRight className="h-4 w-4 flex-shrink-0 text-gray-300" aria-hidden />
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

export function GoalsEmpty({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-tint text-brand" aria-hidden>
        <Target className="h-6 w-6" />
      </span>
      <p className="mt-3 text-sm font-semibold text-ink">{title}</p>
      <p className="mt-1 max-w-sm text-sm text-muted">{text}</p>
      {children}
    </div>
  )
}
