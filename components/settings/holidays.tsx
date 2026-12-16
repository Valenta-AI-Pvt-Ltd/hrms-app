"use client"

import { useDisplay } from "@/components/display-provider"
import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  addHoliday,
  addHolidayList,
  copyHolidaysForward,
  deleteHoliday,
  setWeekendDays,
  type HolidayResult,
} from "@/server/actions/holidays"
import { WEEKDAY_NAMES } from "@/lib/calendar"

type Holiday = { id: string; date: string; name: string; isOptional: boolean; location: string | null }

type Props = {
  orgSlug: string
  year: number
  minYear: number
  maxYear: number
  weekendDays: number[]
  locations: { id: string; name: string }[]
  holidays: Holiday[]
  previousYearCount: number
}

const input =
  "mt-1.5 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
const btn = "h-10 rounded-lg bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
// Monday first, as people read a week
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]

function LocationPicker({ value, onChange, locations }: { value: string; onChange: (v: string) => void; locations: Props["locations"] }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={input}>
      <option value="">Everyone</option>
      {locations.map((l) => (
        <option key={l.id} value={l.id}>{l.name} only</option>
      ))}
    </select>
  )
}

export function HolidaySettings(p: Props) {
  const show = useDisplay()
  const dayLabel = (iso: string) => show.day(iso, { weekday: "short", day: "2-digit", month: "short" })
  const router = useRouter()
  const [result, setResult] = useState<HolidayResult | null>(null)
  const [pending, start] = useTransition()
  const [weekend, setWeekend] = useState<number[]>(p.weekendDays)
  const [one, setOne] = useState({ date: "", name: "", locationId: "", isOptional: false })
  const [paste, setPaste] = useState({ text: "", locationId: "", isOptional: false })
  const [mode, setMode] = useState<"one" | "list">("one")

  function run(fn: () => Promise<HolidayResult>, onOk?: () => void) {
    start(async () => {
      const r = await fn()
      setResult(r)
      if (r.ok) {
        onOk?.()
        router.refresh()
      }
    })
  }

  const weekendChanged = weekend.slice().sort().join() !== p.weekendDays.slice().sort().join()
  const byMonth = new Map<string, Holiday[]>()
  for (const h of p.holidays) {
    const m = new Date(h.date + "T00:00:00Z").toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" })
    byMonth.set(m, [...(byMonth.get(m) ?? []), h])
  }

  return (
    <div className="space-y-6">
      {result && (
        <div
          role={result.ok ? "status" : "alert"}
          className={`rounded-lg border p-3 text-sm ${result.ok ? "border-green-200 bg-green-50 text-green-900" : "border-red-200 bg-red-50 text-red-700"}`}
        >
          <p>{result.message}</p>
          {result.ok && result.affected && result.affected.length > 0 && (
            <div className="mt-2">
              <p className="font-medium">Leave that includes the date. Adjust balances on each profile if needed:</p>
              <ul className="mt-1 space-y-0.5">
                {result.affected.map((a) => (
                  <li key={a.id}>
                    <Link href={`/${p.orgSlug}/people/${a.employeeId}`} className="font-medium text-brand hover:underline">{a.employee}</Link>
                    {": "}{a.leaveType}, {a.from} to {a.to}, {a.days} day{a.days === 1 ? "" : "s"}, {a.status.toLowerCase().replace("_", " ")} · {a.holiday}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {result.ok && result.skipped && result.skipped.length > 0 && (
            <p className="mt-2 text-xs">Skipped: {result.skipped.join("; ")}</p>
          )}
        </div>
      )}

      <section className="rounded-xl border border-line bg-white p-5">
        <h2 className="text-[15px] font-semibold text-ink">Weekend</h2>
        <p className="text-sm text-muted">Days nobody works. Changing this affects leave requested from now on, not requests already made.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {WEEK_ORDER.map((d) => {
            const on = weekend.includes(d)
            return (
              <button
                key={d}
                type="button"
                aria-pressed={on}
                onClick={() => setWeekend((w) => (on ? w.filter((x) => x !== d) : [...w, d]))}
                className={`rounded-full border px-3 py-1 text-sm ${on ? "border-brand bg-brand text-white" : "border-gray-300 bg-white text-ink hover:border-brand/50"}`}
              >
                {WEEKDAY_NAMES[d].slice(0, 3)}
              </button>
            )
          })}
        </div>
        {weekendChanged && (
          <div className="mt-3 flex gap-2">
            <button className={btn} disabled={pending} onClick={() => run(() => setWeekendDays(p.orgSlug, weekend))}>Save weekend</button>
            <button className="h-10 rounded-lg border border-gray-300 bg-white px-4 text-sm font-semibold text-ink hover:bg-page" onClick={() => setWeekend(p.weekendDays)}>Undo</button>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-line bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[15px] font-semibold text-ink">Holidays in {p.year}</h2>
          <div className="flex items-center gap-2 text-sm">
            {p.year > p.minYear && <Link href={`?year=${p.year - 1}`} className="font-medium text-brand hover:underline">← {p.year - 1}</Link>}
            {p.year < p.maxYear && <Link href={`?year=${p.year + 1}`} className="font-medium text-brand hover:underline">{p.year + 1} →</Link>}
          </div>
        </div>

        {p.holidays.length === 0 ? (
          <p className="text-sm text-muted">No holidays for {p.year} yet.</p>
        ) : (
          <div className="space-y-3">
            {[...byMonth.entries()].map(([month, list]) => (
              <div key={month}>
                <p className="text-xs font-semibold uppercase tracking-wide text-brand">{month}</p>
                <ul className="divide-y">
                  {list.map((h) => (
                    <li key={h.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                      <span>
                        <span className="inline-block w-28 text-muted">{dayLabel(h.date)}</span>
                        <span className="font-medium">{h.name}</span>
                        {h.location && <span className="ml-2 rounded bg-brand-tint px-1.5 py-0.5 text-xs font-medium text-brand-dark">{h.location} only</span>}
                        {h.isOptional && <span className="ml-2 rounded bg-sky-50 px-1.5 py-0.5 text-xs text-sky-800">Optional</span>}
                      </span>
                      <button
                        className="text-xs font-medium text-brand hover:underline disabled:opacity-50"
                        disabled={pending}
                        onClick={() => { if (confirm(`Remove ${h.name} on ${dayLabel(h.date)}?`)) run(() => deleteHoliday(p.orgSlug, h.id)) }}
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}

        {p.previousYearCount > 0 && p.year - 1 >= p.minYear && (
          <button
            className="text-sm font-medium text-brand hover:underline disabled:opacity-50"
            disabled={pending}
            onClick={() => {
              if (confirm(`Copy ${p.previousYearCount} holiday${p.previousYearCount === 1 ? "" : "s"} from ${p.year - 1} to the same dates in ${p.year}? Dates that already have a holiday are skipped. Festivals that move each year will need checking.`))
                run(() => copyHolidaysForward(p.orgSlug, p.year - 1))
            }}
          >
            Copy {p.year - 1}&apos;s holidays to {p.year}
          </button>
        )}
      </section>

      <section className="rounded-xl border border-line bg-white p-5 space-y-3">
        <div className="flex gap-4 text-sm">
          <button className={mode === "one" ? "font-semibold" : "font-medium text-muted hover:text-brand"} onClick={() => setMode("one")}>Add one</button>
          <button className={mode === "list" ? "font-semibold" : "font-medium text-muted hover:text-brand"} onClick={() => setMode("list")}>Paste a list</button>
        </div>

        {mode === "one" ? (
          <form
            className="grid grid-cols-1 gap-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault()
              run(
                () => addHoliday(p.orgSlug, { ...one, locationId: one.locationId || null }),
                () => setOne({ date: "", name: "", locationId: "", isOptional: false })
              )
            }}
          >
            <label className="text-xs font-medium text-muted">
              Date
              <input type="date" required value={one.date} onChange={(e) => setOne({ ...one, date: e.target.value })} className={input} />
            </label>
            <label className="text-xs font-medium text-muted">
              Name
              <input required maxLength={80} value={one.name} onChange={(e) => setOne({ ...one, name: e.target.value })} className={input} placeholder="Diwali" />
            </label>
            <label className="text-xs font-medium text-muted">
              Applies to
              <LocationPicker value={one.locationId} onChange={(v) => setOne({ ...one, locationId: v })} locations={p.locations} />
            </label>
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <input type="checkbox" checked={one.isOptional} onChange={(e) => setOne({ ...one, isOptional: e.target.checked })} />
              Optional (shown, but still a working day)
            </label>
            <div className="sm:col-span-2"><button className={btn} disabled={pending}>Add holiday</button></div>
          </form>
        ) : (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault()
              run(
                () => addHolidayList(p.orgSlug, { ...paste, locationId: paste.locationId || null }),
                () => setPaste({ ...paste, text: "" })
              )
            }}
          >
            <label className="block text-xs font-medium text-muted">
              One holiday per line: a date, then the name
              <textarea
                required
                rows={6}
                value={paste.text}
                onChange={(e) => setPaste({ ...paste, text: e.target.value })}
                className={`${input} font-mono`}
                placeholder={"2026-01-26, Republic Day\n15/08/2026 Independence Day"}
              />
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-xs font-medium text-muted">
                Applies to
                <LocationPicker value={paste.locationId} onChange={(v) => setPaste({ ...paste, locationId: v })} locations={p.locations} />
              </label>
              <label className="flex items-center gap-2 self-end pb-2 text-sm">
                <input type="checkbox" checked={paste.isOptional} onChange={(e) => setPaste({ ...paste, isOptional: e.target.checked })} />
                All optional
              </label>
            </div>
            <button className={btn} disabled={pending}>Add list</button>
          </form>
        )}
      </section>
    </div>
  )
}
