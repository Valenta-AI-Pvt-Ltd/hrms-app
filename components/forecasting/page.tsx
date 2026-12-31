import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, ArrowRight, CalendarCheck2, CalendarRange, Plane, UserMinus, Users, type LucideIcon } from "lucide-react"
import { ChartCard } from "@/components/analytics/chart-card"
import { ForecastChart, GREEN } from "@/components/forecasting/forecast-chart"
import { Choice, ForecastHeader, RangePick, Segments } from "@/components/forecasting/frame"
import { AccuracyBadge, card, Delta, Locked, Methods, NoForecast, Notice, Progress, Risk, RISK, Spark, Waiting, Why } from "@/components/forecasting/parts"
import { Scenarios } from "@/components/forecasting/scenarios"
import { isServiceError, requireActor } from "@/lib/access"
import { METRICS, type Accuracy, type Ahead, type Metric, type Point, type StoredForecast } from "@/lib/forecast/types"
import { aheadName, chosenAhead, cut, inShort, offBy, progressOf, reaches, say } from "@/lib/forecast/words"
import { cn } from "@/lib/utils"
import { may, mayPayroll, NotAllowed } from "@/server/analytics/scope"
import { accuracy, history, lastRuns, loadWho, metricPage, metricsOf, overview, PAGE, scenarios, type Checked, type RunInfo, type Shown, type Who } from "@/server/forecasting/load"

export type Asked = Record<string, string | string[] | undefined>
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)
const TABS = [
  { id: "overview", label: "Overview", permission: "forecasting.view" },
  ...Object.entries(METRICS).map(([id, m]) => ({ id, label: m.title as string, permission: m.permission as string })),
  { id: "recruitment", label: "Recruitment", permission: "forecasting.recruitment.view" },
  { id: "payroll", label: "Payroll", permission: "payroll" }, // whoever may open Payroll analytics
  { id: "scenarios", label: "Scenarios", permission: "forecasting.scenario.run" },
  { id: "history", label: "History and accuracy", permission: "forecasting.history.view" },
]
const WHAT: Record<Metric, { title: string; sub: string; unit: string; back: number }> = {
  headcount: { title: "Headcount", sub: "People at the end of each month", unit: "people", back: 36 },
  attrition: { title: "People leaving", sub: "People whose last day was in the month", unit: "people", back: 36 },
  attendance: { title: "Attendance", sub: "Share of expected working days on which people came. Weekends and holidays are left out", unit: "points", back: 90 },
  leave: { title: "Leave", sub: "Days of approved leave per week, from Monday", unit: "days", back: 78 },
}

async function load(orgSlug: string, name: string, asked: Asked) {
  try {
    const actor = await requireActor(orgSlug)
    const tab = TABS.find((t) => t.id === name)!
    const w = await loadWho(actor, asked)
    if (!(tab.id === "payroll" ? mayPayroll(actor, w.s.settings) : may(actor, tab.permission))) throw new NotAllowed(tab.permission)
    const runs = await lastRuns(w)
    if (Object.hasOwn(METRICS, name)) return { w, runs, data: { kind: "metric" as const, metric: name as Metric, page: await metricPage(w, name as Metric, one(asked.id)) } }
    if (name === "scenarios") return { w, runs, data: { kind: "scenarios" as const, page: await scenarios(w) } }
    if (name === "recruitment" || name === "payroll") return { w, runs, data: { kind: "later" as const, page: name as "recruitment" | "payroll" } }
    if (name === "history") return { w, runs, data: { kind: "history" as const, page: { checked: may(actor, "forecasting.model_performance.view") ? await accuracy(w) : [], list: await history(w, { metric: one(asked.metric), status: one(asked.status), page: Math.floor(Number(one(asked.page))) || 1 }) } } }
    return { w, runs, data: { kind: "overview" as const, page: await overview(w) } }
  } catch (e) {
    // Not allowed looks the same as not existing. A database failure goes to the error page
    if (e instanceof NotAllowed || (e instanceof Error && e.name === "AuthError" && !isServiceError(e))) notFound()
    throw e
  }
}
type Loaded = Awaited<ReturnType<typeof load>>["data"]
type Of<K extends Loaded["kind"]> = Extract<Loaded, { kind: K }>["page"]
type Ctx = { orgSlug: string; w: Who; runs: RunInfo[]; asked: Asked; active: boolean }

/** Every page of Forecasting: the same frame, with what this person may see. */
export async function ForecastPage({ orgSlug, name, asked }: { orgSlug: string; name: string; asked: Asked }) {
  if (!TABS.some((t) => t.id === name)) notFound()
  const { w, runs, data } = await load(orgSlug, name, asked)
  const active = runs.some((r) => r.status === "WAITING" || r.status === "RUNNING")
  const c: Ctx = { orgSlug, w, runs, asked, active }
  const opened = data.kind === "metric" ? data.page : null
  const made = opened?.forecast ?? null
  const ready = runs.find((r) => r.status === "READY")
  const date = made ? made.result && made.madeOn : ready?.at
  const pick = data.kind !== "metric" || !opened?.past
  const people = `${w.group.people.toLocaleString("en-IN")} ${w.group.people === 1 ? "person" : "people"}`
  return (
    <div className="space-y-5">
      <ForecastHeader
        orgSlug={orgSlug} role={w.actor.role} scope={`${opened?.name ?? w.group.name}, ${people}${date ? `. Forecast made ${w.s.show.on(date)}` : ". No forecast yet"}`}
        tabs={TABS.filter((t) => t.id === "payroll" || may(w.actor, t.permission)).map(({ id, label }) => ({ id, label, ...(id === "payroll" ? { off: "Payroll forecast is not available yet. It needs pay data." } : {}) }))} canRun={may(w.actor, "forecasting.run")} active={active} failed={runs[0]?.status === "FAILED" ? runs[0].message ?? "" : null}
        file={made?.result && may(w.actor, "analytics.export") ? made.id : null} shownSince={ready ? w.s.show.day(ready.at, { day: "numeric", month: "long" }) : null}
      />
      {pick && w.groups.length > 1 && data.kind !== "metric" && data.kind !== "scenarios" && data.kind !== "history" && data.kind !== "later" && <div className="flex flex-wrap gap-3"><Department c={c} /></div>}
      {data.kind === "metric" ? <MetricView key={data.metric} c={c} metric={data.metric} page={data.page} />
        : data.kind === "scenarios" ? <ScenarioView c={c} page={data.page} />
          : data.kind === "history" ? <HistoryView c={c} page={data.page} />
            : data.kind === "later" ? <LaterView name={data.page} />
              : <Overview c={c} page={data.page} />}
    </div>
  )
}

const Department = ({ c, all }: { c: Ctx; all?: string }) => (
  <Choice label="Department" name="department" value={c.w.group.key === "company" ? "" : c.w.group.key.slice(5)} options={c.w.groups.map((g) => ({ value: g.key === "company" ? "" : g.key.slice(5), label: g.key === "company" && all ? all : g.name }))} />
)
const linkTo = (c: Ctx, page: string, more: Record<string, string> = {}) => {
  const q = new URLSearchParams({ ...(c.w.group.key.startsWith("dept:") ? { department: c.w.group.key.slice(5) } : {}), ...more })
  return `/${c.orgSlug}/forecasting/${page}${q.size ? `?${q}` : ""}`
}
const link = "font-semibold text-[#2e4a75] underline underline-offset-[3px] hover:text-brand"

const EVERY = { weekly: "every week", monthly: "every month", manual: "only when somebody chooses Run forecast" } as const
type Schedules = { forecastPeopleSchedule: keyof typeof EVERY; forecastTimeSchedule: keyof typeof EVERY }
const scheduleText = (st: Schedules) => st.forecastPeopleSchedule === st.forecastTimeSchedule
  ? `All forecasts are made ${EVERY[st.forecastPeopleSchedule]}.`
  : `Headcount and people leaving are made ${EVERY[st.forecastPeopleSchedule]}. Attendance and leave are made ${EVERY[st.forecastTimeSchedule]}.`
const scheduleOf = (st: Schedules, metric: Metric) => (metric === "headcount" || metric === "attrition" ? st.forecastPeopleSchedule : st.forecastTimeSchedule)

/** Every reason why there is nothing to show, each with what helps. */
function Missing({ c, forecast, metric }: { c: Ctx; forecast: Shown | null; metric?: Metric }) {
  const canSet = may(c.w.actor, "analytics.configure")
  const every = EVERY[metric ? scheduleOf(c.w.s.settings, metric) : c.w.s.settings.forecastPeopleSchedule]
  if (forecast?.status === "CONFIRM") return <NoForecast title="Since when are your records complete?" href={canSet ? `/${c.orgSlug}/analytics/settings` : undefined} action="Set the date">{forecast.message} {canSet ? "After you save the date, run the forecast again." : "A Super Admin or HR Admin can set this in the Analytics settings."}</NoForecast>
  if (forecast?.status === "NOT_ENOUGH" && metric) return <WaitView c={c} metric={metric} message={forecast.message} />
  if (forecast?.status === "NOT_ENOUGH") return <NoForecast title="Not enough data yet">{forecast.message}</NoForecast>
  if (c.active) return <NoForecast waiting title="The forecast is being made">This can take a minute. The page updates by itself.</NoForecast>
  return <NoForecast waiting title="No forecast yet">{`Forecasts are made ${every}. `}{may(c.w.actor, "forecasting.run") ? "Choose “Run forecast” to make them now." : "Please look again later, or ask your HR admin to run it."}</NoForecast>
}
const Old = ({ forecast }: { forecast: Shown }) => forecast.old ? <Notice>This forecast is more than two weeks old. Newer data is not in it.</Notice> : null
const Low = () => <Notice>This forecast was often wrong when we tested it on your past data. Use the range, not the single number.</Notice>

/* ---------------- Words and numbers shared by the overview and one forecast ---------------- */

const n0 = (v: number) => Math.round(v).toLocaleString("en-IN")
const avg = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length
/** The single number of a forecast: the last month of headcount, the average of the others. */
function figure(metric: Metric, shown: Ahead[]): { value: string; low: string; high: string; at: number; from: number; to: number } | null {
  if (!shown.length) return null
  const pick = (k: "value" | "low80" | "high80" | "low95" | "high95") => (metric === "headcount" ? shown.at(-1)![k] : avg(shown.map((p) => p[k])))
  const [v, lo, hi, lo95, hi95] = [pick("value"), pick("low80"), pick("high80"), pick("low95"), pick("high95")]
  // The bar shows the likely range inside the wider one, so a narrow range looks narrow
  const min = Math.min(lo95, lo), max = Math.max(hi95, hi), pad = (max - min) * 0.25 || 1, span = max - min + 2 * pad
  const at = (x: number) => ((x - min + pad) / span) * 100
  return { value: say(metric, v), low: say(metric, lo), high: say(metric, hi), at: at(v), from: at(lo), to: at(hi) }
}
const ICON: Record<Metric, LucideIcon> = { headcount: Users, attrition: UserMinus, attendance: CalendarCheck2, leave: Plane }

/** The forecast against what is true now: the last headcount, or the average of as many recent steps as are forecast. */
function versusNow(metric: Metric, actual: Point[], shown: Ahead[]): { now: string; text: string; dir: "up" | "down" | "same"; since: string } | null {
  if (!actual.length || !shown.length) return null
  const steps = metric === "headcount" ? 1 : metric === "attrition" ? 12 : shown.length
  const back = actual.slice(-steps), now = avg(back.map((p) => p.value))
  const ahead = metric === "headcount" ? shown.at(-1)!.value : avg(shown.map((p) => p.value)), diff = ahead - now
  const since = metric === "headcount" ? "now" : metric === "attrition" ? `the last ${back.length} months` : metric === "attendance" ? `the last ${back.length} working days` : `the last ${back.length} weeks`
  const size = metric === "attendance" ? `${(Math.round(Math.abs(diff) * 10) / 10).toLocaleString("en-IN")} points` : say(metric, Math.abs(diff))
  // Within a twentieth (or half a point of attendance), it reads as the same
  const same = metric === "attendance" ? Math.abs(diff) < 0.5 : Math.abs(diff) < Math.max(metric === "headcount" ? 1 : 0.1, Math.abs(now) * 0.05)
  return { now: say(metric, now), since, dir: same ? "same" : diff > 0 ? "up" : "down", text: same ? `About the same as ${since}` : `${diff > 0 ? "+" : "−"}${size} vs ${since}` }
}

function cardTitle(metric: Metric, shown: Ahead[], day: (d: string) => string): string {
  const last = shown.at(-1)
  if (metric === "headcount") return last ? `Headcount by ${day(last.day)}` : "Headcount"
  if (metric === "attrition") return "People leaving, per month"
  if (metric === "attendance") return `Attendance, next ${aheadName(metric, chosenAhead(metric, shown))}`
  return `Leave, days per week, next ${aheadName(metric, shown.length)}`
}
const waitText = (message: string | null) => {
  const p = progressOf(message)
  return { text: p ? `${p.have} of ${p.need} ${p.unit}.${p.ready ? ` Ready around ${p.ready}.` : ""}` : message ?? "", share: p ? (p.have / p.need) * 100 : null }
}
/** Facts in the app that the forecast does not add: joining dates, last working days, approved leave, holidays. */
function plannedFacts(metric: Metric, planned: StoredForecast["planned"]): { n: string; t: string }[] {
  if (!planned.length) return []
  if (metric === "headcount") {
    const count = (re: RegExp) => planned.reduce((a, p) => a + Number(p.label.match(re)?.[1] ?? 0), 0)
    const joining = count(/(\d+) joining/), leaving = count(/(\d+) with a last working day/)
    return [...(joining ? [{ n: n0(joining), t: `${joining === 1 ? "person has" : "people have"} a joining date` }] : []), ...(leaving ? [{ n: n0(leaving), t: `${leaving === 1 ? "person has" : "people have"} a last working day` }] : [])]
  }
  if (metric === "attendance") return [{ n: String(planned.length), t: `${planned.length === 1 ? "holiday" : "holidays"}: ${planned.slice(0, 3).map((p) => p.label).join(", ")}${planned.length > 3 ? " and more" : ""}` }]
  const days = Math.round(planned.reduce((a, p) => a + p.value, 0) * 10) / 10
  return [{ n: days.toLocaleString("en-IN"), t: `${days === 1 ? "day" : "days"} of approved leave in the next ${planned.length} ${planned.length === 1 ? "week" : "weeks"} with leave` }]
}

/* ---------------- Attendance: weeks and the usual week ---------------- */

const mondayOfDay = (day: string) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10) }
/** The average of each week, for actual values and forecasts alike. */
function byWeek<T extends Point>(list: T[]): T[] {
  const weeks = new Map<string, T[]>()
  for (const p of list) { const k = mondayOfDay(p.day); weeks.set(k, [...(weeks.get(k) ?? []), p]) }
  return [...weeks].map(([day, ps]) => {
    const out = { ...ps[0], day } as Record<string, unknown>
    for (const k of Object.keys(ps[0])) if (typeof ps[0][k as keyof T] === "number") out[k] = avg(ps.map((p) => p[k as keyof T] as number))
    return out as T
  })
}
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
/** Each working day of the week: how it went in the last eight weeks, and what is expected. */
function usualWeek(actual: Point[], ahead: Ahead[]): import("@/lib/analytics/view").Chart {
  const recent = actual.slice(-40)
  const days = [...new Set([...recent, ...ahead].map((p) => new Date(`${p.day}T00:00:00Z`).getUTCDay()))].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
  const on = (l: Point[], d: number) => { const v = l.filter((p) => new Date(`${p.day}T00:00:00Z`).getUTCDay() === d).map((p) => p.value); return v.length ? Math.round(avg(v) * 10) / 10 : null }
  const rows = days.map((d) => ({ label: WEEKDAYS[d], recent: on(recent, d), expected: on(ahead, d) }))
  const low = Math.min(...rows.flatMap((r) => [r.recent ?? 100, r.expected ?? 100]))
  return {
    id: "FC-WEEK", title: "A usual week", sub: "Attendance on each working day: the last eight weeks, and what is expected", kind: "bars", unit: "percent",
    series: [{ key: "recent", name: "Last 8 weeks" }, { key: "expected", name: "Expected" }], rows, scale: [Math.max(0, Math.floor((low - 5) / 5) * 5), 100],
    note: "A day that is clearly lower every week, such as a Friday, is a pattern, not a drop.",
  }
}

/* ---------------- One forecast ---------------- */

function MetricView({ c, metric, page }: { c: Ctx; metric: Metric; page: Of<"metric"> }) {
  const { forecast: f, past } = page, r = f?.result, show = c.w.s.show
  const day = (d: string) => show.day(d)
  const step = METRICS[metric].step
  // A preset counts from the next step; a custom range has its own start and end (weeks for attendance)
  const keyOf = (d: string) => (metric === "attendance" ? mondayOfDay(d) : d)
  const marks = r ? [...new Set(r.ahead.map((a) => keyOf(a.day)))] : []
  const custom = !past && one(c.asked.ahead) === "custom" && marks.length > 0
  let count = chosenAhead(metric, r?.ahead ?? [], one(c.asked.ahead)), ahead = r ? cut(metric, r.ahead, count) : []
  let from = marks[0] ?? "", to = marks.at(-1) ?? ""
  if (custom && r) {
    const f0 = one(c.asked.from), t0 = one(c.asked.to)
    from = f0 && marks.includes(f0) ? f0 : marks[0]
    to = t0 && marks.includes(t0) && t0 >= from ? t0 : marks.at(-1)!
    ahead = r.ahead.filter((a) => keyOf(a.day) >= from && keyOf(a.day) <= to)
    count = r.ahead.indexOf(ahead.at(-1)!) + 1
  }
  const longDay = (d: string) => show.day(d, step === "month" ? { month: "long", year: "numeric" } : { day: "numeric", month: "short", year: "numeric" })
  // How long the shown part is: months, weeks, or calendar weeks of working days
  const shownSteps = metric === "attendance" ? new Set(ahead.map((a) => mondayOfDay(a.day))).size : ahead.length
  const spanName = ahead.length ? aheadName(metric, shownSteps) : ""
  const period = custom && ahead.length ? `from ${longDay(ahead[0].day)} to ${longDay(ahead.at(-1)!.day)}` : undefined
  const planned = ahead.length ? (r?.planned ?? []).filter((p) => p.day >= ahead[0].day && p.day <= ahead.at(-1)!.day) : []
  const inRange = page.later.filter((l) => { const a = r?.ahead.find((x) => x.day === l.day); return a && l.value >= a.low80 && l.value <= a.high80 }).length
  const dayName = (d: string) => show.day(d, step === "month" ? { month: "long", year: "numeric" } : step === "week" ? { day: "numeric", month: "short", year: "numeric" } : { weekday: "short", day: "numeric", month: "short", year: "numeric" })
  const facts = plannedFacts(metric, planned)
  const risk = r?.explain.find((e) => e.question === RISK)?.answer
  const shownRows = past ? r?.ahead ?? [] : ahead
  const plannedOn = new Map(planned.map((p) => [p.day, p.label]))
  const moves = (d: string) => { const l = plannedOn.get(d) ?? ""; return { joining: Number(l.match(/(\d+) joining/)?.[1] ?? 0), leaving: Number(l.match(/(\d+) with a last working day/)?.[1] ?? 0) } }
  const people = `${page.name}${c.w.group.people && !past ? `, ${c.w.group.people.toLocaleString("en-IN")} ${c.w.group.people === 1 ? "person" : "people"}` : ""}`
  return (
    <>
      {past && f && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-brand/5 px-4 py-2.5 text-sm text-ink"><span>You are looking at an older forecast, made {show.on(f.madeOn)}.</span><Link href={linkTo(c, "history")} className="inline-flex items-center gap-1.5 font-semibold text-brand hover:underline"><ArrowLeft className="h-4 w-4" aria-hidden /> History</Link></div>}
      {!past && (
        <div className="rounded-2xl border border-line bg-white px-4 pb-3 pt-3.5">
        <div className="flex flex-wrap items-end gap-3">
          {c.w.groups.length > 1 && <Department c={c} />}
          {r && (() => {
            // Each choice says where it ends, so nobody has to count months
            const endOf = (n: number) => { const e = cut(metric, r.ahead, n).at(-1)?.day; return e ? show.day(e, step === "month" ? { month: "short", year: "numeric" } : { day: "numeric", month: "short", year: "numeric" }) : "" }
            const markName = (k: string) => (metric === "attendance" ? `Week of ${show.day(k, { day: "numeric", month: "short", year: "numeric" })}` : longDay(k))
            return (
              <>
                <Segments label="How far ahead" name="ahead" value={custom ? "custom" : String(count)} custom
                  options={METRICS[metric].ahead.map((n) => { const ok = reaches(metric, r.ahead, n); return { value: String(n), label: aheadName(metric, n), off: !ok, hint: ok ? `Until ${endOf(n)}` : "Needs more history" } })} />
                {custom && <RangePick options={marks.map((k) => ({ value: k, label: markName(k) }))} from={from} to={to} length={spanName} />}
              </>
            )
          })()}
        </div>
        {r && ahead.length > 0 && <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-[#f1f3f5] pt-2.5 text-[13px] text-muted"><CalendarRange aria-hidden className="h-4 w-4 text-brand" />Showing <b className="font-semibold text-ink">{longDay(ahead[0].day)}</b> to <b className="font-semibold text-ink">{longDay(ahead.at(-1)!.day)}</b>{spanName && <span className="rounded-full bg-page px-2 py-0.5 text-xs font-semibold text-[#374151]">{spanName}</span>}</p>}
        </div>
      )}
      {metric === "attrition" && <p className="text-[13px] text-muted">This is about groups. It does not say who will leave. Reasons for leaving and length of service are in <Link href={`/${c.orgSlug}/analytics/workforce`} className="font-semibold text-brand hover:underline">Analytics, Workforce</Link>.</p>}
      {page.tooSmall ? <NoForecast title="Too small for a forecast">{page.tooSmall}</NoForecast> : !f || !r ? <Missing c={c} forecast={f} metric={metric} /> : (
        <>
          {!past && <Old forecast={f} />}
          {f.accuracy === "low" && <Low />}
          <Summary
            metric={metric} kicker={`${WHAT[metric].title} forecast. ${people}`} actual={r.actual} shown={past ? r.ahead : ahead} tried={r.tried[0]} accuracy={f.accuracy}
            head={past && page.later.length ? `In ${inRange} of ${page.later.length} ${step}s, the real value was inside the likely range.` : past ? inShort(metric, ahead, day).replace(/\.$/, "") : null}
            sub={`Forecast made ${show.on(f.madeOn)}. ${metric === "attendance" ? "Holidays already in the calendar are included." : "Read the range, not only the number."}`}
            day={(d) => show.day(d, { day: "numeric", month: "short", year: "numeric" })} period={period} upto={count}
          />
          {metric === "attendance" && !past ? (() => {
            // Day by day the weekday pattern hides the trend: the chart shows weeks, a second one the usual week
            const weeks = byWeek(r.actual.slice(-130)), lastWeek = weeks.at(-1)?.day
            return (
              <>
                <ForecastChart metric={metric} title="Attendance, week by week" sub="Average of the working days in each week. Every single day is in the table at the end of the page" actual={weeks} ahead={byWeek(ahead).filter((a) => !lastWeek || a.day > lastWeek)} planned={[]} />
                <ChartCard chart={usualWeek(r.actual, ahead)} />
              </>
            )
          })() : <ForecastChart metric={metric} title={WHAT[metric].title} sub={WHAT[metric].sub} actual={r.actual.slice(-WHAT[metric].back)} ahead={past ? r.ahead : ahead} planned={planned} extra={past && page.later.length ? [{ name: "What really happened", color: GREEN, points: page.later }] : []} />}
          {!past && page.charts.length > 0 && <div className="grid grid-cols-1 gap-5">{page.charts.map((ch) => <ChartCard key={ch.id} chart={ch.id === "FC-MOVE" ? { ...ch, rows: ch.rows.slice(0, count) } : ch} />)}</div>}
          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
            <Why explain={r.explain} />
            <div className="space-y-5">
              {facts.length > 0 && (
                <section className={cn(card, "space-y-2.5")}>
                  <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-base font-bold text-ink">Already planned</h2><span className="rounded-full bg-[#e7f6ee] px-2.5 py-1 text-xs font-semibold text-[#006045]">Facts, not estimates</span></div>
                  <ul className="space-y-2.5">{facts.map((p) => <li key={p.t} className="flex items-center gap-3 text-sm text-[#374151]"><span className="flex h-9 min-w-9 items-center justify-center rounded-[10px] bg-page px-1.5 font-bold tabular-nums text-ink">{p.n}</span>{p.t}</li>)}</ul>
                  <p className="text-xs text-muted">{r.known ? "They are already in the app. Where they go beyond a usual month, the forecast counts them." : "They are already in the app and are not added to the forecast."}</p>
                </section>
              )}
              {risk && <Risk>{risk}</Risk>}
              <section className={card}><h2 className="text-base font-bold text-ink">How good is it</h2><p className="mb-2 mt-0.5 text-xs text-muted">Each method was tested on {r.rounds} earlier moments, only with what was known then. A smaller number is better.</p><Methods tried={r.tried} unit={WHAT[metric].unit} /></section>
            </div>
          </div>
          {page.departments.length > 0 && <Departments c={c} page={page} count={count} />}
          <section className="overflow-hidden rounded-2xl border border-line bg-white">
            <header className="flex flex-wrap items-end justify-between gap-3 px-5 pb-2.5 pt-[18px]">
              <div><h2 className="text-base font-bold text-ink">{step === "month" ? "Month by month" : step === "week" ? "Week by week" : "Day by day"}</h2><p className="mt-0.5 text-[13px] text-muted">{metric === "headcount" ? "Joining and leaving are facts already in the app." : "The likely range covers 8 in 10 cases."}</p></div>
            </header>
            <div className="max-h-[28rem] overflow-y-auto px-2 pb-2 [scrollbar-width:thin]">
              <table className="w-full text-sm text-ink"><caption className="sr-only">Forecast with its range</caption>
                <thead><tr className="border-b border-line text-xs text-muted"><th scope="col" className="whitespace-nowrap px-2 py-2.5 text-left font-semibold sm:px-3">{step === "week" ? "Week of" : step === "month" ? "Month" : "Day"}</th><th scope="col" className="px-2 py-2.5 text-right font-semibold sm:px-3">Forecast</th><th scope="col" className="whitespace-nowrap px-2 py-2.5 text-right font-semibold sm:px-3">Likely range</th>{metric === "headcount" && <><th scope="col" className="hidden px-3 py-2.5 text-right font-semibold sm:table-cell">Joining</th><th scope="col" className="hidden px-3 py-2.5 text-right font-semibold sm:table-cell">Leaving</th></>}</tr></thead>
                <tbody>{shownRows.map((a) => {
                  const m = moves(a.day)
                  return <tr key={a.day} className="border-b border-[#f1f3f5] last:border-0"><th scope="row" className="px-2 py-3 text-left font-semibold sm:whitespace-nowrap sm:px-3">{dayName(a.day)}{metric === "headcount" && (m.joining > 0 || m.leaving > 0) && <span className="mt-0.5 block text-xs font-normal text-muted sm:hidden">{[m.joining ? `${m.joining} joining` : "", m.leaving ? `${m.leaving} leaving` : ""].filter(Boolean).join(", ")}</span>}</th><td className="px-2 py-3 text-right font-bold tabular-nums sm:px-3">{say(metric, a.value)}</td><td className="whitespace-nowrap px-2 py-3 text-right tabular-nums sm:px-3">{say(metric, a.low80)} to {say(metric, a.high80)}</td>{metric === "headcount" && <><td className="hidden px-3 py-3 text-right tabular-nums text-[#006045] sm:table-cell">{m.joining ? `+${m.joining}` : "0"}</td><td className="hidden px-3 py-3 text-right tabular-nums text-[#b42318] sm:table-cell">{m.leaving ? `−${m.leaving}` : "0"}</td></>}</tr>
                })}</tbody>
              </table>
            </div>
          </section>
          {metric === "headcount" && !past && may(c.w.actor, "forecasting.scenario.run") && <Link href={linkTo(c, "scenarios")} className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline">Try a scenario <ArrowRight className="h-4 w-4" aria-hidden /></Link>}
        </>
      )}
    </>
  )
}

/** A forecast waiting for more history, and where the facts are meanwhile. */
function WaitView({ c, metric, message }: { c: Ctx; metric: Metric; message: string | null }) {
  const { text, share } = waitText(message)
  const manual = scheduleOf(c.w.s.settings, metric) === "manual"
  const appears = manual ? "Once there is enough history, it is made the next time somebody chooses Run forecast." : "The forecast appears on its own when there is enough history; nobody needs to start it."
  const page = { headcount: ["workforce", "The headcount on the Workforce page is a fact and stays up to date.", "Open the Workforce page"], attrition: ["workforce", "The yearly attrition rate on the Workforce page is a fact and stays up to date.", "Open attrition on the Workforce page"], attendance: ["attendance", "Attendance so far is on the Attendance page, day by day.", "Open the Attendance page"], leave: ["leave", "Approved leave in the next weeks is already on the Leave page and in the attendance forecast.", "Open the Leave page"] }[metric]
  const open = may(c.w.actor, `analytics.${page[0]}.view`)
  return (
    <div className="space-y-4">
      <Waiting title={`${WHAT[metric].title} forecast`} sub={WHAT[metric].sub} text={`You have ${text.charAt(0).toLowerCase()}${text.slice(1)}`} share={share} />
      <section className={cn(card, "space-y-2")}>
        <h2 className="text-base font-bold text-ink">What happens until then</h2>
        <p className="max-w-3xl text-sm leading-relaxed text-[#374151]">{page[1]} {appears}</p>
        {open && <Link href={`/${c.orgSlug}/analytics/${page[0]}`} className={cn(link, "inline-block text-sm")}>{page[2]}</Link>}
      </section>
    </div>
  )
}

function Departments({ c, page, count }: { c: Ctx; page: Of<"metric">; count: number }) {
  const { small } = c.w
  return (
    <section className={card}>
      <h2 className="text-base font-bold text-ink">Departments</h2><p className="mt-0.5 text-xs text-muted">Each has its own forecast, so together they can differ a little from the company.</p>
      <div className="mt-2"><table className="w-full text-[13px] text-ink"><caption className="sr-only">Departments</caption>
        <thead><tr className="border-b border-line text-xs text-muted"><th scope="col" className="py-1.5 pr-3 text-left font-semibold">Department</th><th scope="col" className="px-2 py-1.5 text-right font-semibold">Now</th><th scope="col" className="px-2 py-1.5 text-right font-semibold">Expected</th><th scope="col" className="px-2 py-1.5 text-right font-semibold">Change</th></tr></thead>
        <tbody>{page.departments.map((d) => {
          const v = d.ahead[Math.min(count, d.ahead.length) - 1], diff = v === undefined ? 0 : Math.round(v) - d.now
          return <tr key={d.key} className="border-b border-line last:border-0"><th scope="row" className="py-2 pr-3 text-left font-medium"><Link href={`/${c.orgSlug}/forecasting/headcount?department=${d.key}`} className="hover:text-brand hover:underline">{d.name}</Link></th><td className="px-2 py-2 text-right tabular-nums">{d.now}</td>{v === undefined ? <td colSpan={2} className="px-2 py-2 text-right text-muted">{d.why ? "Not enough data yet" : ""}</td> : <><td className="px-2 py-2 text-right tabular-nums">{Math.round(v)}</td><td className="px-2 py-2 text-right tabular-nums">{diff > 0 ? `+${diff}` : diff < 0 ? `−${-diff}` : "0"}</td></>}</tr>
        })}</tbody>
      </table></div>
      {small.length > 0 && <p className="mt-3 text-xs text-muted">Too small for a forecast (under 10 people): {small.join(", ")}.</p>}
    </section>
  )
}

/* ---------------- Overview ---------------- */

const BADGE = "flex-none whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold"

function Overview({ c, page }: { c: Ctx; page: Of<"overview"> }) {
  const { w } = c, day = (d: string) => w.s.show.day(d, { day: "numeric", month: "long" })
  if (!w.s.company && w.group.people < 10) return <NoForecast title="Your team is too small for a forecast">{w.group.people ? `You have ${w.group.people} ${w.group.people === 1 ? "person" : "people"} in your team.` : "Nobody reports to you yet."} A forecast needs at least 10, because with fewer it would be about single persons.</NoForecast>
  const main = page.find((p) => p.metric === "headcount")?.forecast ?? null
  const mainAhead = main?.result ? cut("headcount", main.result.ahead, chosenAhead("headcount", main.result.ahead)) : []
  const made = page.filter((p) => p.forecast)
  return (
    <>
      {main && <Old forecast={main} />}
      {!page.some((p) => p.forecast) && <Missing c={c} forecast={null} />}
      {made.some((p) => p.forecast?.result) && <HowToRead />}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {page.map(({ metric, forecast: f, tooSmall }) => {
          const r = f?.result, ahead = r ? cut(metric, r.ahead, chosenAhead(metric, r.ahead)) : [], fig = figure(metric, ahead)
          const wait = f?.status === "NOT_ENOUGH" ? waitText(f.message) : null
          const vs = r ? versusNow(metric, r.actual, ahead) : null, Icon = ICON[metric]
          return (
            <Link key={metric} href={linkTo(c, metric)} className="group flex min-h-[170px] flex-col gap-3 rounded-2xl border border-line bg-white p-5 transition-shadow hover:border-brand hover:shadow-[0_6px_24px_-12px_rgba(30,58,99,0.35)]">
              <span className="flex items-start justify-between gap-2.5">
                <span className="flex min-w-0 items-center gap-2.5"><span aria-hidden className="flex h-9 w-9 flex-none items-center justify-center rounded-[10px] bg-brand-tint text-brand"><Icon className="h-[18px] w-[18px]" /></span><span className="min-w-0"><span className="block text-sm font-bold text-ink">{METRICS[metric].title}</span>{r && <span className="block text-xs text-muted">{cardTitle(metric, ahead, day).replace(/^(Headcount|People leaving|Attendance|Leave),? ?/, "") || "Next months"}</span>}</span></span>
                {f?.accuracy ? <AccuracyBadge level={f.accuracy} /> : <span className={cn(BADGE, "bg-[#f1f3f5] text-[#374151]")}>{tooSmall ? "Too small a group" : wait ? "Waiting for data" : c.active ? "Being made" : "No forecast yet"}</span>}
              </span>
              {r && fig ? (
                <>
                  <span className="flex flex-wrap items-end justify-between gap-2"><b className="text-[30px] font-bold leading-none tracking-tight text-ink">About {fig.value}</b>{vs && <Delta dir={vs.dir} text={vs.text} />}</span>
                  <Spark actual={r.actual} ahead={ahead} />
                  <span className="space-y-1">
                    <span aria-hidden className="relative block h-2 overflow-hidden rounded-full bg-[#eef1f4]"><span className="absolute inset-y-0 rounded-full bg-[#3a6fb5]/30" style={{ left: `${fig.from}%`, width: `${Math.max(2, fig.to - fig.from)}%` }} /><span className="absolute inset-y-0 w-[3px] bg-[#3a6fb5]" style={{ left: `${fig.at}%` }} /></span>
                    <span className="flex justify-between text-xs text-muted"><span>Likely from <b className="font-semibold text-ink">{fig.low}</b></span><span>to <b className="font-semibold text-ink">{fig.high}</b></span></span>
                  </span>
                  <span className="mt-auto flex items-center justify-between gap-2 border-t border-[#f1f3f5] pt-3 text-[13px] text-muted">{r.tried[0] ? <span>Usually off by about {offBy(metric, r.tried[0].mae)}</span> : <span />}<span className="inline-flex items-center gap-1 font-semibold text-brand">Open <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden /></span></span>
                </>
              ) : wait ? (
                <><b className="text-[15px] font-semibold text-ink">Not enough data yet</b>{wait.share !== null && <Progress share={wait.share} label="History collected so far" />}<span className="text-[13px] leading-relaxed text-muted">{wait.text}</span></>
              ) : <span className="flex-1 text-sm text-muted">{tooSmall ? "This group is too small for this forecast." : f?.message ?? (c.active ? "Being made now." : "No forecast yet.")}</span>}
            </Link>
          )
        })}
        {may(w.actor, "forecasting.recruitment.view") && <Later title="Recruitment">Not available. It needs past job openings and hires, which the app does not record.</Later>}
        {mayPayroll(w.actor, w.s.settings) && <Later title="Payroll">Not available. It needs pay data, and only people with payroll access will see it.</Later>}
      </div>
      {main?.result && <ForecastChart metric="headcount" title={w.s.company ? "Headcount, the past and the next months" : "Team size, the past and the next months"} sub="Solid: what happened. Dashed: forecast. Shaded: likely range" actual={main.result.actual.slice(-18)} ahead={mainAhead} planned={main.result.planned} />}
      {w.s.company ? (
        <section className="overflow-hidden rounded-2xl border border-line bg-white">
          <header className="flex flex-wrap items-end justify-between gap-3 px-5 pb-2.5 pt-[18px]">
            <div><h2 className="text-base font-bold text-ink">Last forecasts</h2><p className="mt-0.5 text-[13px] text-muted">Newest first. {scheduleText(w.s.settings)}</p></div>
            {may(w.actor, "forecasting.history.view") && <Link href={linkTo(c, "history")} className={cn(link, "text-[13px]")}>Open history</Link>}
          </header>
          {made.length === 0 ? <p className="px-5 pb-5 text-sm text-muted">Nothing yet.</p> : (
            <div className="px-2 pb-2">
              <table className="w-full text-sm text-ink"><caption className="sr-only">Last forecasts</caption>
                <thead><tr className="border-b border-line text-xs text-muted">{["Series", "Made on", "Started by", "Accuracy", "Result"].map((h) => <th key={h} scope="col" className={cn("whitespace-nowrap px-3 py-2.5 text-left font-semibold", (h === "Started by" || h === "Accuracy") && "hidden sm:table-cell")}>{h}</th>)}</tr></thead>
                <tbody>{made.map(({ metric, forecast: f }) => (
                  <tr key={metric} className="border-b border-[#f1f3f5] last:border-0">
                    <th scope="row" className="px-3 py-3 text-left font-semibold">{METRICS[metric].title}{w.group.key !== "company" ? `, ${w.group.name}` : ""}</th>
                    <td className="whitespace-nowrap px-3 py-3">{w.s.show.on(f!.madeOn)}</td>
                    <td className="hidden px-3 py-3 sm:table-cell">{f!.byHand ? "By hand" : "Schedule"}</td>
                    <td className="hidden px-3 py-3 sm:table-cell">{f!.accuracy ? <AccuracyBadge level={f!.accuracy} /> : <span className="text-muted">–</span>}</td>
                    <td className="px-3 py-3"><span className={cn(BADGE, f!.status === "READY" ? "bg-[#e7f6ee] text-[#006045]" : "bg-[#f1f3f5] text-[#374151]")}>{f!.status === "READY" ? "Ready" : "Not made"}</span></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <ul className="list-disc space-y-1 rounded-2xl border border-dashed border-[#cfd6de] bg-[#f8fafb] py-[18px] pl-10 pr-5 text-sm leading-relaxed text-[#374151]">
          <li>Teams under 10 people see “Your team is too small for a forecast”.</li>
          <li>Managers cannot start a forecast. {scheduleText(w.s.settings)}</li>
          <li>There is no attrition forecast for a team.</li>
        </ul>
      )}
    </>
  )
}
/** Three marks, read once: they mean the same on every chart of these pages. */
const HowToRead = () => (
  <section aria-label="How to read a forecast" className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-line bg-white px-4 py-3 text-[13px] text-[#374151]">
    <b className="font-semibold text-ink">How to read it</b>
    <span className="inline-flex items-center gap-2"><svg aria-hidden width="22" height="8"><line x1="0" x2="22" y1="4" y2="4" stroke="#1f2937" strokeWidth="2" /></svg>What happened</span>
    <span className="inline-flex items-center gap-2"><svg aria-hidden width="22" height="8"><line x1="0" x2="22" y1="4" y2="4" stroke="#3a6fb5" strokeWidth="2" strokeDasharray="4 3" /></svg>Forecast</span>
    <span className="inline-flex items-center gap-2"><span aria-hidden className="h-3 w-5 rounded-sm bg-[#3a6fb5]/25" />Likely range: right about 8 times in 10</span>
    <span className="inline-flex items-center gap-2"><span aria-hidden className="h-2 w-2 rounded-full bg-emerald-600" />Accuracy: how close it was when tested on your past</span>
  </section>
)

/** Where it is now, where it is likely to be, and how sure that is: one picture to read left to right. */
/** The answer in pieces: the number, what it is about, and its range. */
function headParts(metric: Metric, fig: NonNullable<ReturnType<typeof figure>>, shown: Ahead[], day: (d: string) => string, period?: string): { main: string; when: string } {
  const n = shown.length
  if (metric === "headcount") return { main: `About ${fig.value} people`, when: `by ${day(shown.at(-1)!.day)}` }
  if (metric === "attrition") return { main: `About ${fig.value} leaving`, when: `per month, ${period ?? `over the next ${n} months`}` }
  if (metric === "attendance") return { main: `About ${fig.value} at work`, when: `on a usual working day, ${period ?? `next ${aheadName(metric, Math.max(1, Math.round(n / 5)))}`}` }
  return { main: `About ${fig.value} days of leave`, when: `per week, ${period ?? `next ${aheadName(metric, n)}`}` }
}

function Summary({ metric, kicker, head, sub, actual, shown, tried, accuracy, day, period, upto }: { metric: Metric; kicker: string; head: string | null; sub: string; actual: Point[]; shown: Ahead[]; tried?: StoredForecast["tried"][number]; accuracy: Accuracy | null; day: (d: string) => string; period?: string; upto?: number }) {
  const fig = figure(metric, shown), vs = versusNow(metric, actual, shown), Icon = ICON[metric], last = actual.at(-1), end = shown.at(-1)
  const heads = metric === "headcount"
  const steps = heads ? upto ?? shown.length : shown.length, unit = METRICS[metric].step
  const span = heads ? `in ${steps} ${steps === 1 ? "month" : "months"}` : period ?? `over the next ${aheadName(metric, metric === "attendance" ? Math.max(1, Math.round(steps / 5)) : steps)}`
  return (
    <section aria-label="In short" className="rounded-2xl border border-line bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="flex min-w-0 items-center gap-3">
          <span aria-hidden className="flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-brand-tint text-brand"><Icon className="h-5 w-5" /></span>
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-muted">{kicker}</p>
            {head || !fig ? <h2 className="text-lg font-bold leading-snug tracking-tight text-ink sm:text-xl">{head}</h2> : (() => {
              const p = headParts(metric, fig, shown, day, period)
              return (
                <h2 className="mt-0.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-1.5">
                  <span className="text-2xl font-bold tracking-tight text-ink sm:text-[28px]">{p.main}</span>
                  <span className="text-base font-semibold text-[#4b5563]">{p.when}</span>
                  <span className="inline-flex items-center gap-1.5 self-center rounded-full border border-[#c9d6ea] bg-brand-tint px-2.5 py-0.5 text-[13px] font-semibold text-[#2e4a75]"><span aria-hidden className="h-2 w-3 rounded-sm bg-[#3a6fb5]/40" />Likely {fig.low} – {fig.high}</span>
                </h2>
              )
            })()}
          </div>
        </div>
        {accuracy && <AccuracyBadge level={accuracy} />}
      </div>
      {fig && vs && end && (
        <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
          {/* From now to the forecast */}
          <div className="flex items-stretch gap-2 rounded-xl bg-page/70 p-4">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-muted">{heads ? "Last month end" : "Recently"}</p>
              <p className="mt-1 text-[28px] font-bold leading-none tabular-nums tracking-tight text-ink">{vs.now}</p>
              <p className="mt-1.5 text-xs text-muted">{heads && last ? day(last.day) : `Average of ${vs.since}`}</p>
            </div>
            <div className="flex flex-none flex-col items-center justify-center gap-1 px-1">
              <Delta dir={vs.dir} text={vs.dir === "same" ? "No big change" : vs.text.replace(/ vs .*/, "")} />
              <span aria-hidden className="flex w-full min-w-16 items-center text-[#9fb3cc]"><span className="h-px flex-1 bg-current" /><ArrowRight className="-ml-1 h-4 w-4" /></span>
              <span className="text-[11px] text-muted">{span}</span>
            </div>
            <div className="min-w-0 flex-1 text-right">
              <p className="text-xs font-semibold text-muted">{heads ? `By ${day(end.day)}` : `Expected per ${unit}`}</p>
              <p className="mt-1 text-[28px] font-bold leading-none tabular-nums tracking-tight text-brand">{fig.value}</p>
              <p className="mt-1.5 text-xs text-muted">{heads ? "Forecast" : "Forecast, on average"}</p>
            </div>
          </div>
          {/* How sure: the likely range on a scale */}
          <div className="rounded-xl bg-page/70 p-4">
            <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3"><p className="text-xs font-semibold text-muted">How sure is it</p><p className="text-xs text-muted">8 in 10 chance it lands in the blue band</p></div>
            <div className="relative mt-7 h-3 rounded-full bg-[#e3e8ee]">
              <span className="absolute inset-y-0 rounded-full bg-[#3a6fb5]/35" style={{ left: `${fig.from}%`, width: `${Math.max(2, fig.to - fig.from)}%` }} />
              <span className="absolute -top-1.5 h-6 w-1 -translate-x-1/2 rounded-full bg-brand" style={{ left: `${fig.at}%` }} />
              <span className="absolute -top-7 -translate-x-1/2 whitespace-nowrap text-xs font-bold text-brand" style={{ left: `${fig.at}%` }}>{fig.value}</span>
            </div>
            <div className="relative mt-1.5 h-9 text-xs">
              <span className="absolute -translate-x-1/2 text-center" style={{ left: `${fig.from}%` }}><b className="block font-bold tabular-nums text-ink">{fig.low}</b><span className="text-muted">low</span></span>
              <span className="absolute -translate-x-1/2 text-center" style={{ left: `${fig.to}%` }}><b className="block font-bold tabular-nums text-ink">{fig.high}</b><span className="text-muted">high</span></span>
            </div>
          </div>
        </div>
      )}
      <p className="mt-4 flex flex-wrap gap-x-2 gap-y-1 border-t border-[#f1f3f5] pt-3 text-[13px] text-muted">
        {tried && <span>When tested on your own past, it was usually off by <b className="font-semibold text-ink">{offBy(metric, tried.mae)}</b>.</span>}
        <span>{sub}</span>
      </p>
    </section>
  )
}

const Later = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="flex min-h-[170px] flex-col gap-3 rounded-2xl border border-dashed border-line bg-[#f8fafb] p-5">
    <span className="flex items-start justify-between gap-2.5"><b className="text-sm font-semibold text-[#374151]">{title}</b><span className={cn(BADGE, "bg-[#f1f3f5] text-muted")}>Not available</span></span>
    <p className="text-sm leading-relaxed text-muted">{children}</p>
  </div>
)

function LaterView({ name }: { name: "recruitment" | "payroll" }) {
  return name === "recruitment"
    ? <Locked title="Recruitment forecast is not available">It needs past job openings and hires. The app records onboarding, not hiring, so there is nothing honest to forecast yet.</Locked>
    : <Locked title="Payroll forecast is not available">It needs pay data, which the app does not record yet. When it does, only people with payroll access will see it.</Locked>
}

/* ---------------- Scenarios, history and accuracy ---------------- */

function ScenarioView({ c, page }: { c: Ctx; page: Of<"scenarios"> }) {
  const r = page.forecast?.result, show = c.w.s.show
  if (!page.forecast || !r) return <>{c.w.groups.length > 1 && <div className="flex flex-wrap gap-3"><Department c={c} /></div>}<Missing c={c} forecast={page.forecast} /></>
  // The same range choice as the forecast pages; with none chosen it shows the whole forecast
  const marks = r.ahead.map((a) => a.day), asked = one(c.asked.ahead) ?? String(marks.length)
  const custom = asked === "custom"
  let start = 0, upto = Math.min(chosenAhead("headcount", r.ahead, asked), marks.length)
  if (custom) {
    const f0 = one(c.asked.from), t0 = one(c.asked.to)
    start = f0 && marks.includes(f0) ? marks.indexOf(f0) : 0
    upto = t0 && marks.includes(t0) && marks.indexOf(t0) >= start ? marks.indexOf(t0) + 1 : marks.length
  }
  const longDay = (d: string) => show.day(d, { month: "long", year: "numeric" })
  const spanName = aheadName("headcount", upto - start)
  return (
    <>
      <div className="rounded-2xl border border-line bg-white px-4 pb-3 pt-3.5">
        <div className="flex flex-wrap items-end gap-3">
          {c.w.groups.length > 1 && <Department c={c} />}
          <Segments label="How far ahead" name="ahead" value={custom ? "custom" : String(upto)} custom
            options={METRICS.headcount.ahead.map((n) => { const ok = n <= marks.length; return { value: String(n), label: aheadName("headcount", n), off: !ok, hint: ok ? `Until ${show.day(marks[n - 1], { month: "short", year: "numeric" })}` : "Needs more history" } })} />
          {custom && <RangePick options={marks.map((k) => ({ value: k, label: longDay(k) }))} from={marks[start]} to={marks[upto - 1]} length={spanName} />}
        </div>
        <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-[#f1f3f5] pt-2.5 text-[13px] text-muted"><CalendarRange aria-hidden className="h-4 w-4 text-brand" />Showing <b className="font-semibold text-ink">{longDay(marks[start])}</b> to <b className="font-semibold text-ink">{longDay(marks[upto - 1])}</b><span className="rounded-full bg-page px-2 py-0.5 text-xs font-semibold text-[#374151]">{spanName}</span></p>
      </div>
      <Old forecast={page.forecast} />
      <Scenarios key={page.forecast.id} orgSlug={c.orgSlug} forecastId={page.forecast.id} result={r} saved={page.saved} start={start} upto={upto} />
    </>
  )
}

function Accuracy({ c, checked }: { c: Ctx; checked: Checked[] }) {
  return (
    <>
      <p className="text-sm text-muted">“Off by” is the average distance between a test forecast and the real number. “Large misses” counts big errors more. “In percent” compares the error with the size of the numbers.</p>
      {checked.map(({ metric, forecast: f, tried, rounds, since, seen, inside, worse }) => (
        <section key={metric} className={`${card} space-y-3`}>
          <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-base font-bold text-ink">{METRICS[metric].title}: methods compared</h2>{f?.result && <p className="mt-0.5 text-[13px] text-muted">Tested on {rounds} earlier moments</p>}</div>{f?.accuracy && <AccuracyBadge level={f.accuracy} />}</div>
          {!f?.result ? <p className="text-sm text-muted">{f?.message ?? "No forecast for this group."}</p> : (
            <>
              {worse && <Notice>Recent forecasts were clearly worse than the tests promised. Something may have changed in the company. Be careful with this one.</Notice>}
              {since && <p className="text-[15px] font-semibold text-ink">In {inside} of {seen} {METRICS[metric].step}s since {c.w.s.show.on(since)}, the real value was inside the likely range.</p>}
              <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">{([["Method", f.method], ["Data", `${c.w.s.show.day(f.result.actual[0].day)} to ${c.w.s.show.day(f.result.actual.at(-1)!.day)}`], ["Made", c.w.s.show.on(f.madeOn)], ["Tests", String(rounds)]] as const).map(([k, v]) => <div key={k}><dt className="text-xs text-muted">{k}</dt><dd className="font-semibold text-ink">{v}</dd></div>)}</dl>
              <Methods tried={tried} unit={WHAT[metric].unit} />
              {!since && <p className="text-sm text-muted">There is no earlier forecast to compare with real numbers yet.</p>}
            </>
          )}
        </section>
      ))}
    </>
  )
}

function HistoryView({ c, page: { checked, list: page } }: { c: Ctx; page: Of<"history"> }) {
  const show = c.w.s.show, pages = Math.ceil(page.total / PAGE)
  const to = (n: number) => { const q = new URLSearchParams(); for (const k of ["department", "metric", "status"]) { const v = one(c.asked[k]); if (v) q.set(k, v) } if (n > 1) q.set("page", String(n)); return `/${c.orgSlug}/forecasting/history${q.size ? `?${q}` : ""}` }
  return (
    <>
      <div className="flex flex-wrap gap-3">
        {c.w.groups.length > 1 && <Department c={c} all="All groups" />}
        <Choice label="What" name="metric" value={one(c.asked.metric) ?? ""} options={[{ value: "", label: "All" }, ...metricsOf(c.w.actor).map((m) => ({ value: m, label: METRICS[m].title }))]} />
        <Choice label="State" name="status" value={one(c.asked.status) ?? ""} options={[{ value: "", label: "All" }, { value: "ready", label: "Ready" }, { value: "missing", label: "No forecast possible" }]} />
      </div>
      {page.page === 1 && checked.length > 0 && <Accuracy c={c} checked={checked} />}
      {page.rows.length === 0 ? <NoForecast title="Nothing here">There are no forecasts with these choices.</NoForecast> : (
        <section className="overflow-hidden rounded-2xl border border-line bg-white">
          <header className="px-5 pb-2.5 pt-[18px]"><h2 className="text-base font-bold text-ink">Forecast history</h2><p className="mt-0.5 text-[13px] text-muted">Every forecast made, newest first</p></header>
          <div className="px-2 pb-2">
            <table className="w-full text-sm text-ink"><caption className="sr-only">Earlier forecasts</caption>
              {/* Few columns, each with a second line, so the table fits without sliding sideways */}
              <thead><tr className="border-b border-line text-xs text-muted">
                <th scope="col" className="px-3 py-2.5 text-left font-semibold">Made on</th>
                <th scope="col" className="px-3 py-2.5 text-left font-semibold">Forecast</th>
                <th scope="col" className="hidden px-3 py-2.5 text-left font-semibold xl:table-cell">Method</th>
                <th scope="col" className="px-3 py-2.5 text-left font-semibold">Accuracy</th>
                <th scope="col" className="hidden px-3 py-2.5 text-left font-semibold sm:table-cell">What really happened</th>
              </tr></thead>
              <tbody>{page.rows.map((r) => {
                const ready = r.status === "READY", happened = r.seen ? `${r.inside} of ${r.seen} in the likely range` : "Not known yet"
                return (
                  <tr key={r.id} className="border-b border-[#f1f3f5] align-top last:border-0 hover:bg-page/60">
                    <th scope="row" className="px-3 py-3 text-left font-semibold sm:whitespace-nowrap">
                      {ready ? <Link href={`/${c.orgSlug}/forecasting/${r.metric}?id=${r.id}`} className="text-brand hover:underline">{show.dateTime(r.madeOn)}</Link> : show.dateTime(r.madeOn)}
                      <span className="mt-0.5 block text-xs font-normal text-muted">{r.by}</span>
                    </th>
                    <td className="px-3 py-3">
                      <span className="font-semibold">{METRICS[r.metric].title}</span>
                      <span className="mt-0.5 block text-xs text-muted">{r.scope}{ready && r.until ? ` · until ${show.day(r.until)}` : ""}</span>
                      {ready && <span className="mt-0.5 block text-xs text-muted xl:hidden">{r.method}</span>}
                      {ready && <span className="mt-0.5 block text-xs text-[#374151] sm:hidden">{happened}</span>}
                    </td>
                    {ready ? <>
                      <td className="hidden max-w-[16rem] px-3 py-3 text-[13px] text-[#374151] xl:table-cell">{r.method}</td>
                      <td className="px-3 py-3">{r.accuracy && <AccuracyBadge level={r.accuracy} short />}</td>
                      <td className="hidden px-3 py-3 text-[13px] sm:table-cell">{happened}</td>
                    </> : <>
                      <td colSpan={3} className="hidden px-3 py-3 text-[13px] text-muted xl:table-cell">{r.message}</td>
                      <td colSpan={2} className="hidden px-3 py-3 text-[13px] text-muted sm:table-cell xl:hidden">{r.message}</td>
                      <td className="px-3 py-3 text-[13px] text-muted sm:hidden">{r.message}</td>
                    </>}
                  </tr>
                )
              })}</tbody>
            </table>
          </div>
        </section>
      )}
      {pages > 1 && <nav aria-label="Pages" className="flex items-center justify-between text-sm">{page.page > 1 ? <Link href={to(page.page - 1)} className="font-semibold text-brand hover:underline">Newer</Link> : <span />}<span className="text-muted">Page {page.page} of {pages}</span>{page.page < pages ? <Link href={to(page.page + 1)} className="font-semibold text-brand hover:underline">Older</Link> : <span />}</nav>}
    </>
  )
}
