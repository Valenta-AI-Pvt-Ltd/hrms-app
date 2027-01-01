"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { AlertTriangle, ArrowLeft, Calculator, CircleX, Plus, Trash2 } from "lucide-react"
import { useDisplay } from "@/components/display-provider"
import { Field, fieldCls, FormButtons, mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { rupees } from "@/lib/payroll/format"
import { cn } from "@/lib/utils"
import { cancelSettlement, prepareSettlement } from "@/server/actions/payroll/leavers"
import { acceptPayrollWarning } from "@/server/actions/payroll/runs"
import type { SettlementPage } from "@/server/payroll/settlements"
import { ApprovalBox } from "./approval"
import { CLEARANCE, SETTLEMENT_STATE } from "./leavers"
import { box, clean } from "./my-claims"
import { RunPersonPanel } from "./run-person"

const CASES = { USUAL: "Resigned or was dismissed", FIXED_TERM: "End of a fixed term", DEATH_OR_DISABILITY: "Death or disability" }
const KIND = { EARNING: "pay", DEDUCTION: "deduction", REIMBURSEMENT: "cost paid back", EMPLOYER_CONTRIBUTION: "" }
type Extra = { componentId: string; amount: string; note: string }

export function SettlementView({ orgSlug, data: d, due, superAdmin }: { orgSlug: string; data: SettlementPage; due: string; superAdmin: boolean }) {
  const router = useRouter(), show = useDisplay(), { pending, message, run } = useRun(), [panel, setPanel] = useState<"lines" | "remove" | null>(null), [asking, setAsking] = useState<{ id: string; message: string } | null>(null)
  const r = d.run, editable = !d.mine && d.monthOpen && !!d.pay && (!r || r.status === "REVIEW"), state = r && SETTLEMENT_STATE[r.status]
  const open = r?.issues.filter((i) => !i.accepted) ?? [], blocking = open.filter((i) => i.level === "BLOCKING"), warnings = open.filter((i) => i.level === "WARNING")
  const stop = d.mine ? "You cannot do this for yourself. Another admin prepares it." : !d.monthOpen ? `First open ${d.monthName} under Months.` : !d.pay ? "This person has no approved salary." : ""
  return (
    <div className="space-y-4">
      <Link href={`/${orgSlug}/payroll/leavers`} className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink"><ArrowLeft className="h-4 w-4" aria-hidden /> All leavers</Link>
      <section className={box}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2"><h2 className="text-lg font-semibold text-ink">Final settlement</h2><span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", state?.[1] ?? "bg-page text-muted")}>{state?.[0] ?? "Not started"}</span></div>
        <dl className="mt-3 grid grid-cols-2 gap-4 sm:flex sm:flex-wrap sm:gap-x-12">
          {([["Last day", show.day(d.lastDay)], ["Must be paid by", show.day(due)], ["Worked here", `${d.years} full ${d.years === 1 ? "year" : "years"}`], ...(r?.ok ? [["Net amount", rupees(r.totals.net)]] : [])] as [string, string][]).map(([k, v]) => <div key={k}><dt className="text-[13px] text-muted">{k}</dt><dd className="text-base font-semibold tabular-nums text-ink">{v}</dd></div>)}
        </dl>
        <p className="mt-3 text-muted">{CLEARANCE[d.clearance]}. {d.salaryPaid ? `The monthly payroll has already paid ${d.monthName}. This settlement pays only the rest, and takes back days after the last day.` : `This settlement includes the salary of ${d.monthName} until the last day. The monthly payroll leaves this person out.`}</p>
        {d.settlement?.otherDay && <p className="mt-2 rounded-xl bg-amber-50 p-3 text-amber-900">The last day changed after the calculation. Calculate again.</p>}
        {stop && <p className="mt-3 rounded-xl bg-page p-3 text-ink">{stop}</p>}
        {r && <div className="mt-4 flex flex-wrap gap-2"><button type="button" className={plainBtn} onClick={() => setPanel("lines")}>See every amount</button>{r.status === "REVIEW" && !d.mine && <button type="button" className={plainBtn} onClick={() => setPanel("remove")}><Trash2 aria-hidden /> Remove</button>}</div>}
      </section>
      {r && open.length > 0 && (
        <section className={box} aria-label="Please check">
          <ul className="divide-y divide-line">{[...blocking, ...warnings].map((i) => <li key={i.id} className="flex flex-wrap items-center gap-3 py-2.5">{i.level === "BLOCKING" ? <CircleX className="h-5 w-5 flex-shrink-0 text-red-700" aria-hidden /> : <AlertTriangle className="h-5 w-5 flex-shrink-0 text-amber-700" aria-hidden />}<span className="min-w-0 flex-1 text-ink">{i.message}</span>{i.level === "WARNING" && r.status === "REVIEW" && <button type="button" className={plainBtn} onClick={() => setAsking(i)}>Go on anyway</button>}</li>)}</ul>
        </section>
      )}
      {r && !d.mine && <ApprovalBox orgSlug={orgSlug} run={r} settlement inputsOpen={false} superAdmin={superAdmin} blocking={blocking.length} warnings={warnings.length} />}
      {editable && <Form orgSlug={orgSlug} d={d} pending={pending} run={(v) => run(() => prepareSettlement(orgSlug, v), () => router.refresh())} />}
      <RunMessage message={message} />
      {panel === "lines" && r && <RunPersonPanel orgSlug={orgSlug} runId={r.id} employeeId={d.employeeId} pending={false} onClose={() => { setPanel(null); router.refresh() }} />}
      {panel === "remove" && d.settlement && <Reason title="Remove this settlement" about="For example when the person stays. The monthly payroll then pays them again. A month that is already finished must be paid under Arrears." label="Remove" act={(reason) => cancelSettlement(orgSlug, { settlementId: d.settlement!.id, reason })} onClose={() => { setPanel(null); router.refresh() }} />}
      {asking && <Reason title="Why is this right?" about={asking.message} label="Save" act={(reason) => acceptPayrollWarning(orgSlug, { issueId: asking.id, reason })} onClose={() => { setAsking(null); router.refresh() }} />}
    </div>
  )
}

function Reason({ title, about, label, act, onClose }: { title: string; about: string; label: string; act: (reason: string) => Promise<{ ok: boolean; message: string }>; onClose: () => void }) {
  const { pending, message, run } = useRun(), [reason, setReason] = useState("")
  return (
    <Panel title={title} busy={pending} onClose={onClose}>
      <form className="space-y-4 text-sm" onSubmit={(e) => { e.preventDefault(); run(() => act(reason), onClose) }}>
        <p className="text-ink">{about}</p><Field label="Reason"><input required minLength={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className={fieldCls} /></Field>
        <RunMessage message={message} onlyErrors /><FormButtons pending={pending} label={label} onClose={onClose} />
      </form>
    </Panel>
  )
}

function Form({ orgSlug, d, pending, run }: { orgSlug: string; d: SettlementPage; pending: boolean; run: (v: object) => void }) {
  const old = d.settlement?.entered, days = old?.noticeDays ?? "0"
  const [notice, setNotice] = useState(days.replace("-", "")), [who, setWho] = useState<"PERSON" | "COMPANY">(days.startsWith("-") ? "COMPANY" : "PERSON"), [leave, setLeave] = useState(old?.leaveDays ?? "0")
  const [noticeRate, setNoticeRate] = useState(old?.noticeRate ?? ""), [leaveRate, setLeaveRate] = useState(old?.leaveRate ?? ""), [gratuity, setGratuity] = useState(old?.gratuity ?? "USUAL"), [extras, setExtras] = useState<Extra[]>(old?.extras ?? [])
  const change = (i: number, x: Partial<Extra>) => setExtras(extras.map((e, n) => (n === i ? { ...e, ...x } : e)))
  const send = () => run({ employeeId: d.employeeId, noticeDays: who === "COMPANY" && !/^0*(\.0*)?$/.test(notice.trim()) ? `-${notice.trim()}` : notice, leaveDays: leave, noticeRate: clean(noticeRate), leaveRate: clean(leaveRate), gratuity, extras: extras.map((e) => ({ ...e, amount: clean(e.amount) })) })
  const input = (value: string, set: (v: string) => void, placeholder?: string) => <input required={!placeholder} inputMode="decimal" autoComplete="off" value={value} placeholder={placeholder} onChange={(e) => set(e.target.value)} className={fieldCls} />
  return (
    <form className={`${box} space-y-5`} onSubmit={(e) => { e.preventDefault(); send() }}>
      <fieldset><legend className="font-semibold text-ink">Notice</legend>
        <div className="mt-2 grid gap-3 sm:grid-cols-3">
          <Field label="Which days"><select className={fieldCls} value={who} onChange={(e) => setWho(e.target.value as typeof who)}><option value="PERSON">Not served by the person, deduct</option><option value="COMPANY">Paid by the company instead</option></select></Field>
          <Field label="Days of notice">{input(notice, setNotice)}</Field><Field label="Pay of one day (₹)">{input(noticeRate, setNoticeRate, `${d.pay!.notice}, monthly pay / 30`)}</Field>
        </div>
      </fieldset>
      <fieldset><legend className="font-semibold text-ink">Leave paid out</legend>
        <p className="text-muted">{d.balances.length ? `Left this year: ${d.balances.map((b) => `${b.name} ${b.left}`).join(", ")}. Your leave policy says which days are paid.` : "No paid leave is left this year."}</p>
        <div className="mt-2 grid gap-3 sm:grid-cols-3"><Field label="Days of leave">{input(leave, setLeave)}</Field><Field label="Pay of one day (₹)">{input(leaveRate, setLeaveRate, `${d.pay!.leave}, wages / 26`)}</Field></div>
      </fieldset>
      <fieldset><legend className="font-semibold text-ink">Gratuity</legend>
        <p className="text-muted">Calculated from the legal rule that your payroll adviser confirmed. A last part of a year longer than six months counts as a full year.</p>
        <div className="mt-2 grid gap-3 sm:grid-cols-3"><Field label="Why the person leaves"><select className={fieldCls} value={gratuity} onChange={(e) => setGratuity(e.target.value as typeof gratuity)}>{Object.entries(CASES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field></div>
      </fieldset>
      <fieldset><legend className="font-semibold text-ink">Other amounts</legend>
        <p className="text-muted">For example a bonus, or a deduction for a laptop that was not returned.{!d.components.length && " First add one-time components under Months."}</p>
        <ul className="mt-2 space-y-3">{extras.map((x, i) => (
          <li key={i} className="grid items-end gap-3 sm:grid-cols-[1fr_9rem_1fr_auto]">
            <Field label="What"><select className={fieldCls} value={x.componentId} onChange={(e) => change(i, { componentId: e.target.value })}>{d.components.map((c) => <option key={c.id} value={c.id}>{c.name} ({KIND[c.kind]})</option>)}</select></Field>
            <Field label="Amount (₹)">{input(x.amount, (amount) => change(i, { amount }))}</Field>
            <Field label="Reason"><input required minLength={3} maxLength={300} value={x.note} onChange={(e) => change(i, { note: e.target.value })} className={fieldCls} /></Field>
            <button type="button" className={`${plainBtn} mb-0.5`} aria-label={`Remove amount ${i + 1}`} onClick={() => setExtras(extras.filter((_, n) => n !== i))}><Trash2 aria-hidden /></button>
          </li>
        ))}</ul>
        {d.components.length > 0 && extras.length < 20 && <button type="button" className={`${plainBtn} mt-3`} onClick={() => setExtras([...extras, { componentId: d.components[0].id, amount: "", note: "" }])}><Plus aria-hidden /> Add an amount</button>}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3"><button type="submit" disabled={pending} className={mainBtn}><Calculator aria-hidden /> {pending ? "Calculating…" : d.run ? "Calculate again" : "Calculate the settlement"}</button><p className="text-xs text-muted">Loans, approved claims and arrears are added automatically. Nothing is paid from here. <Link className="underline" href={`/${orgSlug}/payroll/loans`}>Loans</Link></p></div>
    </form>
  )
}
