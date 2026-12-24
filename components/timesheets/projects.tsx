"use client"

import { Fragment, useState, type FormEvent } from "react"
import { CheckCircle2, Plus, RotateCcw } from "lucide-react"
import { RequiredMark } from "@/components/ui/required-mark"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { cn } from "@/lib/utils"
import { addTimeProject, closeTimeProject, decideTimeProject, withdrawTimeProject } from "@/server/actions/projects"
import type { ProjectRow } from "@/server/projects"
import { hhmm } from "./shared"

const field = "mt-1 h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-ink"
const btn = "h-9 rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold text-ink hover:bg-page disabled:opacity-60"
const primary = "inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand px-3.5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
const STATE: Record<ProjectRow["status"], { label: string; cls: string }> = {
  APPROVED: { label: "Open", cls: "bg-emerald-50 text-emerald-800" },
  PENDING: { label: "Waiting for approval", cls: "bg-amber-100 text-amber-900" },
  REJECTED: { label: "Not approved", cls: "bg-red-50 text-red-700" },
  CLOSED: { label: "Closed", cls: "bg-gray-100 text-gray-700" },
}

/** The projects time is logged on. Managers and HR add them; everybody else asks, and their manager approves. */
export function Projects({ orgSlug, rows, canAdd, approver, opened }: { orgSlug: string; rows: ProjectRow[]; canAdd: boolean; approver: string | null; opened?: string }) {
  const [adding, setAdding] = useState(false)
  const [view, setView] = useState<"open" | "closed">("open")
  const [rejecting, setRejecting] = useState<string | null>(null)
  const [reason, setReason] = useState("")
  const { pending, message, run } = useRun()
  const toDecide = rows.filter((r) => r.canDecide)
  const mine = rows.filter((r) => r.mine && r.status !== "APPROVED" && r.status !== "CLOSED")
  const list = rows.filter((r) => (view === "open" ? r.status === "APPROVED" : r.status === "CLOSED"))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Show" className="inline-flex rounded-lg bg-page p-1">
          {(["open", "closed"] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={cn("h-8 rounded-md px-3 text-sm", view === v ? "bg-white font-semibold text-ink shadow-sm" : "font-medium text-muted hover:text-ink")}>
              {v === "open" ? "Open" : "Closed"} ({rows.filter((r) => r.status === (v === "open" ? "APPROVED" : "CLOSED")).length})
            </button>
          ))}
        </div>
        <button type="button" onClick={() => setAdding(true)} className={primary}>
          <Plus className="h-4 w-4" aria-hidden /> {canAdd ? "Add project" : "Ask for a project"}
        </button>
      </div>
      <RunMessage message={message} />
      {adding && <ProjectForm orgSlug={orgSlug} canAdd={canAdd} approver={approver} onClose={() => setAdding(false)} />}

      {toDecide.length > 0 && (
        <section aria-labelledby="decide-heading" className="overflow-hidden rounded-xl border border-amber-200 bg-white">
          <h2 id="decide-heading" className="bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">Waiting for you ({toDecide.length})</h2>
          <ul className="divide-y divide-line">
            {toDecide.map((r) => (
              <li key={r.id} id={`project-${r.id}`} className={cn("px-4 py-3", opened === r.id && "bg-brand-tint/40")}>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-ink">{r.name}{r.client && <span className="font-normal text-muted"> · {r.client}</span>}</p>
                    <p className="text-sm text-muted">Asked by {r.askedBy}{r.note && `: ${r.note}`}</p>
                  </div>
                  <button type="button" disabled={pending} onClick={() => run(() => decideTimeProject(orgSlug, r.id, true, ""))} aria-label={`Approve ${r.name}`} className={primary}>Approve</button>
                  <button type="button" disabled={pending} aria-expanded={rejecting === r.id} onClick={() => { setRejecting(rejecting === r.id ? null : r.id); setReason("") }} aria-label={`Reject ${r.name}`} className={btn}>Reject</button>
                </div>
                {rejecting === r.id && (
                  <form className="mt-2 flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); run(() => decideTimeProject(orgSlug, r.id, false, reason), () => setRejecting(null)) }}>
                    <input autoFocus required minLength={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Why is it rejected?" placeholder={`Why is it rejected? ${r.askedBy} will see this.`} className="h-10 min-w-0 flex-1 rounded-lg border border-gray-300 px-3 text-sm" />
                    <button type="submit" disabled={pending} className="h-10 rounded-lg bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60">Reject project</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {mine.length > 0 && (
        <section aria-labelledby="mine-heading" className="rounded-xl border border-line bg-white">
          <h2 id="mine-heading" className="border-b border-line px-4 py-3 text-sm font-semibold text-ink">My requests</h2>
          <ul className="divide-y divide-line">
            {mine.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                <span className="min-w-0 flex-1 font-semibold text-ink">{r.name}{r.status === "REJECTED" && r.note && <span className="block font-normal text-muted">Reason: {r.note}</span>}</span>
                <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", STATE[r.status].cls)}>{r.status === "PENDING" && approver ? `Waiting for ${approver}` : STATE[r.status].label}</span>
                {r.status === "PENDING" && <button type="button" disabled={pending} onClick={() => run(() => withdrawTimeProject(orgSlug, r.id))} className={btn}>Withdraw</button>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {list.length === 0 ? (
        <p className="rounded-xl border border-line bg-white p-8 text-center text-sm text-muted">
          {view === "closed" ? "No closed projects." : canAdd ? "No projects yet. Add one, then people can log time on it." : "No projects yet. Ask for one, or ask your manager to add it."}
        </p>
      ) : (
        <div role="region" aria-label="Projects table" tabIndex={0} className="overflow-x-auto rounded-xl border border-line bg-white">
          <table className="w-full min-w-[720px] text-sm text-ink">
            <thead className="bg-page text-left text-xs text-muted">
              <tr>
                {["Project", "Client", "My hours", "All hours", "Added"].map((h) => <th key={h} scope="col" className="whitespace-nowrap px-4 py-2.5 font-semibold">{h}</th>)}
                <th scope="col" className="px-2"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {list.map((r) => (
                <Fragment key={r.id}>
                  <tr>
                    <td className="px-4 py-3 font-semibold">{r.name}</td>
                    <td className="px-4 py-3 text-muted">{r.client || "—"}</td>
                    <td className="px-4 py-3 tabular-nums">{hhmm(r.myMinutes / 60)}</td>
                    <td className="px-4 py-3 font-semibold tabular-nums">{hhmm(r.allMinutes / 60)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-muted">{r.added}{r.askedBy && <span className="block">Asked by {r.askedBy}</span>}</td>
                    <td className="px-2 py-1.5 text-right">
                      {r.canClose && (
                        <button type="button" disabled={pending} onClick={() => run(() => closeTimeProject(orgSlug, r.id, r.status === "APPROVED"))} aria-label={`${r.status === "APPROVED" ? "Close" : "Open again"}: ${r.name}`} title={r.status === "APPROVED" ? "Close: no new time" : "Open again"}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-muted hover:bg-page hover:text-ink disabled:opacity-60">
                          {r.status === "APPROVED" ? <><CheckCircle2 className="h-4 w-4" aria-hidden /> Close</> : <><RotateCcw className="h-4 w-4" aria-hidden /> Open again</>}
                        </button>
                      )}
                    </td>
                  </tr>
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted">Hours are of the last 12 weeks. Choose the project from the list when you log time. {canAdd ? "Requests from your team wait for you at the top." : `A new project shows in everybody's list once ${approver ?? "your manager"} approves it.`}</p>
    </div>
  )
}

function ProjectForm({ orgSlug, canAdd, approver, onClose }: { orgSlug: string; canAdd: boolean; approver: string | null; onClose: () => void }) {
  const [v, setV] = useState({ name: "", client: "", note: "" })
  const { pending, message, run } = useRun()
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value })
  const save = (e: FormEvent) => {
    e.preventDefault()
    run(() => addTimeProject(orgSlug, v), onClose)
  }
  return (
    <form onSubmit={save} aria-label={canAdd ? "Add project" : "Ask for a project"} className="space-y-4 rounded-xl border border-line bg-white p-4 sm:p-5">
      <div className="grid gap-4 text-sm text-muted sm:grid-cols-2">
        <label>Project name<RequiredMark /><input required autoFocus minLength={2} maxLength={80} value={v.name} onChange={set("name")} className={field} /></label>
        <label>Client (optional)<input maxLength={80} value={v.client} onChange={set("client")} className={field} /></label>
        {!canAdd && <label className="sm:col-span-2">Why do you need it? (optional)<textarea rows={2} maxLength={500} value={v.note} onChange={set("note")} className={cn(field, "h-auto py-2")} /></label>}
      </div>
      {!canAdd && (
        <p className="text-sm text-muted">
          Approver: <strong className="text-ink">{approver ?? "your manager"}</strong>. They are told straight away. You can log time on it while it waits; it is marked as not approved, and it shows in everybody&apos;s list once it is approved.
        </p>
      )}
      <RunMessage message={message} onlyErrors />
      <div className="flex justify-end gap-2">
        <button type="button" disabled={pending} onClick={onClose} className={btn}>Cancel</button>
        <button type="submit" disabled={pending} className={primary}>{pending ? "Saving…" : canAdd ? "Add project" : "Send request"}</button>
      </div>
    </form>
  )
}
