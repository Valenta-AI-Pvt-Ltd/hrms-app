"use client"

import { RequiredMark } from "@/components/ui/required-mark"
import { useDisplay } from "@/components/display-provider"
import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  addHoliday,
  addHolidayList,
  copyHolidaysForward,
  deleteHoliday,
  importHolidays,
  setWeekendDays,
  type HolidayResult,
} from "@/server/actions/holidays"
import { WEEKDAY_NAMES } from "@/lib/calendar"

type Holiday = { id: string; date: string; name: string; location: string | null }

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
  const [one, setOne] = useState({ date: "", name: "", locationId: "" })
  const [paste, setPaste] = useState({ text: "", locationId: "" })
  const [mode, setMode] = useState<"one" | "list" | "csv">("one")
  const [csvName, setCsvName] = useState<string | null>(null)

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
          <button className={mode === "csv" ? "font-semibold" : "font-medium text-muted hover:text-brand"} onClick={() => setMode("csv")}>Upload CSV</button>
        </div>

        {mode === "one" ? (
          <form
            className="grid grid-cols-1 gap-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault()
              run(
                () => addHoliday(p.orgSlug, { ...one, locationId: one.locationId || null }),
                () => setOne({ date: "", name: "", locationId: "" })
              )
            }}
          >
            <label className="text-xs font-medium text-muted">
              Date<RequiredMark />
              <input type="date" required value={one.date} onChange={(e) => setOne({ ...one, date: e.target.value })} className={input} />
            </label>
            <label className="text-xs font-medium text-muted">
              Name<RequiredMark />
              <input required maxLength={80} value={one.name} onChange={(e) => setOne({ ...one, name: e.target.value })} className={input} placeholder="Diwali" />
            </label>
            <label className="text-xs font-medium text-muted sm:col-span-2">
              Applies to
              <LocationPicker value={one.locationId} onChange={(v) => setOne({ ...one, locationId: v })} locations={p.locations} />
            </label>
            <div className="sm:col-span-2"><button className={btn} disabled={pending}>Add holiday</button></div>
          </form>
        ) : mode === "list" ? (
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
              One holiday per line: a date, then the name<RequiredMark />
              <textarea
                required
                rows={6}
                value={paste.text}
                onChange={(e) => setPaste({ ...paste, text: e.target.value })}
                className={`${input} font-mono`}
                placeholder={"2026-01-26, Republic Day\n15/08/2026 Independence Day"}
              />
            </label>
            <label className="block text-xs font-medium text-muted sm:max-w-xs">
              Applies to
              <LocationPicker value={paste.locationId} onChange={(v) => setPaste({ ...paste, locationId: v })} locations={p.locations} />
            </label>
            <button className={btn} disabled={pending}>Add list</button>
          </form>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted">
              Upload a CSV with columns <span className="font-mono text-ink">date, name, location</span>. Save your Excel sheet as CSV
              (File → Save As → CSV). The location column is optional — leave it blank for everyone, or use one of your location names.
            </p>
            <p className="rounded-lg bg-page px-3 py-2 font-mono text-xs text-muted">
              date,name,location<br />2027-01-26,Republic Day,<br />2027-08-15,Independence Day,Mumbai
            </p>
            <label className="inline-flex cursor-pointer items-center gap-2">
              <span className={btn}>Choose CSV file</span>
              <span className="text-sm text-muted">{csvName ?? "No file chosen"}</span>
              <input
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                disabled={pending}
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ""
                  if (!file) return
                  setCsvName(file.name)
                  const rows = parseCsvHolidays(await file.text())
                  if (rows.length === 0) { setResult({ ok: false, message: "That file has no holiday rows. Use columns: date, name, location." }); return }
                  run(() => importHolidays(p.orgSlug, rows))
                }}
              />
            </label>
          </div>
        )}
      </section>
    </div>
  )
}

/** Turns CSV text into holiday rows (date, name, location), skipping a header row if present. */
function parseCsvHolidays(text: string): { date: string; name: string; location: string }[] {
  const rows = parseCsvRows(text)
  if (rows.length === 0) return []
  const looksLikeDate = (s: string) => /\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}/.test(s.trim())
  const start = looksLikeDate(rows[0][0] ?? "") ? 0 : 1 // skip a header row when the first cell is not a date
  const out: { date: string; name: string; location: string }[] = []
  for (let i = start; i < rows.length; i++) {
    const r = rows[i]
    const date = (r[0] ?? "").trim()
    const name = (r[1] ?? "").trim()
    const location = (r[2] ?? "").trim()
    if (!date && !name) continue
    out.push({ date, name, location })
  }
  return out.slice(0, 500)
}

/** A small CSV reader: quoted fields, escaped "" quotes and CRLF line endings. */
function parseCsvRows(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ""
  let inQuotes = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inQuotes) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++ } else inQuotes = false }
      else field += c
    } else if (c === '"') inQuotes = true
    else if (c === ",") { row.push(field); field = "" }
    else if (c === "\n") { row.push(field); rows.push(row); row = []; field = "" }
    else if (c !== "\r") field += c
  }
  if (field.length || row.length) { row.push(field); rows.push(row) }
  return rows.filter((r) => r.some((c) => c.trim() !== ""))
}
