"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from "lucide-react"
import { Field, fieldCls, FormButtons, mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { useDisplay } from "@/components/display-provider"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { rupees } from "@/lib/payroll/format"
import { addStandardStructure, previewStructureLines, retireSalaryStructure, savePayComponent, saveSalaryStructure } from "@/server/actions/payroll/salaries"
import type { Structures } from "@/server/payroll/structures"
import { SalaryPreview } from "./preview"
import { usePreview } from "./use-preview"

type Component = Structures["components"][number]
type Structure = Structures["structures"][number]
type Line = { componentId: string; method: "FIXED" | "PERCENT_OF_COMPONENT" | "PERCENT_OF_CTC" | "REMAINDER"; value: string; basedOnCode: string }
const KINDS = { EARNING: "Earning", DEDUCTION: "Deduction", EMPLOYER_CONTRIBUTION: "Employer's part of the CTC", REIMBURSEMENT: "Reimbursement" } as const
const METHODS = { PERCENT_OF_CTC: "Percent of CTC", PERCENT_OF_COMPONENT: "Percent of another component", FIXED: "Fixed amount a month", REMAINDER: "What is left" } as const
const card = "rounded-2xl border border-line bg-white p-4 sm:p-5"
const iconBtn = "flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-white text-muted hover:text-ink disabled:opacity-40"
const how = (l: { method: Line["method"]; value: string | null; basedOnCode: string | null }) => l.method === "REMAINDER" ? "What is left" : l.method === "FIXED" ? `${rupees(l.value ?? "0")} a month` : `${l.value}% of ${l.method === "PERCENT_OF_CTC" ? "CTC" : l.basedOnCode}`

export function StructureList({ orgSlug, data, today }: { orgSlug: string; data: Structures; today: string }) {
  const router = useRouter(), show = useDisplay(), { pending, message, run } = useRun()
  const [edit, setEdit] = useState<{ structure?: Structure } | null>(null)
  const [component, setComponent] = useState<{ item?: Component } | null>(null)
  const done = () => router.refresh()

  return (
    <div className="space-y-4">
      <RunMessage message={message} />
      {data.structures.length === 0 && <Start orgSlug={orgSlug} today={today} pending={pending} run={(d) => run(() => addStandardStructure(orgSlug, d), done)} />}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-ink">Structures</h2>
          <button type="button" className={mainBtn} disabled={!data.components.some((c) => c.active)} onClick={() => setEdit({})}><Plus aria-hidden /> Add structure</button>
        </div>
        {data.structures.map((s) => {
          const [now, ...older] = s.versions, behind = older.reduce((n, v) => n + v.people, 0)
          return (
            <article key={s.id} className={`${card} ${s.retired ? "opacity-70" : ""}`}>
              <div className="flex flex-wrap items-start gap-3">
                <div className="mr-auto">
                  <h3 className="font-semibold text-ink">{s.name}{s.retired && <span className="ml-2 rounded-full bg-page px-2 py-0.5 text-xs text-muted">Retired</span>}</h3>
                  {now && <p className="text-[13px] text-muted">Version {now.version}, from {show.day(now.from)} · {now.people} {now.people === 1 ? "person" : "people"}{behind > 0 && `, ${behind} on an older version until their next revision`}</p>}
                </div>
                {!s.retired && <button type="button" className={plainBtn} onClick={() => setEdit({ structure: s })}><Pencil aria-hidden /> New version</button>}
                <button type="button" disabled={pending} className={plainBtn} onClick={() => { if (s.retired || window.confirm(`Retire ${s.name}? Nobody can get it any more. People who have it keep their salary.`)) run(() => retireSalaryStructure(orgSlug, { structureId: s.id, retired: !s.retired }), done) }}>{s.retired ? "Use again" : "Retire"}</button>
              </div>
              {now && <ul className="mt-3 flex flex-wrap gap-2 text-[13px]">{now.lines.map((l) => <li key={l.code} className="rounded-lg bg-page px-2.5 py-1.5"><b>{l.name}</b> <span className="text-muted">{how(l)}</span></li>)}</ul>}
            </article>
          )
        })}
      </section>

      {data.components.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-ink">Components</h2>
            <button type="button" className={plainBtn} onClick={() => setComponent({})}><Plus aria-hidden /> Add component</button>
          </div>
          <div className="relative overflow-x-auto rounded-2xl border border-line bg-white">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="border-b border-line bg-page text-[13px] text-muted"><tr>{["Name", "Type", "Taxable", "Counts as wages", "Less for unpaid days", ""].map((h) => <th key={h} className="px-4 py-3 font-semibold">{h || <span className="sr-only">Actions</span>}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">
                {data.components.map((c) => (
                  <tr key={c.id} className={c.active ? "" : "opacity-60"}>
                    <td className="px-4 py-3"><p className="font-semibold text-ink">{c.name}</p><p className="text-xs text-muted">{c.code}{!c.active && " · switched off"}</p></td>
                    <td className="px-4 py-3">{KINDS[c.kind]}</td><td className="px-4 py-3">{c.taxable ? "Yes" : "No"}</td>
                    <td className="px-4 py-3">{c.wageClass === "WAGE" ? "Yes" : c.wageClass === "EXCLUDED" ? "Only above half of the pay" : "No"}</td>
                    <td className="px-4 py-3">{c.reducedByLop ? "Yes" : "No"}</td>
                    <td className="px-4 py-3 text-right"><button type="button" className={plainBtn} onClick={() => setComponent({ item: c })} aria-label={`Edit ${c.name}`}>Edit</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {edit && <Editor orgSlug={orgSlug} structure={edit.structure} components={data.components} today={today} onClose={() => { setEdit(null); done() }} />}
      {component && <ComponentForm orgSlug={orgSlug} item={component.item} onClose={() => { setComponent(null); done() }} />}
    </div>
  )
}

/** The first of April of the present tax year */
const yearStart = (today: string) => `${today.slice(5) < "04-01" ? Number(today.slice(0, 4)) - 1 : today.slice(0, 4)}-04-01`

function Start({ today, pending, run }: { orgSlug: string; today: string; pending: boolean; run: (d: unknown) => void }) {
  const [from, setFrom] = useState(yearStart(today)), [inCtc, setInCtc] = useState<boolean | null>(null)
  return (
    <form className={`${card} space-y-4`} onSubmit={(e) => { e.preventDefault(); run({ effectiveFrom: from, employerShareInCtc: inCtc }) }}>
      <div><h2 className="text-lg font-semibold text-ink">Start with the usual structure</h2><p className="text-sm text-muted">Basic is 50% of the CTC, HRA is 50% of basic, and the special allowance takes the rest. You can change it later.</p></div>
      <fieldset className="space-y-2">
        <legend className="text-[13px] font-semibold text-ink">Does the CTC in your offer letters include the PF that the company pays?</legend>
        {([[true, "Yes, it is part of the CTC", "₹3,250 a month is kept for it: 13% of the PF ceiling. You can change this amount for each person."], [false, "No, the company pays it on top", "The whole CTC goes to the salary."]] as const).map(([v, label, hint]) => (
          <label key={label} className="flex cursor-pointer items-start gap-3 rounded-xl border border-line p-3 hover:bg-page"><input type="radio" name="share" required checked={inCtc === v} onChange={() => setInCtc(v)} className="mt-1" /><span><span className="block text-sm font-semibold">{label}</span><span className="block text-xs text-muted">{hint}</span></span></label>
        ))}
      </fieldset>
      <div className="max-w-xs"><Field label="Can be used for salaries from"><input type="date" required value={from} onChange={(e) => setFrom(e.target.value)} className={fieldCls} /></Field></div>
      <button type="submit" disabled={pending} className={mainBtn}>{pending ? "Adding…" : "Add this structure"}</button>
    </form>
  )
}

function Editor({ orgSlug, structure, components, today, onClose }: { orgSlug: string; structure?: Structure; components: Component[]; today: string; onClose: () => void }) {
  const last = structure?.versions[0], usable = components.filter((c) => c.active && c.kind !== "DEDUCTION")
  const [name, setName] = useState(structure?.name ?? "")
  const [from, setFrom] = useState(last ? "" : yearStart(today))
  const [lines, setLines] = useState<Line[]>(last ? last.lines.map((l) => ({ componentId: l.componentId, method: l.method, value: l.value ?? "", basedOnCode: l.basedOnCode ?? "" })) : usable.slice(0, 1).map((c) => ({ componentId: c.id, method: "REMAINDER", value: "", basedOnCode: "" })))
  const [ctc, setCtc] = useState("1200000")
  const { pending, message, run } = useRun()
  const codeOf = (l: Line) => components.find((c) => c.id === l.componentId)?.code ?? ""
  const sent = lines.map((l) => ({ componentId: l.componentId, method: l.method, value: l.method === "REMAINDER" ? null : l.value.trim(), basedOnCode: l.method === "PERCENT_OF_COMPONENT" ? l.basedOnCode : null }))
  const ready = sent.length > 0 && sent.every((l) => l.value !== "" && l.basedOnCode !== "")
  const preview = usePreview(ready && ctc.trim() ? JSON.stringify({ lines: sent, ctcYear: ctc.trim(), on: from || today }) : null, (d) => previewStructureLines(orgSlug, d))
  const set = (i: number, change: Partial<Line>) => setLines(lines.map((l, n) => (n === i ? { ...l, ...change } : l)))
  const move = (i: number, by: number) => { const next = [...lines]; [next[i], next[i + by]] = [next[i + by], next[i]]; setLines(next) }
  const free = usable.filter((c) => !lines.some((l) => l.componentId === c.id))

  return (
    <Panel wide title={structure ? `New version of ${structure.name}` : "Add structure"} busy={pending} onClose={onClose}>
      <form className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]" onSubmit={(e) => { e.preventDefault(); run(() => saveSalaryStructure(orgSlug, { structureId: structure?.id, name, effectiveFrom: from, lines: sent }), onClose) }}>
        <div className="space-y-4">
          {last && <p className="rounded-xl bg-page p-3 text-[13px] text-muted">Version {last.version} stays as it is. People move to the new version with their next salary revision.</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name"><input required minLength={2} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} className={fieldCls} /></Field>
            <Field label="Can be used for salaries from"><input type="date" required value={from} onChange={(e) => setFrom(e.target.value)} className={fieldCls} /></Field>
          </div>
          <ol className="space-y-2">
            {lines.map((l, i) => {
              const before = lines.slice(0, i).filter((x) => x.method !== "REMAINDER"), problem = preview.fields?.[codeOf(l)]
              return (
                <li key={l.componentId} className={`rounded-xl border p-3 ${problem ? "border-red-300 bg-red-50" : "border-line"}`}>
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="min-w-36 flex-1 text-xs text-muted">Component<select value={l.componentId} onChange={(e) => set(i, { componentId: e.target.value })} className={fieldCls}>{usable.filter((c) => c.id === l.componentId || free.includes(c)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
                    <label className="min-w-40 flex-1 text-xs text-muted">Amount<select value={l.method} onChange={(e) => set(i, { method: e.target.value as Line["method"], basedOnCode: before[0] ? codeOf(before[0]) : "" })} className={fieldCls}>{Object.entries(METHODS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
                    {l.method !== "REMAINDER" && <label className="w-24 text-xs text-muted">{l.method === "FIXED" ? "₹" : "%"}<input required inputMode="decimal" value={l.value} onChange={(e) => set(i, { value: e.target.value })} className={fieldCls} /></label>}
                    {l.method === "PERCENT_OF_COMPONENT" && <label className="min-w-28 flex-1 text-xs text-muted">of<select required value={l.basedOnCode} onChange={(e) => set(i, { basedOnCode: e.target.value })} className={fieldCls}><option value="">Choose</option>{before.map((x) => <option key={x.componentId} value={codeOf(x)}>{components.find((c) => c.id === x.componentId)?.name}</option>)}</select></label>}
                    <div className="flex gap-1">
                      <button type="button" className={iconBtn} disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up"><ArrowUp className="h-4 w-4" /></button>
                      <button type="button" className={iconBtn} disabled={i === lines.length - 1} onClick={() => move(i, 1)} aria-label="Move down"><ArrowDown className="h-4 w-4" /></button>
                      <button type="button" className={iconBtn} disabled={lines.length === 1} onClick={() => setLines(lines.filter((_, n) => n !== i))} aria-label="Remove"><Trash2 className="h-4 w-4" /></button>
                    </div>
                  </div>
                  {problem && <p className="mt-1.5 text-xs text-red-700">{problem}</p>}
                </li>
              )
            })}
          </ol>
          {free.length > 0 && <button type="button" className={plainBtn} onClick={() => setLines([...lines, { componentId: free[0].id, method: "FIXED", value: "", basedOnCode: "" }])}><Plus aria-hidden /> Add a component</button>}
          <RunMessage message={message} />
          <FormButtons pending={pending} label={structure ? "Save new version" : "Save structure"} onClose={onClose} />
        </div>
        <div className="space-y-3">
          <Field label="Try it with a yearly CTC of (₹)"><input inputMode="numeric" value={ctc} onChange={(e) => setCtc(e.target.value)} className={fieldCls} /></Field>
          {!ready && <p className="text-sm text-muted">Fill in every amount to see one month.</p>}
          {preview.loading && <p role="status" className="text-sm text-muted">Calculating…</p>}
          {preview.error && <p role="alert" className="text-sm text-red-600">{preview.error}</p>}
          {preview.data && <SalaryPreview data={preview.data} />}
        </div>
      </form>
    </Panel>
  )
}

function ComponentForm({ orgSlug, item, onClose }: { orgSlug: string; item?: Component; onClose: () => void }) {
  const [c, setC] = useState({ code: "", name: "", kind: "EARNING", taxable: true, wageClass: "WAGE", reducedByLop: true, onPayslip: true, active: true, claimLimit: null as string | null, ...item })
  const { pending, message, run } = useRun()
  const tick = (k: "taxable" | "reducedByLop" | "onPayslip" | "active", label: string) => <label className="flex items-center gap-2.5 text-sm"><input type="checkbox" checked={c[k]} onChange={(e) => setC({ ...c, [k]: e.target.checked })} />{label}</label>
  const code = item ? c.code : c.code || c.name.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^[^A-Z]+|_+$/g, "").slice(0, 30)
  return (
    <Panel title={item ? `Edit ${item.name}` : "Add component"} busy={pending} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => savePayComponent(orgSlug, { id: item?.id, code, name: c.name, kind: c.kind, taxable: c.taxable, wageClass: c.wageClass, reducedByLop: c.reducedByLop, onPayslip: c.onPayslip, active: c.active, claimLimit: (c.kind === "REIMBURSEMENT" && c.claimLimit?.replace(/[₹,\s]/g, "")) || null }), onClose) }}>
        <Field label="Name"><input required minLength={2} maxLength={60} value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} placeholder="Meal allowance" className={fieldCls} /></Field>
        <Field label="Code"><input value={item ? c.code : c.code || code} disabled={!!item} onChange={(e) => setC({ ...c, code: e.target.value.toUpperCase() })} className={fieldCls} /></Field>
        <Field label="Type"><select value={c.kind} disabled={item?.used} onChange={(e) => setC({ ...c, kind: e.target.value })} className={fieldCls}>{Object.entries(KINDS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Field>
        <Field label="Counts as wages for PF and ESI">
          <select value={c.wageClass} onChange={(e) => setC({ ...c, wageClass: e.target.value })} className={fieldCls}><option value="WAGE">Yes, such as basic</option><option value="EXCLUDED">Only the part above half of the pay, such as HRA</option><option value="OUTSIDE">No, such as a reimbursement</option></select>
        </Field>
        {c.kind === "REIMBURSEMENT" && <Field label="Most that one person can claim in a month (₹)"><input inputMode="decimal" value={c.claimLimit ?? ""} onChange={(e) => setC({ ...c, claimLimit: e.target.value })} placeholder="Empty: no limit" className={fieldCls} /></Field>}
        <p className="text-xs text-muted">Ask your payroll adviser when you are not sure. This changes PF and ESI in the next payroll.</p>
        <div className="space-y-2">{tick("taxable", "Income tax applies")}{tick("reducedByLop", "Less for unpaid days")}{tick("onPayslip", "Show on the payslip")}{item && tick("active", "Can be used in structures")}</div>
        <RunMessage message={message} />
        <FormButtons pending={pending} label="Save" onClose={onClose} />
      </form>
    </Panel>
  )
}
