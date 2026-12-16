"use client"

import { useState } from "react"
import Link from "next/link"
import { ChevronLeft, ChevronRight, Plus } from "lucide-react"
import { useDisplay } from "@/components/display-provider"
import { cn } from "@/lib/utils"
import type { CalendarEvent, CalendarKind, CalendarMonth } from "@/server/calendar"

const KINDS: Record<CalendarKind, { label: string; chip: string; dot: string }> = {
  holiday: { label: "Holidays", chip: "bg-sky-50 text-sky-900", dot: "bg-sky-500" },
  leave: { label: "My leave", chip: "bg-brand-tint text-brand-dark", dot: "bg-brand" },
  away: { label: "Others on leave", chip: "bg-amber-50 text-amber-900", dot: "bg-amber-500" },
  birthday: { label: "Birthdays", chip: "bg-rose-50 text-rose-900", dot: "bg-rose-500" },
  anniversary: { label: "Work anniversaries", chip: "bg-indigo-50 text-indigo-900", dot: "bg-indigo-500" },
  due: { label: "Goals and jobs due", chip: "bg-emerald-50 text-emerald-900", dot: "bg-emerald-600" },
}
const nav = "flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-white text-ink hover:bg-page"

/** One month on Home. Pick a day to see everything on it; switch kinds on and off below the title. */
export function HomeCalendar({ data, base }: { data: CalendarMonth; base: string }) {
  const show = useDisplay()
  const { month, today, daysOff } = data
  const [hidden, setHidden] = useState<CalendarKind[]>([])
  const [day, setDay] = useState(today.startsWith(month) ? today : `${month}-01`)
  const events = data.events.filter((e) => !hidden.includes(e.kind))
  const on = (d: string) => events.filter((e) => e.date === d)

  const first = new Date(`${month}-01T00:00:00Z`)
  const monthAt = (n: number) => new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + n, 1)).toISOString().slice(0, 7)
  const hrefOf = (m: string) => `${base}?view=calendar&month=${m}`
  const length = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
  const lead = (first.getUTCDay() + 6) % 7
  const cells: (string | null)[] = [...Array<null>(lead).fill(null), ...Array.from({ length }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`)]
  while (cells.length % 7) cells.push(null)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link href={hrefOf(monthAt(-1))} aria-label="Previous month" className={nav}><ChevronLeft className="h-4 w-4" aria-hidden /></Link>
          <h1 className="min-w-40 text-center text-lg font-semibold text-ink">{show.day(`${month}-01`, { month: "long", year: "numeric" })}</h1>
          <Link href={hrefOf(monthAt(1))} aria-label="Next month" className={nav}><ChevronRight className="h-4 w-4" aria-hidden /></Link>
          {!today.startsWith(month) && (
            <Link href={`${base}?view=calendar`} className="inline-flex h-9 items-center rounded-lg border border-line bg-white px-3 text-sm font-semibold text-ink hover:bg-page">Today</Link>
          )}
        </div>
        <Link href={`${base}/leave`} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand px-3.5 text-sm font-semibold text-white hover:bg-brand-dark">
          <Plus className="h-4 w-4" aria-hidden /> Apply leave
        </Link>
      </div>

      <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
        {(Object.keys(KINDS) as CalendarKind[]).map((k) => {
          const shown = !hidden.includes(k)
          return (
            <button
              key={k}
              type="button"
              aria-pressed={shown}
              onClick={() => setHidden(shown ? [...hidden, k] : hidden.filter((h) => h !== k))}
              className={cn("inline-flex h-8 items-center gap-2 rounded-full border px-3 text-xs font-medium", shown ? "border-line bg-white text-ink" : "border-transparent bg-page text-gray-500 line-through")}
            >
              <span className={cn("h-2 w-2 rounded-full", shown ? KINDS[k].dot : "bg-gray-300")} aria-hidden /> {KINDS[k].label}
            </button>
          )
        })}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start">
        <section aria-label="Month" className="overflow-hidden rounded-xl border border-line">
          <div className="grid grid-cols-7 gap-px bg-line">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((w) => (
              <div key={w} aria-hidden className="bg-page px-1 py-2 text-center text-xs font-medium text-muted sm:px-3 sm:text-left">{w}</div>
            ))}
            {cells.map((d, i) => {
              if (!d) return <div key={`x${i}`} className="bg-page/60" aria-hidden />
              const list = on(d)
              const label = `${show.day(d, { weekday: "long", day: "numeric", month: "long" })}${list.length ? `, ${list.length} ${list.length === 1 ? "event" : "events"}` : ""}`
              return (
                <button
                  key={d}
                  type="button"
                  aria-label={label}
                  aria-pressed={d === day}
                  aria-current={d === today ? "date" : undefined}
                  onClick={() => setDay(d)}
                  className={cn(
                    "flex min-h-14 flex-col items-stretch gap-1 p-1 text-left sm:min-h-28 sm:p-2",
                    daysOff.includes(d) ? "bg-gray-50" : "bg-white",
                    d === day ? "relative z-[1] ring-2 ring-inset ring-brand" : "hover:bg-brand-tint/40"
                  )}
                >
                  <span className={cn("inline-flex h-6 min-w-6 items-center justify-center self-center rounded-full px-1 text-sm font-semibold tabular-nums sm:self-start", d === today ? "bg-brand text-white" : "text-ink")}>
                    {Number(d.slice(8))}
                  </span>
                  <span className="flex flex-wrap justify-center gap-1 sm:hidden" aria-hidden>
                    {[...new Set(list.map((e) => e.kind))].map((k) => <span key={k} className={cn("h-1.5 w-1.5 rounded-full", KINDS[k].dot)} />)}
                  </span>
                  <span className="hidden space-y-1 sm:block" aria-hidden>
                    {list.slice(0, 3).map((e, n) => (
                      <span key={n} className={cn("block truncate rounded px-1.5 py-0.5 text-xs font-medium", KINDS[e.kind].chip)}>{e.title}</span>
                    ))}
                    {list.length > 3 && <span className="block px-1.5 text-xs font-medium text-muted">+{list.length - 3} more</span>}
                  </span>
                </button>
              )
            })}
          </div>
        </section>
        <DayEvents key={day} title={show.day(day, { weekday: "long", day: "numeric", month: "long" })} events={on(day)} />
      </div>
    </div>
  )
}

function DayEvents({ title, events }: { title: string; events: CalendarEvent[] }) {
  return (
    <section aria-label="Chosen day" aria-live="polite" className="rounded-xl border border-line bg-white">
      <h2 className="border-b border-line px-5 py-4 text-[15px] font-semibold text-ink">{title}</h2>
      {events.length === 0 ? (
        <p className="px-5 py-4 text-sm text-muted">Nothing on this day.</p>
      ) : (
        <ul className="divide-y divide-line">
          {events.map((e, i) => (
            <li key={i} className="flex gap-3 px-5 py-3">
              <span className={cn("mt-1.5 h-2 w-2 flex-shrink-0 rounded-full", KINDS[e.kind].dot)} aria-hidden />
              <span className="min-w-0">
                {e.href ? (
                  <Link href={e.href} className="block break-words text-sm font-semibold text-ink hover:text-brand hover:underline">{e.title}</Link>
                ) : (
                  <span className="block break-words text-sm font-semibold text-ink">{e.title}</span>
                )}
                {e.note && <span className="block text-xs text-muted">{e.note}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
