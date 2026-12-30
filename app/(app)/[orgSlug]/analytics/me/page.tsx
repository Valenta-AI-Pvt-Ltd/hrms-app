import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, CalendarDays, Lock } from "lucide-react"
import { ChartCard } from "@/components/analytics/chart-card"
import { headBtn, ModuleHead } from "@/components/analytics/module-head"
import { MyCalendar, type CalDay, type Look } from "@/components/analytics/my-calendar"
import { requireActor, isServiceError } from "@/lib/access"
import type { Asked } from "@/lib/analytics/period"
import { cn } from "@/lib/utils"
import { myAnalytics, type MyAnalytics } from "@/server/analytics/me"
import { may, NotAllowed } from "@/server/analytics/scope"

export const metadata = { title: "My analytics" }

const card = "rounded-2xl border border-line bg-white p-5"
const link = "text-[13px] font-semibold text-[#2e4a75] underline underline-offset-[3px] hover:text-brand"
const LEAVE_COLORS = ["#3a6fb5", "#8b5cf6", "#0f9f8f", "#d97706", "#e0527a", "#6b9b1e"]
const Title = ({ children, href, action }: { children: React.ReactNode; href?: string; action?: string }) => <div className="flex items-baseline justify-between gap-2"><h2 className="text-base font-bold text-ink">{children}</h2>{href && action && <Link href={href} className={link}>{action}</Link>}</div>
const Bar = ({ share, color }: { share: number; color: string }) => <span aria-hidden className="block h-2.5 overflow-hidden rounded-full bg-[#eef1f4]"><span className="block h-full rounded-full" style={{ width: `${Math.min(100, Math.max(0, share))}%`, background: color }} /></span>

const lookOf = (d: MyAnalytics["days"][number]): Look | null =>
  d.state === "leave" || d.state === "half_leave" ? "leave"
    : d.state === "present" || d.state === "in_progress" ? (d.home ? "home" : "office")
      : d.state === "absent" ? "absent" : d.state === "no_checkout" ? "open" : d.state === "holiday" ? "holiday" : d.state === "weekend" ? "off" : d.state === "today" ? "today" : null

export default async function MyAnalyticsPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<Asked> }) {
  const [{ orgSlug }, asked] = await Promise.all([params, searchParams])
  let m, team, role
  try {
    const actor = await requireActor(orgSlug)
    team = may(actor, "analytics.view")
    role = actor.role
    m = await myAnalytics(actor, asked)
  } catch (e) {
    if (e instanceof NotAllowed || (e instanceof Error && e.name === "AuthError" && !isServiceError(e))) notFound()
    throw e
  }
  const base = `/${orgSlug}`
  const head = <ModuleHead title="My analytics" role={role} scope="Your attendance, leave and goals" label="My analytics" actions={team && <Link href={`${base}/analytics`} className={headBtn}><ArrowLeft aria-hidden /> Back to Analytics</Link>} />
  const banner = <p className="flex items-center gap-2 rounded-xl bg-brand-tint px-3.5 py-2.5 text-[13px] font-semibold text-[#1e3a63]"><Lock className="h-4 w-4 flex-shrink-0" aria-hidden /> Only you see this page</p>
  if (!m) return <div className="space-y-4">{head}{banner}<p className="rounded-2xl border border-dashed border-line bg-white px-6 py-14 text-center text-sm text-muted">Your account has no employee record, so there is nothing to show.</p></div>

  const days: CalDay[] = m.days.map((d) => ({ date: d.date, label: d.label, look: lookOf(d), text: d.text }))
  const today = m.days.find((d) => d.state === "today" || d.state === "in_progress")?.date ?? [...m.days].reverse().find((d) => d.state !== "upcoming")?.date ?? null
  const figures: [string, string | number, string, string][] = [
    ["Present", m.totals.present, "days", `Of ${m.totals.workdays} working ${m.totals.workdays === 1 ? "day" : "days"} so far`],
    ["From home", m.totals.home, "days", "Included in present"],
    ["Leave", m.totals.leave, "days", "Approved, in this month"],
    ["Average", m.totals.hours === null ? "–" : m.totals.hours, m.totals.hours === null ? "" : "h", "Per day worked, breaks included"],
  ]

  return (
    <div className="space-y-4">
      {head}
      {banner}
      <nav aria-label="Month" className="flex flex-wrap gap-2">{[["month", "This month"], ["last", "Last month"]].map(([k, name]) => <Link key={k} href={`${base}/analytics/me${k === "last" ? "?period=last" : ""}`} aria-current={m.period.preset === k ? "page" : undefined} className={cn("inline-flex min-h-[38px] items-center gap-2 rounded-[10px] border px-3 text-[13px] font-semibold", m.period.preset === k ? "border-brand bg-brand-tint text-ink" : "border-gray-300 bg-white text-ink hover:border-brand")}><CalendarDays className="h-[15px] w-[15px]" aria-hidden />{name}</Link>)}</nav>
      <section aria-label={`Figures for ${m.period.text}`} className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {figures.map(([label, value, unit, note]) => <div key={label} className="flex flex-col gap-1 rounded-2xl border border-line bg-white p-4"><span className="text-[13px] font-semibold text-muted">{label}</span><span className="text-[28px] font-bold leading-tight tabular-nums text-ink">{value}{unit && <span className="text-sm font-semibold text-muted"> {unit}</span>}</span><span className="text-xs text-muted">{note}</span></div>)}
      </section>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <section className={cn(card, "space-y-3.5")}>
            <Title href={`${base}/attendance`} action="My attendance">{m.period.text}</Title>
            <MyCalendar days={days} start={today} />
          </section>
          <ChartCard chart={m.monthly} />
        </div>
        <div className="space-y-4">
          <section className={cn(card, "space-y-3.5")}>
            <Title href={`${base}/leave`} action="Request leave">My leave</Title>
            {m.leave.length === 0 ? <p className="text-sm text-muted">No leave days yet.</p> : m.leave.map((l, i) => (
              <div key={l.name} className="space-y-1.5">
                <div className="flex justify-between gap-3 text-sm"><span className="font-semibold text-ink">{l.name}</span><span className="text-[#374151]"><b className="font-bold tabular-nums">{l.left}</b> of {l.given} days left</span></div>
                <Bar share={(l.left / l.given) * 100} color={LEAVE_COLORS[i % LEAVE_COLORS.length]} />
              </div>
            ))}
          </section>
          <section className={cn(card, "space-y-2.5")}>
            <Title>Coming up</Title>
            {m.coming.length === 0 ? <p className="text-sm text-muted">No leave or holidays in the next two months.</p> : m.coming.map((c) => {
              const d = new Date(`${c.day}T00:00:00Z`)
              return (
                <div key={c.text + c.day} className="flex items-center gap-3">
                  <span aria-hidden className={cn("flex w-12 flex-none flex-col rounded-xl py-1.5 text-center", c.holiday ? "bg-page" : "bg-[#e7f6ee]")}><b className="text-base leading-tight text-ink">{d.getUTCDate()}</b><span className="text-[11px] text-muted">{d.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })}</span></span>
                  <div className="min-w-0 text-sm"><b className="block font-semibold text-ink">{c.text}</b><span className="block text-[13px] text-muted">{c.when}</span></div>
                </div>
              )
            })}
          </section>
          <section className={cn(card, "space-y-3.5")}>
            <Title href={`${base}/performance/goals`} action="Open goals">My goals</Title>
            {m.goals.length === 0 ? <p className="text-sm text-muted">No open goals. <Link href={`${base}/performance/goals`} className="font-semibold text-brand hover:underline">Set one</Link></p> : m.goals.map((g) => (
              <div key={g.title} className="space-y-1.5">
                <div className="flex justify-between gap-2 text-sm"><span className="min-w-0 truncate font-semibold text-ink">{g.title}</span><span className="text-[#374151]">{g.progress === null ? "No target" : `${g.progress}%`}</span></div>
                {g.progress !== null && <Bar share={g.progress} color="#0f9f8f" />}
                {g.due && <span className="block text-xs text-muted">Due {g.due}</span>}
              </div>
            ))}
          </section>
        </div>
      </div>
    </div>
  )
}
