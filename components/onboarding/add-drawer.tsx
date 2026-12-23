"use client"

import { useState } from "react"
import { Panel, fieldCls, mainBtn, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { EMPLOYEE_TYPES, LEVELS, SERVICE_LINES, SERVICE_REGIONS, WFH_CATEGORIES } from "@/lib/joiners"
import { addJoinerAction } from "@/server/actions/joiners"
import { RequiredMark } from "@/components/ui/required-mark"

export type ManagerChoice = { id: string; name: string; code: string }
export type TemplateChoice = { id: string; name: string; country: string | null }

const empty = {
  firstName: "", lastName: "", personalEmail: "", mobile: "",
  designation: "", joiningDate: "", location: "", reportingManagerId: "",
  level: "", employeeType: "", serviceLine: "", serviceRegion: "", wfhCategory: "", templateId: "",
}

/** The "Add candidate" side drawer: who they are, their job details (hidden from them), and the link toggle. */
export function AddDrawer({ orgSlug, managers, templates, onClose, onSaved }: { orgSlug: string; managers: ManagerChoice[]; templates: TemplateChoice[]; onClose: () => void; onSaved: () => void }) {
  const { pending, message, run } = useRun()
  const [f, setF] = useState(empty)
  const set = (k: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((p) => ({ ...p, [k]: e.target.value }))

  // Dev helper: the result message carries the pre-onboarding link when email is off, so log it.
  const submit = (sendLink: boolean) => run(() => addJoinerAction(orgSlug, f, sendLink).then((res) => { if (sendLink) console.log("[onboarding] send link →", res.message); return res }), onSaved)

  return (
    <Panel title="Add candidate" side wide busy={pending} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); submit(true) }} className="space-y-5">
        <p className="text-xs text-muted">Fields marked <span className="text-red-600">*</span> are required.</p>
        <section className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Candidate</h3>
          <div className="grid grid-cols-2 gap-3">
            <L label="First name" required><input required value={f.firstName} onChange={set("firstName")} className={fieldCls} /></L>
            <L label="Last name" required><input required value={f.lastName} onChange={set("lastName")} className={fieldCls} /></L>
          </div>
          <L label="Personal email" required><input required type="email" value={f.personalEmail} onChange={set("personalEmail")} placeholder="name@gmail.com" className={fieldCls} /></L>
          <L label="Mobile"><input value={f.mobile} onChange={set("mobile")} className={fieldCls} /></L>
        </section>

        <section className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Job details</h3>
          <p className="-mt-1 text-xs text-muted">Not shown to the candidate.</p>
          <div className="grid grid-cols-2 gap-3">
            <L label="Designation" required><input value={f.designation} onChange={set("designation")} className={fieldCls} /></L>
            <L label="Joining date" required><input type="date" value={f.joiningDate} onChange={set("joiningDate")} className={fieldCls} /></L>
          </div>
          <L label="Location" required><input value={f.location} onChange={set("location")} className={fieldCls} /></L>
          <L label="Reporting manager" required>
            <select required value={f.reportingManagerId} onChange={set("reportingManagerId")} className={fieldCls}>
              <option value="">Choose…</option>
              {managers.map((m) => <option key={m.id} value={m.id}>{m.name} (#{m.code})</option>)}
            </select>
          </L>
          <div className="grid grid-cols-2 gap-3">
            <L label="Level"><Select value={f.level} onChange={set("level")} options={LEVELS} /></L>
            <L label="Employee type"><Select value={f.employeeType} onChange={set("employeeType")} options={EMPLOYEE_TYPES} /></L>
            <L label="Service line"><Select value={f.serviceLine} onChange={set("serviceLine")} options={SERVICE_LINES} /></L>
            <L label="Service region"><Select value={f.serviceRegion} onChange={set("serviceRegion")} options={SERVICE_REGIONS} /></L>
          </div>
          <L label="WFH category"><Select value={f.wfhCategory} onChange={set("wfhCategory")} options={WFH_CATEGORIES} /></L>
        </section>

        <section className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Onboarding form</h3>
          <L label="Form template">
            <select value={f.templateId} onChange={set("templateId")} className={fieldCls}>
              <option value="">Default template</option>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name}{t.country ? ` · ${t.country}` : ""}</option>)}
            </select>
          </L>
          <p className="-mt-1 text-xs text-muted">{templates.length ? "Which documents and questions this candidate fills in. Leave on default to use your default template." : "No templates yet — this candidate gets the standard form. Build country-specific forms under Form templates."}</p>
        </section>

        <RunMessage message={message} onlyErrors />

        <div className="flex flex-wrap gap-2.5 border-t border-line pt-4">
          <button type="submit" disabled={pending} className={mainBtn}>{pending ? "Saving…" : "Save & send link"}</button>
          <button type="button" disabled={pending} onClick={() => submit(false)} className={plainBtn}>Save without sending</button>
          <button type="button" disabled={pending} onClick={onClose} className={plainBtn}>Cancel</button>
        </div>
      </form>
    </Panel>
  )
}

function L({ label, required = false, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return <label className="block text-[13px] font-semibold text-ink">{label}{required && <RequiredMark />}{children}</label>
}
function Select({ value, onChange, options }: { value: string; onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void; options: readonly string[] }) {
  return (
    <select value={value} onChange={onChange} className={fieldCls}>
      <option value="">Choose…</option>
      {options.map((o) => <option key={o} value={o}>{o}</option>)}
    </select>
  )
}
