"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { BadgeCheck, ExternalLink } from "lucide-react"
import { Field, fieldCls, FormButtons, mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { useDisplay } from "@/components/display-provider"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { confirmPayrollRule } from "@/server/actions/payroll/rules"
import { savePayrollSettings } from "@/server/actions/payroll/settings"

type Rule = { id: string; code: string; state: string | null; from: string; to: string | null; facts: string[]; source: string; url: string; readOn: string; official: boolean; check: { by: string; note: string | null; on: string } | null }
const NAMES: Record<string, string> = { EPF: "Provident Fund", ESI: "State insurance (ESI)", PT: "Professional Tax", LWF: "Labour welfare fund", TDS: "Income tax on salary", SAVINGS: "Tax savings in the old regime", GRATUITY: "Gratuity" }

export function PayrollSettings({ orgSlug, superAdmin, settings, rules }: { orgSlug: string; superAdmin: boolean; settings: { onePersonApproval: boolean; changeWarningPct: string; overtimeHours: string | null; overtimeTimes: string | null }; rules: Rule[] }) {
  const router = useRouter(), show = useDisplay(), { pending, message, run } = useRun()
  const [s, setS] = useState(settings), [confirm, setConfirm] = useState<Rule | null>(null)
  const open = rules.filter((r) => !r.check).length
  return (
    <div className="max-w-4xl space-y-6">
      <section className="rounded-2xl border border-line bg-white p-4 sm:p-5">
        <h2 className="text-lg font-semibold text-ink">Approval and overtime</h2>
        {!superAdmin && <p className="text-sm text-muted">Only a Super Admin can change this.</p>}
        <form className="mt-3 space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => savePayrollSettings(orgSlug, s), () => router.refresh()) }}>
          <label className="flex items-start gap-3"><input type="checkbox" className="mt-1" disabled={!superAdmin} checked={s.onePersonApproval} onChange={(e) => setS({ ...s, onePersonApproval: e.target.checked })} /><span><span className="block text-sm font-semibold">One person may prepare and approve</span><span className="block text-xs text-muted">For a company with one Super Admin. Only a Super Admin approves and releases. Each salary and payroll shows it. Nobody can ever approve their own salary.</span></span></label>
          <div className="max-w-xs"><Field label="Warn when the net salary changes by more than (%)"><input required inputMode="decimal" disabled={!superAdmin} value={s.changeWarningPct} onChange={(e) => setS({ ...s, changeWarningPct: e.target.value.trim() })} className={fieldCls} /></Field></div>
          <fieldset className="max-w-xl">
            <legend className="text-sm font-semibold text-ink">Overtime by hours (optional)</legend>
            <p className="text-xs text-muted">Hourly wage = monthly wages ÷ days of the month ÷ hours of a day. Ask your payroll adviser how many times the hourly wage the law wants.</p>
            <div className="mt-2 grid gap-4 sm:grid-cols-2">
              <Field label="Working hours of a day"><input inputMode="decimal" placeholder="8" disabled={!superAdmin} value={s.overtimeHours ?? ""} onChange={(e) => setS({ ...s, overtimeHours: e.target.value.trim() || null })} className={fieldCls} /></Field>
              <Field label="Times the hourly wage"><input inputMode="decimal" placeholder="2" disabled={!superAdmin} value={s.overtimeTimes ?? ""} onChange={(e) => setS({ ...s, overtimeTimes: e.target.value.trim() || null })} className={fieldCls} /></Field>
            </div>
          </fieldset>
          <RunMessage message={message} />
          {superAdmin && <button type="submit" disabled={pending} className={mainBtn}>{pending ? "Saving…" : "Save"}</button>}
        </form>
      </section>
      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold text-ink">Legal rules</h2>
          <p className="text-sm text-muted">{open ? `${open} of ${rules.length} rules wait for your payroll adviser. Payroll cannot use a rule before that.` : "Your payroll adviser has confirmed all rules."}</p>
        </div>
        {rules.map((r) => (
          <article key={r.id} className="rounded-2xl border border-line bg-white p-4 text-sm sm:p-5">
            <div className="flex flex-wrap items-start gap-3">
              <div className="mr-auto"><h3 className="font-semibold text-ink">{NAMES[r.code] ?? r.code}{r.state ? `, ${r.state}` : ""}</h3><p className="text-[13px] text-muted">From {show.day(r.from)}{r.to ? ` to ${show.day(r.to)}` : ""}</p></div>
              {r.check ? <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-900"><BadgeCheck className="h-4 w-4" aria-hidden /> Confirmed</span>
                : superAdmin ? <button type="button" className={plainBtn} onClick={() => setConfirm(r)}>Record the confirmation</button> : <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">Not confirmed</span>}
            </div>
            <ul className="mt-3 list-disc space-y-1 pl-5 text-ink">{r.facts.map((f) => <li key={f}>{f}</li>)}</ul>
            <p className="mt-3 text-xs text-muted">{r.official ? "Official source" : "Not only official sources"}: <a href={r.url} target="_blank" rel="noreferrer" className="underline">{r.source} <ExternalLink className="inline h-3 w-3" aria-hidden /></a>, read on {show.day(r.readOn)}</p>
            {r.check && <p className="mt-1 text-xs text-muted">Confirmed by {r.check.by} on {show.day(r.check.on)}{r.check.note ? `: ${r.check.note}` : ""}</p>}
          </article>
        ))}
      </section>
      {confirm && <Confirm orgSlug={orgSlug} rule={confirm} onClose={() => { setConfirm(null); router.refresh() }} />}
    </div>
  )
}

function Confirm({ orgSlug, rule, onClose }: { orgSlug: string; rule: Rule; onClose: () => void }) {
  const [by, setBy] = useState(""), [note, setNote] = useState(""), { pending, message, run } = useRun()
  return (
    <Panel title={`${NAMES[rule.code] ?? rule.code}: record the confirmation`} busy={pending} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => confirmPayrollRule(orgSlug, { ruleId: rule.id, checkedBy: by, note: note || undefined }), onClose) }}>
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Do this only after your payroll adviser has checked every value. Salaries are calculated with it, and it cannot be undone.</p>
        <ul className="list-disc space-y-1 pl-5 text-sm">{rule.facts.map((f) => <li key={f}>{f}</li>)}</ul>
        <Field label="Name of the adviser and the firm"><input required minLength={3} maxLength={120} value={by} onChange={(e) => setBy(e.target.value)} className={fieldCls} /></Field>
        <Field label="Note (optional)"><input maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Email of 5 January 2027" className={fieldCls} /></Field>
        <RunMessage message={message} />
        <FormButtons pending={pending} label="The adviser has confirmed it" onClose={onClose} />
      </form>
    </Panel>
  )
}
