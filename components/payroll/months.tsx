"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { CalendarPlus, ChevronRight } from "lucide-react"
import { Field, fieldCls, FormButtons, mainBtn, Panel } from "@/components/it-assets/panel"
import { useDisplay } from "@/components/display-provider"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import type { MonthState } from "@/lib/payroll/months"
import { cn } from "@/lib/utils"
import { openPayrollMonth } from "@/server/actions/payroll/months"
import type { Months } from "@/server/payroll/months"

const STATE: Record<MonthState, [string, string]> = {
  OPEN: ["Open for inputs", "bg-emerald-100 text-emerald-900"], PAST_CUTOFF: ["Cut-off date is over", "bg-amber-100 text-amber-900"],
  CLOSED: ["Inputs closed", "bg-brand-tint text-brand-dark"], DONE: ["Finished", "bg-page text-muted"],
}
/** The state of the calculated salaries, as every page calls it */
export const RUN_STATUS: Record<string, string> = { DRAFT: "Not calculated", CALCULATING: "Calculating", FAILED: "The calculation stopped", REVIEW: "Ready to check", SUBMITTED: "Waits for approval", APPROVED: "Approved, not locked", LOCKED: "Locked", PAID: "Paid" }
export const StateChip = ({ state }: { state: MonthState }) => <span className={cn("whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold", STATE[state][1])}>{STATE[state][0]}</span>

/** The two pages of one month */
export function MonthTabs({ orgSlug, month, page }: { orgSlug: string; month: string; page: "inputs" | "run" }) {
  const base = `/${orgSlug}/payroll/months/${month}`
  return (
    <nav aria-label="Pages of the month" className="flex gap-1 border-b border-line">
      {([["inputs", "1. Inputs", base], ["run", "2. Calculated salaries", `${base}/run`]] as const).map(([k, label, href]) => (
        <Link key={k} href={href} aria-current={k === page ? "page" : undefined} className={cn("-mb-px border-b-2 px-3 py-2 text-sm font-semibold", k === page ? "border-brand text-brand" : "border-transparent text-muted hover:text-ink")}>{label}</Link>
      ))}
    </nav>
  )
}

export function MonthList({ orgSlug, data, admin }: { orgSlug: string; data: Months; admin: boolean }) {
  const [opening, setOpening] = useState(false), router = useRouter(), show = useDisplay(), base = `/${orgSlug}/payroll`
  return (
    <div className="space-y-3">
      {admin && <div className="flex justify-end"><button type="button" onClick={() => setOpening(true)} className={mainBtn}><CalendarPlus aria-hidden /> Open {data.first ? "the first month" : "the next month"}</button></div>}
      {data.months.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-muted">
          <p className="text-base font-semibold text-ink">No payroll month yet</p>
          {admin ? <p className="mt-1">First add a <Link className="font-semibold text-brand underline" href={`${base}/structures`}>salary structure</Link> and the <Link className="font-semibold text-brand underline" href={`${base}/salaries`}>salaries</Link>. Then open the first month to collect bonuses, deductions and unpaid days.</p> : <p className="mt-1">An HR admin opens the first month.</p>}
        </div>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white">
          {data.months.map((m) => (
            <li key={m.id}>
              <Link href={`${base}/months/${m.month}`} className="flex flex-wrap items-center gap-x-6 gap-y-1 px-4 py-4 text-sm hover:bg-page sm:px-5">
                <span className="w-40 text-base font-semibold text-ink">{m.name}</span>
                <StateChip state={m.state} />
                {m.run && <span className={m.run === "SUBMITTED" ? "font-semibold text-amber-800" : "text-muted"}>{RUN_STATUS[m.run]}</span>}
                <span className="text-muted">Cut-off {show.day(m.cutoffDate)}</span>
                <span className="text-muted">Pay day {show.day(m.payDate)}</span>
                <span className="text-muted sm:ml-auto">{m.inputs} {m.inputs === 1 ? "input" : "inputs"}</span>
                <ChevronRight className="hidden h-4 w-4 text-muted sm:block" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {opening && <OpenMonth orgSlug={orgSlug} data={data} onClose={() => { setOpening(false); router.refresh() }} />}
    </div>
  )
}

const dayIn = (month: string, day: number) => { const [y, m] = month.split("-").map(Number); return new Date(Date.UTC(y, m - 1, Math.min(day, new Date(Date.UTC(y, m, 0)).getUTCDate()))).toISOString().slice(0, 10) }
const after = (month: string) => { const [y, m] = month.split("-").map(Number); return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7) }

function OpenMonth({ orgSlug, data, onClose }: { orgSlug: string; data: Months; onClose: () => void }) {
  const router = useRouter(), { pending, message, run } = useRun(), [d, setD] = useState(data.next)
  const pick = (month: string) => setD(/^\d{4}-\d{2}$/.test(month) ? { month, cutoffDate: dayIn(month, data.cutoffDay), payDate: dayIn(after(month), data.payDay) } : { ...d, month })
  return (
    <Panel title={data.first ? "Open the first month" : "Open the next month"} busy={pending} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => openPayrollMonth(orgSlug, { ...d, change: false }), () => router.push(`/${orgSlug}/payroll/months/${d.month}`)) }}>
        <Field label="Month">
          {data.first ? <input type="month" required value={d.month} max={data.lastMonth} onChange={(e) => pick(e.target.value)} className={fieldCls} /> : <input readOnly value={d.month} className={fieldCls} />}
        </Field>
        {data.first && <p className="text-xs text-muted">Every month after this one follows without a gap, so start with the first month that you pay here.</p>}
        <MonthDates month={d.month} value={d} onChange={(v) => setD({ ...d, ...v })} />
        <RunMessage message={message} />
        <FormButtons pending={pending} label="Open the month" onClose={onClose} />
      </form>
    </Panel>
  )
}

export function MonthDates({ month, value, onChange }: { month: string; value: { cutoffDate: string; payDate: string }; onChange: (v: { cutoffDate: string; payDate: string }) => void }) {
  const late = /^\d{4}-\d{2}$/.test(month) && value.payDate > `${after(month)}-07`
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Last day for inputs (cut-off)"><input type="date" required value={value.cutoffDate} onChange={(e) => onChange({ ...value, cutoffDate: e.target.value })} className={fieldCls} /></Field>
        <Field label="Pay day"><input type="date" required value={value.payDate} onChange={(e) => onChange({ ...value, payDate: e.target.value })} className={fieldCls} /></Field>
      </div>
      {late && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">This is after the 7th of the next month. Ask your payroll adviser if the law allows it.</p>}
    </>
  )
}
