"use client"

import { useState } from "react"
import { Lock } from "lucide-react"
import { mainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import type { ForecastPart, ForecastSchedule } from "@/lib/settings-schema"
import { saveForecastSchedule, savePayrollAccess } from "@/server/actions/analytics"

const card = "space-y-4 rounded-2xl border border-line bg-white p-5"
const Badge = () => <span className="rounded-full bg-brand-tint px-2.5 py-1 text-xs font-semibold text-brand">Super Admin only</span>

const SCHEDULES: { id: ForecastSchedule; name: string; text: string }[] = [
  { id: "weekly", name: "Every week", text: "Made again every week" },
  { id: "monthly", name: "Every month", text: "Made again every month" },
  { id: "manual", name: "Only when started", text: "Made only when somebody chooses Run forecast" },
]
const PARTS: { id: ForecastPart; name: string }[] = [{ id: "people", name: "Headcount and people leaving" }, { id: "time", name: "Attendance and leave" }]
export type Schedules = Record<ForecastPart, ForecastSchedule>

/** How often each group of forecasts is made again. */
export function ForecastScheduleForm({ orgSlug, saved }: { orgSlug: string; saved: Schedules }) {
  const { pending, message, run } = useRun()
  const [pick, setPick] = useState(saved)
  return (
    <form className={card} onSubmit={(e) => { e.preventDefault(); run(() => saveForecastSchedule(orgSlug, pick)) }}>
      <div className="flex items-start justify-between gap-3"><h2 className="text-[17px] font-bold text-ink">Forecast settings</h2><Badge /></div>
      {PARTS.map((p) => (
        <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#f8fafb] px-3.5 py-3">
          <label htmlFor={`schedule-${p.id}`} className="min-w-0"><span className="block text-sm font-semibold text-ink">{p.name}</span><span className="block text-[13px] text-muted">{SCHEDULES.find((s) => s.id === pick[p.id])!.text}</span></label>
          <select id={`schedule-${p.id}`} value={pick[p.id]} onChange={(e) => setPick({ ...pick, [p.id]: e.target.value as ForecastSchedule })} className="h-10 rounded-[10px] border border-gray-300 bg-white px-2.5 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20">
            {SCHEDULES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
      ))}
      <RunMessage message={message} />
      <button type="submit" disabled={pending || (pick.people === saved.people && pick.time === saved.time)} className={mainBtn}>{pending ? "Saving…" : "Save"}</button>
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
      <div className="flex items-start justify-between gap-3"><h2 className="text-[17px] font-bold text-ink">Payroll access</h2><Badge /></div>
      <p className="text-sm text-muted">{chosen.size === 0 ? "Nobody else has access yet." : `${chosen.size} ${chosen.size === 1 ? "person has" : "people have"} access besides Super Admins.`} People you add see loss of pay figures for the whole company. Names stay visible only on the Payroll page, and every visit is written to the audit log.</p>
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
