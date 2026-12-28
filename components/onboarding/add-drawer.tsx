"use client"

import { useState } from "react"
import { Briefcase, EyeOff, Layers, Mail, Save, Send, UserRound } from "lucide-react"
import { Section } from "@/components/general/person-card"
import { Panel, fieldCls, mainBtn, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { EMPLOYEE_TYPES, LEVELS, SERVICE_LINES, SERVICE_REGIONS, WFH_CATEGORIES } from "@/lib/joiners"
import { addJoinerAction } from "@/server/actions/joiners"
import { RequiredMark } from "@/components/ui/required-mark"

export type ManagerChoice = { id: string; name: string; code: string }

const empty = {
  firstName: "", lastName: "", personalEmail: "", mobile: "",
  designation: "", joiningDate: "", location: "", reportingManagerId: "",
  level: "", employeeType: "", serviceLine: "", serviceRegion: "", wfhCategory: "",
}

/** The "Add candidate" side drawer: who they are, their job details (hidden from them), and the link toggle. */
export function AddDrawer({ orgSlug, managers, onClose, onSaved }: { orgSlug: string; managers: ManagerChoice[]; onClose: () => void; onSaved: () => void }) {
  const { pending, message, run } = useRun()
  const [f, setF] = useState(empty)
  const set = (k: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((p) => ({ ...p, [k]: e.target.value }))

  // Dev helper: the result message carries the pre-onboarding link when email is off, so log it.
  const submit = (sendLink: boolean) => run(() => addJoinerAction(orgSlug, f, sendLink), onSaved)

  const req = <span className="text-red-600">*</span>
  return (
    <Panel title="Add candidate" side wide busy={pending} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); submit(true) }} className="space-y-5">
        <p className="-mt-3 text-[13px] text-muted">Fields marked {req} are required</p>

        <Section n={1} icon={UserRound} title="Candidate" about="Who is joining, and where the link goes">
          <div className="grid gap-4 sm:grid-cols-2">
            <L label="First name" required><input required value={f.firstName} onChange={set("firstName")} placeholder="Meera" className={fieldCls} /></L>
            <L label="Last name" required><input required value={f.lastName} onChange={set("lastName")} placeholder="Pillai" className={fieldCls} /></L>
            <L label="Personal email" required hint="The pre-onboarding link is sent here">
              <input required type="email" value={f.personalEmail} onChange={set("personalEmail")} placeholder="name@gmail.com" className={fieldCls} />
            </L>
            <L label={<>Mobile <span className="font-normal text-muted">(optional)</span></>}><input type="tel" value={f.mobile} onChange={set("mobile")} placeholder="+91 98765 43210" className={fieldCls} /></L>
          </div>
        </Section>

        <Section n={2} icon={Briefcase} title="Job details" about="The role, start date and manager">
          <p className="flex items-center gap-2 rounded-xl bg-page px-3 py-2 text-xs text-muted"><EyeOff className="h-3.5 w-3.5 flex-shrink-0" aria-hidden />Job details are not shown to the candidate.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <L label="Designation" required><input value={f.designation} onChange={set("designation")} placeholder="HR Executive" className={fieldCls} /></L>
            <L label="Joining date" required><input type="date" value={f.joiningDate} onChange={set("joiningDate")} className={fieldCls} /></L>
            <L label="Location" required><input value={f.location} onChange={set("location")} placeholder="Pune HQ" className={fieldCls} /></L>
            <L label="Reporting manager" required>
              <select required value={f.reportingManagerId} onChange={set("reportingManagerId")} className={fieldCls}>
                <option value="">Choose a manager</option>
                {managers.map((m) => <option key={m.id} value={m.id}>{m.name} (#{m.code})</option>)}
              </select>
            </L>
          </div>
        </Section>

        <Section n={3} icon={Layers} title="Classification" about="Level, type, service line and work from home">
          <div className="grid gap-4 sm:grid-cols-2">
            <L label="Level"><Select value={f.level} onChange={set("level")} options={LEVELS} /></L>
            <L label="Employee type"><Select value={f.employeeType} onChange={set("employeeType")} options={EMPLOYEE_TYPES} /></L>
            <L label="Service line"><Select value={f.serviceLine} onChange={set("serviceLine")} options={SERVICE_LINES} /></L>
            <L label="Service region"><Select value={f.serviceRegion} onChange={set("serviceRegion")} options={SERVICE_REGIONS} /></L>
            <L label="WFH category"><Select value={f.wfhCategory} onChange={set("wfhCategory")} options={WFH_CATEGORIES} /></L>
          </div>
        </Section>

        <p className="flex gap-2.5 rounded-xl border border-brand/20 bg-brand-tint/50 px-3.5 py-3 text-[13px] text-ink">
          <Mail className="mt-0.5 h-4 w-4 flex-shrink-0 text-brand" aria-hidden />
          <span><b className="font-semibold">Save &amp; send link</b> emails the pre-onboarding form to {f.personalEmail.trim() || "the personal email"}. Choose <b className="font-semibold">Save without sending</b> to send it later from the list.</span>
        </p>

        <RunMessage message={message} onlyErrors />

        <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:items-center">
          <button type="button" disabled={pending} onClick={onClose} className={plainBtn}>Cancel</button>
          <span className="hidden flex-1 sm:block" />
          <button type="button" disabled={pending} onClick={(e) => { if (e.currentTarget.form?.reportValidity()) submit(false) }} className={plainBtn}><Save aria-hidden />Save without sending</button>
          <button type="submit" disabled={pending} className={mainBtn}><Send aria-hidden />{pending ? "Saving…" : "Save & send link"}</button>
        </div>
      </form>
    </Panel>
  )
}

function L({ label, required = false, hint, children }: { label: React.ReactNode; required?: boolean; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block text-[13px] font-semibold text-ink">
      {label}{required && <RequiredMark />}
      {children}
      {hint && <span className="mt-1 block text-xs font-normal text-muted">{hint}</span>}
    </label>
  )
}
function Select({ value, onChange, options }: { value: string; onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void; options: readonly string[] }) {
  return (
    <select value={value} onChange={onChange} className={fieldCls}>
      <option value="">Choose</option>
      {options.map((o) => <option key={o} value={o}>{o}</option>)}
    </select>
  )
}
