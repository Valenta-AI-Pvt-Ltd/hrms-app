"use client"

import { useState } from "react"
import { RotateCcw, Trash2, TriangleAlert } from "lucide-react"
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

export function Scenarios({ orgSlug, forecastId, result, saved }: { orgSlug: string; forecastId: string; result: StoredForecast; saved: SavedScenario[] }) {
  const show = useDisplay()
  const { pending, message, run } = useRun()
  const [a, setA] = useState<Assumptions>(NO_CHANGE)
  const [name, setName] = useState("")
  const [picked, setPicked] = useState<string[]>([])
  const { ahead, extra, actual } = result
  const month = (i: number) => show.day(ahead[Math.min(i, ahead.length) - 1].day, { month: "short", year: "numeric" })
  const base = ahead.map((p) => p.value)
  const values = scenario(base, extra?.left ?? [], a)
  const changed = JSON.stringify(a) !== JSON.stringify(NO_CHANGE)
  const end = base.length - 1, difference = values[end] - Math.round(base[end])
  const set = (k: keyof Assumptions, v: number) => setA({ ...a, [k]: v })
  const chosen = picked.flatMap((id) => saved.find((s) => s.id === id) ?? [])
  const lines = [
    ...(changed ? [{ name: "Your scenario", color: AMBER, points: ahead.map((p, i) => ({ day: p.day, value: values[i] })) }] : []),
    ...chosen.map((s, i) => ({ name: s.name, color: COMPARE[i], points: s.days.map((day, k) => ({ day, value: s.values[k] })) })),
  ]
  const lowEnd = ahead[end]?.low80, highEnd = ahead[end]?.high80
  return (
    <div className="space-y-4">
      <p className="flex items-center gap-2.5 rounded-xl bg-[#fdf1e3] px-4 py-3 text-sm text-[#7a3b06]"><TriangleAlert className="h-[18px] w-[18px] flex-shrink-0" aria-hidden /><span><b className="font-bold">You are changing assumptions. This is not a forecast.</b> The amber line is arithmetic on top of the forecast.</span></p>
      <dl aria-live="polite" className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Total label={`Forecast, ${month(ahead.length)}`} value={n(base[end])} note={lowEnd !== undefined ? `Likely ${n(lowEnd)} to ${n(highEnd)}` : ""} />
        <Total label={`Your scenario, ${month(ahead.length)}`} value={n(values[end])} note="No range: this is arithmetic" warn />
        <Total label="Difference" value={difference > 0 ? `+${n(difference)}` : difference < 0 ? `−${n(-difference)}` : "0"} note={difference === 0 ? "Same as the forecast" : "People compared with the forecast"} />
      </dl>
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-[999_1_520px]"><ForecastChart metric="headcount" title="Headcount with your scenario" sub="Amber long dashes: your scenario. It has no range." actual={actual.slice(-12)} ahead={ahead} extra={lines} /></div>
        <form className="flex-[1_1_300px] space-y-4 rounded-2xl border border-line bg-white p-5" onSubmit={(e) => { e.preventDefault(); run(() => saveScenario(orgSlug, { forecastId, name, assumptions: { ...a, hireMonth: Math.min(a.hireMonth, ahead.length) } }), () => setName("")) }}>
          <h2 className="text-base font-bold text-ink">Assumptions</h2>
          <Slide id="hires" label="Hire extra people" value={a.hires} min={0} max={500} unit="people" set={(v) => set("hires", v)} />
          <fieldset>
            <legend className="text-[13px] font-semibold text-ink">Starting in</legend>
            <div className="mt-1.5 flex flex-wrap gap-1.5">{ahead.map((p, i) => { const on = Math.min(a.hireMonth, ahead.length) === i + 1; return <button key={p.day} type="button" aria-pressed={on} onClick={() => set("hireMonth", i + 1)} className={cn("min-h-9 min-w-12 rounded-[10px] border px-2.5 text-[13px] font-semibold", on ? "border-amber-600 bg-[#fdf1e3] text-[#7a3b06]" : "border-gray-300 bg-white text-ink hover:border-amber-600")}>{show.day(p.day, { month: "short" })}</button> })}</div>
          </fieldset>
          <Slide id="leaving" label="People leaving, compared with forecast" value={a.attritionPct} min={-50} max={200} unit="%" set={(v) => set("attritionPct", v)} />
          <Slide id="growth" label="Growth of the whole group by the last month" value={a.growthPct} min={-50} max={200} unit="%" set={(v) => set("growthPct", v)} />
          <p className="flex items-center justify-between rounded-[10px] bg-[#f8fafb] px-3 py-2.5 text-[13px] text-muted"><span>Payroll</span><span>Not available</span></p>
          <label className="block text-[13px] font-semibold text-ink">Name of this scenario<input id="scenario-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required placeholder="For example: New office in June" className={fieldCls} /></label>
          <RunMessage message={message} />
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={pending || !changed} className={cn(headMain, "flex-1 justify-center")}>{pending ? "Saving…" : "Save scenario"}</button>
            <button type="button" onClick={() => setA(NO_CHANGE)} disabled={!changed} className={headBtn}><RotateCcw aria-hidden /> Reset to the forecast</button>
          </div>
        </form>
      </div>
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
const Total = ({ label, value, note, warn }: { label: string; value: string; note: string; warn?: boolean }) => (
  <div className="flex min-h-[118px] flex-col gap-1.5 rounded-2xl border border-line bg-white px-5 py-[18px]">
    <dt className="text-[13px] font-semibold text-muted">{label}</dt>
    <dd className="text-[30px] font-bold leading-tight tracking-tight tabular-nums text-ink">{value}</dd>
    {note && <dd className={cn("text-[13px]", warn ? "text-[#92400e]" : "text-muted")}>{note}</dd>}
  </div>
)

/** A slider and a number box for the same value. The box never leaves the limits. */
function Slide({ id, label, value, min, max, unit, set }: { id: string; label: string; value: number; min: number; max: number; unit: string; set: (v: number) => void }) {
  const safe = (v: string) => set(Math.min(max, Math.max(min, Math.round(Number(v)) || 0)))
  return (
    <div>
      <label htmlFor={`${id}-box`} className="block text-[13px] font-semibold text-ink">{label}</label>
      <div className="mt-1.5 flex items-center gap-3">
        <input type="range" aria-label={label} min={min} max={max} value={value} onChange={(e) => safe(e.target.value)} className="h-6 min-w-0 flex-1 accent-brand" />
        <input id={`${id}-box`} type="number" min={min} max={max} value={value} onChange={(e) => safe(e.target.value)} className="h-10 w-20 rounded-xl border border-gray-300 px-2 text-right text-sm tabular-nums text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20" />
      </div>
      <p className="mt-0.5 text-xs text-muted">{min} to {max} {unit}</p>
    </div>
  )
}
