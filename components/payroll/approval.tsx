"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Check, Lock, LockOpen, Send, Undo2 } from "lucide-react"
import { fieldCls, FormButtons, mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { useDisplay } from "@/components/display-provider"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { rupees } from "@/lib/payroll/format"
import { decidePayroll, lockPayroll, submitPayroll, unlockPayroll } from "@/server/actions/payroll/runs"
import type { Run } from "@/server/payroll/runs"

type Step = "submit" | "takeBack" | "approve" | "sendBack" | "lock" | "withdraw" | "unlock"
const STEP: Record<Step, { title: string; button: string; reason?: true; about: string }> = {
  submit: { title: "Send for approval", button: "Send for approval", about: "A Super Admin checks and approves it. Nobody can change it while it waits." },
  takeBack: { title: "Take it back", button: "Take it back", about: "You can then change and calculate it again." },
  approve: { title: "Approve this payroll", button: "Approve", about: "You confirm that these salaries are right. The next step locks the month." },
  sendBack: { title: "Send it back", button: "Send it back", reason: true, about: "The person who prepared it gets a notice with your reason." },
  lock: { title: "Lock the month", button: "Lock the month", about: "The salaries become final, and the next month can be calculated. Only a Super Admin can unlock it again." },
  withdraw: { title: "Take the approval back", button: "Take the approval back", reason: true, about: "The payroll can then be changed, and needs a new approval." },
  unlock: { title: "Unlock the month", button: "Unlock", reason: true, about: "The payroll can then be changed, and needs a new approval. Published payslips of this month are taken back. All admins get a notice." },
}
type Event = Run["approval"]["events"][number]
const said = (e: Event, what: string) => e.to === "SUBMITTED" ? "sent it for approval" : e.to === "APPROVED" ? "approved it" : e.to === "LOCKED" ? `locked ${what}` : e.to === "PAID" ? "paid it"
  : e.from === "LOCKED" ? `unlocked ${what}` : e.from === "APPROVED" ? "took the approval back" : e.reason ? "sent it back" : "took it back"

/** What happens next with a calculated payroll, and what happened before. */
/** What a month and a final settlement have in common */
type Decided = Pick<Run, "id" | "status" | "changed" | "approval" | "people"> & { totals: Pick<Run["totals"], "net"> }
const SETTLEMENT: Partial<Record<Step, Partial<(typeof STEP)[Step]>>> = {
  approve: { title: "Approve this settlement", about: "You confirm that these amounts are right. The next step makes them final." }, sendBack: { about: STEP.sendBack.about },
  lock: { title: "Make it final", button: "Make it final", about: "The amounts become final. Only a Super Admin can unlock them again." }, withdraw: { about: "The settlement can then be changed, and needs a new approval." },
  unlock: { title: "Unlock the settlement", about: "It can then be changed, and needs a new approval. A published payslip of it is taken back. All admins get a notice." },
}

/** settlement: of one person, not a whole month. Then every warning needs a reason first. */
export function ApprovalBox({ orgSlug, run: r, inputsOpen, superAdmin, blocking, warnings, settlement = false }: { orgSlug: string; settlement?: boolean; run: Decided; inputsOpen: boolean; superAdmin: boolean; blocking: number; warnings: number }) {
  const show = useDisplay(), [step, setStep] = useState<Step | null>(null), a = r.approval, s = r.status
  if (!["REVIEW", "SUBMITTED", "APPROVED", "LOCKED", "PAID"].includes(s)) return null
  const left = [blocking ? "Solve the problems below" : "", inputsOpen ? "Close the inputs on page 1" : "", settlement && warnings ? "Write a reason for each warning above" : "", r.changed ? "Calculate again" : ""].filter(Boolean)
  const text = s === "REVIEW" ? (left.length ? "Before you can send it for approval:" : `Everything is ready. Check the ${settlement ? "amounts" : "salaries"}, then send them for approval.`)
    : s === "SUBMITTED" ? (a.mayDecide ? `${a.preparedBy} asks for your approval.` : "A Super Admin must approve it, but not the person who prepared it.")
    : s === "APPROVED" ? (a.mayDecide ? settlement ? "Approved. Now make it final." : "Approved. Lock the month to make the salaries final." : `Approved. A Super Admin must ${settlement ? "make it final" : "lock the month"}, but not the person who prepared it.`)
    : s === "LOCKED" ? settlement ? "This settlement is final." : "The salaries of this month are final." : settlement ? "This settlement is paid." : "The salaries of this month are paid."
  const button = (k: Step, Icon: typeof Check, main = false, disabled = false) => <button type="button" disabled={disabled} className={main ? mainBtn : plainBtn} onClick={() => setStep(k)}><Icon aria-hidden /> {(settlement && SETTLEMENT[k]?.button) || STEP[k].button}</button>
  return (
    <section aria-label="Approval" className="rounded-2xl border border-line bg-white p-4 text-sm sm:p-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div>
          <h2 className="font-semibold text-ink">Approval</h2>
          <p className="mt-0.5 text-muted">{text}</p>
          {s === "REVIEW" && left.length > 0 && <ul className="mt-1 list-disc pl-5 text-ink">{left.map((l) => <li key={l}>{l}</li>)}</ul>}
        </div>
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          {s === "REVIEW" && button("submit", Send, true, left.length > 0)}
          {s === "SUBMITTED" && a.mine && button("takeBack", Undo2)}
          {s === "SUBMITTED" && a.mayDecide && <>{!a.mine && button("sendBack", Undo2)}{button("approve", Check, true)}</>}
          {s === "APPROVED" && a.mayDecide && <>{button("withdraw", Undo2)}{button("lock", Lock, true)}</>}
          {s === "LOCKED" && superAdmin && button("unlock", LockOpen)}
        </div>
      </div>
      {s === "REVIEW" && a.events[0]?.reason && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-amber-900">{a.events[0].by} {said(a.events[0], settlement ? "the settlement" : "the month")}: {a.events[0].reason}</p>}
      {a.onePerson && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-amber-900">One person prepared and approved this payroll. The payroll settings allow this.</p>}
      {a.events.length > 0 && (
        <details className="mt-3" open={a.events.length < 4}>
          <summary className="cursor-pointer font-semibold text-ink">History</summary>
          <ol className="mt-2 space-y-1.5 text-muted">{a.events.map((e) => <li key={e.id}><span className="text-ink">{e.by} {said(e, settlement ? "the settlement" : "the month")}</span> · {show.dateTime(e.at)}{e.reason && <span className="block">Reason: {e.reason}</span>}</li>)}</ol>
        </details>
      )}
      {step && <StepPanel key={step} orgSlug={orgSlug} run={r} settlement={settlement} step={step} warnings={warnings} onClose={() => setStep(null)} />}
    </section>
  )
}

function StepPanel({ orgSlug, run: r, settlement, step, warnings, onClose }: { orgSlug: string; settlement: boolean; run: Decided; step: Step; warnings: number; onClose: () => void }) {
  const router = useRouter(), { pending, message, run } = useRun(), [reason, setReason] = useState(""), s = { ...STEP[step], ...(settlement ? SETTLEMENT[step] : {}) }, d = { runId: r.id, revision: r.approval.revision }
  const act = () => step === "submit" || step === "takeBack" ? submitPayroll(orgSlug, { ...d, submit: step === "submit" })
    : step === "lock" ? lockPayroll(orgSlug, d) : step === "unlock" ? unlockPayroll(orgSlug, { ...d, reason }) : decidePayroll(orgSlug, { ...d, approve: step === "approve", ...(s.reason ? { reason } : {}) })
  return (
    <Panel title={s.title} busy={pending} onClose={onClose}>
      <form className="space-y-4 text-sm" onSubmit={(e) => { e.preventDefault(); run(act, () => { onClose(); router.refresh() }) }}>
        <dl className="grid grid-cols-2 gap-4 rounded-xl bg-page p-4">{[...(settlement ? [] : [["People", String(r.people)]]), [settlement ? "Net amount" : "Net salary", rupees(r.totals.net)]].map(([k, v]) => <div key={k}><dt className="text-[13px] text-muted">{k}</dt><dd className="text-lg font-semibold tabular-nums text-ink">{v}</dd></div>)}</dl>
        <p className="text-muted">{s.about}</p>
        {(step === "submit" || step === "approve") && warnings > 0 && <p className="rounded-xl bg-amber-50 p-3 text-amber-900">{warnings} {warnings === 1 ? "warning is" : "warnings are"} not accepted yet. Look at {warnings === 1 ? "it" : "them"} first.</p>}
        {s.reason && <label className="block text-[13px] font-semibold text-ink">Reason<textarea required minLength={3} maxLength={300} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} className={`${fieldCls} h-auto py-2`} /></label>}
        <RunMessage message={message} />
        <FormButtons pending={pending} label={s.button} onClose={onClose} />
      </form>
    </Panel>
  )
}
