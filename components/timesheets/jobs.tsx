"use client"

import { useState, type FormEvent } from "react"
import { CheckCircle2, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react"
import { useDisplay } from "@/components/display-provider"
import { RequiredMark } from "@/components/ui/required-mark"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { SHORT_DATE } from "@/lib/display"
import { cn } from "@/lib/utils"
import { deleteWorkJob, markJobDone, saveWorkJob } from "@/server/actions/jobs"
import type { Colleague } from "@/server/feedback"
import type { JobRow } from "@/server/jobs"
import { hhmm } from "./shared"

const field = "mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-ink"
const btn = "h-9 rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold text-ink hover:bg-page disabled:opacity-60"
const icon = "inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-page hover:text-ink disabled:opacity-60"

/** Work that time is logged against. people: who this person may put on a job; empty when they cannot add one. */
export function Jobs({ orgSlug, rows, people }: { orgSlug: string; rows: JobRow[]; people: Colleague[] }) {
  const show = useDisplay()
  const [view, setView] = useState<"open" | "done">("open")
  const [task, setTask] = useState<{ what: "add" | "edit" | "delete"; id?: string } | null>(null)
  const { pending, message, run } = useRun()
  const list = rows.filter((r) => r.done === (view === "done"))
  const job = rows.find((r) => r.id === task?.id)
  const canAdd = people.length > 0

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Show" className="inline-flex rounded-lg bg-page p-1">
          {(["open", "done"] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={cn("h-8 rounded-md px-3 text-sm", view === v ? "bg-white font-semibold text-ink shadow-sm" : "font-medium text-muted hover:text-ink")}>
              {v === "open" ? "Open" : "Done"} ({rows.filter((r) => r.done === (v === "done")).length})
            </button>
          ))}
        </div>
        {canAdd && (
          <button type="button" onClick={() => setTask({ what: "add" })} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand px-3.5 text-sm font-semibold text-white hover:bg-brand-dark">
            <Plus className="h-4 w-4" aria-hidden /> Add job
          </button>
        )}
      </div>
      <RunMessage message={message} />

      {task && task.what !== "delete" && (task.what === "add" || job) && (
        <JobForm key={task.id ?? "new"} orgSlug={orgSlug} job={job} people={people} onClose={() => setTask(null)} />
      )}
      {task?.what === "delete" && job && (
        <div role="group" aria-label={`Delete ${job.name}`} className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white p-4 text-sm">
          <p className="min-w-0 flex-1 break-words">Delete <strong>{job.name}</strong>? It cannot be brought back.</p>
          <button type="button" autoFocus disabled={pending} onClick={() => setTask(null)} className={btn}>Keep</button>
          <button type="button" disabled={pending} onClick={() => run(() => deleteWorkJob(orgSlug, job.id), () => setTask(null))} className="h-9 rounded-lg bg-red-600 px-3 font-semibold text-white hover:bg-red-700 disabled:opacity-60">Delete</button>
        </div>
      )}

      {list.length === 0 ? (
        <p className="rounded-xl border border-line bg-white p-8 text-center text-sm text-muted">
          {view === "done" ? "No finished jobs." : canAdd ? "No open jobs. Add one, then people can log time on it." : "No open jobs. Your manager or HR adds you to a job."}
        </p>
      ) : (
        <div role="region" aria-label="Jobs table" tabIndex={0} className="overflow-x-auto rounded-xl border border-line bg-white">
          <table className="w-full min-w-[760px] text-sm text-ink">
            <thead className="bg-page text-left text-xs text-muted">
              <tr>
                {["Job", "Dates", "People", "My hours", "All hours", "Estimated"].map((h) => <th key={h} scope="col" className="whitespace-nowrap px-4 py-2.5 font-semibold">{h}</th>)}
                <th scope="col" className="px-2"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {list.map((j) => {
                const used = j.estimatedHours ? Math.round((j.allMinutes / 60 / j.estimatedHours) * 100) : null
                const names = j.members.map((m) => m.name)
                return (
                  <tr key={j.id} aria-label={j.name} className="align-top">
                    <td className="min-w-48 max-w-72 px-4 py-3">
                      <span className="block break-words font-semibold">{j.name}</span>
                      {j.description && <span className="block whitespace-pre-line break-words text-xs text-muted">{j.description}</span>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted">
                      {j.startDate || j.endDate ? `${j.startDate ? show.day(j.startDate, SHORT_DATE) : "…"} – ${j.endDate ? show.day(j.endDate, SHORT_DATE) : "…"}` : "-"}
                    </td>
                    <td className="max-w-56 px-4 py-3 text-muted" title={names.join(", ")}>{names.slice(0, 2).join(", ")}{names.length > 2 && ` +${names.length - 2}`}</td>
                    <td className="px-4 py-3 tabular-nums">{hhmm(j.myMinutes / 60)}</td>
                    <td className="px-4 py-3 font-semibold tabular-nums">{hhmm(j.allMinutes / 60)}</td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums">
                      {j.estimatedHours ?? "-"}
                      {used !== null && <span className={cn("ml-1.5 text-xs", used > 100 ? "font-semibold text-red-700" : "text-muted")}>{used}% used</span>}
                    </td>
                    <td className="px-2 py-1.5">
                      {j.canEdit && (
                        <span className="flex justify-end">
                          <button type="button" disabled={pending} title={j.done ? "Open again" : "Mark as done"} aria-label={`${j.done ? "Open again" : "Mark as done"}: ${j.name}`} onClick={() => run(() => markJobDone(orgSlug, j.id, !j.done))} className={icon}>
                            {j.done ? <RotateCcw className="h-4 w-4" aria-hidden /> : <CheckCircle2 className="h-4 w-4" aria-hidden />}
                          </button>
                          <button type="button" title="Edit" aria-label={`Edit ${j.name}`} onClick={() => setTask({ what: "edit", id: j.id })} className={icon}><Pencil className="h-4 w-4" aria-hidden /></button>
                          <button type="button" title="Delete" aria-label={`Delete ${j.name}`} onClick={() => setTask({ what: "delete", id: j.id })} className={cn(icon, "text-red-700 hover:bg-red-50 hover:text-red-700")}><Trash2 className="h-4 w-4" aria-hidden /></button>
                        </span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted">Hours come from Time Logs. Choose the job as the project when you log time.</p>
    </div>
  )
}

function JobForm({ orgSlug, job, people, onClose }: { orgSlug: string; job?: JobRow; people: Colleague[]; onClose: () => void }) {
  const [v, setV] = useState({
    name: job?.name ?? "", description: job?.description ?? "", hours: job?.estimatedHours?.toString() ?? "", startDate: job?.startDate ?? "", endDate: job?.endDate ?? "",
  })
  const [members, setMembers] = useState<string[]>(job?.members.map((m) => m.id) ?? [])
  const [find, setFind] = useState("")
  const { pending, message, run } = useRun()
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value })
  // People already on the job stay in the list, even if this person could not add them
  const all = [...people.map((p) => ({ id: p.id, name: `${p.name} (${p.code})` })), ...(job?.members ?? []).filter((m) => !people.some((p) => p.id === m.id))]
  const shown = all.filter((p) => p.name.toLowerCase().includes(find.trim().toLowerCase()))

  const save = (e: FormEvent) => {
    e.preventDefault()
    const { hours, ...rest } = v
    run(() => saveWorkJob(orgSlug, job?.id ?? null, { ...rest, estimatedHours: hours ? Number(hours) : null, members }), onClose)
  }
  return (
    <form onSubmit={save} aria-label={job ? `Edit ${job.name}` : "Add job"} className="space-y-4 rounded-xl border border-line bg-white p-4 sm:p-5">
      <p className="text-xs text-muted">Fields marked <span className="text-red-600">*</span> are required.</p>
      <div className="grid gap-4 text-sm text-muted sm:grid-cols-2">
        <label>Job name<RequiredMark /><input required maxLength={80} value={v.name} onChange={set("name")} className={field} /></label>
        <label>Estimated hours<input type="number" min={0.25} step={0.25} value={v.hours} onChange={set("hours")} className={field} /></label>
        <label>Start date<input type="date" value={v.startDate} onChange={set("startDate")} className={field} /></label>
        <label>End date<input type="date" min={v.startDate || undefined} value={v.endDate} onChange={set("endDate")} className={field} /></label>
        <label className="sm:col-span-2">Description<textarea rows={2} maxLength={1000} value={v.description} onChange={set("description")} className={field} /></label>
      </div>
      <fieldset className="text-sm">
        <legend className="text-muted">People<RequiredMark /> ({members.length} chosen)</legend>
        {all.length > 8 && <input type="search" aria-label="Find a person" placeholder="Find a person" value={find} onChange={(e) => setFind(e.target.value)} className={field} />}
        <div className="mt-1 max-h-44 overflow-y-auto rounded-lg border border-line p-2">
          {shown.map((p) => (
            <label key={p.id} className="flex items-center gap-2 rounded px-2 py-1.5 text-ink hover:bg-page">
              <input type="checkbox" checked={members.includes(p.id)} onChange={(e) => setMembers(e.target.checked ? [...members, p.id] : members.filter((m) => m !== p.id))} /> {p.name}
            </label>
          ))}
          {shown.length === 0 && <p className="px-2 py-1.5 text-muted">Nobody found.</p>}
        </div>
      </fieldset>
      <RunMessage message={message} onlyErrors />
      <div className="flex justify-end gap-2">
        <button type="button" disabled={pending} onClick={onClose} className={btn}>Cancel</button>
        <button type="submit" disabled={pending} className="h-9 rounded-lg bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60">{pending ? "Saving…" : "Save"}</button>
      </div>
    </form>
  )
}
