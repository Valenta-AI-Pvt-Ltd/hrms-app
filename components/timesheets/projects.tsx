"use client"

import { Fragment, useState, type FormEvent } from "react"
import { Archive, Building2, Check, CheckCircle2, FolderOpen, FolderPlus, Hourglass, Inbox, Info, Plus, RotateCcw, Search, Send, Timer, Undo2, Users, X } from "lucide-react"
import { RequiredMark } from "@/components/ui/required-mark"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { cn } from "@/lib/utils"
import { addTimeProject, closeTimeProject, decideTimeProject, withdrawTimeProject } from "@/server/actions/projects"
import type { ProjectRow } from "@/server/projects"
import { hhmm } from "./shared"

const field = "mt-1.5 h-10 w-full rounded-xl border border-gray-300 bg-white px-3 text-sm text-ink placeholder:text-gray-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
const btn = "inline-flex h-9 items-center gap-1.5 rounded-full border border-gray-300 bg-white px-3.5 text-sm font-semibold text-ink hover:bg-page disabled:opacity-60"
const primary = "inline-flex h-9 items-center gap-1.5 rounded-full bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
const STATE: Record<ProjectRow["status"], { label: string; cls: string; dot: string }> = {
  APPROVED: { label: "Open", cls: "bg-emerald-50 text-emerald-800", dot: "bg-emerald-500" },
  PENDING: { label: "Waiting for approval", cls: "bg-amber-100 text-amber-900", dot: "bg-amber-500" },
  REJECTED: { label: "Not approved", cls: "bg-red-50 text-red-700", dot: "bg-red-500" },
  CLOSED: { label: "Closed", cls: "bg-gray-100 text-gray-700", dot: "bg-gray-400" },
}
// A colour per project, picked from its name so it stays the same everywhere
const TILES = ["bg-brand-tint text-brand-dark", "bg-emerald-50 text-emerald-700", "bg-violet-50 text-violet-700", "bg-amber-50 text-amber-700", "bg-rose-50 text-rose-700", "bg-sky-50 text-sky-700"]
const tileOf = (name: string) => TILES[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % TILES.length]
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("")
/** "22 Dec 2026 by Manav Rao" → date and name. */
const splitAdded = (added: string) => {
  const i = added.indexOf(" by ")
  return i < 0 ? { on: added, by: null } : { on: added.slice(0, i), by: added.slice(i + 4) }
}

/** The projects time is logged on. Managers and HR add them; everybody else asks, and their manager approves. */
export function Projects({ orgSlug, rows, canAdd, approver, opened }: { orgSlug: string; rows: ProjectRow[]; canAdd: boolean; approver: string | null; opened?: string }) {
  const [adding, setAdding] = useState(false)
  const [view, setView] = useState<"open" | "closed">("open")
  const [query, setQuery] = useState("")
  const [rejecting, setRejecting] = useState<string | null>(null)
  const [reason, setReason] = useState("")
  const { pending, message, run } = useRun()
  const toDecide = rows.filter((r) => r.canDecide)
  const mine = rows.filter((r) => r.mine && r.status !== "APPROVED" && r.status !== "CLOSED")
  const q = query.trim().toLowerCase()
  const list = rows
    .filter((r) => (view === "open" ? r.status === "APPROVED" : r.status === "CLOSED"))
    .filter((r) => !q || r.name.toLowerCase().includes(q) || r.client.toLowerCase().includes(q))
  const open = rows.filter((r) => r.status === "APPROVED")
  const count = (v: "open" | "closed") => rows.filter((r) => r.status === (v === "open" ? "APPROVED" : "CLOSED")).length
  const myTotal = rows.reduce((a, r) => a + r.myMinutes, 0)
  const allTotal = rows.reduce((a, r) => a + r.allMinutes, 0)
  const waiting = canAdd ? toDecide.length : mine.filter((r) => r.status === "PENDING").length

  return (
    <div className="space-y-4">
      {/* Figures */}
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={FolderOpen} tone="bg-brand-tint text-brand" label="Open projects" value={String(open.length)} note={`${open.filter((r) => r.myMinutes > 0).length} you worked on`} />
        <Stat icon={Timer} tone="bg-emerald-50 text-emerald-700" label="My hours" value={hhmm(myTotal / 60)} note="Last 12 weeks" />
        <Stat icon={Users} tone="bg-violet-50 text-violet-700" label="Everyone's hours" value={hhmm(allTotal / 60)} note={allTotal > 0 ? `${Math.round((myTotal / allTotal) * 100)}% of it is yours` : "Last 12 weeks"} />
        <Stat icon={Hourglass} tone="bg-amber-50 text-amber-700" label={canAdd ? "Waiting for you" : "My requests waiting"} value={String(waiting)} note={waiting ? (canAdd ? "Approve or reject below" : `With ${approver ?? "your manager"}`) : "Nothing waiting"} />
      </dl>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-white p-2.5 sm:p-3">
        <div role="group" aria-label="Show" className="inline-flex rounded-xl bg-page p-1">
          {(["open", "closed"] as const).map((v) => {
            const Icon = v === "open" ? FolderOpen : Archive
            return (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={cn("inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-sm", view === v ? "bg-white font-semibold text-ink shadow-sm" : "font-medium text-muted hover:text-ink")}>
                <Icon className="h-4 w-4" aria-hidden />
                {v === "open" ? "Open" : "Closed"}
                <span className={cn("rounded-full px-1.5 text-[11px] font-semibold tabular-nums", view === v ? "bg-brand-tint text-brand-dark" : "bg-white text-muted")}>{count(v)}</span>
              </button>
            )
          })}
        </div>
        <label className="relative order-last w-full sm:order-none sm:w-64">
          <span className="sr-only">Search projects</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search project or client" className="h-10 w-full rounded-xl border border-line bg-page/60 pl-9 pr-3 text-sm text-ink placeholder:text-gray-400 focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/20" />
        </label>
        <button type="button" onClick={() => setAdding(true)} aria-label={canAdd ? "Add project" : "Ask for a project"} className={cn(primary, "ml-auto h-10 w-10 justify-center px-0 sm:w-auto sm:px-4")}>
          <Plus className="h-4 w-4" aria-hidden /> <span className="hidden sm:inline">{canAdd ? "Add project" : "Ask for a project"}</span>
        </button>
      </div>
      <RunMessage message={message} />
      {adding && <ProjectForm orgSlug={orgSlug} canAdd={canAdd} approver={approver} onClose={() => setAdding(false)} />}

      {toDecide.length > 0 && (
        <section aria-labelledby="decide-heading" className="overflow-hidden rounded-2xl border border-amber-200 bg-white">
          <h2 id="decide-heading" className="flex items-center gap-2 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900 sm:px-5">
            <Inbox className="h-4 w-4" aria-hidden /> Waiting for you
            <span className="rounded-full bg-amber-200/70 px-2 text-xs tabular-nums">{toDecide.length}</span>
          </h2>
          <ul className="divide-y divide-line">
            {toDecide.map((r) => (
              <li key={r.id} id={`project-${r.id}`} className={cn("px-4 py-3.5 sm:px-5", opened === r.id && "bg-brand-tint/40")}>
                <div className="flex flex-wrap items-center gap-3">
                  <Tile name={r.name} />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-ink">{r.name}{r.client && <span className="font-normal text-muted"> · {r.client}</span>}</p>
                    <p className="text-sm text-muted">Asked by <span className="font-medium text-ink">{r.askedBy}</span>{r.note && ` · “${r.note}”`}</p>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" disabled={pending} onClick={() => run(() => decideTimeProject(orgSlug, r.id, true, ""))} aria-label={`Approve ${r.name}`} className={primary}><Check className="h-4 w-4" aria-hidden /> Approve</button>
                    <button type="button" disabled={pending} aria-expanded={rejecting === r.id} onClick={() => { setRejecting(rejecting === r.id ? null : r.id); setReason("") }} aria-label={`Reject ${r.name}`} className={cn(btn, "hover:border-red-200 hover:bg-red-50 hover:text-red-700")}><X className="h-4 w-4" aria-hidden /> Reject</button>
                  </div>
                </div>
                {rejecting === r.id && (
                  <form className="mt-3 flex flex-col gap-2 rounded-xl bg-red-50/60 p-2.5 sm:flex-row" onSubmit={(e) => { e.preventDefault(); run(() => decideTimeProject(orgSlug, r.id, false, reason), () => setRejecting(null)) }}>
                    <input autoFocus required minLength={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Why is it rejected?" placeholder={`Why is it rejected? ${r.askedBy} will see this.`} className="h-10 min-w-0 flex-1 rounded-xl border border-red-200 bg-white px-3 text-sm focus:border-red-400 focus:outline-none focus:ring-2 focus:ring-red-200" />
                    <button type="submit" disabled={pending} className="h-10 rounded-full bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60">Reject project</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {mine.length > 0 && (
        <section aria-labelledby="mine-heading" className="overflow-hidden rounded-2xl border border-line bg-white">
          <h2 id="mine-heading" className="flex items-center gap-2 border-b border-line px-4 py-3 text-sm font-semibold text-ink sm:px-5"><Send className="h-4 w-4 text-brand" aria-hidden /> My requests</h2>
          <ul className="divide-y divide-line">
            {mine.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm sm:px-5">
                <Tile name={r.name} />
                <span className="min-w-0 flex-1 font-semibold text-ink">{r.name}{r.status === "REJECTED" && r.note && <span className="block font-normal text-red-700">Reason: {r.note}</span>}</span>
                <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold", STATE[r.status].cls)}>
                  <span className={cn("h-1.5 w-1.5 rounded-full", STATE[r.status].dot)} aria-hidden />
                  {r.status === "PENDING" && approver ? `Waiting for ${approver}` : STATE[r.status].label}
                </span>
                {r.status === "PENDING" && <button type="button" disabled={pending} onClick={() => run(() => withdrawTimeProject(orgSlug, r.id))} className={btn}><Undo2 className="h-4 w-4" aria-hidden /> Withdraw</button>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {list.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border border-line bg-white px-6 py-14 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-page text-muted" aria-hidden>{q ? <Search className="h-7 w-7" /> : <FolderOpen className="h-7 w-7" />}</span>
          <p className="mt-3 text-sm font-semibold text-ink">{q ? "No project matches your search" : view === "closed" ? "No closed projects" : "No projects yet"}</p>
          <p className="mt-1 max-w-sm text-sm text-muted">
            {q ? "Try another name or client." : view === "closed" ? "Projects that are closed to new time show here." : canAdd ? "Add one, then people can log time on it." : "Ask for one, or ask your manager to add it."}
          </p>
        </div>
      ) : (
        <div className="@container overflow-hidden rounded-2xl border border-line bg-white">
          {/* Narrow boxes: one card per project */}
          <ul className="divide-y divide-line @2xl:hidden">
            {list.map((r) => (
              <li key={r.id} className="px-4 py-3.5">
                <div className="flex items-start gap-3">
                  <Tile name={r.name} />
                  <div className="min-w-0 flex-1">
                    <p className="break-words font-semibold text-ink">{r.name}</p>
                    <p className="text-xs text-muted">{r.client || "No client"}</p>
                  </div>
                  <span className="text-right">
                    <span className="block font-semibold tabular-nums text-ink">{hhmm(r.allMinutes / 60)}</span>
                    <span className="block text-[11px] text-muted">all hours</span>
                  </span>
                </div>
                <div className="mt-3 pl-12"><Share mine={r.myMinutes} all={r.allMinutes} /></div>
                <div className="mt-2.5 flex items-center justify-between gap-2 pl-12">
                  <Added r={r} />
                  <CloseButton r={r} pending={pending} onClick={() => run(() => closeTimeProject(orgSlug, r.id, r.status === "APPROVED"))} />
                </div>
              </li>
            ))}
          </ul>

          <div className="relative hidden overflow-x-auto @2xl:block">
            <table className="w-full text-sm text-ink">
              <thead>
                <tr className="border-b border-line bg-page/60 text-left">
                  {["Project", "Client", "My hours", "All hours", "Added"].map((h, i) => (
                    <th key={h} scope="col" className={cn("whitespace-nowrap px-3 py-3 text-[11px] font-semibold uppercase tracking-wide text-muted", i === 0 && "pl-4 sm:pl-5", i === 3 && "text-right")}>{h}</th>
                  ))}
                  <th scope="col" className="pr-4 sm:pr-5"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {list.map((r) => (
                  <Fragment key={r.id}>
                    <tr className="transition-colors hover:bg-page/50">
                      <td className="py-3.5 pl-4 pr-3 sm:pl-5">
                        <div className="flex items-center gap-3">
                          <Tile name={r.name} />
                          <span className="min-w-0">
                            <span className="block break-words font-semibold text-ink">{r.name}</span>
                            {r.askedBy && <span className="block text-xs text-muted">Asked by {r.askedBy}</span>}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-3.5">
                        {r.client ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-page px-2.5 py-1 text-xs font-medium text-ink"><Building2 className="h-3.5 w-3.5 text-muted" aria-hidden />{r.client}</span>
                        ) : <span className="text-muted">—</span>}
                      </td>
                      <td className="w-48 px-3 py-3.5"><Share mine={r.myMinutes} all={r.allMinutes} /></td>
                      <td className="whitespace-nowrap px-3 py-3.5 text-right"><span className="inline-block rounded-lg bg-page px-2.5 py-1 font-semibold tabular-nums">{hhmm(r.allMinutes / 60)}</span></td>
                      <td className="px-3 py-3.5"><Added r={r} /></td>
                      <td className="py-3.5 pl-2 pr-4 text-right sm:pr-5">
                        <CloseButton r={r} pending={pending} onClick={() => run(() => closeTimeProject(orgSlug, r.id, r.status === "APPROVED"))} />
                      </td>
                    </tr>
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <p className="flex gap-2.5 rounded-xl bg-brand-tint/50 px-4 py-3 text-sm text-brand-dark">
        <Info className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden />
        <span>Hours are of the last 12 weeks. Choose the project from the list when you log time. {canAdd ? "Requests from your team wait for you at the top." : `A new project shows in everybody's list once ${approver ?? "your manager"} approves it.`}</span>
      </p>
    </div>
  )
}

function Stat({ icon: Icon, tone, label, value, note }: { icon: typeof Timer; tone: string; label: string; value: string; note: string }) {
  return (
    <div className="rounded-2xl border border-line bg-white p-4">
      <dt className="flex items-center gap-2.5 text-sm text-muted">
        <span className={cn("flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl", tone)} aria-hidden><Icon className="h-4.5 w-4.5" /></span>
        <span className="min-w-0 leading-tight">{label}</span>
      </dt>
      <dd className="mt-3">
        <span className="block text-2xl font-semibold tabular-nums text-ink">{value}</span>
        <span className="mt-0.5 block truncate text-xs text-muted">{note}</span>
      </dd>
    </div>
  )
}

function Tile({ name }: { name: string }) {
  return <span className={cn("flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl text-sm font-bold", tileOf(name))} aria-hidden>{name.trim().charAt(0).toUpperCase() || "?"}</span>
}

/** My hours, with a bar of how much of everyone's time on the project is mine. */
function Share({ mine, all }: { mine: number; all: number }) {
  const part = all > 0 ? mine / all : 0
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <span className={cn("font-semibold tabular-nums", mine > 0 ? "text-ink" : "text-gray-400")}>{hhmm(mine / 60)}</span>
        <span className="text-[11px] text-muted">{mine > 0 ? `${Math.round(part * 100)}% of all` : "Not yet"}</span>
      </div>
      <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-page" aria-hidden>
        <span className="block h-full rounded-full bg-brand" style={{ width: `${part * 100}%` }} />
      </span>
    </div>
  )
}

function Added({ r }: { r: ProjectRow }) {
  const { on, by } = splitAdded(r.added)
  return (
    <span className="flex items-center gap-2">
      {by && <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-page text-[10px] font-bold text-ink" aria-hidden>{initials(by)}</span>}
      <span className="min-w-0 leading-tight">
        {by && <span className="block whitespace-nowrap text-xs font-medium text-ink">{by}</span>}
        <span className="block whitespace-nowrap text-[11px] text-muted">{on}</span>
      </span>
    </span>
  )
}

function CloseButton({ r, pending, onClick }: { r: ProjectRow; pending: boolean; onClick: () => void }) {
  if (!r.canClose) return null
  const open = r.status === "APPROVED"
  return (
    <button type="button" disabled={pending} onClick={onClick} aria-label={`${open ? "Close" : "Open again"}: ${r.name}`} title={open ? "Close: no new time" : "Open again"}
      className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border border-line px-3 text-xs font-semibold text-muted hover:border-brand-light hover:bg-brand-tint hover:text-brand disabled:opacity-60">
      {open ? <><CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> Close</> : <><RotateCcw className="h-3.5 w-3.5" aria-hidden /> Open again</>}
    </button>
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
  const label = "text-sm font-medium text-ink"
  return (
    <form onSubmit={save} aria-label={canAdd ? "Add project" : "Ask for a project"} className="overflow-hidden rounded-2xl border border-brand-light/50 bg-white">
      <div className="flex items-center gap-3 border-b border-line bg-brand-tint/40 px-4 py-3.5 sm:px-5">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-white" aria-hidden><FolderPlus className="h-4.5 w-4.5" /></span>
        <div>
          <p className="text-sm font-semibold text-ink">{canAdd ? "Add a project" : "Ask for a project"}</p>
          <p className="text-xs text-muted">{canAdd ? "Everybody can log time on it straight away." : `${approver ?? "Your manager"} is told straight away.`}</p>
        </div>
      </div>
      <div className="space-y-4 p-4 sm:p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>Project name<RequiredMark /><input required autoFocus minLength={2} maxLength={80} value={v.name} onChange={set("name")} placeholder="e.g. Website refresh" className={field} /></label>
          <label className={label}>Client <span className="font-normal text-muted">(optional)</span><input maxLength={80} value={v.client} onChange={set("client")} placeholder="e.g. Acme Corp" className={field} /></label>
          {!canAdd && (
            <label className={cn(label, "sm:col-span-2")}>Why do you need it? <span className="font-normal text-muted">(optional)</span>
              <textarea rows={2} maxLength={500} value={v.note} onChange={set("note")} placeholder="A line for your approver" className={cn(field, "h-auto py-2.5")} />
            </label>
          )}
        </div>
        {!canAdd && (
          <p className="flex gap-2.5 rounded-xl bg-page px-3.5 py-3 text-sm text-muted">
            <Info className="mt-0.5 h-4 w-4 flex-shrink-0 text-brand" aria-hidden />
            <span>Approver: <strong className="text-ink">{approver ?? "your manager"}</strong>. You can log time on it while it waits; it is marked as not approved, and it shows in everybody&apos;s list once it is approved.</span>
          </p>
        )}
        <RunMessage message={message} onlyErrors />
        <div className="flex justify-end gap-2">
          <button type="button" disabled={pending} onClick={onClose} className={btn}>Cancel</button>
          <button type="submit" disabled={pending} className={primary}>{canAdd ? <Plus className="h-4 w-4" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}{pending ? "Saving…" : canAdd ? "Add project" : "Send request"}</button>
        </div>
      </div>
    </form>
  )
}
