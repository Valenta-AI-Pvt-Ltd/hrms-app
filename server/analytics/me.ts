import "server-only"
import type { Actor } from "@/lib/access"
import { attendanceTotals, type DayState } from "@/lib/attendance"
import { isoDay, orgToday } from "@/lib/dates"
import { goalProgress } from "@/lib/goals"
import { employeeContext } from "@/lib/holidays"
import { monthEnd, monthStart, plusDays, readPeriod, type Asked } from "@/lib/analytics/period"
import { round, type Chart } from "@/lib/analytics/view"
import { available, entitled } from "@/lib/leave-math"
import { getDisplay } from "@/lib/preferences"
import { unscopedPrisma } from "@/lib/prisma"
import { getOrgSettings } from "@/lib/settings"
import { partOn } from "@/lib/leave-fields"
import { dayOff } from "@/lib/calendar"
import { balancesFor } from "@/lib/leave-balances"
import { myAttendance } from "@/server/attendance"
import { need } from "@/server/analytics/scope"

export type MyAnalytics = {
  period: { preset: string; text: string }
  totals: { present: number; home: number; leave: number; hours: number | null }
  days: { date: string; label: string; state: DayState; half: boolean; home: boolean }[]
  leave: { name: string; left: number; given: number }[]
  monthly: Chart
  coming: { text: string; when: string }[]
  goals: { title: string; progress: number | null }[]
}

/** A person's own figures. The person comes from the session: there is no way to ask for somebody else. Null without an employee record. */
export async function myAnalytics(actor: Actor, asked: Asked, now = new Date()): Promise<MyAnalytics | null> {
  need(actor, "analytics.personal.view")
  const id = actor.employeeId
  if (!id) return null
  const { orgId } = actor
  const [settings, show] = await Promise.all([getOrgSettings(orgId), getDisplay()])
  const today = orgToday(settings.timezone, now)
  // Whole months only: the calendar shows one
  const p = readPeriod({ period: asked.period === "last" ? "last" : "month" }, today)
  const to = monthEnd(p.from), yearFrom = monthStart(today, -11)
  const [mine, balances, leaves, ctx, goals] = await Promise.all([
    myAttendance(actor, { from: isoDay(p.from), to: isoDay(to) }), balancesFor(orgId, id, today.getUTCFullYear()),
    unscopedPrisma.leaveRequest.findMany({ where: { orgId, employeeId: id, status: { in: ["APPROVED", "AUTO_APPROVED"] }, toDate: { gte: yearFrom } }, include: { leaveType: { select: { name: true } } }, orderBy: { fromDate: "asc" } }),
    employeeContext(orgId, id, yearFrom, plusDays(today, 60)),
    unscopedPrisma.goal.findMany({ where: { orgId, employeeId: id, completedAt: null, status: { not: "completed" } }, orderBy: { dueDate: "asc" }, take: 6 }),
  ])
  const days = mine?.days ?? []
  const t = attendanceTotals(days, isoDay(today))
  const hours = days.flatMap((d) => (d.hours === null ? [] : [d.hours]))
  const taken = (from: Date, until: Date) => {
    let n = 0
    for (const l of leaves) for (let d = l.fromDate > from ? l.fromDate : from; d <= until && d <= l.toDate; d = plusDays(d, 1)) if (!dayOff(ctx, d)) n += partOn(l, d) === "full" ? 1 : 0.5
    return round(n)
  }
  return {
    period: { preset: p.preset, text: show.day(p.from, { month: "long", year: "numeric" }) },
    totals: { present: t.present, home: days.filter((d) => d.home).length, leave: t.leave, hours: hours.length ? round(hours.reduce((a, x) => a + x, 0) / hours.length) : null },
    days: days.map((d) => ({ date: d.date, label: show.day(d.date, { weekday: "long", day: "numeric", month: "long" }), state: d.state, half: d.half, home: d.home })),
    leave: balances.filter((b) => entitled(b) > 0).map((b) => ({ name: b.name, left: round(available(b))!, given: round(entitled(b))! })),
    monthly: { id: "ME-C1", title: "Leave per month", sub: "My working days on leave, the last 12 months", kind: "bars", unit: "days", series: [{ key: "count", name: "Days" }], rows: Array.from({ length: 12 }, (_, i) => monthStart(today, i - 11)).map((m) => ({ label: show.day(m, { month: "short", year: "2-digit" }), count: taken(m, monthEnd(m)) })) },
    coming: [
      ...leaves.filter((l) => l.toDate >= today).map((l) => ({ at: l.fromDate.getTime(), text: `${l.leaveType.name}, approved`, when: show.range(l.fromDate, l.toDate) })),
      ...[...ctx.off].map(([d, name]) => ({ at: Date.parse(d), text: name, when: show.day(d) })).filter((h) => h.at >= today.getTime()),
    ].sort((a, b) => a.at - b.at).slice(0, 6).map(({ text, when }) => ({ text, when })),
    goals: goals.map((g) => ({ title: g.title, progress: goalProgress(g.currentValue, g.targetValue) })),
  }
}
