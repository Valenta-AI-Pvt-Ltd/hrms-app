import "server-only"
import type { Prisma } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { plusDays } from "@/lib/analytics/period"
import type { Chart, Row } from "@/lib/analytics/view"
import { contextFor, dayOff, loadCalendar } from "@/lib/holidays"
import { DAY_MS, isoDay, mondayOf } from "@/lib/dates"
import { bigEnough, LEAST_FOR_ATTRITION } from "@/lib/forecast/build"
import { gotWorse } from "@/lib/forecast/engine"
import { assumptionsSchema, scenario, type Assumptions } from "@/lib/forecast/scenario"
import { METRIC_KEYS, METRICS, type Accuracy, type Metric, type StoredForecast, type Tried } from "@/lib/forecast/types"
import { compared, inside } from "@/lib/forecast/words"
import { unscopedPrisma } from "@/lib/prisma"
import { leaveDays } from "@/server/analytics/day-facts"
import { isActive, loadScope, may, need, NotAllowed, type Scope } from "@/server/analytics/scope"
import { freeStuck } from "@/server/forecasting/make"

/*
 * What a person may see of the forecasts. HR: the company and its departments. A manager: only the forecast of
 * their own team. Everything here reads what was made before; nothing is calculated while a page loads.
 */

export type GroupChoice = { key: string; name: string; people: number }
export type Who = { s: Scope; actor: Actor; groups: GroupChoice[]; small: string[]; group: GroupChoice }

export async function loadWho(actor: Actor, asked: { department?: string | string[] }, now = new Date()): Promise<Who> {
  need(actor, "forecasting.view")
  const s = await loadScope(actor, {}, now)
  const here = s.all.filter(isActive)
  if (!s.company) {
    const mine = { key: `team:${actor.employeeId ?? ""}`, name: "Your team", people: here.length }
    return { s, actor, groups: [mine], small: [], group: mine }
  }
  const count = new Map<string, number>()
  for (const p of here) if (p.departmentId) count.set(p.departmentId, (count.get(p.departmentId) ?? 0) + 1)
  const departments = [...s.departments].map(([id, name]) => ({ key: `dept:${id}`, name, people: count.get(id) ?? 0 })).sort((a, b) => a.name.localeCompare(b.name))
  const groups = [{ key: "company", name: "Whole company", people: here.length }, ...departments.filter((d) => bigEnough("headcount", false, d.people))]
  const wanted = asked.department ? `dept:${String(asked.department)}` : "company"
  return { s, actor, groups, small: departments.filter((d) => d.people && !bigEnough("headcount", false, d.people)).map((d) => d.name), group: groups.find((g) => g.key === wanted) ?? groups[0] }
}
/** Whether this person may open a forecast of this group. Also for departments that no longer exist or became small. */
const mayOpen = (w: Who, scope: string) => (w.s.company ? !scope.startsWith("team:") : scope === w.groups[0].key)
const scopeName = (w: Who, scope: string) => (scope === "company" ? "Whole company" : scope.startsWith("team:") ? "Your team" : w.s.departments.get(scope.slice(5)) ?? "Deleted department")
export const metricsOf = (actor: Actor) => METRIC_KEYS.filter((m) => may(actor, METRICS[m].permission))

export type Shown = { id: string; metric: Metric; scope: string; madeOn: string; status: string; message: string | null; method: string | null; accuracy: Accuracy | null; result: StoredForecast | null; old: boolean; byHand: boolean }
const OLD_DAYS = 14
const WITH_RUN = { run: { select: { startedById: true } } } as const
type Db = Prisma.ForecastGetPayload<{ include: typeof WITH_RUN }>
const shown = (f: Db, now: Date): Shown => ({ id: f.id, metric: f.metric as Metric, scope: f.scope, madeOn: f.createdAt.toISOString(), status: f.status, message: f.message, method: f.method, accuracy: f.accuracy as Accuracy | null, result: f.result as unknown as StoredForecast | null, old: now.getTime() - f.createdAt.getTime() > OLD_DAYS * DAY_MS, byHand: !!f.run.startedById })

const latest = async (w: Who, metric: Metric, scope = w.group.key): Promise<Shown | null> => {
  const f = await unscopedPrisma.forecast.findFirst({ where: { orgId: w.actor.orgId, metric, scope }, orderBy: { createdAt: "desc" }, include: WITH_RUN })
  return f && shown(f, w.s.now)
}
/** One forecast by its id, or "not found" when it is of somebody else's group or of a kind this person may not see. */
export async function openForecast(w: Who, id: string): Promise<Shown> {
  const f = await unscopedPrisma.forecast.findFirst({ where: { id, orgId: w.actor.orgId }, include: WITH_RUN })
  if (!f || !Object.hasOwn(METRICS, f.metric) || !mayOpen(w, f.scope)) throw new NotAllowed("forecast")
  need(w.actor, METRICS[f.metric as Metric].permission)
  return shown(f, w.s.now)
}

export type RunInfo = { id: string; status: string; at: string; seconds: number | null; by: string; message: string | null }
export async function lastRuns(w: Who, take = 5): Promise<RunInfo[]> {
  await freeStuck(w.actor.orgId, w.s.now)
  const runs = await unscopedPrisma.forecastRun.findMany({ where: { orgId: w.actor.orgId }, orderBy: { createdAt: "desc" }, take })
  // Names of the people who started one are for HR only
  const users = w.s.company ? new Map((await unscopedPrisma.user.findMany({ where: { orgId: w.actor.orgId, id: { in: runs.flatMap((r) => r.startedById ?? []) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name])) : new Map()
  return runs.map((r) => ({ id: r.id, status: r.status, at: r.createdAt.toISOString(), seconds: r.startedAt && r.finishedAt ? Math.max(1, Math.round((r.finishedAt.getTime() - r.startedAt.getTime()) / 1000)) : null, by: r.startedById ? users.get(r.startedById) || "HR" : "Schedule", message: r.message }))
}

/* ---------------- One forecast page ---------------- */

export type DepartmentRow = { name: string; key: string; now: number; ahead: number[]; why?: string }
export type MetricPage = { forecast: Shown | null; past: boolean; name: string; later: { day: string; value: number }[]; departments: DepartmentRow[]; charts: Chart[]; tooSmall: string | null }

export async function metricPage(w: Who, metric: Metric, id?: string): Promise<MetricPage> {
  need(w.actor, METRICS[metric].permission)
  if (id) {
    const f = await openForecast(w, id)
    if (f.metric !== metric) throw new NotAllowed("forecast")
    const newest = await latest(w, metric, f.scope)
    if (newest && newest.id !== f.id) {
      const later = f.result ? compared(f.result, newest.result?.actual ?? []).map((c) => ({ day: c.day, value: c.actual })) : []
      return { forecast: f, past: true, name: scopeName(w, f.scope), later, departments: [], charts: [], tooSmall: null }
    }
    // The newest one is the normal page of its group, unless the group is gone or became too small since
    const group = w.groups.find((g) => g.key === f.scope)
    if (!group || !bigEnough(metric, f.scope === "company", group.people)) return { forecast: f, past: false, name: scopeName(w, f.scope), later: [], departments: [], charts: [], tooSmall: null }
    w.group = group
  }
  const { group } = w, company = group.key === "company"
  const tooSmall = bigEnough(metric, company, group.people) ? null
    : metric === "attrition" ? `${group.name} has ${group.people} people. This forecast needs at least ${LEAST_FOR_ATTRITION}, so that it is never about single persons.`
      : `${group.name} has ${group.people} ${group.people === 1 ? "person" : "people"}. A forecast needs at least 10.`
  if (tooSmall) return { forecast: null, past: false, name: group.name, later: [], departments: [], charts: [], tooSmall }
  const forecast = await latest(w, metric)
  const departments = metric === "headcount" && company && w.s.company && forecast?.result ? await departmentRows(w, forecast) : []
  const charts = metric === "headcount" ? movement(forecast) : metric === "attendance" || metric === "leave" ? await upcoming(w, metric, forecast) : []
  return { forecast, past: false, name: group.name, later: [], departments, charts, tooSmall }
}

/** Each department, from the same run as the forecast of the company. */
async function departmentRows(w: Who, company: Shown): Promise<DepartmentRow[]> {
  const { runId } = await unscopedPrisma.forecast.findUniqueOrThrow({ where: { id: company.id }, select: { runId: true } })
  const made = new Map((await unscopedPrisma.forecast.findMany({ where: { orgId: w.actor.orgId, runId, metric: "headcount", scope: { startsWith: "dept:" } } })).map((f) => [f.scope, f]))
  const rows = w.groups.slice(1).map((g): DepartmentRow => {
    const f = made.get(g.key), r = f?.result as unknown as StoredForecast | null | undefined
    return r ? { name: g.name, key: g.key.slice(5), now: g.people, ahead: r.ahead.map((a) => a.value) } : { name: g.name, key: g.key.slice(5), now: g.people, ahead: [], why: f?.message ?? "Not in this forecast yet" }
  })
  return rows
}

const label = (w: Who, day: string | Date, o: Intl.DateTimeFormatOptions) => w.s.show.day(day, o)
function movement(f: Shown | null): Chart[] {
  const r = f?.result
  if (!r?.extra) return []
  // All zero says nothing: the table below already shows the joining and leaving dates.
  if (![...r.extra.joined, ...r.extra.left].some((n) => Math.round(n) !== 0)) return []
  return [{
    id: "FC-MOVE", title: "Expected joiners and leavers", sub: "People per month. Together they give the change in headcount", kind: "bars", unit: "people",
    series: [{ key: "joined", name: "Joining" }, { key: "left", name: "Leaving" }],
    rows: r.ahead.map((a, i) => ({ label: new Date(a.day).toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" }), joined: r.extra!.joined[i], left: r.extra!.left[i] })),
    note: "Estimates, worked out from people leaving in the past and the expected headcount.",
  }]
}

/** What is already known about the coming weeks: approved leave, holidays and the people there are today. */
async function upcoming(w: Who, metric: "attendance" | "leave", f: Shown | null): Promise<Chart[]> {
  const { today } = w.s
  const people = new Set(w.group.key.startsWith("dept:") ? w.s.all.filter((p) => p.departmentId === w.group.key.slice(5)).map((p) => p.id) : w.s.all.map((p) => p.id))
  const count = w.s.all.filter((p) => people.has(p.id) && isActive(p)).length
  if (!count) return []
  const monday = mondayOf(today), end = metric === "leave" ? plusDays(monday, 55) : plusDays(today, 13)
  const [away, cal] = await Promise.all([leaveDays(w.s, today, end), loadCalendar(w.s.orgId, monday, end)])
  const ctx = contextFor(cal, null)
  const off = new Map<number, number>()
  for (const l of away) if (people.has(l.person.id)) { const t = new Date(l.day).getTime(); off.set(t, (off.get(t) ?? 0) + l.size) }
  if (metric === "attendance") {
    if (!f?.result) return []
    const share = new Map(f.result.ahead.map((a) => [a.day, a.value]))
    const rows: Row[] = []
    for (let d = today; d <= end; d = plusDays(d, 1)) {
      const v = share.get(isoDay(d))
      if (v === undefined || dayOff(ctx, d)) continue
      const leave = Math.min(count, off.get(d.getTime()) ?? 0)
      rows.push({ label: label(w, d, { weekday: "short", day: "numeric", month: "short" }), at: Math.round((count - leave) * v / 100), leave: Math.round(leave) })
    }
    return rows.length ? [{ id: "FC-WORK", title: "People expected at work", sub: `Next two weeks, from ${count} people`, kind: "stacked", unit: "people", series: [{ key: "at", name: "Expected at work" }, { key: "leave", name: "On approved leave" }], rows, note: "The people there are today, minus approved leave, times the expected attendance." }] : []
  }
  const weeks = Array.from({ length: 8 }, (_, i) => plusDays(monday, i * 7))
  const weekdays = Array.from({ length: 7 }, (_, i) => i).filter((i) => !ctx.weekend.has(plusDays(monday, i).getUTCDay()))
  const rows = weekdays.map((i): Row => ({
    label: plusDays(monday, i).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" }),
    ...Object.fromEntries(weeks.map((m, k) => { const d = plusDays(m, i); return [`w${k}`, d < today || dayOff(ctx, d) ? null : Math.round(((off.get(d.getTime()) ?? 0) / count) * 1000) / 10] })),
  }))
  return [{ id: "FC-AWAY", title: "Leave approved already", sub: "Share of people on approved leave per day, next 8 weeks. Facts, not a forecast", kind: "heat", unit: "percent", series: weeks.map((m, k) => ({ key: `w${k}`, name: label(w, m, { day: "numeric", month: "short" }) })), rows, note: "Dashed: a holiday or a day that has passed." }]
}

/* ---------------- Overview, accuracy, history ---------------- */

export const overview = async (w: Who): Promise<{ metric: Metric; forecast: Shown | null; tooSmall: boolean }[]> =>
  Promise.all(metricsOf(w.actor).map(async (metric) => {
    const ok = bigEnough(metric, w.group.key === "company", w.group.people)
    return { metric, forecast: ok ? await latest(w, metric) : null, tooSmall: !ok }
  }))

const CHECK_BACK = 90 // days: old enough to have real values by now, recent enough to matter
export type Checked = { metric: Metric; forecast: Shown | null; tried: Tried[]; rounds: number; since: string | null; seen: number; inside: number; worse: boolean }
/** How good each forecast is: the tests on past data, and what really happened after an earlier forecast. */
export async function accuracy(w: Who): Promise<Checked[]> {
  need(w.actor, "forecasting.model_performance.view")
  return Promise.all(metricsOf(w.actor).map(async (metric) => {
    const forecast = await latest(w, metric)
    const old = forecast && (await unscopedPrisma.forecast.findFirst({ where: { orgId: w.actor.orgId, metric, scope: w.group.key, status: "READY", id: { not: forecast.id }, createdAt: { gte: plusDays(w.s.now, -CHECK_BACK) } }, orderBy: { createdAt: "asc" } }))
    const earlier = old?.result as unknown as StoredForecast | undefined
    const real = earlier && forecast?.result ? compared(earlier, forecast.result.actual) : []
    return { metric, forecast, tried: forecast?.result?.tried ?? [], rounds: forecast?.result?.rounds ?? 0, since: old && real.length ? old.createdAt.toISOString() : null, seen: real.length, inside: inside(real), worse: !!earlier && gotWorse(real, earlier.tried[0].mae) }
  }))
}

/** History comes a few runs at a time; the page asks for more when the person wants them */
export const RUNS_AT_ONCE = 3
export type HistoryRow = { id: string; run: string; metric: Metric; scope: string; madeOn: string; status: string; message: string | null; method: string | null; accuracy: Accuracy | null; by: string; until: string | null; seen: number; inside: number }
/** older: how many runs come after these. Paged by "older than this run", so a new run in between moves nothing */
export type HistoryPage = { rows: HistoryRow[]; older: number }
export async function history(w: Who, asked: { metric?: string; status?: string; before?: string }): Promise<HistoryPage> {
  need(w.actor, "forecasting.history.view")
  const metrics = metricsOf(w.actor)
  const where: Prisma.ForecastWhereInput = {
    orgId: w.actor.orgId, metric: { in: metrics.includes(asked.metric as Metric) ? [asked.metric!] : metrics },
    ...(w.s.company ? { NOT: { scope: { startsWith: "team:" } } } : { scope: w.groups[0].key }), ...(w.group.key.startsWith("dept:") ? { scope: w.group.key } : {}),
    ...(asked.status === "ready" ? { status: "READY" } : asked.status === "missing" ? { status: { not: "READY" } } : {}),
  }
  // Paged by run, so one run is never split between two loads
  const runWhere: Prisma.ForecastRunWhereInput = { orgId: w.actor.orgId, forecasts: { some: where } }
  const olderThan = async (id: string | undefined): Promise<Prisma.ForecastRunWhereInput> => {
    const at = id ? await unscopedPrisma.forecastRun.findFirst({ where: { id, orgId: w.actor.orgId }, select: { id: true, createdAt: true } }) : null
    return at ? { ...runWhere, OR: [{ createdAt: { lt: at.createdAt } }, { createdAt: at.createdAt, id: { lt: at.id } }] } : runWhere
  }
  const picked = await unscopedPrisma.forecastRun.findMany({ where: await olderThan(asked.before), orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: RUNS_AT_ONCE, select: { id: true } })
  const older = picked.length ? await unscopedPrisma.forecastRun.count({ where: await olderThan(picked.at(-1)!.id) }) : 0
  const list = picked.length ? await unscopedPrisma.forecast.findMany({ where: { ...where, runId: { in: picked.map((r) => r.id) } }, orderBy: [{ createdAt: "desc" }, { scope: "asc" }, { id: "asc" }], include: { run: { select: { startedById: true } } } }) : []
  // The real values of each kind and group are in its newest forecast
  const newest = new Map((await unscopedPrisma.forecast.findMany({ where: { orgId: w.actor.orgId, status: "READY", OR: list.length ? list.map((f) => ({ metric: f.metric, scope: f.scope })) : [{ id: "" }] }, orderBy: { createdAt: "desc" }, distinct: ["metric", "scope"], select: { metric: true, scope: true, result: true } })).map((f) => [f.metric + f.scope, f.result as unknown as StoredForecast]))
  return {
    older,
    rows: list.map((f) => {
      const r = f.result as unknown as StoredForecast | null
      const real = r ? compared(r, newest.get(f.metric + f.scope)?.actual ?? []) : []
      return { id: f.id, run: f.runId, metric: f.metric as Metric, scope: scopeName(w, f.scope), madeOn: f.createdAt.toISOString(), status: f.status, message: f.message, method: f.method, accuracy: f.accuracy as Accuracy | null, by: f.run.startedById ? "By hand" : "Schedule", until: r?.ahead.at(-1)?.day ?? null, seen: real.length, inside: inside(real) }
    }),
  }
}

/* ---------------- Scenarios ---------------- */

export type SavedScenario = { id: string; name: string; at: string; by: string; mine: boolean; assumptions: Assumptions; days: string[]; forecast: number[]; values: number[] }
export async function scenarios(w: Who): Promise<{ forecast: Shown | null; saved: SavedScenario[] }> {
  need(w.actor, "forecasting.scenario.run")
  const [forecast, list] = await Promise.all([latest(w, "headcount"), unscopedPrisma.forecastScenario.findMany({ where: { orgId: w.actor.orgId, scope: w.group.key }, orderBy: { createdAt: "desc" }, take: 50 })])
  const users = new Map((await unscopedPrisma.user.findMany({ where: { orgId: w.actor.orgId, id: { in: list.map((x) => x.createdById) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]))
  return {
    forecast,
    saved: list.flatMap((x) => {
      const a = assumptionsSchema.safeParse(x.assumptions), base = x.base as { days: string[]; forecast: number[]; left: number[] }
      if (!a.success) return []
      return [{ id: x.id, name: x.name, at: x.createdAt.toISOString(), by: users.get(x.createdById) || "Someone who left", mine: x.createdById === w.actor.userId || w.actor.role === "SUPER_ADMIN", assumptions: a.data, days: base.days, forecast: base.forecast, values: scenario(base.forecast, base.left, a.data) }]
    }),
  }
}
