// The Home tabs that load their own data. Each one is rendered only while it is open.
import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { Cases } from "@/components/home/cases"
import { Feedback } from "@/components/home/feedback"
import { Feeds } from "@/components/home/feeds"
import type { SpaceTab } from "@/components/home/space-tab-list"
import { ApprovalsTable } from "@/components/people/approvals-table"
import { Documents } from "@/components/people/documents"
import { FormRequests } from "@/components/people/form-requests"
import { ProfileRequests } from "@/components/people/profile-requests"
import { RelatedForms } from "@/components/people/related-forms"
import { AddGoal } from "@/components/performance/add-goal"
import { GoalCards } from "@/components/performance/goal-list"
import { Jobs } from "@/components/timesheets/jobs"
import { TimeLogs } from "@/components/timesheets/time-logs"
import type { Actor } from "@/lib/access"
import { isoDay } from "@/lib/dates"
import { getDisplay } from "@/lib/preferences"
import { unscopedPrisma } from "@/lib/prisma"
import { storageReady } from "@/lib/storage"
import { duration } from "@/lib/time-log"
import { cn } from "@/lib/utils"
import { documentRows } from "@/server/documents"
import { canSeeApprovals, loadRouting } from "@/server/approvals"
import { getApprovalRows } from "@/server/employees-people"
import { colleagues, feedbackRows } from "@/server/feedback"
import { feedRows } from "@/server/feeds"
import { getMyGoals } from "@/server/goals"
import { assignable, jobRows } from "@/server/jobs"
import { myRequests, myWeeks, type RequestState } from "@/server/my-requests"
import { PROFILE_REVIEWERS, profileRequestRows } from "@/server/profile-requests"
import { entryRows, formRequestRows } from "@/server/related-forms"
import { timeLogData } from "@/server/time-logs"
import type { SheetWeek } from "@/server/work-totals"

const card = "rounded-xl border border-line bg-white"
const chip = "inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold"
const POSTS = 20
const MOST_POSTS = 200

type Props = {
  tab: SpaceTab
  actor: Actor
  today: Date
  department: string | null
  currency: string
  query: { day?: string; month?: string; show?: string }
}

export async function SpaceMore({ tab, actor, today, department, currency, query }: Props) {
  const { orgSlug, orgId, employeeId } = actor
  if (!employeeId) return null
  const base = `/${orgSlug}`

  switch (tab) {
    case "feeds": {
      const take = Math.min(MOST_POSTS, Math.max(POSTS, Number.parseInt(query.show ?? "", 10) || POSTS))
      const { posts, more } = await feedRows(actor, take)
      return <Feeds orgSlug={orgSlug} posts={posts} department={department} olderHref={more && take < MOST_POSTS ? `${base}?tab=feeds&show=${take + POSTS}` : null} />
    }
    case "approvals":
      return <Approvals actor={actor} />
    case "logs": {
      const data = await timeLogData(actor, query)
      return data && <TimeLogs orgSlug={orgSlug} data={data} initialView={query.month ? "calendar" : "list"} base={`${base}?tab=logs`} timesheetHref={`${base}/timesheets`} />
    }
    case "timesheets":
      return <Weeks weeks={await myWeeks(actor, today)} base={base} />
    case "jobs": {
      const [rows, people] = await Promise.all([jobRows(actor), assignable(actor)])
      return <Jobs orgSlug={orgSlug} rows={rows} people={people} />
    }
    case "files": {
      const [rows, canUpload] = await Promise.all([documentRows(orgId, employeeId), storageReady()])
      return (
        <section aria-label="My documents" className={cn(card, "p-5")}>
          <p className="mb-4 text-sm text-muted">Only you and HR can see these. PDF, JPG, PNG or Word, up to 10 MB each.</p>
          <Documents orgSlug={orgSlug} employeeId={employeeId} rows={rows} canUpload={canUpload} canDelete={PROFILE_REVIEWERS.includes(actor.role)} />
        </section>
      )
    }
    case "cases": {
      const tickets = await unscopedPrisma.helpDeskTicket.findMany({
        where: { orgId, createdById: actor.userId },
        select: { id: true, title: true, category: true, status: true, createdAt: true, _count: { select: { replies: true } } },
        orderBy: { createdAt: "desc" },
        take: 100,
      })
      return <Cases orgSlug={orgSlug} tickets={tickets.map(({ _count, ...t }) => ({ ...t, createdAt: t.createdAt.toISOString(), replies: _count.replies }))} />
    }
    case "goals": {
      const goals = await getMyGoals(actor)
      return (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-muted">Your goals and how far you are.</p>
            <AddGoal orgSlug={orgSlug} />
          </div>
          {goals.length ? <GoalCards goals={goals} orgSlug={orgSlug} todayIso={isoDay(today)} /> : <p className={cn(card, "p-8 text-center text-sm text-muted")}>You have no goals yet.</p>}
        </div>
      )
    }
    case "feedback": {
      const [rows, people] = await Promise.all([feedbackRows(actor), colleagues(actor)])
      return <Feedback orgSlug={orgSlug} people={people.filter((p) => p.id !== employeeId)} {...rows} />
    }
    case "related": {
      const [rows, documents, canUpload] = await Promise.all([entryRows(orgId, employeeId), documentRows(orgId, employeeId), storageReady()])
      return <RelatedForms orgSlug={orgSlug} employeeId={employeeId} rows={rows} documents={documents} isHr={PROFILE_REVIEWERS.includes(actor.role)} isSelf canUpload={canUpload} currency={currency} />
    }
    default:
      return null
  }
}

const STATE: Record<RequestState, { label: string; cls: string }> = {
  waiting: { label: "Waiting", cls: "bg-amber-50 text-amber-800" },
  approved: { label: "Approved", cls: "bg-emerald-50 text-emerald-700" },
  rejected: { label: "Rejected", cls: "bg-red-50 text-red-700" },
  sent_back: { label: "Sent back", cls: "bg-red-50 text-red-700" },
  withdrawn: { label: "Cancelled", cls: "bg-page text-muted" },
}

/** What waits for this person (HR, and anyone with direct reports), then what they sent themselves. */
async function Approvals({ actor }: { actor: Actor }) {
  const { orgSlug } = actor
  const approver = canSeeApprovals(await loadRouting(unscopedPrisma, actor.orgId), actor)
  const hr = PROFILE_REVIEWERS.includes(actor.role)
  const [rows, profiles, forms, mine] = await Promise.all([
    approver ? getApprovalRows(orgSlug, {}) : [],
    hr ? profileRequestRows(actor) : [],
    hr ? formRequestRows(actor) : [],
    myRequests(actor),
  ])
  const total = rows.length + profiles.length + forms.length
  return (
    <div className="space-y-6">
      {approver && (
        <section aria-labelledby="for-me" className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 id="for-me" className="text-[15px] font-semibold text-ink">Waiting for you ({total})</h2>
            <Link href={`/${orgSlug}/people/approvals`} className="inline-flex items-center gap-1 text-sm font-semibold text-brand hover:text-brand-dark">Open approvals <ArrowRight className="h-4 w-4" aria-hidden /></Link>
          </div>
          {hr && <ProfileRequests rows={profiles} orgSlug={orgSlug} />}
          {hr && <FormRequests rows={forms} orgSlug={orgSlug} />}
          {rows.length > 0 && <ApprovalsTable key={rows.map((r) => r.id).join()} rows={rows} orgSlug={orgSlug} />}
          {total === 0 && <p className={cn(card, "p-6 text-center text-sm text-muted")}>Nothing is waiting for you.</p>}
        </section>
      )}
      <section aria-labelledby="my-requests" className="space-y-3">
        <h2 id="my-requests" className="text-[15px] font-semibold text-ink">My requests</h2>
        {mine.length === 0 ? (
          <p className={cn(card, "p-6 text-center text-sm text-muted")}>You have not sent anything for approval yet.</p>
        ) : (
          <ul className={cn(card, "divide-y divide-line overflow-hidden")}>
            {mine.map((r) => (
              <li key={r.id}>
                <Link href={r.href} className="flex items-start gap-3 px-4 py-3 hover:bg-page sm:px-5">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-ink">{r.what} <span className="font-normal text-muted">{r.detail}</span></span>
                    <span className="block text-xs text-muted">Sent {r.sent}</span>
                    {(r.state === "rejected" || r.state === "sent_back") && r.reason && <span className="block break-words text-xs text-red-700">Reason: {r.reason}</span>}
                  </span>
                  <span className={cn(chip, STATE[r.state].cls)}>{STATE[r.state].label}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

const WEEK: Record<SheetWeek["status"], { label: string; cls: string }> = {
  none: { label: "Not started", cls: "bg-page text-muted" },
  draft: { label: "Draft", cls: "bg-sky-50 text-sky-800" },
  submitted: STATE.waiting,
  approved: STATE.approved,
}

async function Weeks({ weeks, base }: { weeks: SheetWeek[]; base: string }) {
  const show = await getDisplay()
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted">This week and the 12 weeks before it.</p>
        <Link href={`${base}/timesheets`} className="inline-flex h-9 flex-shrink-0 items-center rounded-lg bg-brand px-3.5 text-sm font-semibold text-white hover:bg-brand-dark">Fill in this week</Link>
      </div>
      <ul className={cn(card, "divide-y divide-line overflow-hidden")}>
        {weeks.map((w, i) => (
          <li key={w.week}>
            <Link href={`${base}/timesheets?week=${w.week}`} className="flex items-center gap-3 px-4 py-3 hover:bg-page sm:px-5">
              <span className="min-w-0 flex-1 text-sm font-semibold text-ink">
                {show.range(w.week, new Date(new Date(w.week).getTime() + 6 * 86400000))}
                {i === 0 && <span className="ml-2 text-xs font-normal text-muted">This week</span>}
              </span>
              <span className="text-sm tabular-nums text-muted">{duration(w.minutes)} hrs</span>
              <span className={cn(chip, "w-24 text-center", WEEK[w.status].cls)}>{WEEK[w.status].label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
