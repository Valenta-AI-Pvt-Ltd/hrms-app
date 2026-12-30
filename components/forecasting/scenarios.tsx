"use client"

import { useState } from "react"
import { RotateCcw, Trash2 } from "lucide-react"
import { useDisplay } from "@/components/display-provider"
import { AMBER, ForecastChart } from "@/components/forecasting/forecast-chart"
import { fieldCls, mainBtn, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { NO_CHANGE, scenario, type Assumptions } from "@/lib/forecast/scenario"
import type { StoredForecast } from "@/lib/forecast/types"
import { deleteScenario, saveScenario } from "@/server/actions/forecasting"
import type { SavedScenario } from "@/server/forecasting/load"

const COMPARE = ["#8b5cf6", "#e0527a", "#6b9b1e"]
const n = (v: number) => Math.round(v).toLocaleString("en-IN")
const signed = (v: number) => (v > 0 ? `+${n(v)}` : v < 0 ? `−${n(-v)}` : "no change")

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
  return (
    <div className="space-y-5">
      <p className="rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-950">You are changing assumptions. The result is simple arithmetic on your numbers. <b>This is not a forecast.</b></p>
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[19rem_minmax(0,1fr)]">
        <section className="space-y-5 rounded-2xl border border-line bg-white p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3"><h2 className="text-[15px] font-semibold text-ink">Assumptions</h2><button type="button" onClick={() => setA(NO_CHANGE)} disabled={!changed} className={plainBtn}><RotateCcw aria-hidden /> Reset</button></div>
          <Slide id="hires" label="Extra people hired" value={a.hires} min={0} max={500} unit="people" set={(v) => set("hires", v)} />
          <label className="block text-[13px] font-semibold text-ink">They start in<select value={Math.min(a.hireMonth, ahead.length)} onChange={(e) => set("hireMonth", Number(e.target.value))} className={fieldCls}>{ahead.map((p, i) => <option key={p.day} value={i + 1}>{month(i + 1)}</option>)}</select></label>
          <Slide id="leaving" label="People leaving, compared with the forecast" value={a.attritionPct} min={-50} max={200} unit="%" set={(v) => set("attritionPct", v)} />
          <Slide id="growth" label="Growth of the whole group by the last month" value={a.growthPct} min={-50} max={200} unit="%" set={(v) => set("growthPct", v)} />
          <p className="text-xs text-muted">Pay is not available here, because forecasts do not use salaries.</p>
        </section>
        <div className="min-w-0 space-y-5">
          <dl aria-live="polite" className="sticky bottom-2 z-10 grid grid-cols-3 gap-3 rounded-2xl border border-line bg-white p-4 shadow-sm lg:static lg:shadow-none">
            <Total label={`Forecast, ${month(ahead.length)}`} value={n(base[end])} />
            <Total label="Your scenario" value={n(values[end])} />
            <Total label="Difference" value={signed(difference)} />
          </dl>
          <ForecastChart metric="headcount" title="Forecast and scenarios" sub="People at the end of each month" actual={actual.slice(-18)} ahead={ahead} extra={lines} />
          <form className="flex flex-wrap items-end gap-3 rounded-2xl border border-line bg-white p-4 sm:p-5" onSubmit={(e) => { e.preventDefault(); run(() => saveScenario(orgSlug, { forecastId, name, assumptions: { ...a, hireMonth: Math.min(a.hireMonth, ahead.length) } }), () => setName("")) }}>
            <label className="min-w-0 flex-1 basis-56 text-[13px] font-semibold text-ink">Name of this scenario<input id="scenario-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required placeholder="For example: New office in June" className={fieldCls} /></label>
            <button type="submit" disabled={pending || !changed} className={mainBtn}>{pending ? "Saving…" : "Save scenario"}</button>
            <div className="basis-full empty:hidden"><RunMessage message={message} /></div>
          </form>
        </div>
      </div>
      <section className="rounded-2xl border border-line bg-white p-4 sm:p-5">
        <h2 className="text-[15px] font-semibold text-ink">Saved scenarios</h2>
        <p className="mt-0.5 text-xs text-muted">Choose up to 3 to compare them in the chart. Each keeps the forecast it was made with.</p>
        {saved.length === 0 ? <p className="py-6 text-center text-sm text-muted">Nothing saved yet. Change an assumption and save it.</p> : (
          <ul className="mt-3 divide-y divide-line">
            {saved.map((s) => {
              const on = picked.includes(s.id), last = s.values.length - 1
              return (
                <li key={s.id} className="flex items-center gap-3 py-2.5">
                  <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                    <input type="checkbox" checked={on} disabled={!on && picked.length >= 3} onChange={() => setPicked(on ? picked.filter((x) => x !== s.id) : [...picked, s.id])} className="mt-1 h-4 w-4 accent-brand" />
                    <span className="min-w-0"><b className="block break-words text-sm font-semibold text-ink">{s.name}</b><span className="block text-xs text-muted">{words(s.assumptions, (i) => show.day(s.days[Math.min(i, s.days.length) - 1], { month: "short", year: "numeric" }))}. {s.by}, {show.on(s.at)}</span></span>
                  </label>
                  <span className="text-right text-sm tabular-nums text-ink"><b className="font-semibold">{n(s.values[last])}</b><span className="block text-xs text-muted">{signed(s.values[last] - Math.round(s.forecast[last]))}</span></span>
                  {s.mine && <button type="button" disabled={pending} aria-label={`Delete ${s.name}`} title="Delete" onClick={() => { if (window.confirm(`Delete the scenario "${s.name}"?`)) run(() => deleteScenario(orgSlug, s.id), () => setPicked(picked.filter((x) => x !== s.id))) }} className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg text-muted hover:bg-red-50 hover:text-red-700"><Trash2 className="h-4 w-4" aria-hidden /></button>}
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
const Total = ({ label, value }: { label: string; value: string }) => <div className="min-w-0"><dt className="text-xs text-muted">{label}</dt><dd className="mt-0.5 text-lg font-semibold tabular-nums text-ink sm:text-xl">{value}</dd></div>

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
