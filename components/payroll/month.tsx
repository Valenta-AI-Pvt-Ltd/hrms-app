"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Calendar, Lock, LockOpen, Plus, Search, Upload } from "lucide-react"
import { Field, fieldCls, FormButtons, mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { useDisplay } from "@/components/display-provider"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { rupees } from "@/lib/payroll/format"
import { cn } from "@/lib/utils"
import { addOneTimeComponents, closePayrollInputs, importPayrollInputs, openPayrollMonth, removePayrollInput, savePayrollInput } from "@/server/actions/payroll/months"
import type { MonthImportLine, MonthInputs, MonthRow } from "@/server/payroll/months"
import { ImportPanel } from "./import-panel"
import { MonthDates, MonthTabs, StateChip } from "./months"

type Filter = { q: string; show: string }
type Entry = MonthRow["inputs"][number]
type Editing = { person: MonthRow | null; entry: Entry | null }
const box = "h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm text-ink"
const days = (n: number) => `${n} ${n === 1 || n === 0.5 ? "day" : "days"}`
const TEMPLATE = "Employee code,Component,Amount,Hours,Reason\r\nE001,Bonus,25000,,Yearly bonus\r\nE002,Overtime,,7.5,Work on Sunday\r\n"

export function PayrollMonth({ orgSlug, data, filter, admin }: { orgSlug: string; data: MonthInputs; filter: Filter; admin: boolean }) {
  const router = useRouter(), show = useDisplay(), { pending, message, run } = useRun()
  const [editing, setEditing] = useState<Editing | null>(null), [open, setOpen] = useState<"import" | "dates" | "reopen" | null>(null)
  const { period: p, totals: t } = data, may = admin && p.state === "OPEN"
  const go = (change: Partial<Filter & { page: string }>) => {
    const q = new URLSearchParams(Object.entries({ ...filter, ...change }).filter(([, v]) => v))
    return `/${orgSlug}/payroll/months/${p.month}${q.size ? `?${q}` : ""}`
  }
  const done = () => router.refresh()
  const close = () => { if (window.confirm(`Close the inputs of ${p.name}? Nobody can add or change inputs or loss of pay after that.`)) run(() => closePayrollInputs(orgSlug, { periodId: p.id, closed: true }), done) }
  const remove = (r: MonthRow, i: Entry) => { const reason = window.prompt(`Why do you remove ${i.name} of ${r.name}?`, ""); if (reason !== null) run(() => removePayrollInput(orgSlug, { inputId: i.id, reason }), done) }
  const facts: [string, string, string?][] = [
    ["People", String(t.people)],
    ...(t.earnings !== null ? [["One-time pay", rupees(t.earnings), t.hours !== "0" ? `and ${t.hours} hours of overtime` : undefined] as [string, string, string?], ["Deductions", rupees(t.deductions!)] as [string, string], ...(t.reimbursements !== "0.00" ? [["Costs paid back", rupees(t.reimbursements!)] as [string, string]] : [])] : [["Inputs", String(t.inputs)] as [string, string]]),
    ["Loss of pay", days(t.unpaidDays), t.unpaidPeople ? `for ${t.unpaidPeople} ${t.unpaidPeople === 1 ? "person" : "people"}` : undefined],
    ["To solve", String(t.problems), t.problems ? "before the payroll" : undefined],
  ]
  return (
    <div className="space-y-3">
      <MonthTabs orgSlug={orgSlug} month={p.month} page="inputs" />
      <section className="rounded-2xl border border-line bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <StateChip state={p.state} />
          <span className="text-muted">Cut-off {show.day(p.cutoffDate)}</span><span className="text-muted">Pay day {show.day(p.payDate)}</span>
          {admin && (
            <div className="flex flex-wrap gap-2 sm:ml-auto">
              {(p.state === "OPEN" || p.state === "PAST_CUTOFF") && <button type="button" className={plainBtn} onClick={() => setOpen("dates")}><Calendar aria-hidden /> Change dates</button>}
              {(p.state === "OPEN" || p.state === "PAST_CUTOFF") && <button type="button" disabled={pending} className={plainBtn} onClick={close}><Lock aria-hidden /> Close inputs</button>}
              {p.state === "CLOSED" && <button type="button" className={plainBtn} onClick={() => setOpen("reopen")}><LockOpen aria-hidden /> Open again</button>}
            </div>
          )}
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4 sm:flex sm:flex-wrap sm:gap-x-12">
          {facts.map(([k, v, more]) => <div key={k}><dt className="text-[13px] text-muted">{k}</dt><dd className="text-xl font-semibold tabular-nums text-ink">{v}</dd>{more && <dd className="text-xs text-muted">{more}</dd>}</div>)}
        </dl>
      </section>
      {p.state === "PAST_CUTOFF" && admin && <p className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">New inputs belong in the next month. To add one here, move the cut-off date.</p>}
      {t.outside > 0 && <p className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{t.outside} {t.outside === 1 ? "input belongs" : "inputs belong"} to people who no longer work in this month. Check their joining and leaving dates.</p>}

      <div className="flex flex-wrap items-center gap-2">
        <form className="relative min-w-52 flex-1 sm:max-w-xs" onSubmit={(e) => { e.preventDefault(); router.push(go({ q: String(new FormData(e.currentTarget).get("q") ?? "").trim() })) }}>
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" aria-hidden />
          <input name="q" key={filter.q} defaultValue={filter.q} aria-label="Search by name or code" placeholder="Name or code, then Enter" className={`${box} w-full pl-9`} />
        </form>
        <select aria-label="Which people" value={filter.show} onChange={(e) => router.push(go({ show: e.target.value }))} className={box}>
          <option value="">Everybody</option><option value="INPUTS">With one-time pay or deductions</option><option value="UNPAID">With loss of pay ({t.unpaidPeople})</option><option value="PROBLEMS">With something to solve ({t.problems})</option>
        </select>
        {may && (data.noComponents
          ? <button type="button" disabled={pending} onClick={() => run(() => addOneTimeComponents(orgSlug), done)} className={`${mainBtn} sm:ml-auto`}><Plus aria-hidden /> Add Bonus, Incentive, Overtime and Other deduction</button>
          : <div className="flex flex-wrap gap-2 sm:ml-auto"><button type="button" onClick={() => setOpen("import")} className={plainBtn}><Upload aria-hidden /> Import from a file</button><button type="button" onClick={() => setEditing({ person: null, entry: null })} className={mainBtn}><Plus aria-hidden /> Add input</button></div>)}
      </div>
      <RunMessage message={message} />

      <div className="relative overflow-x-auto rounded-2xl border border-line bg-white">
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead className="border-b border-line bg-page text-[13px] text-muted"><tr><th className="px-4 py-3 font-semibold">Person</th><th className="px-3 py-3 font-semibold">One-time pay and deductions</th><th className="px-3 py-3 font-semibold">Loss of pay</th><th className="px-3 py-3 font-semibold">To know</th><th className="px-3 py-3"><span className="sr-only">Actions</span></th></tr></thead>
          <tbody className="divide-y divide-line">
            {data.rows.map((r) => (
              <tr key={r.id} className="align-top">
                <td className="px-4 py-3"><p className="font-semibold text-ink">{r.name}</p><p className="text-xs text-muted">{r.code}{r.department ? ` · ${r.department}` : ""}</p></td>
                <td className="px-3 py-3">
                  <ul className="space-y-2">
                    {r.inputs.map((i) => (
                      <li key={i.id}>
                        <p className="text-ink">{i.name} {i.hours ? <b className="tabular-nums">{i.hours} hours</b> : i.amount && <b className={cn("tabular-nums", i.kind === "DEDUCTION" && "text-red-700")}>{i.kind === "DEDUCTION" ? "− " : ""}{rupees(i.amount)}</b>}</p>
                        {i.note && <p className="text-xs text-muted">{i.note}</p>}
                        {may && !r.self && i.fromClaim && <p className="text-[13px] font-semibold"><button type="button" disabled={pending} className="text-muted hover:underline disabled:opacity-60" aria-label={`Take ${i.name} of ${r.name} out of this month`} onClick={() => remove(r, i)}>Take out of this month</button></p>}
                        {may && !r.self && i.editable && <p className="flex gap-3 text-[13px] font-semibold"><button type="button" className="text-brand hover:underline" aria-label={`Change ${i.name} of ${r.name}`} onClick={() => setEditing({ person: r, entry: i })}>Change</button><button type="button" disabled={pending} className="text-muted hover:underline disabled:opacity-60" aria-label={`Remove ${i.name} of ${r.name}`} onClick={() => remove(r, i)}>Remove</button></p>}
                      </li>
                    ))}
                  </ul>
                </td>
                <td className="whitespace-nowrap px-3 py-3 tabular-nums">{r.unpaid ? <span className="font-semibold text-ink">{days(r.unpaid)}</span> : <span className="text-muted">None</span>}</td>
                <td className="px-3 py-3"><ul className="space-y-0.5">{r.notes.map((n) => <li key={n.text + n.day} className={n.problem ? "font-semibold text-amber-800" : "text-muted"}>{n.text}{n.day ? ` ${show.day(n.day)}` : ""}</li>)}</ul></td>
                <td className="px-3 py-3 text-right">{may && !data.noComponents && (r.self ? <span className="text-xs text-muted">Yourself</span> : <button type="button" className={plainBtn} aria-label={`Add an input for ${r.name}`} onClick={() => setEditing({ person: r, entry: null })}>Add</button>)}</td>
              </tr>
            ))}
            {!data.rows.length && <tr><td colSpan={5} className="px-4 py-12 text-center text-muted">Nobody here. Change the search or the filter.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
        <span>{data.found} {data.found === 1 ? "person" : "people"}. Loss of pay comes from leave and attendance. <Link className="font-semibold text-brand underline" href={`/${orgSlug}/leave/loss-of-pay?month=${p.month}`}>See or correct the days</Link></span>
        {data.pages > 1 && (
          <nav aria-label="Pages" className="flex items-center gap-2">
            {data.page > 1 && <Link className={plainBtn} href={go({ page: String(data.page - 1) })}>Back</Link>}
            <span>Page {data.page} of {data.pages}</span>
            {data.page < data.pages && <Link className={plainBtn} href={go({ page: String(data.page + 1) })}>Next</Link>}
          </nav>
        )}
      </div>

      {editing && <InputForm orgSlug={orgSlug} data={data} {...editing} onClose={() => { setEditing(null); done() }} />}
      {(open === "dates" || open === "reopen") && <Dates orgSlug={orgSlug} period={p} today={data.today} reopen={open === "reopen"} onClose={() => { setOpen(null); done() }} />}
      {open === "import" && (
        <ImportPanel<MonthImportLine>
          title={`Import inputs of ${p.name}`} template={{ name: "payroll-inputs-template.csv", text: TEMPLATE }} fields={["employeecode", "component", "amount", "hours", "reason"]} onClose={() => { setOpen(null); done() }}
          about={`One line for each input: employee code, component, an amount or hours, and the reason. Components: ${data.components.map((c) => c.name).join(", ")}. Only Overtime takes hours.`}
          send={(rows, dryRun) => importPayrollInputs(orgSlug, { periodId: p.id, rows, dryRun })} saveLabel={(n) => `Save ${n} ${n === 1 ? "input" : "inputs"}`}
          table={(lines) => (
            <table className="w-full min-w-[480px] text-left">
              <thead className="sticky top-0 bg-page text-[13px] text-muted"><tr><th className="px-3 py-2">Person</th><th className="px-3 py-2">Component</th><th className="px-3 py-2 text-right">Amount or hours</th></tr></thead>
              <tbody className="divide-y divide-line">{lines.map((l) => <tr key={l.row}><td className="px-3 py-2">{l.name}</td><td className="px-3 py-2">{l.component}</td><td className="px-3 py-2 text-right font-semibold tabular-nums">{l.hours ? `${l.hours} hours` : `${l.deduction ? "− " : ""}${rupees(l.amount!)}`}</td></tr>)}</tbody>
            </table>
          )}
        />
      )}
    </div>
  )
}

function InputForm({ orgSlug, data, person, entry, onClose }: Editing & { orgSlug: string; data: MonthInputs; onClose: () => void }) {
  const { pending, message, run } = useRun()
  const [who, setWho] = useState(person?.id ?? ""), [componentId, setComponent] = useState(entry?.componentId ?? data.components[0]?.id ?? "")
  const [byHours, setByHours] = useState(!!entry?.hours), [value, setValue] = useState(entry?.hours ?? entry?.amount ?? ""), [note, setNote] = useState(entry?.note ?? "")
  const c = data.components.find((x) => x.id === componentId), hours = byHours && !!c?.takesHours
  const save = () => savePayrollInput(orgSlug, { periodId: data.period.id, inputId: entry?.id, employeeId: who, componentId, [hours ? "hours" : "amount"]: value.replace(/[,\s₹]/g, ""), note })
  return (
    <Panel title={entry ? `Change ${entry.name}` : `Add an input for ${data.period.name}`} busy={pending} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(save, onClose) }}>
        {person ? <p className="text-sm text-ink"><b>{person.name}</b> <span className="text-muted">{person.code}</span></p>
          : <Field label="Person"><select required value={who} onChange={(e) => setWho(e.target.value)} className={fieldCls}><option value="">Choose a person</option>{data.choices.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.code})</option>)}</select></Field>}
        <Field label="Component"><select value={componentId} onChange={(e) => setComponent(e.target.value)} className={fieldCls}>{data.components.map((x) => <option key={x.id} value={x.id}>{x.name}{x.kind === "DEDUCTION" ? " (taken from the salary)" : ""}</option>)}</select></Field>
        {c?.takesHours && <Field label="Enter"><select value={byHours ? "hours" : "amount"} onChange={(e) => { setByHours(e.target.value === "hours"); setValue("") }} className={fieldCls}><option value="amount">An amount</option><option value="hours">Hours</option></select></Field>}
        <Field label={hours ? "Hours" : "Amount (₹)"}><input required inputMode="decimal" autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} className={fieldCls} /></Field>
        {c?.code === "OVERTIME" && !c.takesHours && <p className="text-xs text-muted">To enter hours, a Super Admin first sets the overtime values under Payroll settings.</p>}
        <Field label="Reason"><input required minLength={3} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} className={fieldCls} /></Field>
        <RunMessage message={message} />
        <FormButtons pending={pending} label="Save" onClose={onClose} />
      </form>
    </Panel>
  )
}

function Dates({ orgSlug, period: p, today, reopen, onClose }: { orgSlug: string; period: MonthInputs["period"]; today: string; reopen: boolean; onClose: () => void }) {
  const { pending, message, run } = useRun(), [d, setD] = useState({ cutoffDate: p.cutoffDate, payDate: p.payDate })
  const save = () => reopen ? closePayrollInputs(orgSlug, { periodId: p.id, closed: false, cutoffDate: d.cutoffDate }) : openPayrollMonth(orgSlug, { month: p.month, ...d, change: true })
  return (
    <Panel title={reopen ? `Open ${p.name} again` : `Dates of ${p.name}`} busy={pending} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(save, onClose) }}>
        {reopen ? <Field label="Last day for inputs (cut-off)"><input type="date" required min={today} max={p.payDate} value={d.cutoffDate} onChange={(e) => setD({ ...d, cutoffDate: e.target.value })} className={fieldCls} /></Field> : <MonthDates month={p.month} value={d} onChange={setD} />}
        <RunMessage message={message} />
        <FormButtons pending={pending} label={reopen ? "Open again" : "Save"} onClose={onClose} />
      </form>
    </Panel>
  )
}
