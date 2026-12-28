"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, Check, CheckCircle2, Eye, Plus, Trash2, X } from "lucide-react"
import { ConvertModal } from "@/components/onboarding/convert-modal"
import { EditDrawer, type EditValues } from "@/components/onboarding/edit-drawer"
import type { ManagerChoice } from "@/components/onboarding/add-drawer"
import { mainBtn, plainBtn, Panel, fieldCls } from "@/components/it-assets/panel"
import { Tag } from "@/components/it-assets/parts"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { STAGE, STEPS, type OnboardingStage } from "@/lib/joiners"
import { DEFAULT_SECTION, FIELD_TYPES, FIELD_TYPE_LABEL, needsOptions, type FieldType, type FileAccess } from "@/lib/form-templates"
import { addCandidateFieldAction, removeCandidateFieldAction, removeCandidateSectionAction } from "@/server/actions/form-templates"
import { decideDocAction, deleteJoinerAction, requestChangesAction, undoConvertAction } from "@/server/actions/joiners"
import { cn } from "@/lib/utils"
import { roleLine, type WorkRole } from "@/lib/work-roles"
import { RequiredMark } from "@/components/ui/required-mark"

type Doc = { slot: string; label: string; category: string; optional: boolean; hrManagerOnly: boolean; needed: boolean; uploaded: boolean; name: string | null; status: string; rejectionNote: string | null }
export type ReviewData = {
  id: string; name: string; designation: string | null; location: string | null; stage: OnboardingStage
  joining: string; submitted: string | null
  job: Record<string, string | null>
  docs: Doc[]; sections: { key: string; done: boolean }[]; seesPayslips: boolean
  canManage: boolean; convertedEmployeeId: string | null
  custom: { sectionNames: string[]; canAddFields: boolean; sections: { name: string; removed: boolean; fields: { key: string; label: string; type: string; options: string[]; value: string; file: { name: string } | null; removed: boolean }[] }[] }
  entered: Entered
  edit: EditValues
  before: { submitted: boolean; jobComplete: boolean; allVerified: boolean }; canConvert: boolean
}

type Entered = {
  about: { dateOfBirth: string | null; fatherName: string | null; gender: string | null; bloodGroup: string | null; maritalStatus: string | null; weddingDate: string | null; mobile: string | null; emergencyName: string | null; emergencyNumber: string | null; aboutMe: string | null }
  address: { current: string; permSame: boolean; permanent: string }
  passport: { number: string | null; expiry: string | null }
  skills: string[]
  isFresher: boolean
  education: { school: string | null; degree: string | null; field: string | null; completion: string | null; interests: string | null; notes: string | null }[]
  experience: { company: string | null; jobTitle: string | null; current: boolean; fromDate: string | null; toDate: string | null; description: string | null; roles: WorkRole[] }[]
  noDependents: boolean
  dependents: { name: string | null; relationship: string | null; dateOfBirth: string | null }[]
}

const STEP_LABEL = Object.fromEntries(STEPS.map((s) => [s.key, s.label]))

export function Review({ orgSlug, data, managers }: { orgSlug: string; data: ReviewData; managers: ManagerChoice[] }) {
  const router = useRouter()
  const { pending, message, run } = useRun()
  const [converting, setConverting] = useState(false)
  const [editing, setEditing] = useState(false)
  const [changes, setChanges] = useState(false)
  const [rejecting, setRejecting] = useState<Doc | null>(null)
  const [danger, setDanger] = useState<"undo" | "delete" | null>(null)
  const converted = data.stage === "CONVERTED"

  const verify = (slot: string) => run(() => decideDocAction(orgSlug, data.id, slot, "verify", ""), () => router.refresh())

  const byCategory = groupBy(data.docs, (d) => d.category)

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <Link href={`/${orgSlug}/onboarding`} className="mb-2 inline-flex items-center gap-1.5 text-[13px] font-semibold text-muted hover:text-ink"><ArrowLeft className="h-4 w-4" aria-hidden /> Candidates</Link>
          <h1 className="text-xl font-semibold text-ink sm:text-2xl">{data.name}</h1>
          <p className="mt-1 text-[13px] text-muted">{data.designation ?? "—"} · {data.location ?? "—"} · Joining {data.joining}</p>
          <div className="mt-2"><Tag tone={STAGE[data.stage].tone}>{STAGE[data.stage].label}</Tag></div>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {converted ? (
            <>
              {data.convertedEmployeeId && <Link href={`/${orgSlug}/people/${data.convertedEmployeeId}`} className={plainBtn}>View employee profile</Link>}
              {data.canManage && <button type="button" disabled={pending} onClick={() => setDanger("undo")} className={plainBtn}>Undo conversion</button>}
            </>
          ) : (
            <>
              {data.canManage && <button type="button" disabled={pending} onClick={() => setDanger("delete")} className="inline-flex h-10 items-center rounded-full border border-red-200 px-4 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60">Delete candidate</button>}
              <button type="button" disabled={pending} onClick={() => setEditing(true)} className={plainBtn}>Edit details</button>
              <button type="button" disabled={pending} onClick={() => setChanges(true)} className={plainBtn}>Request changes</button>
              <button type="button" disabled={pending || !data.canConvert} onClick={() => setConverting(true)} className={mainBtn} title={data.canConvert ? undefined : "Verify every required document first"}>Convert to employee</button>
            </>
          )}
        </div>
      </div>

      <RunMessage message={message} />

      <div className="grid gap-5 lg:grid-cols-[1fr_1.4fr_1fr]">
        {/* Sections the candidate filled */}
        <section className="rounded-2xl border border-line bg-white p-5">
          <h2 className="mb-3 text-sm font-semibold text-ink">Sections</h2>
          <ul className="space-y-2">
            {data.sections.map((s) => (
              <li key={s.key} className="flex items-center gap-2 text-sm">
                <span className={cn("flex h-5 w-5 items-center justify-center rounded-full", s.done ? "bg-emerald-100 text-emerald-700" : "bg-gray-100 text-gray-400")}>{s.done ? <Check className="h-3.5 w-3.5" aria-hidden /> : null}</span>
                <span className={s.done ? "text-ink" : "text-muted"}>{STEP_LABEL[s.key] ?? s.key}</span>
              </li>
            ))}
          </ul>
          {!data.before.submitted && <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">The candidate has not submitted yet.</p>}
        </section>

        {/* Documents to verify */}
        <section className="space-y-4">
          {Object.entries(byCategory).map(([cat, docs]) => (
            <div key={cat} className="rounded-2xl border border-line bg-white p-5">
              <h2 className="mb-3 text-sm font-semibold text-ink">{cat}{cat === "Last 3 payslips" && <span className="ml-2 text-xs font-normal text-muted">HR manager only</span>}</h2>
              <ul className="space-y-2.5">
                {docs.map((d) => (
                  <li key={d.slot} className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5">
                    <div className="min-w-0">
                      <span className="block text-sm font-semibold text-ink">{d.label}{d.optional && <span className="ml-2 text-xs font-normal text-muted">Optional</span>}</span>
                      <span className="block truncate text-xs text-muted">{d.uploaded ? d.name : "Not uploaded"}{d.status === "REJECTED" && d.rejectionNote ? ` · ${d.rejectionNote}` : ""}</span>
                    </div>
                    <div className="flex flex-shrink-0 items-center gap-1.5">
                      {d.status === "VERIFIED" ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700"><CheckCircle2 className="h-4 w-4" aria-hidden /> Verified</span>
                      ) : d.uploaded ? (
                        <>
                          <a href={`/api/onboarding/doc?id=${data.id}&slot=${d.slot}`} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1 rounded-full border border-gray-300 px-3 text-xs font-semibold text-ink hover:bg-page"><Eye className="h-3.5 w-3.5" aria-hidden /> View</a>
                          <button type="button" disabled={pending} onClick={() => setRejecting(d)} className="inline-flex h-8 items-center rounded-full border border-gray-300 px-3 text-xs font-semibold text-ink hover:bg-page">Reject</button>
                          <button type="button" disabled={pending} onClick={() => verify(d.slot)} className="inline-flex h-8 items-center rounded-full bg-brand px-3 text-xs font-semibold text-white hover:bg-brand-dark">Verify</button>
                        </>
                      ) : (
                        <span className="text-xs text-muted">{d.needed ? "Waiting" : "Optional"}</span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>

        {/* Job details + before converting */}
        <aside className="space-y-4">
          <div className="rounded-2xl border border-line bg-white p-5">
            <h2 className="mb-3 text-sm font-semibold text-ink">Job details</h2>
            <dl className="space-y-2 text-sm">
              {JOB_ROWS.map(([k, label]) => (
                <div key={k} className="flex justify-between gap-3"><dt className="text-muted">{label}</dt><dd className="text-right font-medium text-ink">{data.job[k] || "—"}</dd></div>
              ))}
            </dl>
          </div>
          <div className="rounded-2xl border border-line bg-white p-5">
            <h2 className="mb-3 text-sm font-semibold text-ink">Before converting</h2>
            <ul className="space-y-2 text-sm">
              <Need ok={data.before.submitted}>Candidate has submitted</Need>
              <Need ok={data.before.jobComplete}>Designation, joining date and manager set</Need>
              <Need ok={data.before.allVerified}>All required documents verified</Need>
            </ul>
          </div>
        </aside>
      </div>

      <EnteredPanel e={data.entered} submitted={data.before.submitted} />

      {(data.custom.sections.length > 0 || data.custom.canAddFields) && <CustomReview orgSlug={orgSlug} id={data.id} custom={data.custom} onChanged={() => router.refresh()} />}

      {editing && <EditDrawer orgSlug={orgSlug} id={data.id} managers={managers} initial={data.edit} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); router.refresh() }} />}
      {converting && <ConvertModal orgSlug={orgSlug} id={data.id} name={data.name} email={data.job.officialEmail || null} joining={data.joining} onClose={() => setConverting(false)} onDone={() => { setConverting(false); router.refresh() }} />}
      {changes && <ChangesModal orgSlug={orgSlug} id={data.id} onClose={() => setChanges(false)} onDone={() => { setChanges(false); router.refresh() }} />}
      {rejecting && <RejectModal orgSlug={orgSlug} id={data.id} doc={rejecting} onClose={() => setRejecting(null)} onDone={() => { setRejecting(null); router.refresh() }} />}
      {danger === "undo" && <DangerModal title="Undo conversion" confirmLabel="Undo conversion" body="This removes the employee record and account that were created, and puts the candidate back to Ready. Any data they have added since will be lost." action={() => undoConvertAction(orgSlug, data.id)} onClose={() => setDanger(null)} onDone={() => { setDanger(null); router.refresh() }} />}
      {danger === "delete" && <DangerModal title="Delete candidate" confirmLabel="Delete candidate" body={`This permanently removes ${data.name} and everything they uploaded. This cannot be undone.`} action={() => deleteJoinerAction(orgSlug, data.id)} onClose={() => setDanger(null)} onDone={() => router.push(`/${orgSlug}/onboarding`)} />}
    </div>
  )
}

function DangerModal({ title, confirmLabel, body, action, onClose, onDone }: { title: string; confirmLabel: string; body: string; action: () => Promise<{ ok: boolean; message?: string }>; onClose: () => void; onDone: () => void }) {
  const { pending, message, run } = useRun()
  return (
    <Panel title={title} busy={pending} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-muted">{body}</p>
        <RunMessage message={message} onlyErrors />
        <div className="flex gap-2.5">
          <button type="button" disabled={pending} onClick={() => run(action, onDone)} className="inline-flex h-10 items-center rounded-full bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60">{pending ? "Working…" : confirmLabel}</button>
          <button type="button" onClick={onClose} className={plainBtn}>Cancel</button>
        </div>
      </div>
    </Panel>
  )
}

const JOB_ROWS: [string, string][] = [
  ["designation", "Designation"], ["joiningDate", "Joining date"], ["location", "Location"], ["manager", "Reporting manager"],
  ["level", "Level"], ["employeeType", "Employee type"], ["serviceLine", "Service line"], ["serviceRegion", "Service region"],
  ["wfhCategory", "WFH category"], ["officialEmail", "Official email"],
]

function Need({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2">
      <span className={cn("flex h-5 w-5 items-center justify-center rounded-full", ok ? "bg-emerald-100 text-emerald-700" : "bg-gray-100 text-gray-400")}>{ok ? <Check className="h-3.5 w-3.5" aria-hidden /> : <X className="h-3 w-3" aria-hidden />}</span>
      <span className={ok ? "text-ink" : "text-muted"}>{children}</span>
    </li>
  )
}

function ChangesModal({ orgSlug, id, onClose, onDone }: { orgSlug: string; id: string; onClose: () => void; onDone: () => void }) {
  const { pending, message, run } = useRun()
  const [note, setNote] = useState("")
  return (
    <Panel title="Request changes" busy={pending} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); run(() => requestChangesAction(orgSlug, id, note), onDone) }} className="space-y-4">
        <p className="text-sm text-muted">The candidate can edit the form again. Tell them what to fix.</p>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={4} placeholder="e.g. The PAN card image is blurred — please re-upload." className={cn(fieldCls, "h-auto py-2")} />
        <RunMessage message={message} onlyErrors />
        <div className="flex gap-2.5"><button type="submit" disabled={pending} className={mainBtn}>{pending ? "Sending…" : "Request changes"}</button><button type="button" onClick={onClose} className={plainBtn}>Cancel</button></div>
      </form>
    </Panel>
  )
}

function RejectModal({ orgSlug, id, doc, onClose, onDone }: { orgSlug: string; id: string; doc: Doc; onClose: () => void; onDone: () => void }) {
  const { pending, message, run } = useRun()
  const [note, setNote] = useState("")
  return (
    <Panel title={`Reject: ${doc.label}`} busy={pending} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); run(() => decideDocAction(orgSlug, id, doc.slot, "reject", note), onDone) }} className="space-y-4">
        <p className="text-sm text-muted">Say why, so the candidate can re-upload the right file.</p>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="Reason" className={cn(fieldCls, "h-auto py-2")} />
        <RunMessage message={message} onlyErrors />
        <div className="flex gap-2.5"><button type="submit" disabled={pending} className={mainBtn}>{pending ? "Saving…" : "Reject document"}</button><button type="button" onClick={onClose} className={plainBtn}>Cancel</button></div>
      </form>
    </Panel>
  )
}

function Row({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-medium text-ink">{value && value.trim() ? value : <span className="text-muted">—</span>}</dd>
    </div>
  )
}

function EnteredPanel({ e, submitted }: { e: Entered; submitted: boolean }) {
  const anyAbout = Object.values(e.about).some((v) => v && String(v).trim())
  return (
    <section className="rounded-2xl border border-line bg-white p-5">
      <h2 className="mb-1 text-sm font-semibold text-ink">What the candidate entered</h2>
      <p className="mb-4 text-xs text-muted">The details the candidate typed into the form{submitted ? "" : " (not submitted yet)"}.</p>

      <div className="grid gap-5 lg:grid-cols-2">
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">About you</h3>
          {anyAbout ? (
            <dl className="space-y-2 text-sm">
              <Row label="Date of birth" value={e.about.dateOfBirth} />
              <Row label="Father's name" value={e.about.fatherName} />
              <Row label="Gender" value={e.about.gender} />
              <Row label="Blood group" value={e.about.bloodGroup} />
              <Row label="Marital status" value={e.about.maritalStatus} />
              <Row label="Wedding date" value={e.about.weddingDate} />
              <Row label="Mobile" value={e.about.mobile} />
              <Row label="Emergency contact" value={[e.about.emergencyName, e.about.emergencyNumber].filter(Boolean).join(" · ") || null} />
              <Row label="About" value={e.about.aboutMe} />
            </dl>
          ) : <Empty />}
        </div>

        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Address</h3>
          <dl className="space-y-2 text-sm">
            <Row label="Current" value={e.address.current || null} />
            <Row label="Permanent" value={e.address.permSame ? "Same as current" : (e.address.permanent || null)} />
          </dl>
          <h3 className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide text-muted">ID</h3>
          <dl className="space-y-2 text-sm">
            <Row label="Passport number" value={e.passport.number} />
            <Row label="Passport expiry" value={e.passport.expiry} />
          </dl>
          {e.skills.length > 0 && (
            <>
              <h3 className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide text-muted">Skills</h3>
              <div className="flex flex-wrap gap-1.5">{e.skills.map((s) => <span key={s} className="rounded-full bg-page px-2.5 py-1 text-xs text-ink">{s}</span>)}</div>
            </>
          )}
        </div>

        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Education</h3>
          {e.education.length ? (
            <ul className="space-y-2">
              {e.education.map((ed, i) => (
                <li key={i} className="rounded-lg border border-line px-3 py-2 text-sm">
                  <p className="font-medium text-ink">{[ed.degree, ed.field].filter(Boolean).join(" · ") || "Qualification"}</p>
                  <p className="text-xs text-muted">{[ed.school, ed.completion].filter(Boolean).join(" · ") || "—"}</p>
                  {ed.notes && <p className="mt-1 text-xs text-muted">{ed.notes}</p>}
                </li>
              ))}
            </ul>
          ) : <Empty />}
        </div>

        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Experience</h3>
          {e.isFresher ? <p className="text-sm text-muted">Fresher — no prior experience.</p> : e.experience.length ? (
            <ul className="space-y-2">
              {e.experience.map((ex, i) => (
                <li key={i} className="rounded-lg border border-line px-3 py-2 text-sm">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                    <p className="font-medium text-ink">{ex.company || "Company"}</p>
                    <p className="text-xs text-muted">{[ex.fromDate, ex.current ? "Present" : ex.toDate].filter(Boolean).join(" – ") || "—"}</p>
                  </div>
                  {ex.roles.length ? (
                    // Earliest first, so HR reads the progression at this company
                    <ol className="mt-1.5 space-y-1.5 border-l-2 border-brand/20 pl-3">
                      {ex.roles.map((r, k) => (
                        <li key={k}>
                          <p className="text-[13px] text-ink">{roleLine(r, (d) => d)}</p>
                          {r.description && <p className="text-xs text-muted">{r.description}</p>}
                        </li>
                      ))}
                    </ol>
                  ) : (
                    ex.jobTitle && <p className="text-[13px] text-ink">{ex.jobTitle}</p>
                  )}
                </li>
              ))}
            </ul>
          ) : <Empty />}

          <h3 className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide text-muted">Family / dependents</h3>
          {e.noDependents ? <p className="text-sm text-muted">No dependents.</p> : e.dependents.length ? (
            <ul className="space-y-1.5">
              {e.dependents.map((d, i) => (
                <li key={i} className="text-sm text-ink">{d.name}{d.relationship ? <span className="text-muted"> · {d.relationship}</span> : null}{d.dateOfBirth ? <span className="text-muted"> · {d.dateOfBirth}</span> : null}</li>
              ))}
            </ul>
          ) : <Empty />}
        </div>
      </div>
    </section>
  )
}

function Empty() {
  return <p className="text-sm text-muted">Nothing entered yet.</p>
}

type Removal = { kind: "field"; fieldKey: string; label: string } | { kind: "section"; name: string }

function CustomReview({ orgSlug, id, custom, onChanged }: { orgSlug: string; id: string; custom: ReviewData["custom"]; onChanged: () => void }) {
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<Removal | null>(null)
  const canEdit = custom.canAddFields
  const show = (f: ReviewData["custom"]["sections"][number]["fields"][number]) => {
    if (f.type === "CHECKBOX") { try { const a = JSON.parse(f.value); return Array.isArray(a) ? a.join(", ") : f.value } catch { return f.value } }
    return f.value
  }
  return (
    <section className="rounded-2xl border border-line bg-white p-5">
      <div className="mb-1 flex items-start justify-between gap-4">
        <h2 className="text-sm font-semibold text-ink">Additional details</h2>
        {canEdit && <button type="button" onClick={() => setAdding(true)} className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-xs font-semibold text-ink hover:bg-page"><Plus className="h-3.5 w-3.5" aria-hidden /> Add field</button>}
      </div>
      <p className="mb-4 text-xs text-muted">What the candidate filled in for the sections HR configured.{canEdit ? " Add or remove fields and sections for this candidate — it affects only them." : ""}</p>
      {custom.sections.length > 0 ? (
        <div className="grid gap-5 sm:grid-cols-2">
          {custom.sections.map((sec) => (
            <div key={sec.name}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{sec.name}</h3>
                {canEdit && !sec.removed && <button type="button" onClick={() => setRemoving({ kind: "section", name: sec.name })} className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-600 hover:text-red-700"><Trash2 className="h-3 w-3" aria-hidden /> Delete section</button>}
              </div>
              <dl className="space-y-2 text-sm">
                {sec.fields.map((f) => (
                  <div key={f.key} className="group flex items-start justify-between gap-3">
                    <dt className="text-muted">{f.label}</dt>
                    <dd className="flex items-center gap-2 text-right font-medium text-ink">
                      {f.type === "FILE"
                        ? (f.file ? <a href={`/api/onboarding/doc?id=${id}&field=${encodeURIComponent(f.key)}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-brand hover:underline"><Eye className="h-3.5 w-3.5" aria-hidden /> View</a> : <span className="text-muted">Not uploaded</span>)
                        : (show(f) || <span className="text-muted">—</span>)}
                      {canEdit && !f.removed && <button type="button" onClick={() => setRemoving({ kind: "field", fieldKey: f.key, label: f.label })} aria-label={`Remove ${f.label}`} className="text-gray-300 hover:text-red-600"><X className="h-3.5 w-3.5" aria-hidden /></button>}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted">No extra fields yet. Use <span className="font-medium text-ink">Add field</span> to ask this candidate for something specific, like a 4th-month payslip.</p>
      )}
      {adding && <AddFieldPanel orgSlug={orgSlug} id={id} sections={custom.sectionNames} onClose={() => setAdding(false)} onDone={() => { setAdding(false); onChanged() }} />}
      {removing && (
        <DangerModal
          title={removing.kind === "section" ? `Delete section "${removing.name}"` : `Remove "${removing.label}"`}
          confirmLabel={removing.kind === "section" ? "Delete section" : "Remove field"}
          body={removing.kind === "section"
            ? `This removes the "${removing.name}" section and its fields from this candidate's form only. Anything they already answered is kept.`
            : `This removes "${removing.label}" from this candidate's form only. Anything they already answered is kept.`}
          action={() => removing.kind === "section" ? removeCandidateSectionAction(orgSlug, id, removing.name) : removeCandidateFieldAction(orgSlug, id, removing.fieldKey)}
          onClose={() => setRemoving(null)}
          onDone={() => { setRemoving(null); onChanged() }}
        />
      )}
    </section>
  )
}

const SECTION_NEW = "__new__"

function AddFieldPanel({ orgSlug, id, sections, onClose, onDone }: { orgSlug: string; id: string; sections: string[]; onClose: () => void; onDone: () => void }) {
  const { pending, message, run } = useRun()
  const sectionOptions = Array.from(new Set([DEFAULT_SECTION, ...sections]))
  const [label, setLabel] = useState("")
  const [type, setType] = useState<FieldType>("TEXT")
  const [sectionSel, setSectionSel] = useState(sectionOptions[0])
  const [newSection, setNewSection] = useState("")
  const [required, setRequired] = useState(false)
  const [help, setHelp] = useState("")
  const [optionsText, setOptionsText] = useState("")
  const [fileAccess, setFileAccess] = useState<FileAccess>("PAY")
  const creatingSection = sectionSel === SECTION_NEW
  const section = creatingSection ? newSection : sectionSel

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const options = needsOptions(type) ? optionsText.split("\n").map((o) => o.trim()).filter(Boolean) : []
    run(() => addCandidateFieldAction(orgSlug, id, { label: label.trim(), type, required, options, help: help.trim(), section: section.trim(), fileAccess }), onDone)
  }

  return (
    <Panel title="Add a field for this candidate" busy={pending} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-xs text-muted">Fields marked <span className="text-red-600">*</span> are required.</p>
        <p className="text-sm text-muted">This asks only this candidate for one more thing. If they share a form with others, they get their own private copy first — nobody else is changed.</p>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-muted">Label<RequiredMark /></span>
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Payslip — month 4" className={fieldCls} required />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-muted">Type</span>
            <select value={type} onChange={(e) => setType(e.target.value as FieldType)} className={fieldCls}>
              {FIELD_TYPES.map((t) => <option key={t} value={t}>{FIELD_TYPE_LABEL[t].label}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-muted">Section</span>
            <select value={sectionSel} onChange={(e) => setSectionSel(e.target.value)} className={fieldCls}>
              {sectionOptions.map((s) => <option key={s} value={s}>{s}</option>)}
              <option value={SECTION_NEW}>+ Create new section…</option>
            </select>
          </label>
        </div>
        {creatingSection && (
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-muted">New section name</span>
            <input value={newSection} onChange={(e) => setNewSection(e.target.value)} placeholder="e.g. Payslips" className={fieldCls} autoFocus />
          </label>
        )}
        {type === "FILE" && (
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-muted">Who can open the uploaded file</span>
            <select value={fileAccess} onChange={(e) => setFileAccess(e.target.value as FileAccess)} className={fieldCls}>
              <option value="PAY">Pay data: people who can see previous payslips</option>
              <option value="ID">ID document: people who can see ID documents</option>
            </select>
            <span className="mt-1 block text-[11px] text-muted">Follows the Access &amp; visibility table. Pick pay data for anything about salary, bank or tax.</span>
          </label>
        )}
        {needsOptions(type) && (
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-muted">Options (one per line)<RequiredMark /></span>
            <textarea value={optionsText} onChange={(e) => setOptionsText(e.target.value)} rows={3} placeholder={"Option one\nOption two"} className={cn(fieldCls, "h-auto py-2")} />
          </label>
        )}
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-muted">Help text (optional)</span>
          <input value={help} onChange={(e) => setHelp(e.target.value)} placeholder="Shown under the field on the candidate's form" className={fieldCls} />
        </label>
        <label className="flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={required} onChange={(e) => setRequired(e.target.checked)} className="h-4 w-4 rounded border-gray-300" /> Required before the candidate can submit
        </label>
        <RunMessage message={message} onlyErrors />
        <div className="flex gap-2.5">
          <button type="submit" disabled={pending || !label.trim() || (creatingSection && !newSection.trim())} className={mainBtn}>{pending ? "Adding…" : "Add field"}</button>
          <button type="button" onClick={onClose} className={plainBtn}>Cancel</button>
        </div>
      </form>
    </Panel>
  )
}

function groupBy<T>(xs: T[], key: (x: T) => string): Record<string, T[]> {
  const out: Record<string, T[]> = {}
  for (const x of xs) (out[key(x)] ??= []).push(x)
  return out
}
