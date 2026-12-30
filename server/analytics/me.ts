import "server-only"
import type { Actor } from "@/lib/access"
import { attendanceTotals, type DayState } from "@/lib/attendance"
import { isoDay, orgToday } from "@/lib/dates"
import { goalProgress } from "@/lib/goals"
import { employeeContext } from "@/lib/holidays"
import { monthEnd, monthStart, plusDays, type Asked } from "@/lib/analytics/period"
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
  /** Months as YYYY-MM: the one shown, and the first and last that can be picked. */
  period: { month: string; min: string; max: string; current: boolean; text: string }
  totals: { present: number; home: number; leave: number; hours: number | null; workdays: number }
  days: { date: string; label: string; state: DayState; half: boolean; home: boolean; text: string }[]
  leave: { name: string; left: number; given: number }[]
  monthly: Chart
  coming: { text: string; when: string; day: string; holiday: boolean }[]
  goals: { title: string; progress: number | null; due: string | null }[]
}

/** A person's own figures. The person comes from the session: there is no way to ask for somebody else. Null without an employee record. */
export async function myAnalytics(actor: Actor, asked: Asked, now = new Date()): Promise<MyAnalytics | null> {
  need(actor, "analytics.personal.view")
  const id = actor.employeeId
  if (!id) return null
  const { orgId } = actor
  const [settings, show] = await Promise.all([getOrgSettings(orgId), getDisplay()])
  const today = orgToday(settings.timezone, now)
  // Whole months only: the calendar shows one. From the month they joined (at most three years back) to this month.
  const ym = (d: Date) => isoDay(d).slice(0, 7)
  const joined = (await unscopedPrisma.employee.findUnique({ where: { id }, select: { joinDate: true } }))?.joinDate
  const last = monthStart(today), floor = monthStart(today, -35)
  const first = joined && monthStart(joined) > floor ? (monthStart(joined) > last ? last : monthStart(joined)) : floor
  const raw = Array.isArray(asked.month) ? asked.month[0] : asked.month
  const want = raw && /^\d{4}-(0[1-9]|1[0-2])$/.test(raw) ? new Date(`${raw}-01T00:00:00Z`) : asked.period === "last" ? monthStart(today, -1) : last
  const p = { from: want > last ? last : want < first ? first : want }
  const to = monthEnd(p.from), yearFrom = monthStart(today, -11)
  const [mine, balances, leaves, ctx, goals] = await Promise.all([
    myAttendance(actor, { from: isoDay(p.from), to: isoDay(to) }), balancesFor(orgId, id, today.getUTCFullYear()),
    unscopedPrisma.leaveRequest.findMany({ where: { orgId, employeeId: id, status: { in: ["APPROVED", "AUTO_APPROVED"] }, toDate: { gte: yearFrom } }, include: { leaveType: { select: { name: true } } }, orderBy: { fromDate: "asc" } }),
    employeeContext(orgId, id, yearFrom, plusDays(today, 60)),
    unscopedPrisma.goal.findMany({ where: { orgId, employeeId: id, completedAt: null, status: { not: "completed" } }, orderBy: { dueDate: "asc" }, take: 6 }),
  ])
  const days = mine?.days ?? []
  const t = attendanceTotals(days, isoDay(today))
  const hm = (h: number) => { const m = Math.round(h * 60); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min` }
  // One line for the day a person picks in the calendar
  const say = (d: (typeof days)[number]): string => {
    const at = (iso: string | null) => (iso ? show.time(iso) : "")
    const worked = d.hours !== null ? ` ${hm(d.hours)}.` : ""
    switch (d.state) {
      case "present": return d.home ? `Checked in from home at ${at(d.checkIn)}${d.checkOut ? `, out at ${at(d.checkOut)}` : ""}.${worked}` : `In at ${at(d.checkIn)}${d.checkOut ? `, out at ${at(d.checkOut)}` : ""}.${worked}`
      case "in_progress": return `Checked in at ${at(d.checkIn)}. The day is not over yet.`
      case "no_checkout": return `Checked in at ${at(d.checkIn)} and never checked out. Ask your manager to correct it.`
      case "leave": return `${d.detail ?? "Leave"}, approved.`
      case "half_leave": return `Half a day of ${d.detail ?? "leave"}.${d.checkIn ? ` In at ${at(d.checkIn)}.` : ""}`
      case "holiday": return `${d.detail ?? "Holiday"}, a company holiday.`
      case "weekend": return "Weekend."
      case "absent": return "No check-in and no leave request. Ask your manager if this is wrong."
      case "today": return "Not checked in yet. The day is not over."
      case "upcoming": return "This day has not happened yet."
      default: return "Before you joined or after your last day."
    }
  }
  const hours = days.flatMap((d) => (d.hours === null ? [] : [d.hours]))
  const taken = (from: Date, until: Date) => {
    let n = 0
    for (const l of leaves) for (let d = l.fromDate > from ? l.fromDate : from; d <= until && d <= l.toDate; d = plusDays(d, 1)) if (!dayOff(ctx, d)) n += partOn(l, d) === "full" ? 1 : 0.5
    return round(n)
  }
  return {
    period: { month: ym(p.from), min: ym(first), max: ym(last), current: p.from.getTime() === last.getTime(), text: show.day(p.from, { month: "long", year: "numeric" }) },
    totals: { present: t.present, home: days.filter((d) => d.home).length, leave: t.leave, hours: hours.length ? round(hours.reduce((a, x) => a + x, 0) / hours.length) : null, workdays: days.filter((d) => d.date <= isoDay(today) && !["weekend", "holiday", "upcoming", "outside"].includes(d.state)).length },
    days: days.map((d) => ({ date: d.date, label: show.day(d.date, { weekday: "long", day: "numeric", month: "long" }), state: d.state, half: d.half, home: d.home, text: say(d) })),
    leave: balances.filter((b) => entitled(b) > 0).map((b) => ({ name: b.name, left: round(available(b))!, given: round(entitled(b))! })),
    monthly: { id: "ME-C1", title: "Leave per month", sub: "My working days on leave, the last 12 months", kind: "bars", unit: "days", series: [{ key: "count", name: "Days" }], rows: Array.from({ length: 12 }, (_, i) => monthStart(today, i - 11)).map((m) => ({ label: show.day(m, { month: "short", year: "2-digit" }), count: taken(m, monthEnd(m)) })) },
    coming: [
      ...leaves.filter((l) => l.toDate >= today).map((l) => ({ at: l.fromDate.getTime(), text: `${l.leaveType.name}, approved`, when: `${show.range(l.fromDate, l.toDate)}, ${round(l.days)} ${l.days === 1 ? "day" : "days"}`, holiday: false })),
      ...[...ctx.off].map(([d, name]) => ({ at: Date.parse(d), text: name, when: "Company holiday", holiday: true })).filter((h) => h.at >= today.getTime()),
    ].sort((a, b) => a.at - b.at).slice(0, 6).map(({ at, text, when, holiday }) => ({ text, when, holiday, day: new Date(at).toISOString().slice(0, 10) })),
    goals: goals.map((g) => ({ title: g.title, progress: goalProgress(g.currentValue, g.targetValue), due: g.dueDate ? show.day(g.dueDate, { day: "numeric", month: "long" }) : null })),
  }
}
