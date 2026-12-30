import Link from "next/link"
import { notFound } from "next/navigation"
import { BarChart2, CalendarDays, ChevronRight, Target } from "lucide-react"
import { ChartCard } from "@/components/analytics/chart-card"
import { requireActor, isServiceError } from "@/lib/access"
import type { DayState } from "@/lib/attendance"
import type { Asked } from "@/lib/analytics/period"
import { cn } from "@/lib/utils"
import { myAnalytics } from "@/server/analytics/me"
import { may, NotAllowed } from "@/server/analytics/scope"

export const metadata = { title: "My analytics" }

const LOOK: Partial<Record<DayState | "home", { name: string; cls: string }>> = {
  present: { name: "Office", cls: "bg-brand-light text-ink" }, home: { name: "Home", cls: "bg-[#0f9f8f] text-white" }, leave: { name: "Leave", cls: "bg-violet-200 text-violet-950" },
  absent: { name: "Absent", cls: "bg-red-100 text-red-900 ring-1 ring-inset ring-red-300" }, no_checkout: { name: "No check-out", cls: "bg-amber-100 text-amber-900 ring-1 ring-inset ring-amber-300" }, holiday: { name: "Holiday", cls: "bg-ink text-white" }, weekend: { name: "Weekend", cls: "bg-page text-muted" },
}
const card = "rounded-2xl border border-line bg-white p-4 sm:p-5"
const Title = ({ children, href }: { children: React.ReactNode; href: string }) => <div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-[15px] font-semibold text-ink">{children}</h2><Link href={href} className="inline-flex items-center text-[13px] font-semibold text-brand hover:text-brand-dark">Open <ChevronRight className="h-4 w-4" aria-hidden /></Link></div>
const Bar = ({ share }: { share: number }) => <span aria-hidden className="mt-1.5 block h-2 rounded-full bg-brand-tint"><span className="block h-full rounded-full bg-brand" style={{ width: `${Math.min(100, Math.max(0, share))}%` }} /></span>

export default async function MyAnalyticsPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<Asked> }) {
  const [{ orgSlug }, asked] = await Promise.all([params, searchParams])
  let m, team
  try {
    const actor = await requireActor(orgSlug)
    team = may(actor, "analytics.view")
    m = await myAnalytics(actor, asked)
  } catch (e) {
    if (e instanceof NotAllowed || (e instanceof Error && e.name === "AuthError" && !isServiceError(e))) notFound()
    throw e
  }
  const base = `/${orgSlug}`
  const header = (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-3"><span aria-hidden className="flex h-12 w-12 items-center justify-center rounded-2xl bg-ink text-white"><BarChart2 className="h-6 w-6" /></span><div><h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">My analytics</h1><p className="mt-0.5 text-[13px] text-muted">Only you see this page.</p></div></div>
      {team && <Link href={`${base}/analytics`} className="text-sm font-semibold text-brand hover:text-brand-dark">Back to Analytics</Link>}
    </div>
  )
  if (!m) return <div className="space-y-5">{header}<p className="rounded-2xl border border-dashed border-line bg-white px-6 py-14 text-center text-sm text-muted">Your account has no employee record, so there is nothing to show.</p></div>
  const lookOf = (d: (typeof m.days)[number]) => LOOK[d.home && d.state !== "leave" ? "home" : d.state === "in_progress" ? "present" : d.state === "half_leave" ? "leave" : d.state]
  const shown = [...new Set(m.days.map(lookOf).filter((l) => l !== undefined))]
  const lead = m.days.length ? (new Date(`${m.days[0].date}T00:00:00Z`).getUTCDay() + 6) % 7 : 0

  return (
    <div className="space-y-5">
      {header}
      <nav aria-label="Month" className="flex gap-2">{[["month", "This month"], ["last", "Last month"]].map(([k, name]) => <Link key={k} href={`${base}/analytics/me${k === "last" ? "?period=last" : ""}`} aria-current={m.period.preset === k ? "page" : undefined} className={cn("inline-flex h-10 items-center rounded-full border px-4 text-sm font-medium", m.period.preset === k ? "border-brand bg-brand-tint text-ink" : "border-line bg-white text-muted hover:text-ink")}>{name}</Link>)}</nav>
      <section aria-label={`Figures for ${m.period.text}`} className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {[["Present", m.totals.present, "days"], ["From home", m.totals.home, "of these days"], ["Leave", m.totals.leave, "days"], ["Average", m.totals.hours === null ? "–" : `${m.totals.hours} h`, "per day, breaks included"]].map(([label, value, sub]) => <div key={label} className={card}><p className="text-sm font-medium text-muted">{label}</p><p className="mt-2 text-[28px] font-semibold leading-none tabular-nums text-ink">{value}</p><p className="mt-1.5 text-xs text-muted">{sub}</p></div>)}
      </section>
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        <section className={card}>
          <Title href={`${base}/attendance`}>{m.period.text}</Title>
          <ol className="grid grid-cols-7 gap-1.5">
            {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <li key={i} aria-hidden className="text-center text-[11px] font-semibold text-muted">{d}</li>)}
            {Array.from({ length: lead }, (_, i) => <li key={`x${i}`} aria-hidden />)}
            {m.days.map((d) => { const l = lookOf(d); return <li key={d.date} title={`${d.label}: ${l?.name ?? "nothing yet"}${d.half ? ", half a day of leave" : ""}`} className={cn("flex h-9 items-center justify-center rounded-lg text-xs tabular-nums", l?.cls ?? "border border-dashed border-line text-muted")}><span aria-hidden>{Number(d.date.slice(8))}</span><span className="sr-only">{d.label}: {l?.name ?? "nothing yet"}</span></li> })}
          </ol>
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted">{shown.map((l) => <li key={l.name} className="flex items-center gap-1.5"><span aria-hidden className={cn("h-3 w-3 rounded", l.cls)} />{l.name}</li>)}</ul>
        </section>
        <section className={card}>
          <Title href={`${base}/leave`}>My leave</Title>
          {m.leave.length === 0 ? <p className="text-sm text-muted">No leave days yet.</p> : <ul className="space-y-4">{m.leave.map((l) => <li key={l.name} className="text-sm text-ink"><span className="flex justify-between gap-3"><span>{l.name}</span><b className="font-semibold tabular-nums">{l.left} of {l.given} left</b></span><Bar share={(l.left / l.given) * 100} /></li>)}</ul>}
        </section>
        <ChartCard chart={m.monthly} />
        <div className="space-y-5">
          <section className={card}>
            <h2 className="mb-3 flex items-center gap-2 text-[15px] font-semibold text-ink"><CalendarDays className="h-4 w-4 text-brand" aria-hidden /> Coming up</h2>
            {m.coming.length === 0 ? <p className="text-sm text-muted">No leave or holidays in the next two months.</p> : <ul className="space-y-2.5 text-sm">{m.coming.map((c) => <li key={c.text + c.when} className="flex justify-between gap-3"><span className="text-ink">{c.text}</span><span className="whitespace-nowrap text-muted">{c.when}</span></li>)}</ul>}
          </section>
          <section className={card}>
            <h2 className="mb-3 flex items-center gap-2 text-[15px] font-semibold text-ink"><Target className="h-4 w-4 text-brand" aria-hidden /> My open goals</h2>
            {m.goals.length === 0 ? <p className="text-sm text-muted">No open goals. <Link href={`${base}/performance`} className="font-semibold text-brand hover:underline">Set one</Link></p> : <ul className="space-y-3.5">{m.goals.map((g) => <li key={g.title} className="text-sm text-ink"><span className="flex justify-between gap-3"><span className="min-w-0 truncate">{g.title}</span><b className="font-semibold tabular-nums">{g.progress === null ? "no target" : `${g.progress}%`}</b></span>{g.progress !== null && <Bar share={g.progress} />}</li>)}</ul>}
          </section>
        </div>
      </div>
    </div>
  )
}
