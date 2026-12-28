"use client"

import { useState } from "react"
import Link from "next/link"
import { Award, Cake, CalendarCheck2, CalendarDays, ChevronLeft, ChevronRight, PartyPopper, Plus, Target, Users, type LucideIcon } from "lucide-react"
import { useDisplay } from "@/components/display-provider"
import { cn } from "@/lib/utils"
import type { CalendarEvent, CalendarKind, CalendarMonth } from "@/server/calendar"

const KINDS: Record<CalendarKind, { label: string; chip: string; bar: string; dot: string; tile: string; icon: LucideIcon }> = {
  holiday: { label: "Holidays", chip: "bg-sky-50 text-sky-900", bar: "border-sky-500", dot: "bg-sky-500", tile: "bg-sky-50 text-sky-700", icon: PartyPopper },
  leave: { label: "My leave", chip: "bg-brand-tint text-brand-dark", bar: "border-brand", dot: "bg-brand", tile: "bg-brand-tint text-brand", icon: CalendarCheck2 },
  away: { label: "Others on leave", chip: "bg-amber-50 text-amber-900", bar: "border-amber-500", dot: "bg-amber-500", tile: "bg-amber-50 text-amber-700", icon: Users },
  birthday: { label: "Birthdays", chip: "bg-rose-50 text-rose-900", bar: "border-rose-500", dot: "bg-rose-500", tile: "bg-rose-50 text-rose-600", icon: Cake },
  anniversary: { label: "Work anniversaries", chip: "bg-indigo-50 text-indigo-900", bar: "border-indigo-500", dot: "bg-indigo-500", tile: "bg-indigo-50 text-indigo-600", icon: Award },
  due: { label: "Goals and jobs due", chip: "bg-emerald-50 text-emerald-900", bar: "border-emerald-600", dot: "bg-emerald-600", tile: "bg-emerald-50 text-emerald-700", icon: Target },
}
const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
const navBtn = "flex h-9 w-9 items-center justify-center rounded-lg text-ink transition-colors hover:bg-brand-tint"

/** One month on Home. Pick a day to see everything on it; switch kinds on and off below the title. */
export function HomeCalendar({ data, base }: { data: CalendarMonth; base: string }) {
  const show = useDisplay()
  const { month, today, daysOff } = data
  const [hidden, setHidden] = useState<CalendarKind[]>([])
  const [day, setDay] = useState(today.startsWith(month) ? today : `${month}-01`)
  const events = data.events.filter((e) => !hidden.includes(e.kind))
  const on = (d: string) => events.filter((e) => e.date === d)
  const count = (k: CalendarKind) => data.events.filter((e) => e.kind === k).length

  const first = new Date(`${month}-01T00:00:00Z`)
  const monthAt = (n: number) => new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + n, 1)).toISOString().slice(0, 7)
  const hrefOf = (m: string) => `${base}?view=calendar&month=${m}`
  const length = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
  const lead = (first.getUTCDay() + 6) % 7
  // Days of the months around this one fill the first and last week, faded
  const dayAt = (offset: number) => new Date(first.getTime() + offset * 86400000).toISOString().slice(0, 10)
  const total = Math.ceil((lead + length) / 7) * 7
  const cells = Array.from({ length: total }, (_, i) => ({ date: dayAt(i - lead), inMonth: i >= lead && i < lead + length }))
  const upcoming = events.filter((e) => e.date > day).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-0.5 rounded-xl border border-brand-light/40 bg-white p-1">
            <Link href={hrefOf(monthAt(-1))} aria-label="Previous month" className={navBtn}><ChevronLeft className="h-4 w-4" aria-hidden /></Link>
            <Link href={`${base}?view=calendar`} className={cn("inline-flex h-9 items-center rounded-lg px-3 text-sm font-semibold transition-colors", today.startsWith(month) ? "text-muted hover:bg-page" : "bg-brand-tint text-brand hover:bg-brand-light/40")}>Today</Link>
            <Link href={hrefOf(monthAt(1))} aria-label="Next month" className={navBtn}><ChevronRight className="h-4 w-4" aria-hidden /></Link>
          </div>
          <div>
            <h1 className="text-xl font-semibold text-ink">{show.day(`${month}-01`, { month: "long", year: "numeric" })}</h1>
            <p className="text-xs text-muted">{data.events.length} {data.events.length === 1 ? "event" : "events"} this month</p>
          </div>
        </div>
        <Link href={`${base}/leave`} className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-brand px-4 text-sm font-semibold text-white shadow-sm shadow-brand/30 hover:bg-brand-dark">
          <Plus className="h-4 w-4" aria-hidden /> Apply leave
        </Link>
      </div>

      <div role="group" aria-label="Show" className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden">
        {(Object.keys(KINDS) as CalendarKind[]).map((k) => {
          const shown = !hidden.includes(k)
          const Icon = KINDS[k].icon
          const n = count(k)
          return (
            <button
              key={k}
              type="button"
              aria-pressed={shown}
              onClick={() => setHidden(shown ? [...hidden, k] : hidden.filter((h) => h !== k))}
              className={cn("inline-flex h-9 flex-shrink-0 items-center gap-2 whitespace-nowrap rounded-full border pl-1.5 pr-3 text-xs font-medium transition-colors", shown ? "border-brand-light/50 bg-white text-ink hover:border-brand-light" : "border-dashed border-line bg-transparent text-gray-400")}
            >
              <span className={cn("flex h-6 w-6 items-center justify-center rounded-full", shown ? KINDS[k].tile : "bg-page text-gray-400")} aria-hidden>
                <Icon className="h-3.5 w-3.5" />
              </span>
              <span className={cn(!shown && "line-through")}>{KINDS[k].label}</span>
              {n > 0 && <span className={cn("rounded-full px-1.5 text-[11px] font-semibold tabular-nums", shown ? "bg-page text-muted" : "text-gray-400")}>{n}</span>}
            </button>
          )
        })}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start">
        <section aria-label="Month" className="rounded-2xl border border-brand-light/40 bg-white p-2 motion-safe:animate-rise sm:p-3">
          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {WEEK.map((w, i) => (
              <div key={w} aria-hidden className={cn("pb-1.5 pt-1 text-center text-[11px] font-semibold uppercase tracking-wide", i >= 5 ? "text-brand" : "text-muted")}>
                <span className="sm:hidden">{w.slice(0, 1)}</span>
                <span className="hidden sm:inline">{w}</span>
              </div>
            ))}
            {cells.map(({ date: d, inMonth }) => {
              if (!inMonth) {
                return (
                  <div key={d} aria-hidden className="min-h-14 rounded-lg p-1.5 sm:min-h-[6.5rem] sm:rounded-xl sm:p-2">
                    <span className="text-xs tabular-nums text-gray-300 sm:text-sm">{Number(d.slice(8))}</span>
                  </div>
                )
              }
              const list = on(d)
              const isToday = d === today
              const picked = d === day
              const off = daysOff.includes(d)
              const label = `${show.day(d, { weekday: "long", day: "numeric", month: "long" })}${list.length ? `, ${list.length} ${list.length === 1 ? "event" : "events"}` : ""}`
              return (
                <button
                  key={d}
                  type="button"
                  aria-label={label}
                  aria-pressed={picked}
                  aria-current={isToday ? "date" : undefined}
                  onClick={() => setDay(d)}
                  className={cn(
                    "flex min-h-14 flex-col items-stretch gap-1 rounded-lg border p-1 text-left transition-all sm:min-h-[6.5rem] sm:rounded-xl sm:p-1.5",
                    picked
                      ? "border-brand bg-brand-tint/60 shadow-sm shadow-brand/10"
                      : off
                        ? "border-dashed border-brand-light/60 bg-brand-tint/25 hover:border-brand-light hover:bg-brand-tint/40"
                        : "border-line/70 bg-white hover:border-brand-light hover:shadow-sm"
                  )}
                >
                  <span className="flex items-center justify-center sm:justify-start sm:gap-1.5">
                    <span className={cn("inline-flex h-7 min-w-7 items-center justify-center rounded-full px-1 text-sm font-semibold tabular-nums", isToday ? "bg-ink text-white" : picked ? "bg-brand text-white" : off ? "text-brand" : "text-ink")}>
                      {Number(d.slice(8))}
                    </span>
                    {isToday && <span className="hidden text-[10px] font-semibold uppercase tracking-wide text-brand md:inline">Today</span>}
                    {off && !isToday && <span className="ml-auto hidden text-[10px] font-semibold uppercase tracking-wide text-brand-light md:inline">Off</span>}
                  </span>
                  <span className="flex flex-wrap justify-center gap-1 sm:hidden" aria-hidden>
                    {[...new Set(list.map((e) => e.kind))].map((k) => <span key={k} className={cn("h-1.5 w-1.5 rounded-full", KINDS[k].dot)} />)}
                  </span>
                  <span className="hidden space-y-1 sm:block" aria-hidden>
                    {list.slice(0, 2).map((e, n) => {
                      const Icon = KINDS[e.kind].icon
                      return (
                        <span key={n} className={cn("flex items-start gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium leading-tight", KINDS[e.kind].chip)}>
                          <Icon className="mt-px h-3 w-3 flex-shrink-0" />
                          <span className="line-clamp-2 break-words">{e.title}</span>
                        </span>
                      )
                    })}
                    {list.length > 2 && <span className="block px-1 text-[11px] font-semibold text-brand">+{list.length - 2} more</span>}
                  </span>
                </button>
              )
            })}
          </div>
        </section>

        <div className="space-y-4 xl:sticky xl:top-20">
          <DayEvents key={day} date={day} today={today} events={on(day)} />
          {upcoming.length > 0 && (
            <section aria-label="Coming up" className="rounded-2xl border border-brand-light/40 bg-white p-4 motion-safe:animate-rise">
              <h2 className="text-sm font-semibold text-ink">Coming up</h2>
              <ul className="mt-3 space-y-2">
                {upcoming.map((e, i) => {
                  const Icon = KINDS[e.kind].icon
                  return (
                    <li key={i}>
                      <button type="button" onClick={() => setDay(e.date)} className="flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-page">
                        <span className="flex w-10 flex-shrink-0 flex-col items-center leading-none" aria-hidden>
                          <span className="text-[10px] font-semibold uppercase text-muted">{show.day(e.date, { month: "short" })}</span>
                          <span className="mt-0.5 text-base font-semibold tabular-nums text-ink">{Number(e.date.slice(8))}</span>
                        </span>
                        <span className={cn("flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg", KINDS[e.kind].tile)} aria-hidden>
                          <Icon className="h-3.5 w-3.5" />
                        </span>
                        <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">{e.title}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  )
}

function DayEvents({ date, today, events }: { date: string; today: string; events: CalendarEvent[] }) {
  const show = useDisplay()
  return (
    <section aria-label="Chosen day" aria-live="polite" className="overflow-hidden rounded-2xl border border-brand-light/40 bg-white motion-safe:animate-rise">
      <div className="flex items-center gap-3 bg-ink px-4 py-4 text-white">
        <span className="flex h-12 w-12 flex-shrink-0 flex-col items-center justify-center rounded-xl bg-white/10 leading-none" aria-hidden>
          <span className="text-[10px] font-semibold uppercase text-brand-light">{show.day(date, { month: "short" })}</span>
          <span className="mt-0.5 text-lg font-semibold tabular-nums">{Number(date.slice(8))}</span>
        </span>
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold">{show.day(date, { weekday: "long", day: "numeric", month: "long" })}</h2>
          <p className="text-xs text-white/60">{date === today ? "Today · " : ""}{events.length === 0 ? "Nothing planned" : `${events.length} ${events.length === 1 ? "event" : "events"}`}</p>
        </div>
      </div>
      {events.length === 0 ? (
        <div className="flex flex-col items-center px-5 py-8 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-tint text-brand" aria-hidden>
            <CalendarDays className="h-5 w-5" />
          </span>
          <p className="mt-2 text-sm text-muted">Nothing on this day.</p>
        </div>
      ) : (
        <ul className="space-y-2 p-3">
          {events.map((e, i) => {
            const Icon = KINDS[e.kind].icon
            return (
              <li key={i} className="flex items-start gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-page">
                <span className={cn("flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl", KINDS[e.kind].tile)} aria-hidden>
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  {e.href ? (
                    <Link href={e.href} className="block break-words text-sm font-semibold text-ink hover:text-brand hover:underline">{e.title}</Link>
                  ) : (
                    <span className="block break-words text-sm font-semibold text-ink">{e.title}</span>
                  )}
                  <span className="block text-xs text-muted">{e.note ?? KINDS[e.kind].label}</span>
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
