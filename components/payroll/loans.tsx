"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Plus } from "lucide-react"
import { Field, fieldCls, FormButtons, mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { LOAN_STATES } from "@/lib/payroll/claims"
import { rupees } from "@/lib/payroll/format"
import { cn } from "@/lib/utils"
import { changeLoan, decideAdvance, decideLoan, requestAdvance, requestLoan, withdrawLoan } from "@/server/actions/payroll/claims"
import type { Loans, LoanView, MyLoans } from "@/server/payroll/loans"
import { ListFilter } from "./claims-admin"
import { box, clean, whole } from "./my-claims"
import { monthLabel } from "./my-tax"

const KIND = { LOAN: "Loan", ADVANCE: "Salary advance" }
const COLORS = { REQUESTED: "bg-amber-100 text-amber-900", ACTIVE: "bg-brand-tint text-brand-dark", PAUSED: "bg-amber-100 text-amber-900", CLOSED: "bg-emerald-100 text-emerald-900", REJECTED: "bg-red-100 text-red-900" }
const Badge = ({ status }: { status: LoanView["status"] }) => <span className={cn("whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold", COLORS[status])}>{LOAN_STATES[status]}</span>
const months = (n: number) => `${n} ${n === 1 ? "month" : "months"}`

function Facts({ l }: { l: LoanView }) {
  const asked = l.status === "REQUESTED" || l.status === "REJECTED"
  return (
    <div className="space-y-0.5 text-muted">
      {asked ? <p>Asked for <b className="font-semibold tabular-nums text-ink">{rupees(l.principal)}</b>, {l.kind === "ADVANCE" && l.start ? `to pay back in ${monthLabel(l.start)}` : `to pay back in ${months(l.count)}`}</p>
        : <p><b className="font-semibold tabular-nums text-ink">{rupees(l.balance)}</b> left of {rupees(l.principal)}{l.rate !== "0" ? `, ${l.rate}% interest a year` : ", without interest"}</p>}
      {l.next && <p>Next: {rupees(l.next.amount)} in {monthLabel(l.next.month)}</p>}
      {l.reason && <p>For: {l.reason}</p>}
      {l.note && <p className="text-ink">HR: {l.note}</p>}
    </div>
  )
}

function Plan({ l }: { l: LoanView }) {
  if (!l.rows.length) return null
  return (
    <div className="overflow-x-auto"><table className="w-full text-left text-sm">
      <thead className="border-b border-line text-[13px] text-muted"><tr><th className="py-2 pr-3 font-semibold">Month</th><th className="hidden px-3 py-2 text-right font-semibold sm:table-cell">Loan</th><th className="hidden px-3 py-2 text-right font-semibold sm:table-cell">Interest</th><th className="px-3 py-2 text-right font-semibold">Instalment</th><th className="py-2 pl-3 text-right font-semibold">Paid back</th></tr></thead>
      <tbody className="divide-y divide-line">{l.rows.map((r) => (
        <tr key={r.month}><td className="py-2 pr-3">{monthLabel(r.month)}{r.late && l.status === "ACTIVE" && <span className="block text-xs text-amber-800">The rest comes with the next salary</span>}</td><td className="hidden px-3 py-2 text-right tabular-nums sm:table-cell">{rupees(r.principal)}</td><td className="hidden px-3 py-2 text-right tabular-nums sm:table-cell">{rupees(r.interest)}</td><td className="px-3 py-2 text-right tabular-nums">{rupees(r.total)}</td><td className="py-2 pl-3 text-right tabular-nums">{r.recovered === "0.00" ? <span className="text-muted">Not yet</span> : rupees(r.recovered)}</td></tr>
      ))}</tbody>
    </table></div>
  )
}

// ---- The person

export function MyLoansView({ orgSlug, data: d }: { orgSlug: string; data: MyLoans }) {
  const router = useRouter(), { pending, message, run } = useRun(), [asking, setAsking] = useState<LoanView["kind"] | null>(null)
  const open = (k: LoanView["kind"]) => d.loans.some((l) => l.kind === k && (l.status === "REQUESTED" || l.status === "ACTIVE" || l.status === "PAUSED"))
  return (
    <div className="space-y-4">
      <section className={box}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="text-lg font-semibold text-ink">Loans and salary advances</h2><p className="text-muted">HR decides. The money is taken back from your next salaries.</p></div>
          {d.paidHere && <div className="flex flex-wrap gap-2">{(["ADVANCE", "LOAN"] as const).filter((k) => !open(k)).map((k) => <button key={k} type="button" className={k === "LOAN" ? mainBtn : plainBtn} onClick={() => setAsking(k)}><Plus aria-hidden /> Ask for {k === "LOAN" ? "a loan" : "an advance"}</button>)}</div>}
        </div>
        {!d.paidHere && <p className="mt-3 rounded-xl bg-page p-3 text-ink">Your salary is not paid here, so nothing can be taken back from it.</p>}
        <RunMessage message={message} />
        {d.paidHere && !d.loans.length && <p className="mt-3 text-muted">You have no loan and no advance.</p>}
      </section>
      {d.loans.map((l) => (
        <section key={l.id} className={box} aria-label={KIND[l.kind]}>
          <div className="flex flex-wrap items-center gap-3"><h3 className="font-semibold text-ink">{KIND[l.kind]}</h3><Badge status={l.status} />
            {l.status === "REQUESTED" && <button type="button" disabled={pending} className={`${plainBtn} ml-auto`} onClick={() => { if (window.confirm("Take this request back?")) run(() => withdrawLoan(orgSlug, { loanId: l.id }), () => router.refresh()) }}>Take back</button>}</div>
          <div className="mt-2 space-y-3"><Facts l={l} /><Plan l={l} /></div>
        </section>
      ))}
      {asking && <Ask orgSlug={orgSlug} kind={asking} first={d.months.first} last={d.months.last} onClose={() => { setAsking(null); router.refresh() }} />}
    </div>
  )
}

const MonthField = ({ label, value, first, last, onChange }: { label: string; value: string; first: string; last: string; onChange: (v: string) => void }) => {
  const list: string[] = []
  for (let [y, m] = first.split("-").map(Number); list.length < 24; m === 12 ? (y++, m = 1) : m++) { const v = `${y}-${String(m).padStart(2, "0")}`; if (v > last) break; list.push(v) }
  return <Field label={label}><select value={value} onChange={(e) => onChange(e.target.value)} className={fieldCls}>{list.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select></Field>
}
const Money = ({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) => <Field label={label}><input required inputMode="decimal" autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} className={fieldCls} /></Field>
const Count = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => <Field label="Pay back in how many months"><input type="number" required min={1} max={60} value={value} onChange={(e) => onChange(e.target.value)} className={fieldCls} /></Field>
const Rate = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => <Field label="Interest a year (%), 0 for none"><input required inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} className={fieldCls} /></Field>
const Reason = ({ value, onChange, label = "Reason", optional }: { value: string; onChange: (v: string) => void; label?: string; optional?: boolean }) => <Field label={label}><input required={!optional} minLength={3} maxLength={300} value={value} onChange={(e) => onChange(e.target.value)} className={fieldCls} /></Field>

function Ask({ orgSlug, kind, first, last, onClose }: { orgSlug: string; kind: LoanView["kind"]; first: string; last: string; onClose: () => void }) {
  const { pending, message, run } = useRun(), [amount, setAmount] = useState(""), [n, setN] = useState("6"), [month, setMonth] = useState(first), [reason, setReason] = useState("")
  const send = () => kind === "LOAN" ? requestLoan(orgSlug, { amount: clean(amount), instalments: Number(n), reason }) : requestAdvance(orgSlug, { amount: clean(amount), month, reason })
  return (
    <Panel title={kind === "LOAN" ? "Ask for a loan" : "Ask for a salary advance"} busy={pending} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(send, onClose) }}>
        <Money label="Amount (₹)" value={amount} onChange={setAmount} />
        {kind === "LOAN" ? <Count value={n} onChange={setN} /> : <MonthField label="Take it back from the salary of" value={month} first={first} last={last} onChange={setMonth} />}
        <Reason value={reason} onChange={setReason} label="What do you need it for?" />
        <p className="text-xs text-muted">Only the payroll admins see this.</p>
        <RunMessage message={message} onlyErrors /><FormButtons pending={pending} label="Send" onClose={onClose} />
      </form>
    </Panel>
  )
}

// ---- Admins

export function LoansAdmin({ orgSlug, data: d, show, q }: { orgSlug: string; data: Loans; show: string; q: string }) {
  const router = useRouter(), [openId, setOpen] = useState<string | null>(null), l = d.rows.find((r) => r.id === openId), close = () => { setOpen(null); router.refresh() }
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">{d.counts.open ? <><b className="font-semibold tabular-nums text-ink">{rupees(d.balance)}</b> is still to come back from {d.counts.open} {d.counts.open === 1 ? "loan or advance" : "loans and advances"}.</> : "Nothing is open now."}</p>
      <ListFilter path={`/${orgSlug}/payroll/loans`} show={show} q={q} tabs={[["WAITING", "To decide", d.counts.waiting], ["OPEN", "Open", d.counts.open], ["DONE", "Done"]]} />
      <ul className="divide-y divide-line rounded-2xl border border-line bg-white text-sm">
        {d.rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 p-4">
            <div className="min-w-0"><p className="flex flex-wrap items-center gap-2 font-semibold text-ink">{r.person} <span className="font-normal text-muted">{r.code}</span><Badge status={r.status} /></p><p className="text-ink">{KIND[r.kind]}</p><Facts l={r} /></div>
            <button type="button" className={plainBtn} aria-label={`Open the ${KIND[r.kind].toLowerCase()} of ${r.person}`} onClick={() => setOpen(r.id)}>{r.status === "REQUESTED" && !r.mine ? "Decide" : "Open"}</button>
          </li>
        ))}
        {!d.rows.length && <li className="px-4 py-12 text-center text-muted">{q ? "Nothing found. Change the search." : show === "WAITING" ? "No request waits for a decision." : "Nothing here."}</li>}
      </ul>
      {d.cut && <p className="text-sm text-muted">Only the newest are shown. Search for a name to see the others.</p>}
      {l && <Panel side title={`${KIND[l.kind]} of ${l.person}`} onClose={close}>
        <div className="space-y-5 text-sm">
          <Facts l={l} />
          {l.mine ? <p className="rounded-xl bg-amber-50 p-3 text-amber-900">This is yours. Another admin must decide and change it.</p>
            : l.status === "REQUESTED" ? <Decide orgSlug={orgSlug} l={l} {...d.months} onDone={close} /> : (l.status === "ACTIVE" || l.status === "PAUSED") && <Change orgSlug={orgSlug} l={l} {...d.months} onDone={close} />}
          <Plan l={l} />
        </div>
      </Panel>}
    </div>
  )
}

type Form = { orgSlug: string; l: LoanView; first: string; last: string; onDone: () => void }
function Decide({ orgSlug, l, first, last, onDone }: Form) {
  const { pending, message, run } = useRun(), loan = l.kind === "LOAN"
  const [v, setV] = useState({ amount: whole(l.principal), count: String(l.count), rate: "0", start: l.start && l.start >= first ? l.start : first, note: "" }), set = (c: Partial<typeof v>) => setV({ ...v, ...c })
  const decide = (approve: boolean) => run(() => (loan ? decideLoan : decideAdvance)(orgSlug, approve ? { approve, loanId: l.id, amount: clean(v.amount), instalments: Number(v.count), rate: v.rate.trim(), start: v.start, note: v.note || undefined } : { approve, loanId: l.id, note: v.note }), onDone)
  return (
    <form className="space-y-4 rounded-2xl border border-line p-4" onSubmit={(e) => { e.preventDefault(); decide(true) }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Money label="Amount (₹)" value={v.amount} onChange={(amount) => set({ amount })} />
        <MonthField label="First instalment" value={v.start} first={first} last={last} onChange={(start) => set({ start })} />
        {loan && <><Count value={v.count} onChange={(count) => set({ count })} /><Rate value={v.rate} onChange={(rate) => set({ rate })} /></>}
      </div>
      <Reason optional label="Note for the person, needed when you reject" value={v.note} onChange={(note) => set({ note })} />
      <p className="text-muted">Payroll does not pay the money out. Pay it from the bank after you approve. Payroll takes it back.</p>
      <RunMessage message={message} onlyErrors />
      <div className="flex flex-wrap justify-end gap-2"><button type="button" disabled={pending} className={plainBtn} onClick={() => decide(false)}>Reject</button><button type="submit" disabled={pending} className={mainBtn}>{pending ? "Saving…" : "Approve"}</button></div>
    </form>
  )
}

const CHANGES = { PAUSE: ["Pause", "Payroll takes nothing until somebody starts it again."], RESUME: ["Start again", "What is left is spread over the same number of instalments."], REPAY: ["Money was paid back", "The person paid outside the salary, for example by bank transfer. The rest is spread over the same months."], NEW_TERMS: ["New terms", "What is left gets a new plan."] } as const
function Change({ orgSlug, l, first, last, onDone }: Form) {
  const { pending, message, run } = useRun(), choices = l.status === "PAUSED" ? (["RESUME", "REPAY", "NEW_TERMS"] as const) : (["REPAY", "PAUSE", "NEW_TERMS"] as const)
  const [change, setChange] = useState<keyof typeof CHANGES | null>(null), [v, setV] = useState({ amount: "", count: String(Math.max(1, l.left)), rate: l.rate, start: first, reason: "" }), set = (c: Partial<typeof v>) => setV({ ...v, ...c })
  const plan = change === "RESUME" || change === "NEW_TERMS"
  return (
    <div>
      <div className="flex flex-wrap gap-2">{choices.map((c) => <button key={c} type="button" aria-pressed={c === change} className={cn(plainBtn, c === change && "border-brand bg-brand-tint text-brand-dark")} onClick={() => setChange(c)}>{CHANGES[c][0]}</button>)}</div>
      {change && (
        <form className="mt-3 space-y-4 rounded-2xl border border-line p-4" onSubmit={(e) => { e.preventDefault(); run(() => changeLoan(orgSlug, { change, loanId: l.id, reason: v.reason, amount: clean(v.amount), instalments: Number(v.count), rate: v.rate.trim(), start: v.start }), onDone) }}>
          <p className="text-muted">{CHANGES[change][1]}{plan && l.rate !== "0" ? " The interest of the months in between is added to the first instalment." : ""}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {change === "REPAY" && <div><Money label="Amount (₹)" value={v.amount} onChange={(amount) => set({ amount })} /><button type="button" className="mt-1 text-[13px] font-semibold text-brand hover:underline" onClick={() => set({ amount: whole(l.owed) })}>Everything: {rupees(l.owed)}</button></div>}
            {plan && <MonthField label="First instalment" value={v.start} first={first} last={last} onChange={(start) => set({ start })} />}
            {change === "NEW_TERMS" && <><Count value={v.count} onChange={(count) => set({ count })} />{l.kind === "LOAN" && <Rate value={v.rate} onChange={(rate) => set({ rate })} />}</>}
          </div>
          <Reason value={v.reason} onChange={(reason) => set({ reason })} />
          <RunMessage message={message} onlyErrors />
          <div className="flex justify-end"><button type="submit" disabled={pending} className={mainBtn}>{pending ? "Saving…" : "Save"}</button></div>
        </form>
      )}
    </div>
  )
}
