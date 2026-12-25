"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { CalendarDays, Check, CheckCircle2, Clock3, Hourglass, MessageSquareText, Printer, Briefcase, Inbox, X, CircleDollarSign, Coffee, Sigma } from "lucide-react"
import { Avatar } from "@/components/ui/avatar"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { duration } from "@/lib/time-log"
import { cn } from "@/lib/utils"
import { reviewTimesheet } from "@/server/actions/timesheets"
import type { EntryRow, Review, Waiting } from "@/server/timesheets"
import { EntriesTable } from "./entries-table"
import { History } from "./history"

const card = "rounded-2xl border border-line bg-white"
const icon = "flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-white text-ink hover:border-brand hover:text-brand"

/** The timesheets waiting for this person: a list, and the opened one to approve or reject. */
export function TeamApprovals({ orgSlug, waiting, open }: { orgSlug: string; waiting: Waiting[]; open: Review | null }) {
  const base = `/${orgSlug}/timesheets?tab=approvals`
  const router = useRouter()
  // Kept here, so the message stays when the next timesheet opens
  const { pending, message, run } = useRun()
  const decide = (r: Review, approve: boolean, comment: string) => run(() => reviewTimesheet(orgSlug, r.id, approve, comment, r.seen), () => router.replace(base, { scroll: false }))

  if (!open)
    return (
      <div className="flex flex-col items-center rounded-2xl border border-dashed border-line bg-white px-6 py-14 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600"><CheckCircle2 className="h-6 w-6" aria-hidden /></span>
        <p className="mt-3 text-[15px] font-semibold text-ink">You&apos;re all caught up</p>
        <p className="mt-1 text-sm text-muted">Timesheets that need your approval will show here.</p>
        <div className="mt-3"><RunMessage message={message} /></div>
      </div>
    )
  return (
    <div className="grid grid-cols-1 items-start gap-5 print:block lg:grid-cols-[19rem_minmax(0,1fr)]">
      <nav aria-label="Waiting for you" className={cn(card, "overflow-hidden print:hidden")}>
        <div className="flex items-center gap-3 border-b border-line px-4 py-3.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-tint text-brand" aria-hidden><Inbox className="h-4 w-4" /></span>
          <h2 className="flex-1 text-sm font-semibold text-ink">Waiting for you</h2>
          <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">{waiting.length}</span>
        </div>
        <ul className="max-h-72 space-y-1 overflow-y-auto p-2 lg:max-h-[70vh]">
          {waiting.map((w) => (
            <li key={w.id}>
              <Link href={`${base}&id=${w.id}`} scroll={false} aria-current={w.id === open.id ? "true" : undefined} className={cn("flex items-center gap-3 rounded-xl px-2.5 py-2.5 transition-colors", w.id === open.id ? "bg-ink text-white" : "hover:bg-page")}>
                <Avatar name={w.name} image={w.image} className="h-9 w-9 text-xs" />
                <span className="min-w-0 flex-1">
                  <span className={cn("block truncate text-sm font-semibold", w.id === open.id ? "text-white" : "text-ink")}>{w.name}</span>
                  <span className={cn("mt-0.5 flex items-center gap-1 truncate text-xs", w.id === open.id ? "text-brand-light" : "text-muted")}><CalendarDays className="h-3 w-3 flex-shrink-0" aria-hidden />{w.when}</span>
                </span>
                <span className={cn("rounded-lg px-2 py-1 text-xs font-semibold tabular-nums", w.id === open.id ? "bg-white/10 text-white" : "bg-page text-ink")}>{duration(w.minutes)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="min-w-0 space-y-3">
        <RunMessage message={message} />
        <ReviewCard key={open.id + open.seen} r={open} pending={pending} decide={decide} projectsHref={`/${orgSlug}/timesheets?tab=projects`} />
      </div>
    </div>
  )
}

function ReviewCard({ r, pending, decide, projectsHref }: { r: Review; pending: boolean; decide: (r: Review, approve: boolean, comment: string) => void; projectsHref: string }) {
  const notApproved = [...new Set(r.entries.filter((e) => e.projectNote && (e.projectNote.state === "waiting" || e.projectNote.state === "rejected")).map((e) => e.project))]
  const [checked, setChecked] = useState(() => new Set(r.entries.map((e) => e.id)))
  const [comment, setComment] = useState("")
  const [history, setHistory] = useState(false)
  const sum = (list: EntryRow[]) => list.reduce((a, e) => a + e.minutes, 0)
  const billable = sum(r.entries.filter((e) => e.billable))
  const all = checked.size === r.entries.length
  const flip = (id: string) => {
    const next = new Set(checked)
    if (!next.delete(id)) next.add(id)
    setChecked(next)
  }
  const reason = comment.trim().length >= 3

  return (
    <section aria-label={`${r.name}, ${r.title}`} className={cn(card, "overflow-hidden")}>
      <header className="flex flex-wrap items-start gap-3.5 px-4 py-4 sm:px-5 sm:py-5">
        <Avatar name={r.name} image={r.image} className="h-12 w-12 text-sm" />
        <div className="min-w-0 flex-1">
          <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold text-ink">
            {r.name}
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-200"><Hourglass className="h-3 w-3" aria-hidden />Pending</span>
          </h2>
          <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
            {r.number && <span className="rounded-md bg-page px-1.5 py-0.5 font-semibold text-ink">#{r.number}</span>}
            <span className="inline-flex items-center gap-1 rounded-md bg-page px-1.5 py-0.5"><CalendarDays className="h-3 w-3" aria-hidden />{r.title}</span>
            {r.work && <span className="inline-flex min-w-0 items-center gap-1 rounded-md bg-page px-1.5 py-0.5"><Briefcase className="h-3 w-3 flex-shrink-0" aria-hidden /><span className="break-words">{r.work}</span></span>}
          </p>
        </div>
        <div className="flex gap-2 print:hidden">
          <button type="button" onClick={() => window.print()} className={icon} aria-label="Print" title="Print"><Printer className="h-4 w-4" aria-hidden /></button>
          <button type="button" onClick={() => setHistory(!history)} aria-expanded={history} className={cn(icon, history && "border-brand text-brand")} aria-label="History" title="History"><Clock3 className="h-4 w-4" aria-hidden /></button>
        </div>
      </header>
      {history && <div className="border-t border-line px-4 py-4 sm:px-5">{r.events.length ? <History events={r.events} /> : <p className="text-sm text-muted">Nothing was recorded for this older timesheet.</p>}</div>}
      <div className="border-y border-line bg-page/40 px-4 py-4 sm:px-5">
        <dl className="grid grid-cols-3 gap-2 sm:gap-3">
          {([["Billable", billable, CircleDollarSign, "bg-emerald-50 text-emerald-700"], ["Non-billable", sum(r.entries) - billable, Coffee, "bg-slate-100 text-slate-600"], ["Total submitted", r.minutes, Sigma, "bg-brand-tint text-brand"]] as const).map(([label, minutes, Icon, tone]) => (
            <div key={label} className="flex items-center gap-3 rounded-xl border border-line bg-white p-2.5 sm:p-3">
              <span className={cn("hidden h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl md:flex", tone)} aria-hidden><Icon className="h-5 w-5" /></span>
              <div className="min-w-0">
                <dt className="text-xs text-muted">{label}</dt>
                <dd className="text-lg font-semibold tabular-nums text-ink sm:text-xl">{duration(minutes)}<span className="ml-1 hidden text-xs font-medium text-muted sm:inline">hrs</span></dd>
              </div>
            </div>
          ))}
        </dl>
        {r.minutes > 0 && (
          <div className="mt-3">
            <div className="flex h-2 overflow-hidden rounded-full bg-slate-200" aria-hidden>
              <div className="h-full bg-emerald-500" style={{ width: `${Math.round((billable / Math.max(1, sum(r.entries))) * 100)}%` }} />
            </div>
            <p className="mt-1.5 text-xs text-muted">{Math.round((billable / Math.max(1, sum(r.entries))) * 100)}% billable</p>
          </div>
        )}
      </div>
      {r.note && (
        <div className="flex gap-3 border-b border-line px-4 py-3.5 sm:px-5">
          <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-brand-tint text-brand" aria-hidden><MessageSquareText className="h-4 w-4" /></span>
          <div className="min-w-0"><p className="text-xs font-semibold text-muted">Note from {r.name.split(" ")[0]}</p><p className="mt-0.5 break-words text-sm text-ink">{r.note}</p></div>
        </div>
      )}
      {notApproved.length > 0 && (
        <p role="note" className="border-b border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:px-5">
          Work was done on {notApproved.length === 1 ? "a project" : "projects"} that {notApproved.length === 1 ? "is" : "are"} not approved: <strong>{notApproved.join(", ")}</strong>.{" "}
          <Link href={projectsHref} className="font-semibold underline underline-offset-2">Approve or reject it in Projects</Link>.
        </p>
      )}
      <EntriesTable
        rows={r.entries}
        first={{
          head: (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={all} onChange={() => setChecked(all ? new Set() : new Set(r.entries.map((e) => e.id)))} className="h-4 w-4 accent-brand" /> Approve
            </label>
          ),
          cell: (e) => <input type="checkbox" checked={checked.has(e.id)} onChange={() => flip(e.id)} aria-label={`Approve ${e.client || e.project}, ${duration(e.minutes)} hours`} className="h-4 w-4 accent-brand" />,
        }}
      />
      <footer className="space-y-3 border-t border-line bg-page/40 px-4 py-4 print:hidden sm:px-5">
        <div className="flex items-center justify-between gap-3">
          <label htmlFor={`comment-${r.id}`} className="flex items-center gap-2 text-sm font-semibold text-ink"><MessageSquareText className="h-4 w-4 text-muted" aria-hidden />Comment <span className="font-normal text-muted">(needed if you reject)</span></label>
          <span className="text-xs tabular-nums text-muted">{comment.length}/500</span>
        </div>
        <textarea id={`comment-${r.id}`} value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} rows={2} placeholder="What should change, or a note for the employee" className="w-full resize-none rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-gray-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20" />
        {!all && <p className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900 ring-1 ring-inset ring-amber-200">A timesheet is approved as a whole. If an entry is not right, write what to change and reject it.</p>}
        <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center">
          <span className="text-sm text-muted sm:flex-1">Approving <strong className="tabular-nums text-ink">{duration(sum(r.entries.filter((e) => checked.has(e.id))))} hrs</strong> of {duration(r.minutes)}</span>
          <button type="button" disabled={pending || !reason} onClick={() => decide(r, false, comment)} className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-red-200 bg-white px-5 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"><X className="h-4 w-4" aria-hidden />Reject</button>
          <button type="button" disabled={pending || !all} onClick={() => decide(r, true, comment)} className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-emerald-600 px-5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"><Check className="h-4 w-4" aria-hidden />Approve</button>
        </div>
      </footer>
    </section>
  )
}
