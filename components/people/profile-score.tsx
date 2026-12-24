import { CheckCircle2, ShieldCheck, UserRound } from "lucide-react"
import type { ProfileScore } from "@/lib/profile-score"
import { cn } from "@/lib/utils"

/**
 * Profile Completion % with what is still missing. Shown to HR and the person only.
 * splitByWho: for an employee, separate what they can add from what only HR can.
 */
export function ProfileScoreCard({ score, splitByWho }: { score: ProfileScore; splitByWho: boolean }) {
  const { percent, missingOwn, missingHr } = score
  const lines = splitByWho
    ? [
        { label: "You can add", items: missingOwn, icon: UserRound },
        { label: "HR can add", items: missingHr, icon: ShieldCheck },
      ]
    : [{ label: "Still missing", items: [...missingOwn, ...missingHr], icon: UserRound }]
  const p = Math.max(0, Math.min(100, percent))
  const done = p >= 100

  return (
    <section aria-label="Employee profile score" className="flex flex-col gap-4 rounded-2xl border border-line bg-white p-4 sm:flex-row sm:items-center sm:gap-5 sm:p-5">
      <div className="flex items-center gap-4">
        <span className="relative h-16 w-16 flex-shrink-0" aria-hidden>
          <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
            <circle cx="50" cy="50" r="42" fill="none" strokeWidth="9" className="stroke-page" />
            {p > 0 && <circle cx="50" cy="50" r="42" fill="none" strokeWidth="9" strokeLinecap="round" pathLength={100} strokeDasharray="100" strokeDashoffset={100 - p} className={done ? "stroke-emerald-500" : "stroke-brand"} />}
          </svg>
          <span className="absolute inset-0 flex items-center justify-center text-sm font-bold tabular-nums text-ink">{p}%</span>
        </span>
        <div className="sm:w-44">
          <h2 className="text-base font-semibold text-ink">Profile completion</h2>
          <p className="text-xs text-muted">{done ? "Everything is filled in" : "Fill in the rest so HR has what it needs"}</p>
          <span role="progressbar" aria-label="Profile completion" aria-valuenow={p} aria-valuemin={0} aria-valuemax={100} className="sr-only" />
        </div>
      </div>
      {done ? (
        <p className="flex items-center gap-2 text-sm font-semibold text-emerald-700"><CheckCircle2 className="h-4 w-4" aria-hidden /> All done</p>
      ) : (
        <div className="grid min-w-0 flex-1 gap-2.5 sm:border-l sm:border-line sm:pl-5 md:grid-cols-2">
          {lines.map(({ label, items, icon: Icon }) =>
            items.length ? (
              <div key={label} className="min-w-0">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted"><Icon className="h-3.5 w-3.5" aria-hidden />{label}</p>
                <ul className="mt-1.5 flex flex-wrap gap-1.5">
                  {items.map((i) => <li key={i} className={cn("rounded-full px-2.5 py-1 text-xs font-medium", label === "HR can add" ? "bg-page text-muted" : "bg-brand-tint text-brand")}>{i}</li>)}
                </ul>
              </div>
            ) : null
          )}
        </div>
      )}
    </section>
  )
}
