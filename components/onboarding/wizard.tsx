"use client"

import { useMemo, useState } from "react"
import { Check, CheckCircle2, ChevronLeft, ChevronRight, Loader2, Plus, Trash2, Upload, X } from "lucide-react"
import { fieldCls, mainBtn, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { STEPS, stepComplete, type StepKey } from "@/lib/joiners"
import { answersOf, SectionFields, sectionComplete, type Answers } from "@/components/onboarding/custom-sections"
import { AddressPlaceFields } from "@/components/address-place-fields"
import { RequiredMark } from "@/components/ui/required-mark"
import { blankRole, fromDrafts, toDrafts, WorkRolesInput, type RoleDraft } from "@/components/work-roles-input"
import type { FormView } from "@/server/joiner-form"
import {
  saveDependentsAction, saveEducationAction, saveExperienceAction, saveSkillsAction, saveStepAction, submitFormAction,
} from "@/server/actions/joiner-form"
import { cn } from "@/lib/utils"

type Fields = FormView["fields"]
type Edu = FormView["education"][number]
// One company and the roles held there, as typed
type Exp = { id: string; company: string; roles: RoleDraft[] }
type Dep = FormView["dependents"][number]
type Doc = FormView["docs"][number]
type Section = FormView["custom"]["sections"][number]

// The wizard's steps: the fixed sections, then any extra sections HR added for this candidate, then Review & submit.
type StepItem =
  | { kind: "fixed"; key: string; label: string; fixedKey: StepKey }
  | { kind: "custom"; key: string; label: string; section: Section }

function buildSteps(customSecs: Section[]): StepItem[] {
  const fixed = STEPS.filter((s) => s.key !== "review")
  const review = STEPS.find((s) => s.key === "review")!
  return [
    ...fixed.map((s): StepItem => ({ kind: "fixed", key: s.key, label: s.label, fixedKey: s.key })),
    ...customSecs.map((sec, i): StepItem => ({ kind: "custom", key: `custom-${i}`, label: sec.name, section: sec })),
    { kind: "fixed", key: review.key, label: review.label, fixedKey: review.key },
  ]
}

/** Open on the first fixed section not yet done; if all fixed are done, the first custom section, else Review. */
function initialStep(data: FormView, steps: StepItem[], fixedCount: number): number {
  const fi = STEPS.findIndex((s) => s.key !== "review" && !data.sectionsDone.includes(s.key))
  if (fi >= 0) return fi
  return data.custom.sections.length > 0 ? fixedCount : steps.length - 1
}

export function Wizard({ data }: { data: FormView }) {
  const { pending, message, run } = useRun()
  const customSecs = data.custom.sections
  const steps = useMemo<StepItem[]>(() => buildSteps(customSecs), [customSecs])
  const fixedCount = STEPS.filter((s) => s.key !== "review").length
  const [step, setStep] = useState<number>(() => initialStep(data, steps, fixedCount))
  const [fields, setFields] = useState<Fields>(data.fields)
  const [skills, setSkills] = useState<string[]>(data.skills)
  const [edu, setEdu] = useState<Edu[]>(data.education.length ? data.education : [blankEdu()])
  const [exp, setExp] = useState<Exp[]>(
    data.experience.length ? data.experience.map((e) => ({ id: e.id, company: e.company ?? "", roles: e.roles.length ? toDrafts(e.roles) : [blankRole()] })) : [blankExp()]
  )
  const [deps, setDeps] = useState<Dep[]>(data.dependents.length ? data.dependents : [blankDep()])
  const [isFresher, setFresher] = useState(data.isFresher)
  const [noDependents, setNoDep] = useState(data.noDependents)
  const [permSame, setPermSame] = useState(data.permSame)
  const [docs, setDocs] = useState<Record<string, Doc>>(() => Object.fromEntries(data.docs.map((d) => [d.slot, d])))
  const [answers, setAnswers] = useState<Answers>(() => answersOf(data.custom.sections))
  const onAnswer = (key: string, a: Partial<Answers[string]>) => setAnswers((p) => ({ ...p, [key]: { ...(p[key] ?? { value: "", fileName: null }), ...a } }))
  const [saved, setSaved] = useState(false)
  const [done, setDone] = useState(!!data.submittedAt && data.stage !== "CHANGES_REQUESTED")

  const cur = steps[step] ?? steps[steps.length - 1]
  const set = (k: keyof Fields) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setFields((p) => ({ ...p, [k]: e.target.value }))
  const patch = (v: Partial<Fields>) => setFields((p) => ({ ...p, ...v }))

  const completedFixed = useMemo(
    () => completedSet({ firstName: data.firstName, lastName: data.lastName, fields, skills, edu, exp, deps, isFresher, noDependents, permSame, docs }),
    [data.firstName, data.lastName, fields, skills, edu, exp, deps, isFresher, noDependents, permSame, docs]
  )
  const completed = useMemo(() => {
    const s = new Set(completedFixed)
    customSecs.forEach((sec, i) => { if (sectionComplete(sec, answers)) s.add(`custom-${i}`) })
    return s
  }, [completedFixed, customSecs, answers])

  async function persist(k: StepKey): Promise<{ ok: boolean; message?: string }> {
    setSaved(false)
    const results: { ok: boolean; message?: string }[] = []
    if (k === "about") results.push(await saveStepAction("about", fields))
    else if (k === "address") results.push(await saveStepAction("address", { ...fields, permSame }))
    else if (k === "id") results.push(await saveStepAction("id", fields))
    else if (k === "education") results.push(await saveEducationAction(edu))
    else if (k === "experience") { results.push(await saveStepAction("experience", { isFresher }), await saveSkillsAction(skills)); if (!isFresher) results.push(await saveExperienceAction(exp.map((e) => ({ id: e.id, company: e.company, roles: fromDrafts(e.roles) })))) }
    else if (k === "dependents") { results.push(await saveStepAction("dependents", { noDependents })); if (!noDependents) results.push(await saveDependentsAction(deps)) }
    const failed = results.find((r) => !r.ok)
    if (failed) return failed // don't move on and don't say "Saved" when a save failed
    setSaved(true)
    return { ok: true }
  }

  const go = (to: number) => run(() => (cur.kind === "fixed" ? persist(cur.fixedKey) : Promise.resolve({ ok: true })), () => setStep(to))

  if (done) return <Submitted name={data.firstName} />

  return (
    <div className="grid gap-6 lg:grid-cols-[15rem_1fr]">
      {/* Stepper */}
      <aside className="lg:sticky lg:top-6 lg:self-start">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">{[...completed].filter((k) => k !== "review").length} of {steps.length - 1} sections done</p>
        <ol className="space-y-1">
          {steps.map((s, i) => (
            <li key={s.key}>
              <button type="button" onClick={() => go(i)} aria-current={i === step ? "step" : undefined} className={cn("flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm", i === step ? "bg-ink text-white" : "text-muted hover:bg-white hover:text-ink")}>
                <span className={cn("flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full text-[11px]", completed.has(s.key) ? "bg-emerald-500 text-white" : i === step ? "bg-white/20 text-white" : "bg-gray-200 text-gray-500")}>{completed.has(s.key) ? <Check className="h-3 w-3" aria-hidden /> : i + 1}</span>
                <span className="truncate">{s.label}</span>
              </button>
            </li>
          ))}
        </ol>
      </aside>

      {/* Step body */}
      <section className="rounded-2xl border border-line bg-white p-6">
        <div className="mb-5 flex items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-ink">{cur.label}</h1>
            {cur.key !== "review" && <p className="mt-0.5 text-xs text-muted">Fields marked <span className="text-red-600">*</span> are required.</p>}
          </div>
          <span className={cn("inline-flex items-center gap-1 text-xs", saved ? "text-emerald-700" : "text-muted")}>{pending ? <><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Saving…</> : saved ? <><Check className="h-3.5 w-3.5" aria-hidden /> Saved automatically</> : "Saved automatically"}</span>
        </div>

        {data.changesNote && data.stage === "CHANGES_REQUESTED" && <p className="mb-5 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900"><strong>HR asked for changes:</strong> {data.changesNote}</p>}

        {cur.kind === "fixed" && cur.fixedKey === "about" && <About fields={fields} set={set} />}
        {cur.kind === "fixed" && cur.fixedKey === "address" && <Address fields={fields} set={set} patch={patch} permSame={permSame} setPermSame={setPermSame} />}
        {cur.kind === "fixed" && cur.fixedKey === "joining" && <Docs docs={docs} setDocs={setDocs} category="Joining documents" slots={data.docs} />}
        {cur.kind === "fixed" && cur.fixedKey === "education" && <Education rows={edu} setRows={setEdu} docs={docs} setDocs={setDocs} slots={data.docs} />}
        {cur.kind === "fixed" && cur.fixedKey === "experience" && <Experience rows={exp} setRows={setExp} skills={skills} setSkills={setSkills} isFresher={isFresher} setFresher={setFresher} />}
        {cur.kind === "fixed" && cur.fixedKey === "id" && <IdDocs fields={fields} set={set} docs={docs} setDocs={setDocs} slots={data.docs} />}
        {cur.kind === "fixed" && cur.fixedKey === "payslips" && <Payslips isFresher={isFresher} docs={docs} setDocs={setDocs} slots={data.docs} />}
        {cur.kind === "fixed" && cur.fixedKey === "dependents" && <Dependents rows={deps} setRows={setDeps} noDependents={noDependents} setNoDep={setNoDep} />}
        {cur.kind === "custom" && (
          <div>
            <p className="mb-4 text-sm text-muted">Your employer asked for these. Answers save as you go.</p>
            <SectionFields key={cur.key} sec={cur.section} answers={answers} onAnswer={onAnswer} />
          </div>
        )}
        {cur.kind === "fixed" && cur.fixedKey === "review" && (
          <Review steps={steps} completed={completed} onSubmit={() => run(() => submitFormAction(), () => setDone(true))} pending={pending} />
        )}

        <div className="mt-6"><RunMessage message={message} onlyErrors /></div>

        {cur.key !== "review" && (
          <div className="mt-6 flex justify-between border-t border-line pt-5">
            <button type="button" disabled={pending || step === 0} onClick={() => go(step - 1)} className={plainBtn}><ChevronLeft className="h-4 w-4" aria-hidden /> Back</button>
            <button type="button" disabled={pending} onClick={() => go(step + 1)} className={mainBtn}>Save & continue <ChevronRight className="h-4 w-4" aria-hidden /></button>
          </div>
        )}
      </section>
    </div>
  )
}

/* ---------------- Steps ---------------- */

const GENDERS = ["Male", "Female", "Other", "Prefer not to say"]
const BLOOD = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]
const MARITAL = ["Single", "Married", "Divorced", "Widowed"]

function L({ label, required = false, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return <label className="block text-[13px] font-semibold text-ink">{label}{required && <RequiredMark />}{children}</label>
}
function Sel({ value, onChange, options }: { value: string | null; onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void; options: string[] }) {
  return <select value={value ?? ""} onChange={onChange} className={fieldCls}><option value="">Choose…</option>{options.map((o) => <option key={o} value={o}>{o}</option>)}</select>
}

function About({ fields, set }: { fields: Fields; set: (k: keyof Fields) => React.ChangeEventHandler<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement> }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <L label="Date of birth" required><input type="date" value={fields.dateOfBirth ?? ""} onChange={set("dateOfBirth")} className={fieldCls} /></L>
      <L label="Father's name" required><input value={fields.fatherName ?? ""} onChange={set("fatherName")} className={fieldCls} /></L>
      <L label="Gender" required><Sel value={fields.gender} onChange={set("gender")} options={GENDERS} /></L>
      <L label="Blood group"><Sel value={fields.bloodGroup} onChange={set("bloodGroup")} options={BLOOD} /></L>
      <L label="Marital status" required><Sel value={fields.maritalStatus} onChange={set("maritalStatus")} options={MARITAL} /></L>
      <L label="Wedding date (if married)"><input type="date" value={fields.weddingDate ?? ""} onChange={set("weddingDate")} className={fieldCls} /></L>
      <L label="Mobile"><input value={fields.mobile ?? ""} onChange={set("mobile")} className={fieldCls} /></L>
      <L label="Emergency contact name" required><input value={fields.emergencyName ?? ""} onChange={set("emergencyName")} className={fieldCls} /></L>
      <L label="Emergency contact number" required><input value={fields.emergencyNumber ?? ""} onChange={set("emergencyNumber")} className={fieldCls} /></L>
      <label className="block text-[13px] font-semibold text-ink sm:col-span-2">About you (optional)<textarea value={fields.aboutMe ?? ""} onChange={set("aboutMe")} rows={3} className={cn(fieldCls, "h-auto py-2")} /></label>
    </div>
  )
}

function Address({ fields, set, patch, permSame, setPermSame }: { fields: Fields; set: (k: keyof Fields) => React.ChangeEventHandler<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>; patch: (p: Partial<Fields>) => void; permSame: boolean; setPermSame: (v: boolean) => void }) {
  return (
    <div className="space-y-5">
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-1 text-sm font-semibold text-ink">Current address</legend>
        <label className="block text-[13px] font-semibold text-ink sm:col-span-2">Street<RequiredMark /><input value={fields.curStreet ?? ""} onChange={set("curStreet")} className={fieldCls} /></label>
        <L label="Area"><input value={fields.curArea ?? ""} onChange={set("curArea")} className={fieldCls} /></L>
        <AddressPlaceFields
          values={{ country: fields.curCountry ?? "", state: fields.curState ?? "", city: fields.curCity ?? "" }}
          onChange={(v) => patch({ ...(v.country !== undefined && { curCountry: v.country }), ...(v.state !== undefined && { curState: v.state }), ...(v.city !== undefined && { curCity: v.city }) })}
          inputCls={fieldCls}
          required
        />
        <L label="PIN" required><input value={fields.curPin ?? ""} onChange={set("curPin")} className={fieldCls} /></L>
      </fieldset>
      <label className="flex items-center gap-2 text-sm font-semibold text-ink"><input type="checkbox" checked={permSame} onChange={(e) => setPermSame(e.target.checked)} className="h-4 w-4 rounded border-gray-300" /> Permanent address is the same as current</label>
      {!permSame && (
        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-1 text-sm font-semibold text-ink">Permanent address</legend>
          <label className="block text-[13px] font-semibold text-ink sm:col-span-2">Street<RequiredMark /><input value={fields.permStreet ?? ""} onChange={set("permStreet")} className={fieldCls} /></label>
          <AddressPlaceFields
            values={{ country: fields.permCountry ?? "", state: fields.permState ?? "", city: fields.permCity ?? "" }}
            onChange={(v) => patch({ ...(v.country !== undefined && { permCountry: v.country }), ...(v.state !== undefined && { permState: v.state }), ...(v.city !== undefined && { permCity: v.city }) })}
            inputCls={fieldCls}
          />
          <L label="PIN"><input value={fields.permPin ?? ""} onChange={set("permPin")} className={fieldCls} /></L>
        </fieldset>
      )}
    </div>
  )
}

function Education({ rows, setRows, docs, setDocs, slots }: { rows: Edu[]; setRows: (r: Edu[]) => void; docs: Record<string, Doc>; setDocs: React.Dispatch<React.SetStateAction<Record<string, Doc>>>; slots: Doc[] }) {
  const upd = (i: number, k: keyof Edu, v: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)))
  return (
    <div className="space-y-4">
      {rows.map((r, i) => (
        <div key={i} className="grid gap-3 rounded-xl border border-line p-4 sm:grid-cols-2">
          <label className="block text-[13px] font-semibold text-ink sm:col-span-2">School / University<RequiredMark /><input value={r.school ?? ""} onChange={(e) => upd(i, "school", e.target.value)} className={fieldCls} /></label>
          <L label="Degree"><input value={r.degree ?? ""} onChange={(e) => upd(i, "degree", e.target.value)} className={fieldCls} /></L>
          <L label="Field of study"><input value={r.field ?? ""} onChange={(e) => upd(i, "field", e.target.value)} className={fieldCls} /></L>
          <L label="Year completed"><input value={r.completion ?? ""} onChange={(e) => upd(i, "completion", e.target.value)} className={fieldCls} /></L>
          <L label="Interests (optional)"><input value={r.interests ?? ""} onChange={(e) => upd(i, "interests", e.target.value)} className={fieldCls} /></L>
          {rows.length > 1 && <button type="button" onClick={() => setRows(rows.filter((_, j) => j !== i))} className="justify-self-start text-sm font-semibold text-red-600 hover:underline"><Trash2 className="mr-1 inline h-4 w-4" aria-hidden />Remove</button>}
        </div>
      ))}
      <button type="button" onClick={() => setRows([...rows, blankEdu()])} className={plainBtn}><Plus className="h-4 w-4" aria-hidden /> Add another</button>
      <Docs docs={docs} setDocs={setDocs} category="Education" slots={slots} />
    </div>
  )
}

function Experience({ rows, setRows, skills, setSkills, isFresher, setFresher }: { rows: Exp[]; setRows: (r: Exp[]) => void; skills: string[]; setSkills: (s: string[]) => void; isFresher: boolean; setFresher: (v: boolean) => void }) {
  const upd = (i: number, patch: Partial<Exp>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const [skillInput, setSkillInput] = useState("")
  const addSkill = () => { const s = skillInput.trim(); if (s && !skills.includes(s)) setSkills([...skills, s]); setSkillInput("") }
  return (
    <div className="space-y-5">
      <label className="flex items-center gap-2 text-sm font-semibold text-ink"><input type="checkbox" checked={isFresher} onChange={(e) => setFresher(e.target.checked)} className="h-4 w-4 rounded border-gray-300" /> I&apos;m a fresher (no past jobs)</label>
      {!isFresher && rows.map((r, i) => (
        <div key={i} className="grid gap-3 rounded-xl border border-line p-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><L label="Company" required><input value={r.company} onChange={(e) => upd(i, { company: e.target.value })} className={fieldCls} /></L></div>
          <WorkRolesInput format="month" inputCls={fieldCls} company={r.company} roles={r.roles} onChange={(roles) => upd(i, { roles })} />
          {rows.length > 1 && <button type="button" onClick={() => setRows(rows.filter((_, j) => j !== i))} className="justify-self-end text-sm font-semibold text-red-600 hover:underline sm:col-span-2"><Trash2 className="mr-1 inline h-4 w-4" aria-hidden />Remove company</button>}
        </div>
      ))}
      {!isFresher && <button type="button" onClick={() => setRows([...rows, blankExp()])} className={plainBtn}><Plus className="h-4 w-4" aria-hidden /> Add another company</button>}
      <div>
        <p className="mb-2 text-[13px] font-semibold text-ink">Skills<RequiredMark /></p>
        <div className="mb-2 flex flex-wrap gap-2">
          {skills.map((s) => <span key={s} className="inline-flex items-center gap-1 rounded-full bg-brand-tint px-2.5 py-1 text-xs font-semibold text-brand-dark">{s}<button type="button" onClick={() => setSkills(skills.filter((x) => x !== s))} aria-label={`Remove ${s}`}><X className="h-3 w-3" aria-hidden /></button></span>)}
        </div>
        <div className="flex gap-2">
          <input value={skillInput} onChange={(e) => setSkillInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addSkill() } }} placeholder="Type a skill and press Enter" className={cn(fieldCls, "max-w-xs")} />
          <button type="button" onClick={addSkill} className={plainBtn}>Add</button>
        </div>
      </div>
    </div>
  )
}

function IdDocs({ fields, set, docs, setDocs, slots }: { fields: Fields; set: (k: keyof Fields) => React.ChangeEventHandler<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>; docs: Record<string, Doc>; setDocs: React.Dispatch<React.SetStateAction<Record<string, Doc>>>; slots: Doc[] }) {
  return (
    <div className="space-y-5">
      <Docs docs={docs} setDocs={setDocs} category="ID documents" slots={slots} />
      <div className="grid gap-4 sm:grid-cols-2">
        <L label="Passport number (if any)"><input value={fields.passportNumber ?? ""} onChange={set("passportNumber")} className={fieldCls} /></L>
        <L label="Passport expiry"><input type="date" value={fields.passportExpiry ?? ""} onChange={set("passportExpiry")} className={fieldCls} /></L>
      </div>
    </div>
  )
}

function Payslips({ isFresher, docs, setDocs, slots }: { isFresher: boolean; docs: Record<string, Doc>; setDocs: React.Dispatch<React.SetStateAction<Record<string, Doc>>>; slots: Doc[] }) {
  if (isFresher) return <p className="rounded-lg bg-page px-4 py-3 text-sm text-muted">You told us you&apos;re a fresher, so payslips aren&apos;t needed. Continue to the next step.</p>
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">Upload your last three payslips. Only the HR manager can see these.</p>
      <Docs docs={docs} setDocs={setDocs} category="Last 3 payslips" slots={slots} />
    </div>
  )
}

function Dependents({ rows, setRows, noDependents, setNoDep }: { rows: Dep[]; setRows: (r: Dep[]) => void; noDependents: boolean; setNoDep: (v: boolean) => void }) {
  const upd = (i: number, k: keyof Dep, v: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)))
  return (
    <div className="space-y-4">
      <label className="flex items-center gap-2 text-sm font-semibold text-ink"><input type="checkbox" checked={noDependents} onChange={(e) => setNoDep(e.target.checked)} className="h-4 w-4 rounded border-gray-300" /> I have no dependents</label>
      {!noDependents && rows.map((r, i) => (
        <div key={i} className="grid gap-3 rounded-xl border border-line p-4 sm:grid-cols-3">
          <L label="Name" required><input value={r.name ?? ""} onChange={(e) => upd(i, "name", e.target.value)} className={fieldCls} /></L>
          <L label="Relationship"><input value={r.relationship ?? ""} onChange={(e) => upd(i, "relationship", e.target.value)} className={fieldCls} /></L>
          <L label="Date of birth"><input type="date" value={r.dateOfBirth ?? ""} onChange={(e) => upd(i, "dateOfBirth", e.target.value)} className={fieldCls} /></L>
          {rows.length > 1 && <button type="button" onClick={() => setRows(rows.filter((_, j) => j !== i))} className="justify-self-start text-sm font-semibold text-red-600 hover:underline sm:col-span-3"><Trash2 className="mr-1 inline h-4 w-4" aria-hidden />Remove</button>}
        </div>
      ))}
      {!noDependents && <button type="button" onClick={() => setRows([...rows, blankDep()])} className={plainBtn}><Plus className="h-4 w-4" aria-hidden /> Add another</button>}
    </div>
  )
}

function Review({ steps, completed, onSubmit, pending }: { steps: StepItem[]; completed: Set<string>; onSubmit: () => void; pending: boolean }) {
  const [agree, setAgree] = useState(false)
  const sections = steps.filter((s) => s.key !== "review")
  const missing = sections.filter((s) => !completed.has(s.key))
  return (
    <div className="space-y-5">
      <p className="text-sm text-muted">Check that every section is done, then submit. HR will review your details and documents.</p>
      <ul className="space-y-2">
        {sections.map((s) => (
          <li key={s.key} className="flex items-center gap-2 text-sm"><span className={cn("flex h-5 w-5 items-center justify-center rounded-full", completed.has(s.key) ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700")}>{completed.has(s.key) ? <Check className="h-3.5 w-3.5" aria-hidden /> : <X className="h-3 w-3" aria-hidden />}</span><span className={completed.has(s.key) ? "text-ink" : "text-amber-800"}>{s.label}</span></li>
        ))}
      </ul>
      {missing.length > 0 && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Finish these first: {missing.map((s) => s.label).join(", ")}.</p>}
      <label className="flex items-start gap-2 text-sm text-ink"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-gray-300" /> I confirm the information and documents I have given are true and correct.</label>
      <button type="button" disabled={pending || !agree || missing.length > 0} onClick={onSubmit} className={mainBtn}>{pending ? "Submitting…" : "Submit to HR"}</button>
    </div>
  )
}

function Submitted({ name }: { name: string }) {
  return (
    <div className="mx-auto max-w-md rounded-2xl border border-line bg-white p-8 text-center">
      <CheckCircle2 className="mx-auto mb-3 h-12 w-12 text-emerald-500" aria-hidden />
      <h1 className="text-lg font-semibold text-ink">Thank you, {name}!</h1>
      <p className="mt-2 text-sm text-muted">Your pre-onboarding is submitted. HR will review it and get in touch. You can close this page.</p>
    </div>
  )
}

/* ---------------- Documents uploader ---------------- */

function Docs({ docs, setDocs, category, slots }: { docs: Record<string, Doc>; setDocs: React.Dispatch<React.SetStateAction<Record<string, Doc>>>; category: string; slots: Doc[] }) {
  const here = slots.filter((d) => d.category === category)
  return (
    <ul className="space-y-2.5">
      {here.map((d) => <UploadRow key={d.slot} doc={docs[d.slot] ?? d} setDocs={setDocs} />)}
    </ul>
  )
}

function UploadRow({ doc, setDocs }: { doc: Doc; setDocs: React.Dispatch<React.SetStateAction<Record<string, Doc>>> }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  async function upload(file: File) {
    setErr(null); setBusy(true)
    try {
      const body = new FormData()
      body.set("slot", doc.slot); body.set("file", file)
      const res = await fetch("/api/onboard/upload", { method: "POST", body })
      const json = await res.json().catch(() => ({ ok: false }))
      if (!res.ok || !json.ok) setErr(json.message ?? "Upload failed")
      else setDocs((p) => ({ ...p, [doc.slot]: { ...doc, uploaded: true, name: file.name, status: "PENDING", rejectionNote: null } }))
    } catch {
      setErr("Upload failed")
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5">
      <div className="min-w-0">
        <span className="block text-sm font-semibold text-ink">{doc.label}{doc.optional ? <span className="ml-2 text-xs font-normal text-muted">Optional</span> : <RequiredMark />}</span>
        <span className="block truncate text-xs text-muted">
          {doc.status === "VERIFIED" ? <span className="text-emerald-700">Verified</span> : doc.status === "REJECTED" ? <span className="text-red-600">Rejected{doc.rejectionNote ? `: ${doc.rejectionNote}` : ""} — please re-upload</span> : doc.uploaded ? (doc.name ?? "Uploaded") : "Not uploaded"}
          {err && <span className="text-red-600"> · {err}</span>}
        </span>
      </div>
      <label className={cn("inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-gray-300 px-3 text-xs font-semibold text-ink hover:bg-page", busy && "opacity-60")}>
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : doc.uploaded ? <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden /> : <Upload className="h-3.5 w-3.5" aria-hidden />}
        {doc.uploaded ? "Replace" : "Upload"}
        <input type="file" className="sr-only" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = "" }} />
      </label>
    </li>
  )
}

/* ---------------- helpers ---------------- */

const blankEdu = (): Edu => ({ id: "", school: "", degree: "", field: "", completion: "", interests: "", notes: "" })
const blankExp = (): Exp => ({ id: "", company: "", roles: [blankRole()] })
const blankDep = (): Dep => ({ id: "", name: "", relationship: "", dateOfBirth: "" })

/** Which fixed steps are done, by the same rule HR's progress bar uses (lib/joiners stepComplete), on what is typed now. */
function completedSet(s: {
  firstName: string; lastName: string; fields: Fields; skills: string[]; edu: Edu[]; exp: Exp[]; deps: Dep[]
  isFresher: boolean; noDependents: boolean; permSame: boolean; docs: Record<string, Doc>
}): Set<string> {
  const f = s.fields
  const shape = {
    firstName: s.firstName, lastName: s.lastName, dateOfBirth: f.dateOfBirth, fatherName: f.fatherName, gender: f.gender,
    maritalStatus: f.maritalStatus, emergencyName: f.emergencyName, emergencyNumber: f.emergencyNumber,
    curStreet: f.curStreet, curCity: f.curCity, curState: f.curState, curPin: f.curPin, curCountry: f.curCountry,
    permSame: s.permSame, permStreet: f.permStreet, skills: s.skills, isFresher: s.isFresher, noDependents: s.noDependents,
  }
  const counts = {
    docs: new Set(Object.values(s.docs).filter((d) => d.uploaded).map((d) => d.slot)),
    education: s.edu.filter((e) => e.school?.trim()).length,
    experience: s.exp.filter((e) => e.company.trim()).length,
    dependents: s.deps.filter((d) => d.name?.trim()).length,
  }
  return new Set(STEPS.filter((st) => st.key !== "review" && stepComplete(shape, st.key, counts)).map((st) => st.key))
}
