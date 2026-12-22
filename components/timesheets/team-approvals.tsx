"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { CheckCircle2, Clock3, Printer } from "lucide-react"
import { Avatar } from "@/components/ui/avatar"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { duration } from "@/lib/time-log"
import { cn } from "@/lib/utils"
import { reviewTimesheet } from "@/server/actions/timesheets"
import type { EntryRow, Review, Waiting } from "@/server/timesheets"
import { EntriesTable } from "./entries-table"
import { History } from "./history"

const card = "rounded-xl border border-line bg-white"
const icon = "flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-white text-ink hover:bg-page"

/** The timesheets waiting for this person: a list, and the opened one to approve or reject. */
export function TeamApprovals({ orgSlug, waiting, open }: { orgSlug: string; waiting: Waiting[]; open: Review | null }) {
  const base = `/${orgSlug}/timesheets?tab=approvals`
  const router = useRouter()
  // Kept here, so the message stays when the next timesheet opens
  const { pending, message, run } = useRun()
  const decide = (r: Review, approve: boolean, comment: string) => run(() => reviewTimesheet(orgSlug, r.id, approve, comment, r.seen), () => router.replace(base, { scroll: false }))

  if (!open)
    return (
      <div className={cn(card, "flex flex-col items-center px-6 py-14 text-center")}>
        <CheckCircle2 className="h-10 w-10 text-emerald-500" aria-hidden />
        <p className="mt-3 text-[15px] font-semibold text-ink">You&apos;re all caught up</p>
        <p className="mt-1 text-sm text-muted">Timesheets that need your approval will show here.</p>
        <div className="mt-3"><RunMessage message={message} /></div>
      </div>
    )
  return (
    <div className="grid grid-cols-1 items-start gap-4 print:block lg:grid-cols-[17rem_minmax(0,1fr)]">
      <nav aria-label="Waiting for you" className={cn(card, "p-2 print:hidden")}>
        <h2 className="px-2 pb-2 pt-2 text-xs font-semibold uppercase tracking-wide text-muted">Waiting for you</h2>
        <ul className="max-h-64 overflow-y-auto lg:max-h-[70vh]">
          {waiting.map((w) => (
            <li key={w.id}>
              <Link href={`${base}&id=${w.id}`} scroll={false} aria-current={w.id === open.id ? "true" : undefined} className={cn("flex items-center gap-3 rounded-lg px-2 py-2.5", w.id === open.id ? "bg-brand-tint" : "hover:bg-page")}>
                <Avatar name={w.name} image={w.image} className="h-9 w-9 text-xs" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-ink">{w.name}</span>
                  <span className="block truncate text-xs text-muted">{w.when}</span>
                </span>
                <span className="text-sm font-semibold tabular-nums text-ink">{duration(w.minutes)}</span>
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
      <header className="flex flex-wrap items-center gap-3 px-4 py-4 sm:px-5">
        <Avatar name={r.name} image={r.image} className="h-11 w-11 text-sm" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-semibold text-ink">{r.name}</h2>
          <p className="break-words text-xs text-muted">{[r.number && `#${r.number}`, r.title, r.work].filter(Boolean).join(" · ")}</p>
        </div>
        <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">Pending</span>
        <div className="flex gap-2 print:hidden">
          <button type="button" onClick={() => window.print()} className={icon} aria-label="Print" title="Print"><Printer className="h-4 w-4" aria-hidden /></button>
          <button type="button" onClick={() => setHistory(!history)} aria-expanded={history} className={cn(icon, history && "border-brand text-brand")} aria-label="History" title="History"><Clock3 className="h-4 w-4" aria-hidden /></button>
        </div>
      </header>
      {history && <div className="border-t border-line px-4 py-4 sm:px-5">{r.events.length ? <History events={r.events} /> : <p className="text-sm text-muted">Nothing was recorded for this older timesheet.</p>}</div>}
      <dl className="grid grid-cols-3 divide-x divide-line border-y border-line">
        {([["Billable", billable], ["Non-billable", sum(r.entries) - billable], ["Total submitted", r.minutes]] as const).map(([label, minutes]) => (
          <div key={label} className="px-4 py-3 sm:px-5">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="mt-1 text-xl font-semibold tabular-nums text-ink">{duration(minutes)}</dd>
          </div>
        ))}
      </dl>
      {r.note && <p className="break-words border-b border-line bg-page/50 px-4 py-3 text-sm text-ink sm:px-5"><strong>Note:</strong> {r.note}</p>}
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
              <input type="checkbox" checked={all} onChange={() => setChecked(all ? new Set() : new Set(r.entries.map((e) => e.id)))} className="h-4 w-4" /> Approve
            </label>
          ),
          cell: (e) => <input type="checkbox" checked={checked.has(e.id)} onChange={() => flip(e.id)} aria-label={`Approve ${e.client || e.project}, ${duration(e.minutes)} hours`} className="h-4 w-4" />,
        }}
      />
      <footer className="flex flex-wrap items-center gap-3 border-t border-line px-4 py-4 print:hidden sm:px-5">
        <input value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} aria-label="Comment" placeholder="Add a comment (needed if you reject)" className="h-10 min-w-[14rem] flex-1 rounded-lg border border-gray-300 bg-white px-3 text-sm text-ink placeholder:text-gray-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20" />
        <span className="text-sm text-muted">Approving <strong className="tabular-nums text-ink">{duration(sum(r.entries.filter((e) => checked.has(e.id))))} hrs</strong></span>
        <button type="button" disabled={pending || !all} onClick={() => decide(r, true, comment)} className="h-10 rounded-full bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50">Approve</button>
        <button type="button" disabled={pending || !reason} onClick={() => decide(r, false, comment)} className="h-10 rounded-full border border-gray-300 bg-white px-5 text-sm font-semibold text-ink hover:bg-page disabled:opacity-50">Reject</button>
        {!all && <p className="w-full text-sm text-amber-800">A timesheet is approved as a whole. If an entry is not right, write what to change and reject it.</p>}
      </footer>
    </section>
  )
}
