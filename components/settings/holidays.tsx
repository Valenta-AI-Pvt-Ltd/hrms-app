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
import { CalendarOff, CalendarPlus, ChevronLeft, ChevronRight, ClipboardList, Copy, PartyPopper, Plus, Trash2, Upload } from "lucide-react"
import { fieldCls, mainBtn, plainBtn } from "@/components/it-assets/panel"
import { cn } from "@/lib/utils"
import { SettingHead } from "./parts"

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

const input = fieldCls
// A text area: the field look without its fixed height
const area = "mt-1.5 w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm text-ink placeholder:text-gray-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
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
  // Weekday of a holiday's own date (stored as a plain date)
  const weekdayOf = (iso: string) => new Date(iso + "T00:00:00Z").getUTCDay()
  const onWeekend = p.holidays.filter((h) => p.weekendDays.includes(weekdayOf(h.date))).length
  const forEveryone = p.holidays.filter((h) => !h.location).length
  const offDays = WEEK_ORDER.filter((d) => weekend.includes(d))
  const TABS = [
    { value: "one" as const, label: "One holiday", icon: Plus },
    { value: "list" as const, label: "Paste a list", icon: ClipboardList },
    { value: "csv" as const, label: "Upload CSV", icon: Upload },
  ]

  return (
    <div className="space-y-5">
      {result && (
        <div role={result.ok ? "status" : "alert"} className={cn("rounded-xl border px-4 py-3 text-sm", result.ok ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-red-200 bg-red-50 text-red-700")}>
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
          {result.ok && result.skipped && result.skipped.length > 0 && <p className="mt-2 text-xs">Skipped: {result.skipped.join("; ")}</p>}
        </div>
      )}

      {/* Weekend */}
      <section className="rounded-2xl border border-line bg-white p-5">
        <SettingHead icon={CalendarOff} title="Working week" text="Pick the days nobody works. Changing this affects leave requested from now on, not requests already made." />
        <div className="mt-4 grid grid-cols-7 gap-2">
          {WEEK_ORDER.map((d) => {
            const on = weekend.includes(d)
            return (
              <button
                key={d}
                type="button"
                aria-pressed={on}
                aria-label={`${WEEKDAY_NAMES[d]}: ${on ? "weekend" : "working day"}`}
                onClick={() => setWeekend((w) => (on ? w.filter((x) => x !== d) : [...w, d]))}
                className={cn("flex flex-col items-center gap-0.5 rounded-xl border px-1 py-2.5 transition-colors sm:py-3", on ? "border-brand bg-brand text-white" : "border-line bg-white text-ink hover:border-gray-300 hover:bg-page")}
              >
                <span className="text-sm font-semibold">{WEEKDAY_NAMES[d].slice(0, 3)}</span>
                <span className={cn("hidden text-[10px] font-medium sm:block", on ? "text-white/75" : "text-muted")}>{on ? "Off" : "Working"}</span>
              </button>
            )
          })}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <p className="text-sm text-muted">
            <span className="font-semibold text-ink">{7 - offDays.length} working {7 - offDays.length === 1 ? "day" : "days"}</span>
            {offDays.length > 0 ? ` · ${offDays.map((d) => WEEKDAY_NAMES[d].slice(0, 3)).join(" and ")} off` : " · no weekend"}
          </p>
          {weekendChanged && (
            <span className="flex gap-2 sm:ml-auto">
              <button type="button" className={mainBtn} disabled={pending} onClick={() => run(() => setWeekendDays(p.orgSlug, weekend))}>Save working week</button>
              <button type="button" className={plainBtn} onClick={() => setWeekend(p.weekendDays)}>Undo</button>
            </span>
          )}
        </div>
      </section>

      {/* Holidays */}
      <section className="overflow-hidden rounded-2xl border border-line bg-white">
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-4">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand"><PartyPopper className="h-5 w-5" aria-hidden /></span>
          <div className="min-w-[12rem] flex-1">
            <h2 className="text-base font-semibold text-ink">Holidays in {p.year}</h2>
            <p className="mt-0.5 text-sm text-muted">
              {p.holidays.length} {p.holidays.length === 1 ? "holiday" : "holidays"}
              {p.holidays.length > 0 && ` · ${forEveryone} for everyone`}
              {onWeekend > 0 && ` · ${onWeekend} on a weekend`}
            </p>
          </div>
          <nav aria-label="Year" className="inline-flex h-9 items-center rounded-full border border-line bg-white">
            {p.year > p.minYear
              ? <Link href={`?year=${p.year - 1}`} aria-label={`Holidays in ${p.year - 1}`} className="grid h-9 w-9 place-items-center rounded-l-full text-muted hover:bg-page hover:text-ink"><ChevronLeft className="h-4 w-4" aria-hidden /></Link>
              : <span className="grid h-9 w-9 place-items-center text-gray-300"><ChevronLeft className="h-4 w-4" aria-hidden /></span>}
            <span className="min-w-14 border-x border-line px-3 text-center text-sm font-semibold tabular-nums text-ink">{p.year}</span>
            {p.year < p.maxYear
              ? <Link href={`?year=${p.year + 1}`} aria-label={`Holidays in ${p.year + 1}`} className="grid h-9 w-9 place-items-center rounded-r-full text-muted hover:bg-page hover:text-ink"><ChevronRight className="h-4 w-4" aria-hidden /></Link>
              : <span className="grid h-9 w-9 place-items-center text-gray-300"><ChevronRight className="h-4 w-4" aria-hidden /></span>}
          </nav>
        </div>

        {p.holidays.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-page text-muted"><PartyPopper className="h-6 w-6" aria-hidden /></span>
            <p className="mt-3 text-sm font-semibold text-ink">No holidays for {p.year} yet</p>
            <p className="mt-1 text-sm text-muted">Add them below, or copy last year&apos;s.</p>
          </div>
        ) : (
          // One grid in date order: the date tile already says the month
          <ul className="grid grid-cols-1 gap-2 p-5 lg:grid-cols-2 2xl:grid-cols-3">
            {[...byMonth.entries()].flatMap(([month, list]) =>
                  list.map((h) => {
                    const weekendDay = p.weekendDays.includes(weekdayOf(h.date))
                    return (
                      <li key={h.id} className="group flex items-center gap-3 rounded-xl border border-line px-3 py-2.5 hover:bg-page/60">
                        <span className="flex w-11 shrink-0 flex-col items-center overflow-hidden rounded-lg border border-line bg-white text-center leading-none" aria-hidden>
                          <span className="w-full bg-brand py-0.5 text-[9px] font-bold uppercase tracking-wider text-white">{month.slice(0, 3)}</span>
                          <span className="py-1.5 text-base font-bold tabular-nums text-ink">{Number(h.date.slice(8, 10))}</span>
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-ink">{h.name}</span>
                          <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="text-muted">{dayLabel(h.date)}</span>
                            <span className={cn("rounded-full px-2 py-0.5 font-medium", h.location ? "bg-brand-tint text-brand-dark" : "bg-page text-muted")}>{h.location ? `${h.location} only` : "Everyone"}</span>
                            {weekendDay && <span className="rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-800">On a weekend</span>}
                          </span>
                        </span>
                        <button
                          type="button"
                          aria-label={`Remove ${h.name}`}
                          title="Remove"
                          className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-red-50 hover:text-red-700 disabled:opacity-40"
                          disabled={pending}
                          onClick={() => { if (confirm(`Remove ${h.name} on ${dayLabel(h.date)}?`)) run(() => deleteHoliday(p.orgSlug, h.id)) }}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden />
                        </button>
                      </li>
                    )
                  }))}
          </ul>
        )}

        {p.previousYearCount > 0 && p.year - 1 >= p.minYear && (
          <div className="flex flex-wrap items-center gap-3 border-t border-line bg-page/50 px-5 py-3">
            <p className="min-w-0 flex-1 text-xs text-muted">{p.previousYearCount} {p.previousYearCount === 1 ? "holiday" : "holidays"} in {p.year - 1}. Copy them to the same dates in {p.year}; festivals that move each year will need checking.</p>
            <button
              type="button"
              className={plainBtn}
              disabled={pending}
              onClick={() => {
                if (confirm(`Copy ${p.previousYearCount} holiday${p.previousYearCount === 1 ? "" : "s"} from ${p.year - 1} to the same dates in ${p.year}? Dates that already have a holiday are skipped. Festivals that move each year will need checking.`))
                  run(() => copyHolidaysForward(p.orgSlug, p.year - 1))
              }}
            >
              <Copy aria-hidden /> Copy {p.year - 1}&apos;s holidays
            </button>
          </div>
        )}
      </section>

      {/* Adding */}
      <section className="rounded-2xl border border-line bg-white p-5">
        <SettingHead icon={CalendarPlus} title="Add holidays" text="One at a time, a pasted list, or a CSV saved from Excel." />
        <div role="tablist" aria-label="How to add" className="mt-4 grid grid-cols-3 gap-1 rounded-full bg-page p-1 sm:inline-flex">
          {TABS.map((t) => (
            <button key={t.value} type="button" role="tab" aria-selected={mode === t.value} onClick={() => setMode(t.value)} className={cn("inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-2 text-xs font-semibold transition-colors sm:px-3.5", mode === t.value ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink")}>
              <t.icon className="hidden h-3.5 w-3.5 sm:block" aria-hidden /> {t.label}
            </button>
          ))}
        </div>

        <div className="mt-4">
          {mode === "one" ? (
            <form
              className="grid grid-cols-1 gap-4 sm:grid-cols-[11rem_minmax(0,1fr)_14rem] sm:items-end"
              onSubmit={(e) => {
                e.preventDefault()
                run(() => addHoliday(p.orgSlug, { ...one, locationId: one.locationId || null }), () => setOne({ date: "", name: "", locationId: "" }))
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
              <label className="text-xs font-medium text-muted">
                Applies to
                <LocationPicker value={one.locationId} onChange={(v) => setOne({ ...one, locationId: v })} locations={p.locations} />
              </label>
              <div className="sm:col-span-3"><button className={mainBtn} disabled={pending}><Plus aria-hidden /> Add holiday</button></div>
            </form>
          ) : mode === "list" ? (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault()
                run(() => addHolidayList(p.orgSlug, { ...paste, locationId: paste.locationId || null }), () => setPaste({ ...paste, text: "" }))
              }}
            >
              <label className="block text-xs font-medium text-muted">
                One holiday per line: a date, then the name<RequiredMark />
                <textarea required rows={6} value={paste.text} onChange={(e) => setPaste({ ...paste, text: e.target.value })} className={cn(area, "font-mono")} placeholder={"2026-01-26, Republic Day\n15/08/2026 Independence Day"} />
              </label>
              <div className="flex flex-wrap items-end gap-3">
                <label className="block w-full text-xs font-medium text-muted sm:w-56">
                  Applies to
                  <LocationPicker value={paste.locationId} onChange={(v) => setPaste({ ...paste, locationId: v })} locations={p.locations} />
                </label>
                <button className={mainBtn} disabled={pending}><ClipboardList aria-hidden /> Add list</button>
              </div>
            </form>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="space-y-3">
                <p className="text-sm text-muted">
                  A CSV with columns <span className="font-mono text-ink">date, name, location</span>. Save your Excel sheet as CSV (File → Save As → CSV).
                  The location column is optional: leave it blank for everyone, or use one of your location names.
                </p>
                <label className={cn("flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line px-4 py-6 text-center hover:border-brand/50 hover:bg-brand-tint/30", pending && "pointer-events-none opacity-60")}>
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-page text-muted"><Upload className="h-5 w-5" aria-hidden /></span>
                  <span className="text-sm font-semibold text-ink">Choose a CSV file</span>
                  <span className="text-xs text-muted">{csvName ?? "No file chosen"}</span>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="sr-only"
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
              <div>
                <p className="text-xs font-medium text-muted">Example</p>
                <pre className="mt-1.5 overflow-hidden whitespace-pre-wrap rounded-xl bg-page px-4 py-3 font-mono text-xs leading-relaxed text-ink">{"date,name,location\n2027-01-26,Republic Day,\n2027-08-15,Independence Day,Mumbai"}</pre>
              </div>
            </div>
          )}
        </div>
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
