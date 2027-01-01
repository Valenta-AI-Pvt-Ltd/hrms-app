"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Plus } from "lucide-react"
import { useDisplay } from "@/components/display-provider"
import { Field, fieldCls, FormButtons, mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { rupees } from "@/lib/payroll/format"
import { cn } from "@/lib/utils"
import { saveBankAccount } from "@/server/actions/payroll/payments"
import type { Payments } from "@/server/payroll/payments"

export const Pill = ({ tone, children }: { tone: "good" | "wait" | "info" | "bad" | "plain"; children: React.ReactNode }) =>
  <span className={cn("whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold", { good: "bg-emerald-100 text-emerald-900", wait: "bg-amber-100 text-amber-900", info: "bg-brand-tint text-brand-dark", bad: "bg-red-100 text-red-800", plain: "bg-page text-muted" }[tone])}>{children}</span>

type RunRow = Payments["runs"][number]
function state(r: RunRow): [Parameters<typeof Pill>[0]["tone"], string] {
  if (!r.people) return ["plain", "Nothing to pay"]
  if (r.paidPeople === r.people) return ["good", "Paid"]
  if (r.toRelease) return ["wait", "Waits for release"]
  if (r.atBank) return ["info", "At the bank"]
  return r.paidPeople ? ["wait", "Partly paid"] : ["plain", "Not paid"]
}

export function PaymentList({ orgSlug, data: d, superAdmin }: { orgSlug: string; data: Payments; superAdmin: boolean }) {
  const router = useRouter(), show = useDisplay(), { pending, message, run } = useRun(), [adding, setAdding] = useState(false)
  return (
    <div className="space-y-6">
      {d.sandbox && <p className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">This is a sandbox, so payments cannot be made here.</p>}
      <ul className="divide-y divide-line rounded-2xl border border-line bg-white text-sm">
        {d.runs.map((r) => {
          const [tone, label] = state(r)
          return (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-4">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 font-semibold text-ink">{r.title}{r.settlement && <span className="font-normal text-muted">Final settlement of {r.settlement}</span>}<Pill tone={tone}>{label}</Pill></p>
                <p className="text-muted">Pay day {show.day(r.payDate)}, {r.paidPeople} of {r.people} {r.people === 1 ? "person" : "people"} paid</p>
              </div>
              <div className="flex items-center gap-4"><p className="text-right tabular-nums"><span className="block font-semibold text-ink">{rupees(r.net)}</span><span className="text-xs text-muted">{rupees(r.paid)} paid</span></p><Link href={`/${orgSlug}/payroll/payments/${r.id}`} className={plainBtn} aria-label={`Open the payment of ${r.title}${r.settlement ? `, ${r.settlement}` : ""}`}>Open</Link></div>
            </li>
          )
        })}
        {!d.runs.length && <li className="px-4 py-12 text-center text-muted">Nothing to pay yet. A payroll appears here once it is locked.</li>}
      </ul>
      <section className="rounded-2xl border border-line bg-white p-4 text-sm sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="text-lg font-semibold text-ink">Bank accounts of the company</h2><p className="text-muted">The account that salaries are paid from. {superAdmin ? "To change an account, add a new one and stop using the old one." : "Only a Super Admin can change this."}</p></div>
          {superAdmin && !d.sandbox && <button type="button" className={mainBtn} onClick={() => setAdding(true)}><Plus aria-hidden /> Add account</button>}
        </div>
        <ul className="mt-3 divide-y divide-line">
          {d.accounts.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <p className="flex flex-wrap items-center gap-2"><span className="font-semibold text-ink">{a.name}</span> <span className="text-muted">••••{a.last4}, file: {a.format}</span>{!a.active && <Pill tone="plain">Not used</Pill>}</p>
              {superAdmin && !d.sandbox && <button type="button" disabled={pending} className={plainBtn} aria-label={`${a.active ? "Stop using" : "Use"} ${a.name}`} onClick={() => run(() => saveBankAccount(orgSlug, { change: "USE", id: a.id, active: !a.active }), () => router.refresh())}>{a.active ? "Stop using" : "Use again"}</button>}
            </li>
          ))}
          {!d.accounts.length && <li className="py-3 text-muted">No account yet.</li>}
        </ul>
        <RunMessage message={message} />
      </section>
      {adding && <AddAccount orgSlug={orgSlug} onClose={() => setAdding(false)} />}
    </div>
  )
}

function AddAccount({ orgSlug, onClose }: { orgSlug: string; onClose: () => void }) {
  const router = useRouter(), { pending, message, run } = useRun(), [a, setA] = useState({ name: "", holder: "", accountNumber: "", ifsc: "" })
  const input = (k: keyof typeof a, label: string, more: React.InputHTMLAttributes<HTMLInputElement> = {}) => <Field label={label}><input required autoComplete="off" value={a[k]} onChange={(e) => setA({ ...a, [k]: e.target.value })} className={fieldCls} {...more} /></Field>
  return (
    <Panel title="Add a bank account" busy={pending} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => saveBankAccount(orgSlug, { change: "ADD", ...a }), () => { onClose(); router.refresh() }) }}>
        {input("name", "Short name", { maxLength: 60, placeholder: "HDFC salary account" })}
        {input("holder", "Name of the company at the bank", { maxLength: 120 })}
        {input("accountNumber", "Account number", { maxLength: 40 })}
        {input("ifsc", "IFSC code", { maxLength: 15, placeholder: "HDFC0001234" })}
        <p className="text-[13px] text-muted">The number is stored encrypted. Pages show only the last 4 characters.</p>
        <RunMessage message={message} onlyErrors />
        <FormButtons pending={pending} label="Add account" onClose={onClose} />
      </form>
    </Panel>
  )
}
