"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, Check, Download, Trash2 } from "lucide-react"
import { useDisplay } from "@/components/display-provider"
import { Field, fieldCls, FormButtons, mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { rupees } from "@/lib/payroll/format"
import { createBatch, holdSalary, recordResult, releaseBatch, removeBatch } from "@/server/actions/payroll/payments"
import type { Payment } from "@/server/payroll/payments"
import { Pill } from "./payments"
import { useDownload } from "./use-download"

type Batch = Payment["batches"][number]
type Item = Batch["items"][number]
type Open = Payment["open"][number]
const card = "rounded-2xl border border-line bg-white p-4 text-sm sm:p-5"
const count = (n: number) => `${n} ${n === 1 ? "person" : "people"}`
const FEW = 100

export function PaymentRun({ orgSlug, data: d }: { orgSlug: string; data: Payment }) {
  const router = useRouter(), show = useDisplay(), { pending, message, run } = useRun(), [accountId, setAccount] = useState(d.accounts[0]?.id ?? ""), [hold, setHold] = useState<Open | null>(null), [q, setQ] = useState("")
  const word = q.trim().toLowerCase(), list = d.open.filter((p) => `${p.name} ${p.code}`.toLowerCase().includes(word))
  return (
    <div className="space-y-4">
      <Link href={`/${orgSlug}/payroll/payments`} className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink"><ArrowLeft className="h-4 w-4" aria-hidden /> All payments</Link>
      {d.paid && <p className="flex items-center gap-2 rounded-2xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-900"><Check className="h-4 w-4" aria-hidden /> Everybody is paid.</p>}
      {d.open.length > 0 && (
        <section className={card}>
          <h2 className="text-lg font-semibold text-ink">Not in a payment yet</h2>
          <p className="text-muted">{count(d.ready.people)} can be paid, {rupees(d.ready.total)} in all. Pay day is {show.day(d.payDate)}.</p>
          {d.sandbox ? <p className="mt-3 text-amber-900">This is a sandbox, so payments cannot be made here.</p>
            : !d.accounts.length ? <p className="mt-3 text-ink">First a Super Admin must add the bank account of the company, under <Link href={`/${orgSlug}/payroll/payments`} className="underline">Payments</Link>.</p>
            : d.ready.people > 0 && (
              <form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); run(() => createBatch(orgSlug, { runId: d.runId, bankAccountId: accountId }), () => router.refresh()) }}>
                <div className="w-full max-w-xs"><Field label="Pay from"><select value={accountId} onChange={(e) => setAccount(e.target.value)} className={fieldCls}>{d.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}, ••••{a.last4}</option>)}</select></Field></div>
                <button type="submit" disabled={pending} className={`${mainBtn} h-10`}>{pending ? "Working…" : `Make a payment for ${count(d.ready.people)}`}</button>
              </form>
            )}
          {d.open.length > 10 && <input type="search" aria-label="Search by name or code" placeholder="Name or code" value={q} onChange={(e) => setQ(e.target.value)} className={`${fieldCls} mt-4 max-w-xs`} />}
          <ul className="mt-3 divide-y divide-line">
            {list.slice(0, FEW).map((p) => (
              <li key={p.runEmployeeId} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
                <div className="min-w-0"><p className="font-semibold text-ink">{p.name} <span className="font-normal text-muted">{p.code}{p.last4 ? `, ••••${p.last4}` : ""}</span></p>
                  {p.why && <p className="text-amber-900">{p.why}</p>}{p.failed && <p className="text-red-700">The last payment failed: {p.failed}</p>}</div>
                <div className="flex items-center gap-3"><span className="font-semibold tabular-nums text-ink">{rupees(p.amount)}</span>
                  {p.mine ? <span className="text-xs text-muted">Yours</span> : p.held !== null
                    ? <button type="button" disabled={pending} className={plainBtn} aria-label={`Let the salary of ${p.name} be paid`} onClick={() => run(() => holdSalary(orgSlug, { hold: false, runEmployeeId: p.runEmployeeId }), () => router.refresh())}>End the hold</button>
                    : <button type="button" className={plainBtn} aria-label={`Hold the salary of ${p.name}`} onClick={() => setHold(p)}>Hold</button>}</div>
              </li>
            ))}
          </ul>
          {list.length > FEW && <p className="pt-2 text-muted">{list.length - FEW} more. Search for a name to see them.</p>}
        </section>
      )}
      <RunMessage message={message} />
      {d.batches.map((b, i) => <BatchCard key={b.id} orgSlug={orgSlug} b={b} n={d.batches.length - i} />)}
      {!d.open.length && !d.batches.length && <p className={`${card} py-12 text-center text-muted`}>There is nothing to pay in this payroll.</p>}
      {hold && <Reason title={`Hold the salary of ${hold.name}`} about="The salary is left out of payments until you end the hold." button="Hold" onClose={() => setHold(null)} act={(reason) => holdSalary(orgSlug, { hold: true, runEmployeeId: hold.runEmployeeId, reason })} />}
    </div>
  )
}

const STATE = { DRAFT: ["wait", "Waits for release"], RELEASED: ["info", "Released, result open"], COMPLETED: ["good", "Result recorded"], CANCELLED: ["plain", "Cancelled"] } as const
const ITEM = { PENDING: ["plain", "Open"], PAID: ["good", "Paid"], FAILED: ["bad", "Not paid"], CANCELLED: ["plain", "Cancelled"] } as const

function BatchCard({ orgSlug, b, n }: { orgSlug: string; b: Batch; n: number }) {
  const router = useRouter(), show = useDisplay(), { pending, message, run } = useRun(), file = useDownload(), [open, setOpen] = useState<"release" | "remove" | "result" | null>(null), [change, setChange] = useState<Item | null>(null)
  const fresh = b.items.filter((i) => i.account === "CHANGED").length, first = b.items.filter((i) => i.account === "FIRST").length, close = () => setOpen(null)
  return (
    <section className={card} aria-label={`Payment ${n}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex flex-wrap items-center gap-2 font-semibold text-ink">Payment {n} <Pill tone={STATE[b.status][0]}>{STATE[b.status][1]}</Pill></h2>
          <p className="mt-1 text-lg font-semibold tabular-nums text-ink">{rupees(b.total)} <span className="text-sm font-normal text-muted">for {count(b.people)}, from {b.account}</span></p>
          <p className="text-muted">Made by {b.createdBy}, {show.dateTime(b.createdAt)}{b.releasedBy && b.releasedAt && <>. Released by {b.releasedBy}, {show.dateTime(b.releasedAt)}</>}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {b.status === "DRAFT" && <><button type="button" className={plainBtn} onClick={() => setOpen("remove")}><Trash2 aria-hidden /> Remove</button>{b.mayRelease && <button type="button" className={mainBtn} onClick={() => setOpen("release")}><Check aria-hidden /> Release</button>}</>}
          {b.status === "RELEASED" && <><button type="button" disabled={file.busy} className={b.downloads ? plainBtn : mainBtn} onClick={() => file.get(`/api/payroll/payments/${b.id}?orgSlug=${orgSlug}`, () => router.refresh())}><Download aria-hidden /> Download the bank file</button><button type="button" className={b.downloads ? mainBtn : plainBtn} onClick={() => setOpen("result")}>Record the result</button></>}
        </div>
      </div>
      {b.status === "DRAFT" && !b.mayRelease && <p className="mt-3 text-muted">A Super Admin must release it, but not the person who made it.</p>}
      {b.status === "DRAFT" && fresh > 0 && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-amber-900">{count(fresh)} {fresh === 1 ? "has" : "have"} another bank account than last time. Ask {fresh === 1 ? "this person" : "them"} by phone before you release.</p>}
      {b.status === "DRAFT" && first > 0 && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-amber-900">{first === 1 ? "One person is" : `${first} people are`} paid from here for the first time. Compare the account numbers with a document of the bank before you release.</p>}
      {b.status === "RELEASED" && b.downloads > 0 && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-amber-900">The file was downloaded {b.downloads === 1 ? "once" : `${b.downloads} times`}. Give it to the bank only once.</p>}
      {b.onePerson && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-amber-900">One person made and released this payment. The payroll settings allow this.</p>}
      <RunMessage message={file.error ? { ok: false, text: file.error } : b.status === "COMPLETED" && message?.ok ? null : message} />
      <details className="mt-3" open={b.items.length < 11}>
        <summary className="cursor-pointer font-semibold text-ink">People</summary>
        <ul className="mt-1 divide-y divide-line">{b.items.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-2.5">
            <div className="min-w-0"><p className="flex flex-wrap items-center gap-2 text-ink">{i.name} <span className="text-muted">{i.code}, ••••{i.last4}</span>{i.account === "CHANGED" && <Pill tone="wait">New account</Pill>}{i.account === "FIRST" && b.status === "DRAFT" && <Pill tone="plain">First payment</Pill>}{b.status !== "DRAFT" && <Pill tone={ITEM[i.status][0]}>{ITEM[i.status][1]}</Pill>}</p>
              {(i.status === "PAID" ? i.reference : i.reason) && <p className="text-muted">{i.status === "PAID" ? `Reference ${i.reference}` : i.reason}</p>}</div>
            <div className="flex items-center gap-3"><span className="tabular-nums text-ink">{rupees(i.amount)}</span>{b.status === "COMPLETED" && <button type="button" className={plainBtn} aria-label={`Correct the result of ${i.name}`} onClick={() => setChange(i)}>Correct</button>}</div>
          </li>
        ))}</ul>
      </details>
      {(open === "release" || open === "remove") && (
        <Panel title={open === "release" ? "Release this payment" : "Remove this payment"} busy={pending} onClose={close}>
          <form className="space-y-4 text-sm" onSubmit={(e) => { e.preventDefault(); run(() => (open === "release" ? releaseBatch : removeBatch)(orgSlug, { batchId: b.id }), () => { close(); router.refresh() }) }}>
            <dl className="grid grid-cols-2 gap-4 rounded-xl bg-page p-4">{[["People", String(b.people)], ["Total", rupees(b.total)]].map(([k, v]) => <div key={k}><dt className="text-[13px] text-muted">{k}</dt><dd className="text-lg font-semibold tabular-nums text-ink">{v}</dd></div>)}</dl>
            <p className="text-muted">{open === "release" ? "After this the bank file can be downloaded, and the payment cannot be removed any more. This app does not send money itself." : "Its people can then be in a new payment."}</p>
            <RunMessage message={message} onlyErrors />
            <FormButtons pending={pending} label={open === "release" ? "Release" : "Remove"} onClose={close} />
          </form>
        </Panel>
      )}
      {open === "result" && <Result orgSlug={orgSlug} b={b} onClose={close} />}
      {change && (change.status === "PAID"
        ? <Reason title={`${change.name} was not paid`} about="Use this when the bank sent the money back. The person can then be in a new payment." button="Record as not paid" onClose={() => setChange(null)} act={(reason) => recordResult(orgSlug, { kind: "FAILED", batchId: b.id, itemId: change.id, reason })} />
        : <Reason title={`${change.name} was paid`} label="Reference of the bank" about="Use this only when the bank confirms that this payment arrived." button="Record as paid" onClose={() => setChange(null)} act={(reference) => recordResult(orgSlug, { kind: "PAID", batchId: b.id, itemId: change.id, reference })} />)}
    </section>
  )
}

function Reason({ title, about, button, label = "Reason", act, onClose }: { title: string; about: string; button: string; label?: string; act: (text: string) => Promise<{ ok: boolean; message: string }>; onClose: () => void }) {
  const router = useRouter(), { pending, message, run } = useRun(), [text, setText] = useState("")
  return (
    <Panel title={title} busy={pending} onClose={onClose}>
      <form className="space-y-4 text-sm" onSubmit={(e) => { e.preventDefault(); run(() => act(text), () => { onClose(); router.refresh() }) }}>
        <p className="text-muted">{about}</p>
        <Field label={label}><input required minLength={3} maxLength={label === "Reason" ? 300 : 60} value={text} onChange={(e) => setText(e.target.value)} className={fieldCls} /></Field>
        <RunMessage message={message} onlyErrors />
        <FormButtons pending={pending} label={button} onClose={onClose} />
      </form>
    </Panel>
  )
}

function Result({ orgSlug, b, onClose }: { orgSlug: string; b: Batch; onClose: () => void }) {
  const router = useRouter(), { pending, message, run } = useRun(), [reference, setReference] = useState(""), [failed, setFailed] = useState<Record<string, string>>({}), [q, setQ] = useState("")
  const open = b.items.filter((i) => i.status === "PENDING"), bad = Object.keys(failed).length, seen = open.filter((i) => i.id in failed || `${i.name} ${i.code}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, FEW)
  const toggle = (id: string) => { const next = { ...failed }; if (id in next) delete next[id]; else next[id] = ""; setFailed(next) }
  return (
    <Panel title="Record the result of the bank" busy={pending} onClose={onClose} wide>
      <form className="space-y-4 text-sm" onSubmit={(e) => { e.preventDefault(); run(() => recordResult(orgSlug, { kind: "ALL", batchId: b.id, reference, failed: Object.entries(failed).map(([itemId, reason]) => ({ itemId, reason })) }), () => { onClose(); router.refresh() }) }}>
        <Field label="Reference of the bank"><input required minLength={3} maxLength={60} value={reference} onChange={(e) => setReference(e.target.value)} className={`${fieldCls} block max-w-sm`} /></Field>
        <p className="text-muted">Tick only the people whose payment failed. Everybody else is recorded as paid.</p>
        {open.length > 10 && <input type="search" aria-label="Search by name or code" placeholder="Name or code" value={q} onChange={(e) => setQ(e.target.value)} className={`${fieldCls} max-w-xs`} />}
        <ul className="divide-y divide-line rounded-xl border border-line">{seen.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3">
            <label className="mr-auto flex items-center gap-2 text-ink"><input type="checkbox" checked={i.id in failed} onChange={() => toggle(i.id)} /> {i.name} <span className="text-muted">{rupees(i.amount)}</span></label>
            {i.id in failed && <input required minLength={3} maxLength={300} aria-label={`Why the payment of ${i.name} failed`} placeholder="Why it failed" value={failed[i.id]} onChange={(e) => setFailed({ ...failed, [i.id]: e.target.value })} className={`${fieldCls} mt-0 w-full sm:w-72`} />}
          </li>
        ))}</ul>
        <RunMessage message={message} onlyErrors />
        <FormButtons pending={pending} label={`Record ${open.length - bad} paid${bad ? `, ${bad} not paid` : ""}`} onClose={onClose} />
      </form>
    </Panel>
  )
}
