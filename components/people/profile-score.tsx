import type { ProfileScore } from "@/lib/profile-score"

/**
 * Profile Completion % with what is still missing. Shown to HR and the person only.
 * splitByWho: for an employee, separate what they can add from what only HR can.
 */
export function ProfileScoreCard({ score, splitByWho }: { score: ProfileScore; splitByWho: boolean }) {
  const { percent, missingOwn, missingHr } = score
  const lines = splitByWho
    ? [
        { label: "You can add", items: missingOwn },
        { label: "HR can add", items: missingHr },
      ]
    : [{ label: "Still missing", items: [...missingOwn, ...missingHr] }]

  return (
    <section aria-label="Employee profile score" className="rounded-2xl border border-line bg-white px-5 py-4 sm:px-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-base font-semibold text-ink">Profile completion</h2>
        <span className="text-xl font-semibold tabular-nums text-ink">{percent}%</span>
      </div>
      <div
        role="progressbar"
        aria-label="Profile completion"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="mt-2 h-2 overflow-hidden rounded-full bg-page"
      >
        <div className="h-full rounded-full bg-brand" style={{ width: `${percent}%` }} />
      </div>
      {lines.map(({ label, items }) =>
        items.length ? (
          <p key={label} className="mt-2 text-sm text-muted">
            <span className="font-medium text-ink">{label}:</span> {items.join(", ")}
          </p>
        ) : null
      )}
    </section>
  )
}
