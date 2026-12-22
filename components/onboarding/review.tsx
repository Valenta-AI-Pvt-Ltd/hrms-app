"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, Check, CheckCircle2, Eye, X } from "lucide-react"
import { ConvertModal } from "@/components/onboarding/convert-modal"
import { mainBtn, plainBtn, Panel, fieldCls } from "@/components/it-assets/panel"
import { Tag } from "@/components/it-assets/parts"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { STAGE, STEPS, type OnboardingStage } from "@/lib/joiners"
import { decideDocAction, deleteJoinerAction, requestChangesAction, undoConvertAction } from "@/server/actions/joiners"
import { cn } from "@/lib/utils"

type Doc = { slot: string; label: string; category: string; optional: boolean; hrManagerOnly: boolean; needed: boolean; uploaded: boolean; name: string | null; status: string; rejectionNote: string | null }
export type ReviewData = {
  id: string; name: string; designation: string | null; location: string | null; stage: OnboardingStage
  joining: string; submitted: string | null
  job: Record<string, string | null>
  docs: Doc[]; sections: { key: string; done: boolean }[]; seesPayslips: boolean
  canManage: boolean; convertedEmployeeId: string | null
  before: { submitted: boolean; jobComplete: boolean; allVerified: boolean }; canConvert: boolean
}

const STEP_LABEL = Object.fromEntries(STEPS.map((s) => [s.key, s.label]))

export function Review({ orgSlug, data }: { orgSlug: string; data: ReviewData }) {
  const router = useRouter()
  const { pending, message, run } = useRun()
  const [converting, setConverting] = useState(false)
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

function groupBy<T>(xs: T[], key: (x: T) => string): Record<string, T[]> {
  const out: Record<string, T[]> = {}
  for (const x of xs) (out[key(x)] ??= []).push(x)
  return out
}
