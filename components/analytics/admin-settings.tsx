"use client"

import { useState } from "react"
import { Lock } from "lucide-react"
import { mainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import type { ForecastSchedule } from "@/lib/settings-schema"
import { cn } from "@/lib/utils"
import { saveForecastSchedule, savePayrollAccess } from "@/server/actions/analytics"

const card = "space-y-4 rounded-2xl border border-line bg-white p-5"
const Badge = () => <span className="rounded-full bg-brand-tint px-2.5 py-1 text-xs font-semibold text-brand">Super Admin only</span>

const SCHEDULES: { id: ForecastSchedule; name: string; text: string }[] = [
  { id: "weekly", name: "Every week", text: "Made again early each week. Good for attendance and leave, which change quickly." },
  { id: "monthly", name: "Every month", text: "Made again once a month. Enough for headcount and people leaving." },
  { id: "manual", name: "Only when started", text: "Nothing runs on its own. HR chooses Run forecast when they want new numbers." },
]

/** How often forecasts are made again. */
export function ForecastScheduleForm({ orgSlug, saved }: { orgSlug: string; saved: ForecastSchedule }) {
  const { pending, message, run } = useRun()
  const [pick, setPick] = useState(saved)
  return (
    <form className={card} onSubmit={(e) => { e.preventDefault(); run(() => saveForecastSchedule(orgSlug, pick)) }}>
      <div className="flex items-start justify-between gap-3"><h2 className="text-[15px] font-semibold text-ink">Forecast settings</h2><Badge /></div>
      <fieldset className="space-y-2">
        <legend className="mb-1 text-[13px] text-muted">How often all forecasts are made again</legend>
        {SCHEDULES.map((s) => (
          <label key={s.id} className={cn("flex cursor-pointer items-start gap-3 rounded-xl border p-3", pick === s.id ? "border-brand bg-brand-tint/40" : "border-line hover:border-brand-light")}>
            <input type="radio" name="forecast-schedule" value={s.id} checked={pick === s.id} onChange={() => setPick(s.id)} className="mt-1 h-4 w-4 accent-[#3a5a8c]" />
            <span><span className="block text-sm font-semibold text-ink">{s.name}</span><span className="block text-xs text-muted">{s.text}</span></span>
          </label>
        ))}
      </fieldset>
      <RunMessage message={message} />
      <button type="submit" disabled={pending || pick === saved} className={mainBtn}>{pending ? "Saving…" : "Save"}</button>
    </form>
  )
}

export type HrPerson = { id: string; name: string; email: string; role: string }

/** Who besides Super Admins may open Payroll analytics. */
export function PayrollAccessForm({ orgSlug, people, saved }: { orgSlug: string; people: HrPerson[]; saved: string[] }) {
  const { pending, message, run } = useRun()
  const [chosen, setChosen] = useState(() => new Set(saved.filter((id) => people.some((p) => p.id === id))))
  const flip = (id: string) => setChosen((c) => { const n = new Set(c); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const changed = chosen.size !== saved.length || [...chosen].some((id) => !saved.includes(id))
  return (
    <form className={card} onSubmit={(e) => { e.preventDefault(); run(() => savePayrollAccess(orgSlug, [...chosen])) }}>
      <div className="flex items-start justify-between gap-3"><h2 className="text-[15px] font-semibold text-ink">Payroll access</h2><Badge /></div>
      <p className="text-sm text-muted">{chosen.size === 0 ? "Nobody else has access yet." : `${chosen.size} ${chosen.size === 1 ? "person has" : "people have"} access besides Super Admins.`} People you choose see loss of pay figures for the whole company. Every visit is written to the audit log.</p>
      {people.length === 0 ? <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">There are no HR Admins or HR Managers to give access to.</p> : (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {people.map((p) => (
            <li key={p.id}>
              <label className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-page">
                <input type="checkbox" checked={chosen.has(p.id)} onChange={() => flip(p.id)} className="h-4 w-4 accent-[#3a5a8c]" />
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-ink">{p.name}</span><span className="block truncate text-xs text-muted">{p.email}</span></span>
                <span className="whitespace-nowrap text-xs text-muted">{p.role}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
      <RunMessage message={message} />
      <button type="submit" disabled={pending || !changed} className={mainBtn}>{pending ? "Saving…" : "Save"}</button>
    </form>
  )
}

/** What an HR Admin sees in place of the Super Admin settings. */
export function SuperAdminOnly() {
  return (
    <section className="flex items-start gap-3 rounded-2xl border border-dashed border-line bg-page p-5 text-sm text-ink">
      <Lock className="mt-0.5 h-4 w-4 flex-shrink-0 text-muted" aria-hidden />
      Forecast settings and payroll access are changed by a Super Admin.
    </section>
  )
}
