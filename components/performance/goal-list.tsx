import Link from "next/link"
import { CalendarDays, ChevronRight, Target } from "lucide-react"
import { goalProgress } from "@/lib/goals"
import { cn } from "@/lib/utils"
import type { GoalRow } from "@/server/goals"

export function formatGoalDate(s: string | null) {
  if (!s) return null
  return new Date(`${s}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  })
}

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

/** Progress ring for goal cards. */
function Ring({ pct }: { pct: number | null }) {
  const R = 22
  const C = 2 * Math.PI * R
  return (
    <span className="relative flex h-14 w-14 flex-shrink-0 items-center justify-center">
      <svg viewBox="0 0 56 56" className="h-14 w-14 -rotate-90" aria-hidden>
        <circle cx="28" cy="28" r={R} fill="none" strokeWidth="6" className="stroke-page" />
        {pct !== null && (
          <circle
            cx="28" cy="28" r={R} fill="none" strokeWidth="6" strokeLinecap="round"
            className={pct >= 100 ? "stroke-emerald-500" : "stroke-brand"}
            strokeDasharray={C}
            strokeDashoffset={C * (1 - pct / 100)}
          />
        )}
      </svg>
      <span className="absolute text-xs font-semibold text-ink tabular-nums">{pct === null ? "—" : `${pct}%`}</span>
    </span>
  )
}

/** My goals as cards. */
export function GoalCards({ goals, orgSlug, todayIso }: { goals: GoalRow[]; orgSlug: string; todayIso: string }) {
  return (
    <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {goals.map((g) => {
        const pct = goalProgress(g.currentValue, g.targetValue)
        const st = goalState(g, todayIso)
        const due = formatGoalDate(g.dueDate)
        return (
          <li key={g.id}>
            <Link
              href={`/${orgSlug}/performance/goals/${g.id}`}
              className="group flex h-full flex-col rounded-xl border border-line bg-white p-5 transition-shadow hover:border-brand/40 hover:shadow-sm"
            >
              <div className="flex items-start gap-4">
                <div className="min-w-0 flex-1">
                  <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold", st.cls)}>
                    <span className={cn("h-1.5 w-1.5 rounded-full", st.dot)} aria-hidden /> {st.label}
                  </span>
                  <p className="mt-2 line-clamp-2 text-[15px] font-semibold leading-snug text-ink group-hover:text-brand">{g.title}</p>
                  {g.description && <p className="mt-1 line-clamp-2 text-sm text-muted">{g.description}</p>}
                </div>
                <Ring pct={pct} />
              </div>
              <div className="mt-auto pt-4">
                <div className="flex items-center justify-between gap-3 border-t border-line pt-3 text-xs text-muted">
                  <span className="font-medium text-ink tabular-nums">{amount(g)}</span>
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarDays className="h-3.5 w-3.5" aria-hidden /> {due ? `Due ${due}` : "No due date"}
                  </span>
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
        const initials = (g.ownerName ?? "?").split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase()
        return (
          <li key={g.id}>
            <Link href={`/${orgSlug}/performance/goals/${g.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-page/60">
              <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-brand-tint text-xs font-semibold text-brand" aria-hidden>
                {initials}
              </span>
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
