"use client"

import { useState, type FormEvent } from "react"
import { Briefcase, CalendarDays, Check, CheckCircle2, Info, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react"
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

const field = "mt-1.5 h-11 w-full rounded-xl border border-line bg-white px-3.5 text-sm text-ink placeholder:text-gray-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
const btn = "inline-flex h-10 items-center justify-center rounded-xl border border-line bg-white px-4 text-sm font-semibold text-ink hover:border-brand-light hover:bg-brand-tint/40 disabled:opacity-60"
const icon = "inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-brand-tint hover:text-brand disabled:opacity-60"

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("")

/** Work that time is logged against. people: who this person may put on a job; empty when they cannot add one. */
export function Jobs({ orgSlug, rows, people }: { orgSlug: string; rows: JobRow[]; people: Colleague[] }) {
  const show = useDisplay()
  const [view, setView] = useState<"open" | "done">("open")
  const [task, setTask] = useState<{ what: "add" | "edit" | "delete"; id?: string } | null>(null)
  const { pending, message, run } = useRun()
  const list = rows.filter((r) => r.done === (view === "done"))
  const job = rows.find((r) => r.id === task?.id)
  const canAdd = people.length > 0
  const count = (v: "open" | "done") => rows.filter((r) => r.done === (v === "done")).length
  const mine = rows.filter((r) => !r.done).reduce((n, r) => n + r.myMinutes, 0)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl border border-brand-light text-brand" aria-hidden>
            <Briefcase className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-ink">Jobs</h2>
            <p className="text-sm text-muted">{count("open")} open · {hhmm(mine / 60)} hrs logged by you</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Show" className="inline-flex rounded-xl border border-line bg-white p-1">
            {(["open", "done"] as const).map((v) => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={cn("inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-sm transition-colors", view === v ? "bg-ink font-semibold text-white" : "font-medium text-muted hover:text-ink")}>
                {v === "open" ? "Open" : "Done"}
                <span className={cn("rounded-full px-1.5 text-[11px] font-semibold tabular-nums", view === v ? "bg-white/15 text-white" : "bg-page text-muted")}>{count(v)}</span>
              </button>
            ))}
          </div>
          {canAdd && (
            <button type="button" onClick={() => setTask({ what: "add" })} className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-brand px-4 text-sm font-semibold text-white shadow-sm shadow-brand/30 hover:bg-brand-dark">
              <Plus className="h-4 w-4" aria-hidden /> Add job
            </button>
          )}
        </div>
      </div>
      <RunMessage message={message} />

      {task && task.what !== "delete" && (task.what === "add" || job) && (
        <JobForm key={task.id ?? "new"} orgSlug={orgSlug} job={job} people={people} onClose={() => setTask(null)} />
      )}
      {task?.what === "delete" && job && (
        <div role="group" aria-label={`Delete ${job.name}`} className="flex flex-wrap items-center gap-3 rounded-2xl border border-red-200 bg-red-50/60 p-4 text-sm">
          <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-700" aria-hidden><Trash2 className="h-4 w-4" /></span>
          <p className="min-w-0 flex-1 break-words text-ink">Delete <strong>{job.name}</strong>? It cannot be brought back.</p>
          <button type="button" autoFocus disabled={pending} onClick={() => setTask(null)} className={btn}>Keep</button>
          <button type="button" disabled={pending} onClick={() => run(() => deleteWorkJob(orgSlug, job.id), () => setTask(null))} className="h-10 rounded-xl bg-red-600 px-4 font-semibold text-white hover:bg-red-700 disabled:opacity-60">Delete</button>
        </div>
      )}

      {list.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-brand-light/60 bg-white p-10 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-tint text-brand" aria-hidden><Briefcase className="h-5 w-5" /></span>
          <p className="mt-3 text-sm text-muted">
            {view === "done" ? "No finished jobs." : canAdd ? "No open jobs. Add one, then people can log time on it." : "No open jobs. Your manager or HR adds you to a job."}
          </p>
        </div>
      ) : (
        <ul className={cn("grid gap-4", list.length > 1 && "lg:grid-cols-2", list.length > 2 && "3xl:grid-cols-3")}>
          {list.map((j, i) => {
            const used = j.estimatedHours ? Math.round((j.allMinutes / 60 / j.estimatedHours) * 100) : null
            const over = used !== null && used > 100
            const dates = j.startDate || j.endDate ? `${j.startDate ? show.day(j.startDate, SHORT_DATE) : "…"} – ${j.endDate ? show.day(j.endDate, SHORT_DATE) : "…"}` : null
            const names = j.members.map((m) => m.name)
            const stats = [
              { label: "My hours", value: hhmm(j.myMinutes / 60), strong: false },
              { label: "All hours", value: hhmm(j.allMinutes / 60), strong: true },
              { label: "Estimated", value: j.estimatedHours ? `${j.estimatedHours}h` : "Not set", strong: false },
            ]
            return (
              <li key={j.id} aria-label={j.name} className="group flex flex-col rounded-2xl border border-brand-light/40 bg-white p-5 transition-shadow hover:shadow-md hover:shadow-ink/5 motion-safe:animate-rise" style={{ animationDelay: `${i * 50}ms` }}>
                <div className="flex items-start gap-3">
                  <span className={cn("flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl", j.done ? "bg-emerald-50 text-emerald-700" : "bg-ink text-white")} aria-hidden>
                    {j.done ? <CheckCircle2 className="h-5 w-5" /> : <Briefcase className="h-5 w-5" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="break-words font-semibold text-ink">{j.name}</h3>
                      {j.done ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-200"><Check className="h-3 w-3" aria-hidden /> Done</span>
                      ) : over ? (
                        <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700 ring-1 ring-inset ring-red-200">Over estimate</span>
                      ) : (
                        <span className="rounded-full bg-brand-tint px-2 py-0.5 text-[11px] font-semibold text-brand ring-1 ring-inset ring-brand-light/60">Open</span>
                      )}
                      {j.mine && <span className="rounded-full bg-page px-2 py-0.5 text-[11px] font-medium text-muted">You are on it</span>}
                    </div>
                    {j.description && <p className="mt-0.5 line-clamp-2 whitespace-pre-line break-words text-sm text-muted">{j.description}</p>}
                  </div>
                  {j.canEdit && (
                    <span className="-mr-1 -mt-1 flex flex-shrink-0">
                      <button type="button" disabled={pending} title={j.done ? "Open again" : "Mark as done"} aria-label={`${j.done ? "Open again" : "Mark as done"}: ${j.name}`} onClick={() => run(() => markJobDone(orgSlug, j.id, !j.done))} className={icon}>
                        {j.done ? <RotateCcw className="h-4 w-4" aria-hidden /> : <CheckCircle2 className="h-4 w-4" aria-hidden />}
                      </button>
                      <button type="button" title="Edit" aria-label={`Edit ${j.name}`} onClick={() => setTask({ what: "edit", id: j.id })} className={icon}><Pencil className="h-4 w-4" aria-hidden /></button>
                      <button type="button" title="Delete" aria-label={`Delete ${j.name}`} onClick={() => setTask({ what: "delete", id: j.id })} className={cn(icon, "hover:bg-red-50 hover:text-red-700")}><Trash2 className="h-4 w-4" aria-hidden /></button>
                    </span>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
                  <span className="inline-flex items-center gap-1.5 text-muted">
                    <CalendarDays className="h-4 w-4 text-brand" aria-hidden /> {dates ?? "No dates"}
                  </span>
                  <span className="flex items-center gap-2" title={names.join(", ")}>
                    <span className="flex -space-x-1">
                      {j.members.slice(0, 4).map((m) => (
                        <span key={m.id} className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-tint text-[10px] font-semibold text-brand ring-2 ring-white">{initials(m.name)}</span>
                      ))}
                      {names.length > 4 && <span className="flex h-7 w-7 items-center justify-center rounded-full bg-ink text-[10px] font-semibold text-white ring-2 ring-white">+{names.length - 4}</span>}
                    </span>
                    <span className="text-xs text-muted">{names.length} {names.length === 1 ? "person" : "people"}</span>
                  </span>
                </div>

                <dl className="mt-4 grid grid-cols-3 divide-x divide-line rounded-xl bg-page/70">
                  {stats.map((st) => (
                    <div key={st.label} className="px-3 py-2.5">
                      <dt className="text-[11px] font-medium text-muted">{st.label}</dt>
                      <dd className={cn("mt-0.5 tabular-nums", st.strong ? "font-semibold text-ink" : "text-ink")}>{st.value}</dd>
                    </div>
                  ))}
                </dl>

                {used !== null && (
                  <div className="mt-4">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted">Estimate used</span>
                      <span className={cn("font-semibold tabular-nums", over ? "text-red-700" : "text-ink")}>{used}%</span>
                    </div>
                    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-page">
                      <div className={cn("h-full origin-left rounded-full motion-safe:animate-grow-x", over ? "bg-red-500" : "bg-gradient-to-r from-ink to-brand")} style={{ width: `${Math.min(100, Math.max(2, used))}%` }} />
                    </div>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
      <p className="flex items-center gap-1.5 text-xs text-muted"><Info className="h-3.5 w-3.5" aria-hidden /> Hours come from Time Logs. Choose the job as the project when you log time.</p>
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
    <form onSubmit={save} aria-label={job ? `Edit ${job.name}` : "Add job"} className="space-y-5 rounded-2xl border border-brand-light/40 bg-white p-5 motion-safe:animate-rise">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-tint text-brand" aria-hidden>{job ? <Pencil className="h-4 w-4" /> : <Plus className="h-4 w-4" />}</span>
        <div>
          <p className="text-[15px] font-semibold text-ink">{job ? "Edit job" : "New job"}</p>
          <p className="text-sm text-muted">People on the job can log time against it</p>
        </div>
      </div>
      <p className="text-xs text-muted">Fields marked <span className="text-red-600">*</span> are required.</p>
      <div className="grid gap-4 text-sm font-medium text-ink sm:grid-cols-2">
        <label>Job name<RequiredMark /><input required maxLength={80} value={v.name} onChange={set("name")} className={field} /></label>
        <label>Estimated hours<input type="number" min={0.25} step={0.25} value={v.hours} onChange={set("hours")} className={field} /></label>
        <label>Start date<input type="date" value={v.startDate} onChange={set("startDate")} className={field} /></label>
        <label>End date<input type="date" min={v.startDate || undefined} value={v.endDate} onChange={set("endDate")} className={field} /></label>
        <label className="sm:col-span-2">Description<textarea rows={2} maxLength={1000} value={v.description} onChange={set("description")} className={cn(field, "h-auto py-2.5")} /></label>
      </div>
      <fieldset className="text-sm">
        <legend className="font-medium text-ink">People<RequiredMark /> <span className="font-normal text-muted">({members.length} chosen)</span></legend>
        {all.length > 8 && <input type="search" aria-label="Find a person" placeholder="Find a person" value={find} onChange={(e) => setFind(e.target.value)} className={field} />}
        <div className="mt-1.5 grid max-h-52 gap-1 overflow-y-auto rounded-xl border border-line p-2 sm:grid-cols-2">
          {shown.map((p) => (
            <label key={p.id} className={cn("flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-ink transition-colors hover:bg-page", members.includes(p.id) && "bg-brand-tint/60")}>
              <input type="checkbox" className="h-4 w-4 accent-brand" checked={members.includes(p.id)} onChange={(e) => setMembers(e.target.checked ? [...members, p.id] : members.filter((m) => m !== p.id))} /> {p.name}
            </label>
          ))}
          {shown.length === 0 && <p className="px-2 py-1.5 text-muted">Nobody found.</p>}
        </div>
      </fieldset>
      <RunMessage message={message} onlyErrors />
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <button type="button" disabled={pending} onClick={onClose} className={btn}>Cancel</button>
        <button type="submit" disabled={pending} className="h-10 rounded-xl bg-brand px-5 shadow-sm shadow-brand/30 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60">{pending ? "Saving…" : "Save"}</button>
      </div>
    </form>
  )
}
