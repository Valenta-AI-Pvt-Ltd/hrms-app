import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, ArrowRight } from "lucide-react"
import { ChartCard } from "@/components/analytics/chart-card"
import { ForecastChart, GREEN, Spark } from "@/components/forecasting/forecast-chart"
import { Choice, ForecastHeader } from "@/components/forecasting/frame"
import { AccuracyBadge, card, Methods, NoForecast, Notice, Why } from "@/components/forecasting/parts"
import { Scenarios } from "@/components/forecasting/scenarios"
import { isServiceError, requireActor } from "@/lib/access"
import { METRICS, type Metric } from "@/lib/forecast/types"
import { aheadName, chosenAhead, cut, inShort, reaches, say } from "@/lib/forecast/words"
import { may, mayPayroll, NotAllowed } from "@/server/analytics/scope"
import { accuracy, history, lastRuns, loadWho, metricPage, metricsOf, overview, PAGE, scenarios, type RunInfo, type Shown, type Who } from "@/server/forecasting/load"

export type Asked = Record<string, string | string[] | undefined>
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)
const TABS = [
  { id: "overview", label: "Overview", permission: "forecasting.view" },
  ...Object.entries(METRICS).map(([id, m]) => ({ id, label: m.title as string, permission: m.permission as string })),
  { id: "scenarios", label: "Scenarios", permission: "forecasting.scenario.run" },
  { id: "accuracy", label: "Accuracy", permission: "forecasting.model_performance.view" },
  { id: "history", label: "History", permission: "forecasting.history.view" },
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
    if (!may(actor, tab.permission)) throw new NotAllowed(tab.permission)
    const w = await loadWho(actor, asked)
    const runs = await lastRuns(w)
    if (Object.hasOwn(METRICS, name)) return { w, runs, data: { kind: "metric" as const, metric: name as Metric, page: await metricPage(w, name as Metric, one(asked.id)) } }
    if (name === "scenarios") return { w, runs, data: { kind: "scenarios" as const, page: await scenarios(w) } }
    if (name === "accuracy") return { w, runs, data: { kind: "accuracy" as const, page: await accuracy(w) } }
    if (name === "history") return { w, runs, data: { kind: "history" as const, page: await history(w, { metric: one(asked.metric), status: one(asked.status), page: Math.floor(Number(one(asked.page))) || 1 }) } }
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
  return (
    <div className="space-y-5">
      <ForecastHeader
        orgSlug={orgSlug} role={w.actor.role} title={TABS.find((t) => t.id === name)!.label} scope={`${opened?.name ?? w.group.name}${date ? `. Forecast made ${w.s.show.on(date)}` : ". No forecast yet"}`}
        tabs={TABS.filter((t) => may(w.actor, t.permission)).map(({ id, label }) => ({ id, label }))} canRun={may(w.actor, "forecasting.run")} active={active} failed={runs[0]?.status === "FAILED" ? runs[0].message ?? "" : null}
        file={made?.result && may(w.actor, "analytics.export") ? made.id : null}
      />
      {pick && w.groups.length > 1 && data.kind !== "metric" && data.kind !== "history" && <div className="flex flex-wrap gap-3"><Department c={c} /></div>}
      {data.kind === "metric" ? <MetricView key={data.metric} c={c} metric={data.metric} page={data.page} />
        : data.kind === "scenarios" ? <ScenarioView c={c} page={data.page} />
          : data.kind === "accuracy" ? <AccuracyView c={c} page={data.page} />
            : data.kind === "history" ? <HistoryView c={c} page={data.page} />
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

/** Every reason why there is nothing to show, each with what helps. */
function Missing({ c, forecast }: { c: Ctx; forecast: Shown | null }) {
  const canSet = may(c.w.actor, "analytics.configure")
  if (forecast?.status === "CONFIRM") return <NoForecast title="Since when are your records complete?" href={canSet ? `/${c.orgSlug}/analytics/settings` : undefined} action="Set the date">{forecast.message} {canSet ? "After you save the date, run the forecast again." : "A Super Admin or HR Admin can set this in the Analytics settings."}</NoForecast>
  if (forecast?.status === "NOT_ENOUGH") return <NoForecast title="Not enough data yet">{forecast.message}</NoForecast>
  if (c.active) return <NoForecast waiting title="The forecast is being made">This can take a minute. The page updates by itself.</NoForecast>
  return <NoForecast waiting title="No forecast yet">{may(c.w.actor, "forecasting.run") ? "Forecasts are made once a week. Choose “Run forecast” to make them now." : "Forecasts are made once a week. Please look again later, or ask your HR admin to run it."}</NoForecast>
}
const Old = ({ forecast }: { forecast: Shown }) => forecast.old ? <Notice>This forecast is more than two weeks old. Newer data is not in it.</Notice> : null
const SCHEDULE_TEXT = { weekly: "All forecasts are made together, once a week.", monthly: "All forecasts are made together, once a month.", manual: "Forecasts are made only when somebody chooses Run forecast." } as const
const Low = () => <Notice>This forecast was often wrong when we tested it on your past data. Use the range, not the single number.</Notice>

/* ---------------- One forecast ---------------- */

function MetricView({ c, metric, page }: { c: Ctx; metric: Metric; page: Of<"metric"> }) {
  const { forecast: f, past } = page, r = f?.result, show = c.w.s.show
  const day = (d: string) => show.day(d)
  const step = METRICS[metric].step
  const count = chosenAhead(metric, r?.ahead ?? [], one(c.asked.ahead))
  const ahead = r ? cut(metric, r.ahead, count) : []
  const planned = ahead.length ? (r?.planned ?? []).filter((p) => p.day >= ahead[0].day && p.day <= ahead.at(-1)!.day) : []
  const inRange = page.later.filter((l) => { const a = r?.ahead.find((x) => x.day === l.day); return a && l.value >= a.low80 && l.value <= a.high80 }).length
  const dayName = (d: string) => show.day(d, step === "month" ? { month: "long", year: "numeric" } : step === "week" ? { day: "numeric", month: "short", year: "numeric" } : { weekday: "short", day: "numeric", month: "short", year: "numeric" })
  return (
    <>
      {past && f && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-brand/5 px-4 py-2.5 text-sm text-ink"><span>You are looking at an older forecast, made {show.on(f.madeOn)}.</span><Link href={linkTo(c, "history")} className="inline-flex items-center gap-1.5 font-semibold text-brand hover:underline"><ArrowLeft className="h-4 w-4" aria-hidden /> History</Link></div>}
      {!past && (
        <div className="flex flex-wrap gap-3">
          {c.w.groups.length > 1 && <Department c={c} />}
          {r && <Choice label="How far ahead" name="ahead" value={String(count)} options={METRICS[metric].ahead.map((n) => { const ok = reaches(metric, r.ahead, n); return { value: String(n), label: ok ? aheadName(metric, n) : `${aheadName(metric, n)} (needs more history)`, off: !ok } })} />}
        </div>
      )}
      {metric === "attrition" && <p className="text-[13px] text-muted">This is about groups. It does not say who will leave. Reasons for leaving and length of service are in <Link href={`/${c.orgSlug}/analytics/workforce`} className="font-semibold text-brand hover:underline">Analytics, Workforce</Link>.</p>}
      {page.tooSmall ? <NoForecast title="Too small for a forecast">{page.tooSmall}</NoForecast> : !f || !r ? <Missing c={c} forecast={f} /> : (
        <>
          {!past && <Old forecast={f} />}
          {f.accuracy === "low" && <Low />}
          <section aria-label="In short" className={`${card} flex flex-wrap items-center justify-between gap-3`}>
            <p className="min-w-0 max-w-3xl text-base font-semibold text-ink sm:text-lg">{past && page.later.length ? `In ${inRange} of ${page.later.length} ${step}s, the real value was inside the likely range.` : inShort(metric, ahead, day)}</p>
            {f.accuracy && <AccuracyBadge level={f.accuracy} />}
          </section>
          <ForecastChart metric={metric} title={WHAT[metric].title} sub={WHAT[metric].sub} actual={r.actual.slice(-WHAT[metric].back)} ahead={past ? r.ahead : ahead} planned={planned} extra={past && page.later.length ? [{ name: "What really happened", color: GREEN, points: page.later }] : []} />
          {!past && page.charts.length > 0 && <div className="grid grid-cols-1 gap-5">{page.charts.map((ch) => <ChartCard key={ch.id} chart={ch.id === "FC-MOVE" ? { ...ch, rows: ch.rows.slice(0, count) } : ch} />)}</div>}
          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
            <Why explain={r.explain} />
            <div className="space-y-5">
              <section className={card}><h2 className="text-[15px] font-semibold text-ink">How good is it</h2><p className="mb-2 mt-0.5 text-xs text-muted">Each method was tested on {r.rounds} earlier moments, only with what was known then. A smaller number is better.</p><Methods tried={r.tried} unit={WHAT[metric].unit} /></section>
              {planned.length > 0 && <section className={card}><h2 className="text-[15px] font-semibold text-ink">Already planned</h2><p className="mt-0.5 text-xs text-muted">Facts from the app, not estimates. They are not added to the forecast.</p><ul className="mt-2 max-h-56 divide-y divide-line overflow-y-auto text-sm [scrollbar-width:thin]">{planned.map((p) => <li key={p.day + p.label} className="flex justify-between gap-4 py-2 text-ink"><span className="text-muted">{step === "week" ? `Week of ${dayName(p.day)}` : dayName(p.day)}</span><span className="text-right">{p.label}</span></li>)}</ul></section>}
            </div>
          </div>
          {page.departments.length > 0 && <Departments c={c} page={page} count={count} />}
          <details className={card}>
            <summary className="cursor-pointer text-[15px] font-semibold text-ink">All numbers of this forecast</summary>
            <div className="mt-3 max-h-96 overflow-auto [scrollbar-width:thin]"><table className="w-full text-[13px] text-ink"><caption className="sr-only">Forecast with its range</caption>
              <thead><tr className="border-b border-line text-xs text-muted"><th scope="col" className="py-1.5 pr-3 text-left font-semibold capitalize">{step === "week" ? "Week of" : step}</th>{["Forecast", "Likely from", "Likely to"].map((h) => <th key={h} scope="col" className="whitespace-nowrap px-2 py-1.5 text-right font-semibold">{h}</th>)}</tr></thead>
              <tbody>{(past ? r.ahead : ahead).map((a) => <tr key={a.day} className="border-b border-line last:border-0"><th scope="row" className="whitespace-nowrap py-1.5 pr-3 text-left font-medium">{dayName(a.day)}</th>{[a.value, a.low80, a.high80].map((v, i) => <td key={i} className="px-2 py-1.5 text-right tabular-nums">{say(metric, v)}</td>)}</tr>)}</tbody>
            </table></div>
          </details>
          {metric === "headcount" && !past && may(c.w.actor, "forecasting.scenario.run") && <Link href={linkTo(c, "scenarios")} className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline">Try a scenario <ArrowRight className="h-4 w-4" aria-hidden /></Link>}
        </>
      )}
    </>
  )
}

function Departments({ c, page, count }: { c: Ctx; page: Of<"metric">; count: number }) {
  const { small } = c.w
  return (
    <section className={card}>
      <h2 className="text-[15px] font-semibold text-ink">Departments</h2><p className="mt-0.5 text-xs text-muted">Each has its own forecast, so together they can differ a little from the company.</p>
      <div className="mt-2 overflow-x-auto [scrollbar-width:thin]"><table className="w-full min-w-[28rem] text-[13px] text-ink"><caption className="sr-only">Departments</caption>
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

const STATE: Record<string, string> = { WAITING: "Waiting", RUNNING: "Running", READY: "Ready", FAILED: "Did not work" }

function Overview({ c, page }: { c: Ctx; page: Of<"overview"> }) {
  const { w, runs } = c, day = (d: string) => w.s.show.day(d)
  if (!w.s.company && w.group.people < 10) return <NoForecast title="Your team is too small for a forecast">{w.group.people ? `You have ${w.group.people} ${w.group.people === 1 ? "person" : "people"} in your team.` : "Nobody reports to you yet."} A forecast needs at least 10, because with fewer it would be about single persons.</NoForecast>
  const main = page.find((p) => p.metric === "headcount")?.forecast ?? null
  const mainAhead = main?.result ? cut("headcount", main.result.ahead, chosenAhead("headcount", main.result.ahead)) : []
  return (
    <>
      {main && <Old forecast={main} />}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {page.map(({ metric, forecast: f, tooSmall }) => {
          const r = f?.result, ahead = r ? cut(metric, r.ahead, chosenAhead(metric, r.ahead)) : []
          return (
            <Link key={metric} href={linkTo(c, metric)} className={`${card} flex min-h-52 flex-col gap-3 hover:border-brand`}>
              <span className="flex flex-wrap items-center justify-between gap-2"><b className="text-[15px] font-semibold text-ink">{METRICS[metric].title}</b>{f?.accuracy && <AccuracyBadge level={f.accuracy} />}</span>
              {r ? <><span className="flex-1 text-sm text-ink">{inShort(metric, ahead, day)}</span><Spark actual={r.actual.slice(metric === "attendance" ? -45 : metric === "leave" ? -40 : -24)} ahead={ahead} /></>
                : <span className="flex-1 text-sm text-muted">{tooSmall ? "This group is too small for this forecast." : f?.message ?? (c.active ? "Being made now." : "No forecast yet.")}</span>}
              <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand">Open <ArrowRight className="h-3.5 w-3.5" aria-hidden /></span>
            </Link>
          )
        })}
        {may(w.actor, "forecasting.recruitment.view") && <Later title="Recruitment">This needs a record of vacancies and hires. The app has only pre-onboarding today.</Later>}
        {mayPayroll(w.actor, w.s.settings) && <Later title="Payroll cost">This needs a history of paid salaries. The app does not keep one yet.</Later>}
      </div>
      {main?.result && <ForecastChart metric="headcount" title={WHAT.headcount.title} sub={WHAT.headcount.sub} actual={main.result.actual.slice(-36)} ahead={mainAhead} planned={main.result.planned} />}
      {!page.some((p) => p.forecast) && <Missing c={c} forecast={null} />}
      <section className={card}>
        <h2 className="text-[15px] font-semibold text-ink">Last runs</h2><p className="mt-0.5 text-xs text-muted">{SCHEDULE_TEXT[w.s.settings.forecastSchedule]}</p>
        {runs.length === 0 ? <p className="py-4 text-sm text-muted">Nothing yet.</p> : <ul className="mt-2 divide-y divide-line text-sm">{runs.map((r) => <li key={r.id} className="flex flex-wrap justify-between gap-x-4 py-2 text-ink"><span>{w.s.show.dateTime(r.at)}</span><span className="text-muted">{r.by}{r.seconds ? `, ${r.seconds} s` : ""}</span><b className={`font-semibold ${r.status === "FAILED" ? "text-red-700" : ""}`}>{STATE[r.status] ?? r.status}</b></li>)}</ul>}
      </section>
    </>
  )
}
const Later = ({ title, children }: { title: string; children: React.ReactNode }) => <div className="flex min-h-40 flex-col gap-2 rounded-2xl border border-dashed border-line p-4 sm:p-5"><b className="text-[15px] font-semibold text-ink">{title}</b><span className="w-fit rounded-full bg-line/60 px-2.5 py-1 text-xs font-semibold text-muted">Not available yet</span><p className="text-sm text-muted">{children}</p></div>

/* ---------------- Scenarios, accuracy, history ---------------- */

function ScenarioView({ c, page }: { c: Ctx; page: Of<"scenarios"> }) {
  if (!page.forecast?.result) return <Missing c={c} forecast={page.forecast} />
  return <><Old forecast={page.forecast} /><Scenarios key={page.forecast.id} orgSlug={c.orgSlug} forecastId={page.forecast.id} result={page.forecast.result} saved={page.saved} /></>
}

function AccuracyView({ c, page }: { c: Ctx; page: Of<"accuracy"> }) {
  return (
    <>
      <p className="text-sm text-muted">“Off by” is the average distance between a test forecast and the real number. “Large misses” counts big errors more. “In percent” compares the error with the size of the numbers.</p>
      {page.map(({ metric, forecast: f, tried, rounds, since, seen, inside, worse }) => (
        <section key={metric} className={`${card} space-y-3`}>
          <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-[15px] font-semibold text-ink">{METRICS[metric].title}</h2>{f?.accuracy && <AccuracyBadge level={f.accuracy} />}</div>
          {!f?.result ? <p className="text-sm text-muted">{f?.message ?? "No forecast for this group."}</p> : (
            <>
              {worse && <Notice>Recent forecasts were clearly worse than the tests promised. Something may have changed in the company. Be careful with this one.</Notice>}
              <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">{([["Method", f.method], ["Data", `${c.w.s.show.day(f.result.actual[0].day)} to ${c.w.s.show.day(f.result.actual.at(-1)!.day)}`], ["Made", c.w.s.show.on(f.madeOn)], ["Tests", String(rounds)]] as const).map(([k, v]) => <div key={k}><dt className="text-xs text-muted">{k}</dt><dd className="font-semibold text-ink">{v}</dd></div>)}</dl>
              <Methods tried={tried} unit={WHAT[metric].unit} />
              <p className="text-sm text-ink">{since ? `Since the forecast of ${c.w.s.show.on(since)}, the real value was inside the likely range in ${inside} of ${seen} ${METRICS[metric].step}s.` : "There is no earlier forecast to compare with real numbers yet."}</p>
            </>
          )}
        </section>
      ))}
    </>
  )
}

function HistoryView({ c, page }: { c: Ctx; page: Of<"history"> }) {
  const show = c.w.s.show, pages = Math.ceil(page.total / PAGE)
  const to = (n: number) => { const q = new URLSearchParams(); for (const k of ["department", "metric", "status"]) { const v = one(c.asked[k]); if (v) q.set(k, v) } if (n > 1) q.set("page", String(n)); return `/${c.orgSlug}/forecasting/history${q.size ? `?${q}` : ""}` }
  return (
    <>
      <div className="flex flex-wrap gap-3">
        {c.w.groups.length > 1 && <Department c={c} all="All groups" />}
        <Choice label="What" name="metric" value={one(c.asked.metric) ?? ""} options={[{ value: "", label: "All" }, ...metricsOf(c.w.actor).map((m) => ({ value: m, label: METRICS[m].title }))]} />
        <Choice label="State" name="status" value={one(c.asked.status) ?? ""} options={[{ value: "", label: "All" }, { value: "ready", label: "Ready" }, { value: "missing", label: "No forecast possible" }]} />
      </div>
      {page.rows.length === 0 ? <NoForecast title="Nothing here">There are no forecasts with these choices.</NoForecast> : (
        <section className={`${card} overflow-x-auto [scrollbar-width:thin]`}>
          <table className="w-full min-w-[52rem] text-[13px] text-ink"><caption className="sr-only">Earlier forecasts</caption>
            <thead><tr className="border-b border-line text-xs text-muted">{["Made", "What", "Group", "Until", "Method", "Accuracy", "What really happened", "Started"].map((h) => <th key={h} scope="col" className="whitespace-nowrap px-2 py-2 text-left font-semibold">{h}</th>)}</tr></thead>
            <tbody>{page.rows.map((r) => (
              <tr key={r.id} className="border-b border-line last:border-0">
                <th scope="row" className="whitespace-nowrap px-2 py-2.5 text-left font-semibold">{r.status === "READY" ? <Link href={`/${c.orgSlug}/forecasting/${r.metric}?id=${r.id}`} className="text-brand hover:underline">{show.dateTime(r.madeOn)}</Link> : show.dateTime(r.madeOn)}</th>
                <td className="whitespace-nowrap px-2 py-2.5">{METRICS[r.metric].title}</td><td className="min-w-28 px-2 py-2.5">{r.scope}</td>
                {r.status === "READY" ? <><td className="whitespace-nowrap px-2 py-2.5">{r.until && show.day(r.until)}</td><td className="px-2 py-2.5">{r.method}</td><td className="px-2 py-2.5">{r.accuracy && <AccuracyBadge level={r.accuracy} />}</td><td className="px-2 py-2.5">{r.seen ? `${r.inside} of ${r.seen} in the likely range` : "Not known yet"}</td></>
                  : <td colSpan={4} className="px-2 py-2.5 text-muted">{r.message}</td>}
                <td className="whitespace-nowrap px-2 py-2.5">{r.by}</td>
              </tr>
            ))}</tbody>
          </table>
        </section>
      )}
      {pages > 1 && <nav aria-label="Pages" className="flex items-center justify-between text-sm">{page.page > 1 ? <Link href={to(page.page - 1)} className="font-semibold text-brand hover:underline">Newer</Link> : <span />}<span className="text-muted">Page {page.page} of {pages}</span>{page.page < pages ? <Link href={to(page.page + 1)} className="font-semibold text-brand hover:underline">Older</Link> : <span />}</nav>}
    </>
  )
}
