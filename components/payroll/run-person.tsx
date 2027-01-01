"use client"

import { useEffect, useState } from "react"
import { Panel, plainBtn } from "@/components/it-assets/panel"
import { rupees } from "@/lib/payroll/format"
import { SECTIONS, type Section } from "@/lib/payroll/sections"
import { cn } from "@/lib/utils"
import { SlipButtons } from "./payslip-view"
import { openRunPerson } from "@/server/actions/payroll/runs"
import type { RunPerson } from "@/server/payroll/runs"

type Line = RunPerson["lines"][number]
const PARTS = [["EARNING", "Earnings"], ["DEDUCTION", "Deductions"], ["REIMBURSEMENT", "Paid back"], ["EMPLOYER_CONTRIBUTION", "Paid by the company, on top"]] as const

export function RunPersonPanel({ orgSlug, runId, employeeId, pending, onAgain, onClose }: { orgSlug: string; runId: string; employeeId: string; pending: boolean; onAgain?: () => void; onClose: () => void }) {
  const [d, setD] = useState<RunPerson | null>(null), [error, setError] = useState("")
  useEffect(() => {
    let stop = false
    openRunPerson(orgSlug, { runId, employeeId }).catch(() => null).then((r) => { if (stop) return; if (r?.ok && r.data) setD(r.data); else setError(r && !r.ok ? r.message : "Could not load this. Close and try again.") })
    return () => { stop = true }
  }, [orgSlug, runId, employeeId])
  return (
    <Panel side title={d ? `${d.name}, ${d.month}` : "Calculation"} busy={pending} onClose={onClose}>
      <div className="space-y-5 text-sm">
        {error && <p role="alert" className="text-red-600">{error}</p>}
        {!d && !error && <p role="status" className="text-muted">Loading…</p>}
        {d && d.issues.length > 0 && <ul className="space-y-2">{d.issues.map((i) => <li key={i.id} className={cn("rounded-xl p-3", i.accepted ? "bg-page text-muted" : i.level === "BLOCKING" ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-900")}>{i.message}{i.accepted && <span className="block text-xs">Accepted: {i.accepted}</span>}</li>)}</ul>}
        {d?.ok && (
          <>
            <div className="rounded-2xl bg-page p-4"><p className="text-[13px] text-muted">Net salary</p><p className="text-2xl font-semibold tabular-nums text-ink">{rupees(d.net)}</p><p className="text-[13px] text-muted">{d.paidDays} of {d.daysInMonth} days paid{d.unpaidDays !== "0" ? `, ${d.unpaidDays} unpaid` : ""}{d.netBefore ? `. Last month ${rupees(d.netBefore)}` : ""}</p></div>
            {PARTS.map(([kind, title]) => { const lines = d.lines.filter((l) => l.kind === kind); return lines.length > 0 && <section key={kind}><h3 className="font-semibold text-ink">{title}</h3><ul className="mt-1 divide-y divide-line">{lines.map((l, i) => <LineRow key={l.code + i} line={l} />)}</ul></section> })}
            <p className="flex justify-between border-t border-line pt-3 font-semibold text-ink"><span>Cost for the company</span><span className="tabular-nums">{rupees(d.employerCost)}</span></p>
          </>
        )}
        {d?.slip && <SlipButtons orgSlug={orgSlug} runId={runId} employeeId={employeeId} slip={d.slip} onDone={onClose} />}
        {onAgain && d && <button type="button" disabled={pending} onClick={onAgain} className={plainBtn}>{pending ? "Starting…" : "Calculate this person again"}</button>}
      </div>
    </Panel>
  )
}

/** "taxOfYear" becomes "Tax of year" */
const words = (k: string) => { const s = k.replace(/([A-Z])/g, " $1").toLowerCase(); return s[0].toUpperCase() + s.slice(1) }
type Part = { from: string; to: string; monthAmount: string; days: string }

function LineRow({ line: l }: { line: Line }) {
  const { formula, parts, ...values } = l.trace as { formula?: string; parts?: Part[] } & Record<string, unknown>
  return (
    <li className="py-2">
      <details>
        <summary className="flex cursor-pointer flex-wrap justify-between gap-x-4"><span>{l.name}</span><span className="tabular-nums text-ink">{rupees(l.amount)}{l.before !== null && l.before !== l.amount && <span className="ml-2 text-xs text-muted">last month {rupees(l.before)}</span>}</span></summary>
        <div className="mt-2 rounded-xl bg-page p-3 text-[13px] text-muted">
          {formula && <p className="text-ink">{formula[0].toUpperCase() + formula.slice(1)}</p>}
          {parts?.map((p) => <p key={p.from} className="tabular-nums">{p.from} to {p.to}: {rupees(p.monthAmount)} a month, {p.days} days</p>)}
          <dl className="mt-1 grid gap-x-6 sm:grid-cols-2">{Object.entries(values).flatMap(([k, v]): [string, unknown][] => v && typeof v === "object" ? Object.entries(v).map(([a, b]) => [SECTIONS[a as Section]?.label ?? a, b]) : [[k, v]]).map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt>{k in values ? words(k) : k}</dt><dd className="text-right tabular-nums text-ink">{String(v)}</dd></div>)}</dl>
        </div>
      </details>
    </li>
  )
}
