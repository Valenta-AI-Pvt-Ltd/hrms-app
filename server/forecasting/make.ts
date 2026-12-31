import "server-only"
import { Prisma } from "@prisma/client"
import { groupBy, headcountOn, leftIn } from "@/lib/analytics/people"
import { monthEnd, monthStart, plusDays } from "@/lib/analytics/period"
import { contextFor, dayOff, loadCalendar } from "@/lib/holidays"
import { DAY_MS, isoDay, mondayOf, orgToday } from "@/lib/dates"
import { everyoneUnder } from "@/lib/it-assets"
import { bigEnough, build, LEAST } from "@/lib/forecast/build"
import { attritionKnown, headcountKnown, knownMoves, leaveKnown } from "@/lib/forecast/known"
import { forecast } from "@/lib/forecast/engine"
import type { Made, Metric, Point } from "@/lib/forecast/types"
import { unscopedPrisma } from "@/lib/prisma"
import { getOrgSettings } from "@/lib/settings"
import { FORECAST_PARTS, type ForecastPart, type ForecastSchedule } from "@/lib/settings-schema"
import { dayFacts, leaveDays } from "@/server/analytics/day-facts"
import { companyScope } from "@/server/analytics/snapshot"
import { isActive, type Person, type Scope } from "@/server/analytics/scope"

/*
 * Makes every forecast of one company in one go: for the company, each department and each manager's team that
 * is large enough. The data is read once and added up per group. Never runs while a page loads.
 */

export type Group = { key: string; company: boolean; people: Person[]; managers: Set<string> }
const CONFIRM: Made = { status: "CONFIRM", message: "Tell us first since when your records are complete. People who left before that day may be missing, and the forecast would then be wrong." }

export async function groupsOf(s: Scope): Promise<Group[]> {
  const managers = await unscopedPrisma.user.findMany({ where: { orgId: s.orgId, role: "MANAGER", isActive: true, employee: { isNot: null } }, select: { employee: { select: { id: true } } } })
  const all: Group[] = [{ key: "company", company: true, people: s.people, managers: new Set() }]
  for (const [id, people] of groupBy(s.people.filter((p) => p.departmentId), (p) => p.departmentId!)) all.push({ key: `dept:${id}`, company: false, people, managers: new Set() })
  for (const m of managers) {
    const id = m.employee!.id, below = everyoneUnder(s.people, id)
    all.push({ key: `team:${id}`, company: false, people: s.people.filter((p) => below.has(p.id)), managers: new Set([id, ...below]) })
  }
  return all.filter((g) => bigEnough("headcount", g.company, g.people.filter(isActive).length))
}

/** Adds up numbers per group and day. */
class Sums {
  private at = new Map<string, Map<number, number>>()
  add(key: string, day: number, n: number) { let g = this.at.get(key); if (!g) this.at.set(key, (g = new Map())); g.set(day, (g.get(day) ?? 0) + n) }
  get(key: string, day: number) { return this.at.get(key)?.get(day) ?? 0 }
  first(key: string) { const g = this.at.get(key); return g?.size ? Math.min(...g.keys()) : null }
}

/** Makes the forecasts of the parts asked for, or of all when none are named. */
export async function makeForecasts(orgId: string, now = new Date(), parts: readonly string[] = []): Promise<{ metric: Metric; scope: string; made: Made }[]> {
  const wants = (p: ForecastPart) => parts.length === 0 || parts.includes(p)
  const today = orgToday((await getOrgSettings(orgId)).timezone, now), yesterday = plusDays(today, -1)
  const s = await companyScope(orgId, yesterday, now)
  const groups = await groupsOf(s)
  const keysOf = new Map<string, string[]>()
  for (const g of groups) for (const p of g.people) { const k = keysOf.get(p.id); if (k) k.push(g.key); else keysOf.set(p.id, [g.key]) }
  const out: { metric: Metric; scope: string; made: Made }[] = []

  /* Months: headcount and people leaving */
  if (wants("people")) await months()
  if (wants("time")) { await days(); await weeks() }
  return out

  async function months() {
  const start = s.settings.historyStart ? new Date(`${s.settings.historyStart}T00:00:00Z`) : null
  const joiners = await unscopedPrisma.joiner.findMany({ where: { orgId, stage: { not: "CONVERTED" }, joiningDate: { gte: today } }, select: { joiningDate: true, reportingManagerId: true } })
  const nextMonths = Array.from({ length: 12 }, (_, i) => monthEnd(today, i))
  for (const g of groups) {
    const attrition = !g.key.startsWith("team:") && bigEnough("attrition", g.company, g.people.filter(isActive).length)
    if (!start) { out.push({ metric: "headcount", scope: g.key, made: CONFIRM }); if (attrition) out.push({ metric: "attrition", scope: g.key, made: CONFIRM }); continue }
    const ends: Date[] = []
    for (let i = 60; i >= 1; i--) { const e = monthEnd(today, -i); if (e >= start) ends.push(e) }
    const whole = ends.filter((e) => monthStart(e) >= start) // a month that began before the start is not complete
    const left = whole.map((e) => leftIn(g.people, monthStart(e), e).length)
    const planned = nextMonths.flatMap((e) => {
      const from = monthStart(e), inMonth = (d: Date | null | undefined) => !!d && d >= from && d <= e && d >= today
      const joining = joiners.filter((j) => inMonth(j.joiningDate) && (g.company || g.managers.has(j.reportingManagerId ?? ""))).length
      // A manager does not learn here that somebody resigned
      const leaving = g.key.startsWith("team:") ? 0 : g.people.filter((p) => isActive(p) && inMonth(p.profile?.lastWorkingDay)).length
      const label = [joining && `${joining} joining`, leaving && `${leaving} with a last working day`].filter(Boolean).join(", ")
      return label ? [{ day: isoDay(e), value: joining - leaving, label }] : []
    })
    const head = ends.map((e): Point => ({ day: isoDay(e), value: headcountOn(g.people, e) }))
    const moves = knownMoves(g, joiners, nextMonths, today, isActive)
    const guesses = new Map<number, number[]>()
    // People leaving in a usual month, from the history of exits
    const usualLeft = (n: number) => guesses.get(n) ?? guesses.set(n, forecast(left, n, { min: 0 })?.ahead.map((a) => a.value) ?? Array(n).fill(left.length ? left.reduce((a, b) => a + b, 0) / left.length : 0)).get(n)!
    out.push({
      metric: "headcount", scope: g.key,
      made: build("headcount", head, nextMonths.map(isoDay), {
        today, planned,
        known: (ahead) => headcountKnown(ahead, head.at(-1)!.value, usualLeft(ahead.length), moves, nextMonths),
        // So that the numbers add up: joined = change of the headcount + people leaving
        extra: (ahead) => {
          const guess = usualLeft(ahead.length)
          const change = ahead.map((v, i) => v - (i ? ahead[i - 1] : head.at(-1)!.value))
          const leaving = change.map((c, i) => Math.max(guess[i], moves[i].leaving, -c))
          return { left: leaving.map(tenth), joined: change.map((c, i) => tenth(Math.max(0, c + leaving[i]))) }
        },
      }),
    })
    if (attrition) out.push({ metric: "attrition", scope: g.key, made: build("attrition", whole.map((e, i) => ({ day: isoDay(e), value: left[i] })), nextMonths.map(isoDay), { today, known: () => attritionKnown(moves, nextMonths) }) })
  }
  }

  /* Days: attendance of the last year, read a month at a time to keep little in memory */
  async function days() {
  const cal = await loadCalendar(orgId, plusDays(today, -366), plusDays(today, 200))
  const ctx = contextFor(cal, null)
  const expected = new Sums(), present = new Sums()
  const began = (await unscopedPrisma.attendanceRecord.aggregate({ where: { orgId, checkIn: { not: null } }, _min: { date: true } }))._min.date
  if (began) for (let to = yesterday, i = 0; i < 12 && to >= began; to = plusDays(to, -31), i++) {
    for (const f of (await dayFacts(s, plusDays(to, -30), to)).facts) {
      if (!f.expected) continue
      for (const k of keysOf.get(f.person.id) ?? []) { expected.add(k, f.day, f.expected); present.add(k, f.day, f.present) }
    }
  }
  const season = 7 - new Set(cal.weekendDays).size
  const isWeekend = (d: Date) => ctx.weekend.has(d.getUTCDay())
  const nextDays: Date[] = []
  for (let d = today; nextDays.length < LEAST.attendance.most; d = plusDays(d, 1)) if (!isWeekend(d)) nextDays.push(d)
  const holidays = nextDays.flatMap((d) => { const o = dayOff(ctx, d); return o?.kind === "holiday" ? [{ day: isoDay(d), value: 0, label: o.name }] : [] })
  for (const g of groups) {
    const points: Point[] = []
    const skip = new Set(holidays.map((h) => h.day))
    let missing = 0
    const first = expected.first(g.key)
    if (first !== null) for (let d = new Date(first); d <= yesterday; d = plusDays(d, 1)) {
      if (isWeekend(d)) continue
      const e = expected.get(g.key, d.getTime())
      // A holiday is not a day of the pattern: the same weekday of the week before keeps the weeks in step
      if (e > 0) points.push({ day: isoDay(d), value: (present.get(g.key, d.getTime()) / e) * 100 })
      else { if (!dayOff(ctx, d)) missing++; skip.add(isoDay(d)); points.push({ day: isoDay(d), value: (points.at(-season) ?? points.at(-1))!.value }) }
    }
    out.push({ metric: "attendance", scope: g.key, made: build("attendance", points, nextDays.map(isoDay), { today, season, missing, planned: holidays, skip }) })
  }
  }

  /* Weeks: approved leave of the last three years, and what is approved already for the coming weeks */
  async function weeks() {
  const monday = mondayOf(today), WEEK = 7 * DAY_MS
  const taken = new Sums()
  for (const l of await leaveDays(s, plusDays(monday, -7 * 156), plusDays(monday, 7 * LEAST.leave.most - 1)))
    for (const k of keysOf.get(l.person.id) ?? []) taken.add(k, mondayOf(new Date(l.day)).getTime(), l.size)
  const nextWeeks = Array.from({ length: LEAST.leave.most }, (_, i) => monday.getTime() + i * WEEK)
  for (const g of groups) {
    const points: Point[] = []
    const first = taken.first(g.key)
    if (first !== null) for (let w = first; w < monday.getTime(); w += WEEK) points.push({ day: isoDay(new Date(w)), value: taken.get(g.key, w) })
    const planned = nextWeeks.flatMap((w) => { const v = taken.get(g.key, w); return v ? [{ day: isoDay(new Date(w)), value: tenth(v), label: `${tenth(v)} ${v === 1 ? "day" : "days"} approved already` }] : [] })
    out.push({ metric: "leave", scope: g.key, made: build("leave", points, nextWeeks.map((w) => isoDay(new Date(w))), { today, planned, known: (ahead) => leaveKnown(ahead, nextWeeks.map((w) => taken.get(g.key, w))) }) })
  }
  }
}
const tenth = (v: number) => Math.round(v * 10) / 10

/* ---------------- Runs ---------------- */

const STUCK_MS = 15 * 60_000
const KEEP_DAYS = 730
// A little under a week or a month, so a daily job always makes them on the same day
const EVERY_MS = { weekly: 6.5 * DAY_MS, monthly: 27.5 * DAY_MS } as const

/** Puts a run in the line, or returns null when one is waiting or running. */
export async function queueRun(orgId: string, startedById: string | null, tx: Prisma.TransactionClient = unscopedPrisma, parts: ForecastPart[] = []): Promise<string | null> {
  if (await tx.forecastRun.findUnique({ where: { activeKey: orgId }, select: { id: true } })) return null
  return (await tx.forecastRun.create({ data: { orgId, activeKey: orgId, startedById, parts } })).id
}
/** Runs that were stopped halfway, for example by a restart of the server, must not block the next one. */
export const freeStuck = (orgId?: string, now = new Date()) =>
  unscopedPrisma.forecastRun.updateMany({
    where: { ...(orgId ? { orgId } : {}), status: "RUNNING", startedAt: { lt: new Date(now.getTime() - STUCK_MS) } },
    data: { status: "FAILED", activeKey: null, finishedAt: now, message: "It was stopped before it finished. Please start it again." },
  })

export async function workOn(runId: string, now = new Date()): Promise<boolean> {
  // Only one worker gets it, also when the schedule and a person start at the same moment
  const mine = await unscopedPrisma.forecastRun.updateMany({ where: { id: runId, status: "WAITING" }, data: { status: "RUNNING", startedAt: new Date() } })
  if (!mine.count) return false
  try {
    const { orgId, parts } = await unscopedPrisma.forecastRun.findUniqueOrThrow({ where: { id: runId } })
    const list = await makeForecasts(orgId, now, parts)
    await unscopedPrisma.$transaction(async (tx) => {
      // Nothing is stored when it was given up as stuck in the meantime
      const done = await tx.forecastRun.updateMany({ where: { id: runId, status: "RUNNING" }, data: { status: "READY", activeKey: null, finishedAt: new Date() } })
      if (!done.count) throw new Error("the run was given up as stuck")
      await tx.forecast.createMany({ data: list.map(({ metric, scope, made }) => ({ runId, orgId, metric, scope, status: made.status, ...(made.status === "READY" ? { method: made.method, accuracy: made.accuracy, result: made.result as unknown as Prisma.InputJsonValue } : { message: made.message }) })) })
    }, { timeout: 30_000 })
    return true
  } catch (e) {
    console.error("[forecast] run failed", runId, e)
    await unscopedPrisma.forecastRun.updateMany({ where: { id: runId, status: "RUNNING" }, data: { status: "FAILED", activeKey: null, finishedAt: new Date(), message: "The forecast could not be made. Please try again." } })
    return false
  }
}

/** Whether the schedule wants a new run: never for "manual", or once the last good run is old enough. */
export const isDue = (every: ForecastSchedule, lastAt: number | undefined, now: number) =>
  every !== "manual" && (lastAt === undefined || now - lastAt >= EVERY_MS[every])

/** The parts of a company that are due, from the newest good run that made each part. */
export function dueParts(schedule: Record<ForecastPart, ForecastSchedule>, runs: { at: number; parts: readonly string[] }[], now: number): ForecastPart[] {
  return (Object.keys(FORECAST_PARTS) as ForecastPart[]).filter((p) => isDue(schedule[p], runs.find((r) => r.parts.length === 0 || r.parts.includes(p))?.at, now))
}

/** The daily job: runs that wait, then every real company whose forecasts are due. Stops in time and goes on next day. */
export async function runDue(now = new Date(), budgetMs = 240_000): Promise<{ made: number; failed: number; left: number }> {
  const end = Date.now() + budgetMs
  await freeStuck(undefined, now)
  await unscopedPrisma.forecastRun.deleteMany({ where: { createdAt: { lt: plusDays(now, -KEEP_DAYS) } } })
  const line = (await unscopedPrisma.forecastRun.findMany({ where: { status: "WAITING" }, select: { id: true }, orderBy: { createdAt: "asc" } })).map((r) => async () => r.id as string | null)
  // A run older than the longest schedule says nothing about what is due
  const recent = await unscopedPrisma.forecastRun.findMany({ where: { status: { not: "FAILED" }, createdAt: { gte: new Date(now.getTime() - EVERY_MS.monthly) } }, orderBy: { createdAt: "desc" }, select: { orgId: true, createdAt: true, parts: true } })
  const orgs = await unscopedPrisma.organization.findMany({ where: { sandboxOfId: null, employees: { some: {} } }, select: { id: true }, orderBy: { createdAt: "asc" } })
  for (const o of orgs) {
    // Each company chooses how often for each part: every week, every month, or only when somebody starts it
    const st = await getOrgSettings(o.id)
    const due = dueParts({ people: st.forecastPeopleSchedule, time: st.forecastTimeSchedule }, recent.filter((r) => r.orgId === o.id).map((r) => ({ at: r.createdAt.getTime(), parts: r.parts })), now.getTime())
    if (due.length) line.push(() => queueRun(o.id, null, unscopedPrisma, due.length === 2 ? [] : due))
  }
  let made = 0, failed = 0, at = 0
  for (; at < line.length && Date.now() < end; at++) {
    const id = await line[at]().catch(() => null)
    if (id) { if (await workOn(id, now)) made++; else failed++ }
  }
  return { made, failed, left: line.length - at }
}
