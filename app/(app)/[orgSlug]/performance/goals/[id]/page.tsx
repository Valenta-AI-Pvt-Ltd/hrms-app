import { getDisplay } from "@/lib/preferences"
import Link from "next/link"
import { notFound } from "next/navigation"
import { requirePageRole } from "@/lib/access"
import { getGoalDetail } from "@/server/goals"
import { GoalForm } from "@/components/performance/goal-form"
import { CommentForm, ProgressForm } from "@/components/performance/goal-actions"
import { ProgressBar } from "@/components/performance/goal-list"

export const metadata = { title: "Goal" }

export default async function GoalPage({
  params,
}: {
  params: Promise<{ orgSlug: string; id: string }>
}) {
  const { orgSlug, id } = await params
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER", "MANAGER", "EMPLOYEE"])

  // Not found, and not allowed, look the same on purpose
  const detail = await getGoalDetail(actor, id)
  if (!detail) notFound()
  const { goal, access, updates } = detail
  const show = await getDisplay()
  const due = goal.dueDate && show.day(goal.dueDate)

  return (
    <div className="max-w-3xl space-y-5">
      <Link href={`/${orgSlug}/performance`} className="text-sm font-medium text-muted hover:text-ink">
        &larr; Back to goals
      </Link>

      <div className="space-y-3 rounded-2xl border border-line bg-white p-5 sm:p-6">
        <div>
          <h1 className="text-2xl font-bold text-ink">{goal.title}</h1>
          {!access.isOwner && goal.ownerName && (
            <p className="mt-0.5 text-sm text-muted">{goal.ownerName}</p>
          )}
        </div>
        {goal.description && <p className="whitespace-pre-line text-[15px] text-muted">{goal.description}</p>}
        <div className="flex flex-wrap items-center gap-4 text-sm text-muted">
          <ProgressBar current={goal.currentValue} target={goal.targetValue} />
          <span>
            {goal.targetValue !== null
              ? `${goal.currentValue} of ${goal.targetValue}${goal.unit ? " " + goal.unit : ""}`
              : "No target set"}
          </span>
          {due && <span>Due {due}</span>}
        </div>
      </div>

      {access.canEdit && (
        <div className="space-y-3 rounded-2xl border border-line bg-white p-5 sm:p-6">
          <h2 className="text-base font-semibold text-ink">Post progress</h2>
          <ProgressForm orgSlug={orgSlug} goalId={goal.id} current={goal.currentValue} unit={goal.unit} />
        </div>
      )}

      {!access.isOwner && access.canComment && (
        <div className="space-y-3 rounded-2xl border border-line bg-white p-5 sm:p-6">
          <h2 className="text-base font-semibold text-ink">Add a comment</h2>
          <CommentForm orgSlug={orgSlug} goalId={goal.id} />
        </div>
      )}

      <div className="space-y-3 rounded-2xl border border-line bg-white p-5 sm:p-6">
        <h2 className="text-base font-semibold text-ink">History</h2>
        {updates.length === 0 ? (
          <p className="text-sm text-muted">No updates yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {updates.map((u) => (
              <li key={u.id} className="py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-ink">{u.authorName}</span>
                  <span className="text-xs text-muted">
                    {show.on(u.createdAt)}
                  </span>
                </div>
                <p className="mt-0.5 text-muted">
                  {u.progress !== null ? `Progress set to ${u.progress}. ` : ""}
                  {u.note}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>

      {access.canEdit && (
        <details className="rounded-2xl border border-line bg-white p-5 sm:p-6">
          <summary className="cursor-pointer text-sm font-semibold text-brand">Edit this goal</summary>
          <div className="mt-4">
            <GoalForm
              orgSlug={orgSlug}
              goalId={goal.id}
              initial={{
                title: goal.title,
                description: goal.description ?? "",
                target: goal.targetValue === null ? "" : String(goal.targetValue),
                unit: goal.unit ?? "",
                dueDate: goal.dueDate ?? "",
              }}
            />
          </div>
        </details>
      )}
    </div>
  )
}