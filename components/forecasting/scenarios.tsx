"use client"

import { useEffect, useRef, useState } from "react"
import { CalendarDays, Check, ChevronDown, RotateCcw, Trash2, TrendingUp, TriangleAlert, UserMinus, UserPlus, type LucideIcon } from "lucide-react"
import { useDisplay } from "@/components/display-provider"
import { AMBER, ForecastChart } from "@/components/forecasting/forecast-chart"
import { headBtn, headMain } from "@/components/analytics/module-head"
import { fieldCls } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { NO_CHANGE, scenario, type Assumptions } from "@/lib/forecast/scenario"
import type { StoredForecast } from "@/lib/forecast/types"
import { cn } from "@/lib/utils"
import { deleteScenario, saveScenario } from "@/server/actions/forecasting"
import type { SavedScenario } from "@/server/forecasting/load"

const COMPARE = ["#8b5cf6", "#e0527a", "#6b9b1e"]
const n = (v: number) => Math.round(v).toLocaleString("en-IN")

export function words(a: Assumptions, month: (i: number) => string): string {
  return [a.hires && `${a.hires} extra hires from ${month(a.hireMonth)}`, a.attritionPct && `${Math.abs(a.attritionPct)}% ${a.attritionPct > 0 ? "more" : "fewer"} people leaving`, a.growthPct && `${Math.abs(a.growthPct)}% ${a.growthPct > 0 ? "growth" : "smaller"} by the end`].filter(Boolean).join(", ") || "No changes"
}

export function Scenarios({ orgSlug, forecastId, result, saved, start, upto }: { orgSlug: string; forecastId: string; result: StoredForecast; saved: SavedScenario[]; start: number; upto: number }) {
  const show = useDisplay()
  const { pending, message, run } = useRun()
  const [a, setA] = useState<Assumptions>(NO_CHANGE)
  const [name, setName] = useState("")
  const [picked, setPicked] = useState<string[]>([])
  const { ahead: all, extra, actual } = result
  // Worked out over the whole forecast, so a saved scenario gives the same numbers; only the chosen range is shown
  const month = (i: number) => show.day(all[Math.min(i, all.length) - 1].day, { month: "short", year: "numeric" })
  const base = all.map((p) => p.value)
  const hireMonth = Math.min(Math.max(a.hireMonth, start + 1), upto)
  const values = scenario(base, extra?.left ?? [], { ...a, hireMonth })
  const ahead = all.slice(start, upto), shownDays = new Set(ahead.map((p) => p.day))
  const changed = JSON.stringify(a) !== JSON.stringify(NO_CHANGE)
  const end = upto - 1, difference = values[end] - Math.round(base[end])
  const set = (k: keyof Assumptions, v: number) => setA({ ...a, [k]: v })
  const chosen = picked.flatMap((id) => saved.find((s) => s.id === id) ?? [])
  const lines = [
    ...(changed ? [{ name: "Your scenario", color: AMBER, points: ahead.map((p, i) => ({ day: p.day, value: values[start + i] })) }] : []),
    ...chosen.map((s, i) => ({ name: s.name, color: COMPARE[i], points: s.days.flatMap((day, k) => (shownDays.has(day) ? [{ day, value: s.values[k] }] : [])) })),
  ]
  const lowEnd = all[end]?.low80, highEnd = all[end]?.high80
  return (
    <div className="space-y-4">
      <p className="flex items-center gap-2.5 rounded-xl bg-[#fdf1e3] px-4 py-3 text-sm text-[#7a3b06]"><TriangleAlert className="h-[18px] w-[18px] flex-shrink-0" aria-hidden /><span><b className="font-bold">You are changing assumptions. This is not a forecast.</b> The amber line is arithmetic on top of the forecast.</span></p>
      <form className="rounded-2xl border border-line bg-white" onSubmit={(e) => { e.preventDefault(); run(() => saveScenario(orgSlug, { forecastId, name, assumptions: { ...a, hireMonth } }), () => setName("")) }}>
        <header className="flex flex-wrap items-end justify-between gap-2 px-5 pb-1 pt-4">
          <div><h2 className="text-base font-bold text-ink">What if…</h2><p className="mt-0.5 text-[13px] text-muted">Move a slider or type a number. The chart and the figures follow at once.</p></div>
          <button type="button" onClick={() => setA(NO_CHANGE)} disabled={!changed} className={headBtn}><RotateCcw aria-hidden /> Reset</button>
        </header>
        <div className="grid grid-cols-1 gap-3 p-4 md:grid-cols-3">
          <Slide id="hires" icon={UserPlus} label="Hire extra people" value={a.hires} min={0} max={500} unit="people" set={(v) => set("hires", v)} hint={a.hires ? `${a.hires} more people from ${month(hireMonth)}` : "No extra hires"}>
            <div className="mt-3 flex items-center justify-between gap-2 text-[13px] font-semibold text-ink"><span id="hire-month-label">Starting in</span>
              <MonthPick labelledBy="hire-month-label" value={hireMonth} set={(v) => set("hireMonth", v)} months={ahead.map((p, i) => ({ value: start + i + 1, day: p.day }))} show={show} />
            </div>
          </Slide>
          <Slide id="leaving" icon={UserMinus} label="People leaving, compared with the forecast" value={a.attritionPct} min={-50} max={200} unit="%" set={(v) => set("attritionPct", v)} hint={a.attritionPct ? `${Math.abs(a.attritionPct)}% ${a.attritionPct > 0 ? "more" : "fewer"} than expected` : "As many as expected"} />
          <Slide id="growth" icon={TrendingUp} label="Growth of the whole group by the end" value={a.growthPct} min={-50} max={200} unit="%" set={(v) => set("growthPct", v)} hint={a.growthPct ? `${a.growthPct > 0 ? "Grows" : "Shrinks"} ${Math.abs(a.growthPct)}% by ${month(all.length)}` : "No extra growth"} />
        </div>
        <footer className="flex flex-wrap items-end gap-3 border-t border-[#f1f3f5] px-5 py-4">
          <label className="min-w-[14rem] flex-1 text-[13px] font-semibold text-ink">Name of this scenario<input id="scenario-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required placeholder="For example: New office in June" className={fieldCls} /></label>
          <button type="submit" disabled={pending || !changed} className={headMain}>{pending ? "Saving…" : "Save scenario"}</button>
          <p className="w-full text-xs text-muted">Payroll cost is not available yet. {changed ? `Your change: ${words({ ...a, hireMonth }, month)}.` : "Nothing changed yet."}</p>
          <div className="w-full"><RunMessage message={message} /></div>
        </footer>
      </form>
      <dl aria-live="polite" className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Total label={`Forecast, ${month(upto)}`} value={n(base[end])} note={lowEnd !== undefined ? `Likely ${n(lowEnd)} to ${n(highEnd)}` : ""} />
        <Total label={`Your scenario, ${month(upto)}`} value={n(values[end])} note="No range: this is arithmetic" warn />
        <Total label="Difference" value={difference > 0 ? `+${n(difference)}` : difference < 0 ? `−${n(-difference)}` : "0"} note={difference === 0 ? "Same as the forecast" : "People compared with the forecast"} />
      </dl>
      <ForecastChart metric="headcount" title="Headcount with your scenario" sub="Amber long dashes: your scenario. It has no range." actual={actual.slice(-12)} ahead={ahead} extra={lines} />
      <section className="overflow-hidden rounded-2xl border border-line bg-white">
        <header className="px-5 pb-2.5 pt-[18px]"><h2 className="text-base font-bold text-ink">Saved scenarios</h2><p className="mt-0.5 text-[13px] text-muted">Select up to 3 to compare on the chart. Each keeps the forecast it was made with.</p></header>
        {saved.length === 0 ? <p className="px-5 pb-6 pt-2 text-center text-sm text-muted">Nothing saved yet. Change an assumption and save it.</p> : (
          <div className="px-2 pb-2">
            <table className="w-full text-sm text-ink"><caption className="sr-only">Saved scenarios</caption>
              <thead><tr className="border-b border-line text-xs text-muted"><th scope="col" className="w-10 px-3 py-2.5"><span className="sr-only">Compare</span></th><th scope="col" className="px-3 py-2.5 text-left font-semibold">Name</th><th scope="col" className="hidden px-3 py-2.5 text-left font-semibold md:table-cell">Change</th><th scope="col" className="px-3 py-2.5 text-right font-semibold">Last month</th><th scope="col" className="px-3 py-2.5 text-right font-semibold">Difference</th><th scope="col" className="hidden px-3 py-2.5 text-left font-semibold sm:table-cell">Saved on</th><th scope="col" className="w-10 px-3 py-2.5"><span className="sr-only">Delete</span></th></tr></thead>
              <tbody>{saved.map((s) => {
                const on = picked.includes(s.id), last = s.values.length - 1, diff = s.values[last] - Math.round(s.forecast[last])
                const change = (x: typeof s) => words(x.assumptions, (i) => show.day(x.days[Math.min(i, x.days.length) - 1], { month: "short", year: "numeric" }))
                return (
                  <tr key={s.id} className="border-b border-[#f1f3f5] last:border-0">
                    <td className="px-3 py-3"><input type="checkbox" aria-label={`Compare ${s.name}`} checked={on} disabled={!on && picked.length >= 3} onChange={() => setPicked(on ? picked.filter((x) => x !== s.id) : [...picked, s.id])} className="h-4 w-4 accent-brand" /></td>
                    <th scope="row" className="break-words px-3 py-3 text-left font-semibold">{s.name}<span className="mt-0.5 block text-xs font-normal text-[#374151] md:hidden">{change(s)}</span></th>
                    <td className="hidden px-3 py-3 text-[#374151] md:table-cell">{change(s)}</td>
                    <td className="px-3 py-3 text-right font-bold tabular-nums">{n(s.values[last])}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{diff > 0 ? `+${n(diff)}` : diff < 0 ? `−${n(-diff)}` : "0"}</td>
                    <td className="hidden whitespace-nowrap px-3 py-3 sm:table-cell">{show.on(s.at)}<span className="block text-xs text-muted">{s.by}</span></td>
                    <td className="px-3 py-3">{s.mine && <button type="button" disabled={pending} aria-label={`Delete ${s.name}`} title="Delete" onClick={() => { if (window.confirm(`Delete the scenario "${s.name}"?`)) run(() => deleteScenario(orgSlug, s.id), () => setPicked(picked.filter((x) => x !== s.id))) }} className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-red-50 hover:text-red-700"><Trash2 className="h-4 w-4" aria-hidden /></button>}</td>
                  </tr>
                )
              })}</tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
/** Months in a grid under their year, instead of a long list */
function MonthPick({ value, set, months, show, labelledBy }: { value: number; set: (v: number) => void; months: { value: number; day: string }[]; show: ReturnType<typeof useDisplay>; labelledBy: string }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const out = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false) }
    document.addEventListener("mousedown", out); document.addEventListener("keydown", esc)
    return () => { document.removeEventListener("mousedown", out); document.removeEventListener("keydown", esc) }
  }, [open])
  const picked = months.find((m) => m.value === value) ?? months[0]
  const years = [...new Set(months.map((m) => m.day.slice(0, 4)))]
  return (
    <div ref={box} className="relative">
      <button type="button" aria-haspopup="dialog" aria-expanded={open} aria-labelledby={labelledBy + " hire-month-value"} onClick={() => setOpen(!open)}
        className={cn("flex h-9 items-center gap-2 rounded-lg border bg-white pl-3 pr-2.5 text-sm font-semibold text-ink hover:border-gray-400 focus:outline-none focus:ring-2 focus:ring-brand/20", open ? "border-brand ring-2 ring-brand/20" : "border-gray-300")}>
        <CalendarDays aria-hidden className="h-4 w-4 text-brand" />
        <span id="hire-month-value">{picked && show.day(picked.day, { month: "short", year: "numeric" })}</span>
        <ChevronDown aria-hidden className={cn("h-4 w-4 text-muted transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div role="dialog" aria-label="Choose the first month" className="absolute right-0 top-full z-20 mt-2 w-[17.5rem] rounded-xl border border-line bg-white p-3 shadow-lg">
          {years.map((y) => (
            <div key={y} className="mb-2 last:mb-0">
              <p className="mb-1.5 px-1 text-xs font-bold text-muted">{y}</p>
              <div className="grid grid-cols-4 gap-1.5">
                {months.filter((m) => m.day.startsWith(y)).map((m, k) => {
                  const on = m.value === value, col = ((Number(m.day.slice(5, 7)) - 1) % 4) + 1
                  return (
                    <button key={m.value} type="button" aria-pressed={on} aria-label={show.day(m.day, { month: "long", year: "numeric" })} onClick={() => { set(m.value); setOpen(false) }} style={k === 0 ? { gridColumnStart: col } : undefined}
                      className={cn("flex h-9 items-center justify-center gap-1 rounded-lg text-[13px] font-semibold", on ? "bg-brand text-white" : "text-ink hover:bg-brand/10")}>
                      {on && <Check aria-hidden className="h-3.5 w-3.5" />}{show.day(m.day, { month: "short" })}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
          <p className="mt-2 border-t border-[#f1f3f5] px-1 pt-2 text-xs text-muted">The extra people count from this month on.</p>
        </div>
      )}
    </div>
  )
}

const Total = ({ label, value, note, warn }: { label: string; value: string; note: string; warn?: boolean }) => (
  <div className="flex min-h-[118px] flex-col gap-1.5 rounded-2xl border border-line bg-white px-5 py-[18px]">
    <dt className="text-[13px] font-semibold text-muted">{label}</dt>
    <dd className="text-[30px] font-bold leading-tight tracking-tight tabular-nums text-ink">{value}</dd>
    {note && <dd className={cn("text-[13px]", warn ? "text-[#92400e]" : "text-muted")}>{note}</dd>}
  </div>
)

/** One assumption as a small card: a number box beside its name, a slider under it, and what it means in words. */
function Slide({ id, icon: Icon, label, value, min, max, unit, set, hint, children }: { id: string; icon: LucideIcon; label: string; value: number; min: number; max: number; unit: string; set: (v: number) => void; hint?: string; children?: React.ReactNode }) {
  const safe = (v: string) => set(Math.min(max, Math.max(min, Math.round(Number(v)) || 0)))
  const on = value !== 0
  return (
    <div className={cn("rounded-xl border p-4 transition-colors", on ? "border-amber-300 bg-[#fffaf3]" : "border-line bg-page/50")}>
      <div className="flex items-start justify-between gap-3">
        <label htmlFor={`${id}-box`} className="flex items-center gap-2 text-[13px] font-semibold leading-snug text-ink"><span aria-hidden className={cn("flex h-7 w-7 flex-none items-center justify-center rounded-lg", on ? "bg-amber-100 text-amber-800" : "bg-white text-[#2e4a75]")}><Icon className="h-4 w-4" /></span>{label}</label>
        <span className="flex flex-none items-center gap-1"><input id={`${id}-box`} type="number" min={min} max={max} value={value} onChange={(e) => safe(e.target.value)} className="h-9 w-[4.5rem] rounded-lg border border-gray-300 bg-white px-2 text-right text-sm font-semibold tabular-nums text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20" /><span className="text-xs text-muted">{unit === "%" ? "%" : ""}</span></span>
      </div>
      <input type="range" aria-label={label} min={min} max={max} value={value} onChange={(e) => safe(e.target.value)} className="mt-3 h-6 w-full accent-brand" />
      <div className="flex justify-between text-[11px] text-muted"><span>{min}{unit === "%" ? "%" : ""}</span><span>{max}{unit === "%" ? "%" : ` ${unit}`}</span></div>
      {hint && <p className={cn("mt-1.5 text-xs", on ? "font-semibold text-[#92400e]" : "text-muted")}>{hint}</p>}
      {children}
    </div>
  )
}
