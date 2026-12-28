// The Home tabs that load their own data. Each one is rendered only while it is open.
import Link from "next/link"
import { ArrowRight, CalendarRange, Check, ChevronRight, CircleDashed, Clock3, FolderLock, Inbox, Info, Target, PenLine, type LucideIcon } from "lucide-react"
import { MyRequestsTable } from "@/components/home/my-requests-table"
import { STATE } from "@/components/home/request-state"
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
import { GoalCards, GoalsEmpty, goalState } from "@/components/performance/goal-list"
import { goalProgress } from "@/lib/goals"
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
import { myRequests, myWeeks } from "@/server/my-requests"
import { PROFILE_REVIEWERS, profileRequestRows } from "@/server/profile-requests"
import { entryRows, formRequestRows } from "@/server/related-forms"
import { timeLogData } from "@/server/time-logs"
import type { SheetWeek } from "@/server/work-totals"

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
        <section aria-labelledby="files-heading" className="space-y-4">
          <TabHead
            icon={FolderLock}
            id="files-heading"
            title="My documents"
            sub="Only you and HR can see these"
            action={<span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-medium text-muted ring-1 ring-inset ring-line"><Info className="h-3.5 w-3.5 text-brand" aria-hidden /> PDF, JPG, PNG or Word · up to 10 MB each</span>}
          />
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
      const todayIso = isoDay(today)
      const states = goals.map((g) => goalState(g, todayIso).key)
      const progress = goals.map((g) => goalProgress(g.currentValue, g.targetValue)).filter((p): p is number => p !== null)
      const stats = [
        { label: "Goals", value: goals.length, tone: "text-ink" },
        { label: "On track", value: states.filter((s) => s === "track").length, tone: "text-brand" },
        { label: "Due soon or late", value: states.filter((s) => s === "soon" || s === "overdue").length, tone: "text-amber-700" },
        { label: "Completed", value: states.filter((s) => s === "done").length, tone: "text-emerald-700" },
      ]
      const avg = progress.length ? Math.round(progress.reduce((n, p) => n + p, 0) / progress.length) : 0
      return (
        <section aria-labelledby="goals-heading" className="space-y-4">
          <TabHead icon={Target} id="goals-heading" title="My goals" sub="What you are working towards and how far you are" action={<AddGoal orgSlug={orgSlug} />} />
          {goals.length > 0 && (
            <div className="grid gap-3 rounded-2xl border border-brand-light/40 bg-white p-4 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,2fr)] sm:items-center sm:p-5">
              <div>
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-sm font-semibold text-ink">Average progress</p>
                  <span className="text-xl font-semibold tabular-nums text-ink">{avg}%</span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-page">
                  <div className="h-full origin-left rounded-full bg-gradient-to-r from-ink to-brand motion-safe:animate-grow-x" style={{ width: `${Math.max(2, avg)}%` }} />
                </div>
              </div>
              <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:border-l sm:border-line sm:pl-4">
                {stats.map((s) => (
                  <div key={s.label} className="rounded-xl bg-page/70 px-3 py-2">
                    <dt className="truncate text-[11px] font-medium text-muted">{s.label}</dt>
                    <dd className={cn("text-lg font-semibold tabular-nums", s.tone)}>{s.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
          {goals.length ? (
            <GoalCards goals={goals} orgSlug={orgSlug} todayIso={todayIso} />
          ) : (
            <div className="rounded-2xl border border-dashed border-brand-light/60 bg-white">
              <GoalsEmpty title="You have no goals yet" text="Add a goal with a target and a due date, then update it as you go." />
            </div>
          )}
        </section>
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

/** Header used by the cards in this tab: icon tile, title and a short line */
function TabHead({ icon: Icon, id, title, sub, action }: { icon: LucideIcon; id: string; title: string; sub?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl border border-brand-light text-brand" aria-hidden>
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h2 id={id} className="text-[15px] font-semibold text-ink">{title}</h2>
          {sub && <div className="text-sm text-muted">{sub}</div>}
        </div>
      </div>
      {action}
    </div>
  )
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
          <TabHead
            icon={Inbox}
            id="for-me"
            title="Waiting for you"
            sub={total === 0 ? "Nothing to review" : `${total} to review`}
            action={<Link href={`/${orgSlug}/people/approvals`} className="inline-flex items-center gap-1 text-sm font-semibold text-brand hover:text-brand-dark">Open approvals <ArrowRight className="h-4 w-4" aria-hidden /></Link>}
          />
          {hr && <ProfileRequests rows={profiles} orgSlug={orgSlug} />}
          {hr && <FormRequests rows={forms} orgSlug={orgSlug} />}
          {rows.length > 0 && <ApprovalsTable key={rows.map((r) => r.id).join()} rows={rows} orgSlug={orgSlug} />}
          {total === 0 && <p className="rounded-2xl border border-dashed border-brand-light/60 bg-white p-6 text-center text-sm text-muted">Nothing is waiting for you.</p>}
        </section>
      )}
      <MyRequestsTable rows={mine} />
    </div>
  )
}

const WEEK: Record<SheetWeek["status"], { label: string; cls: string; icon: LucideIcon }> = {
  none: { label: "Not started", cls: "bg-white text-muted ring-1 ring-inset ring-line", icon: CircleDashed },
  draft: { label: "Draft", cls: "bg-brand-tint text-brand ring-1 ring-inset ring-brand-light/60", icon: PenLine },
  submitted: { label: STATE.waiting.label, cls: STATE.waiting.cls, icon: Clock3 },
  approved: { label: STATE.approved.label, cls: STATE.approved.cls, icon: Check },
}

const DAY = 86400000

/** The last 13 weeks of timesheets: a summary strip, then one table row a week. */
async function Weeks({ weeks, base }: { weeks: SheetWeek[]; base: string }) {
  const show = await getDisplay()
  const total = weeks.reduce((n, w) => n + w.minutes, 0)
  const filled = weeks.filter((w) => w.minutes > 0).length
  const sent = weeks.filter((w) => w.status === "submitted" || w.status === "approved").length
  const scale = Math.max(40 * 60, ...weeks.map((w) => w.minutes))
  const stats = [
    { label: "Hours logged", value: duration(total), note: "13 weeks" },
    { label: "Weeks with time", value: String(filled), note: `of ${weeks.length}` },
    { label: "Sent or approved", value: String(sent), note: sent === 1 ? "week" : "weeks" },
    { label: "Average a week", value: duration(filled ? Math.round(total / filled) : 0), note: "hrs" },
  ]
  return (
    <section aria-labelledby="weeks-heading" className="space-y-4">
      <TabHead
        icon={CalendarRange}
        id="weeks-heading"
        title="My timesheets"
        sub="This week and the 12 weeks before it"
        action={
          <Link href={`${base}/timesheets`} className="inline-flex h-10 flex-shrink-0 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white shadow-sm shadow-brand/30 hover:bg-brand-dark">
            <PenLine className="h-4 w-4" aria-hidden /> Fill in this week
          </Link>
        }
      />
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s, i) => (
          <div key={s.label} className="rounded-2xl border border-brand-light/40 bg-white p-4 motion-safe:animate-rise" style={{ animationDelay: `${i * 50}ms` }}>
            <dt className="text-xs font-medium text-muted">{s.label}</dt>
            <dd className="mt-1 flex items-baseline gap-1.5">
              <span className="text-xl font-semibold tabular-nums text-ink">{s.value}</span>
              <span className="text-xs text-muted">{s.note}</span>
            </dd>
          </div>
        ))}
      </dl>
      <div className="overflow-hidden rounded-2xl border border-brand-light/40 bg-white motion-safe:animate-rise" style={{ animationDelay: "120ms" }}>
        <table className="w-full text-sm">
          <thead className="bg-page text-left text-xs font-semibold uppercase tracking-wide text-muted">
            <tr>
              <th scope="col" className="px-4 py-3 sm:px-5">Week</th>
              <th scope="col" className="hidden px-4 py-3 md:table-cell md:w-[38%]">Hours</th>
              <th scope="col" className="px-4 py-3 text-right sm:w-36 sm:text-left">Status</th>
              <th scope="col" className="hidden w-12 px-2 py-3 sm:table-cell"><span className="sr-only">Open</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {weeks.map((w, i) => {
              const start = new Date(w.week)
              const st = WEEK[w.status]
              const Icon = st.icon
              const href = `${base}/timesheets?week=${w.week}`
              return (
                <tr key={w.week} className={cn("group relative transition-colors hover:bg-brand-tint/40", i === 0 && "bg-brand-tint/25")}>
                  <td className="px-4 py-3 sm:px-5">
                    <Link href={href} className="flex items-center gap-3 after:absolute after:inset-0">
                      <span className={cn("hidden h-10 w-10 flex-shrink-0 flex-col sm:flex items-center justify-center rounded-xl leading-none", i === 0 ? "bg-ink text-white" : "bg-brand-tint text-brand")} aria-hidden>
                        <span className="text-[13px] font-semibold tabular-nums">{show.day(start, { day: "numeric" })}</span>
                        <span className="mt-0.5 text-[10px] font-medium uppercase">{show.day(start, { month: "short" })}</span>
                      </span>
                      <span className="min-w-0">
                        <span className="block whitespace-nowrap font-semibold text-ink">{show.range(w.week, new Date(start.getTime() + 6 * DAY))}</span>
                        {i === 0 ? <span className="text-xs font-medium text-brand">This week</span> : <span className="text-xs text-muted">{i === 1 ? "Last week" : `${i} weeks ago`}</span>}
                        <span className={cn("text-xs tabular-nums md:hidden", w.minutes ? "font-semibold text-ink" : "text-muted")}> · {duration(w.minutes)} hrs</span>
                      </span>
                    </Link>
                  </td>
                  <td className="hidden px-4 py-3 md:table-cell">
                    <div className="flex items-center gap-3">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-page">
                        {w.minutes > 0 && <div className="h-full origin-left rounded-full bg-gradient-to-r from-ink to-brand motion-safe:animate-grow-x" style={{ width: `${Math.max(3, (w.minutes / scale) * 100)}%` }} />}
                      </div>
                      <span className={cn("w-16 text-right tabular-nums", w.minutes ? "font-semibold text-ink" : "text-muted")}>{duration(w.minutes)}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right sm:text-left">
                    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold", st.cls)}>
                      <Icon className="h-3.5 w-3.5" aria-hidden /> {st.label}
                    </span>
                  </td>
                  <td className="hidden px-2 py-3 text-right sm:table-cell">
                    <ChevronRight className="ml-auto h-4 w-4 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-brand" aria-hidden />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}
