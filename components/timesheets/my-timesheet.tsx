"use client"

import { useState } from "react"
import Link from "next/link"
import { ChevronLeft, ChevronRight, Lock, Pencil, Plus, Trash2 } from "lucide-react"
import { useDisplay } from "@/components/display-provider"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { BREAK, clockMinutes, DAY_MINUTES, duration } from "@/lib/time-log"
import { cn } from "@/lib/utils"
import { deleteTimeLog } from "@/server/actions/time-logs"
import { saveTimesheetDraft, saveTimesheetEntry, submitTimesheet } from "@/server/actions/timesheets"
import type { DayState, EntryRow, MyWeek } from "@/server/timesheets"
import { EntriesTable } from "./entries-table"
import { History } from "./history"

const STATE: Record<DayState, { label: string; cls: string }> = {
  none: { label: "Nothing logged", cls: "bg-page text-muted" },
  draft: { label: "Draft · not submitted", cls: "bg-amber-100 text-amber-800" },
  sent_back: { label: "Sent back · change and submit again", cls: "bg-red-50 text-red-700" },
  submitted: { label: "Waiting for approval", cls: "bg-brand-tint text-brand-dark" },
  approved: { label: "Approved", cls: "bg-emerald-50 text-emerald-700" },
}
const CARD_STATE: Partial<Record<DayState, string>> = { sent_back: "Sent back", submitted: "Waiting", approved: "Approved" }

const card = "rounded-xl border border-line bg-white"
const field =
  "h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-ink placeholder:text-gray-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
const primary = "inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
const secondary = "inline-flex h-10 items-center justify-center rounded-full border border-gray-300 bg-white px-5 text-sm font-semibold text-ink hover:bg-page disabled:opacity-60"

/** The person's own week: a card per day, the work of the chosen day, and sending it for approval. */
export function MyTimesheet({ orgSlug, data }: { orgSlug: string; data: MyWeek }) {
  const { day, days } = data
  const show = useDisplay()
  const base = `/${orgSlug}/timesheets`
  const [weekend, setWeekend] = useState(false)
  const [editing, setEditing] = useState<EntryRow | "new" | null>(null)
  const [note, setNote] = useState(day.note)
  const { pending, message, run } = useRun()

  const chosen = days.find((d) => d.date === day.date)!
  // Weekend days stay out of the way until there is work on them
  const shown = days.filter((d) => weekend || !d.weekend || d.minutes > 0 || d.date === day.date)
  const week = days.reduce((a, d) => a + d.minutes, 0)
  const short = { weekday: "short", day: "numeric", month: "short" } as const
  const submit = () => {
    if (window.confirm(`Submit ${duration(chosen.minutes)} hours for ${show.day(day.date, short)}? You cannot change the day afterwards.`)) run(() => submitTimesheet(orgSlug, day.date, note))
  }
  const remove = (r: EntryRow) => window.confirm(`Delete ${r.client || r.project}, ${duration(r.minutes)} hours?`) && run(() => deleteTimeLog(orgSlug, r.id))

  return (
    <div className="space-y-4">
      {/* Week */}
      <section aria-label="Week" className={cn(card, "flex flex-wrap items-center gap-3 px-4 py-3")}>
        <WeekLink href={data.prev && `${base}?week=${data.prev}`} label="Previous week"><ChevronLeft className="h-4 w-4" /></WeekLink>
        <span className="text-sm font-semibold text-ink">{show.range(days[0].date, days[6].date)}</span>
        <WeekLink href={data.next && `${base}?week=${data.next}`} label="Next week"><ChevronRight className="h-4 w-4" /></WeekLink>
        <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", STATE[day.state].cls)}>{STATE[day.state].label}</span>
        <span className="ml-auto text-sm text-muted">Approver <strong className="font-semibold text-ink">{data.approver}</strong></span>
      </section>

      {/* Days */}
      <nav aria-label="Days" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-[repeat(auto-fit,minmax(8rem,1fr))]">
        {shown.map((d) => {
          const on = d.date === day.date
          const body = (
            <>
              <span className="flex items-center justify-between gap-2 text-xs font-medium text-ink">
                {show.day(d.date, { weekday: "short", day: "numeric" })}
                {CARD_STATE[d.state] && <span className={cn("rounded-full px-1.5 py-0.5 text-[10px] font-semibold", STATE[d.state].cls)}>{CARD_STATE[d.state]}</span>}
              </span>
              <span className="mt-1 block text-lg font-semibold tabular-nums text-ink">{duration(d.minutes)}</span>
              <span className="block truncate text-xs text-muted">
                {d.minutes > 0 ? `${duration(d.billable)} billable · ${duration(d.minutes - d.billable)} non-bill.` : (d.holiday ?? (d.date === data.today ? "Today" : "Nothing logged"))}
              </span>
            </>
          )
          const cls = cn("rounded-xl border px-3.5 py-3 text-left", on ? "border-brand bg-brand-tint/50 ring-1 ring-brand" : "border-line bg-white")
          return d.future ? (
            <div key={d.date} className={cn(cls, "opacity-60")}>{body}</div>
          ) : (
            <Link key={d.date} href={`${base}?day=${d.date}`} scroll={false} aria-current={on ? "date" : undefined} className={cn(cls, !on && "hover:border-brand")}>{body}</Link>
          )
        })}
      </nav>
      {days.some((d) => d.weekend && !d.future && d.minutes === 0) && (
        <button type="button" onClick={() => setWeekend(!weekend)} className="text-sm font-medium text-brand hover:underline">{weekend ? "Hide weekend" : "Show weekend"}</button>
      )}

      {data.old && <OldWeek old={data.old} />}

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_19rem]">
        <section aria-labelledby="entries-heading" className={cn(card, "overflow-hidden")}>
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
            <h2 id="entries-heading" className="text-[15px] font-semibold text-ink">Time entries · {show.day(day.date, short)}</h2>
            {day.canEdit ? (
              <button type="button" onClick={() => setEditing("new")} className={cn(primary, "h-9 px-4")}><Plus className="h-4 w-4" aria-hidden /> Add entry</button>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-sm text-muted"><Lock className="h-4 w-4" aria-hidden /> Can no longer be changed</span>
            )}
          </div>
          {day.state === "sent_back" && day.events[0] && (
            <p role="status" className="border-t border-line bg-red-50 px-4 py-3 text-sm text-red-800 sm:px-5">
              <strong>{day.events[0].by}</strong> sent this day back: {day.events[0].note}
            </p>
          )}
          {editing && day.canEdit && (
            <EntryForm
              key={editing === "new" ? "new" : editing.id}
              orgSlug={orgSlug} date={day.date} entry={editing === "new" ? null : editing} clients={data.clients} projects={data.projects}
              start={editing === "new" ? (day.entries.findLast((e) => e.to)?.to ?? "") : ""}
              onClose={() => setEditing(null)}
            />
          )}
          {day.entries.length > 0 ? (
            <EntriesTable
              rows={day.entries}
              last={day.canEdit ? {
                head: <span className="sr-only">Change</span>,
                cell: (r) => (
                  <span className="flex justify-end gap-1">
                    <IconButton label={`Edit ${r.client || r.project}`} onClick={() => setEditing(r)}><Pencil className="h-4 w-4" aria-hidden /></IconButton>
                    <IconButton label={`Delete ${r.client || r.project}`} disabled={pending} onClick={() => remove(r)}><Trash2 className="h-4 w-4" aria-hidden /></IconButton>
                  </span>
                ),
              } : undefined}
            />
          ) : (
            !editing && <p className="border-t border-line px-5 py-12 text-center text-sm text-muted">Nothing logged on this day yet.{day.canEdit && " Add an entry, or use the timer in Time logs."}</p>
          )}
          {day.running && <p className="border-t border-line px-4 py-3 text-sm text-muted sm:px-5">A timer is running. Stop it in <Link href={`${base}?tab=logs`} className="font-semibold text-brand hover:underline">Time logs</Link> before you submit.</p>}
          {(day.canEdit || day.note) && (
            <div className="border-t border-line px-4 py-4 sm:px-5">
              <label htmlFor="day-note" className="text-sm font-semibold text-ink">Note for approver {day.canEdit && <span className="font-normal text-muted">(optional)</span>}</label>
              <textarea id="day-note" rows={3} maxLength={500} value={note} disabled={!day.canEdit} onChange={(e) => setNote(e.target.value)} placeholder="Anything your manager should know about this day" className={cn(field, "mt-2 h-auto py-2.5 disabled:bg-page disabled:text-muted")} />
            </div>
          )}
        </section>

        <aside className={cn(card, "p-5")} aria-label="Day total">
          <p className="text-xs text-muted">{show.day(day.date, short)} · worked</p>
          <p className="mt-1 text-3xl font-semibold tabular-nums text-ink">{duration(chosen.minutes)} <span className="text-sm font-normal text-muted">hrs</span></p>
          <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-page" aria-hidden>
            {chosen.minutes > 0 && <><span className="bg-brand" style={{ width: `${(chosen.billable / chosen.minutes) * 100}%` }} /><span className="flex-1 bg-gray-400" /></>}
          </div>
          <dl className="mt-3 divide-y divide-line text-sm">
            <Figure dot="bg-brand" label="Billable" minutes={chosen.billable} />
            <Figure dot="bg-gray-400" label="Non-billable" minutes={chosen.minutes - chosen.billable} />
            <Figure label="Week so far" minutes={week} />
          </dl>
          {day.canEdit && (
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" disabled={pending || chosen.minutes === 0 || day.running} onClick={submit} className={primary}>Submit for approval</button>
              <button type="button" disabled={pending} onClick={() => run(() => saveTimesheetDraft(orgSlug, day.date, note))} className={secondary}>Save draft</button>
            </div>
          )}
          <div className="mt-3"><RunMessage message={message} /></div>
          {day.events.length > 0 && <div className="mt-4 border-t border-line pt-4"><History events={day.events} /></div>}
        </aside>
      </div>
    </div>
  )
}

function EntryForm({ orgSlug, date, entry, clients, projects, start, onClose }: {
  orgSlug: string; date: string; entry: EntryRow | null; clients: string[]; projects: string[]; start: string; onClose: () => void
}) {
  const isBreak = entry?.project === BREAK
  const [f, setF] = useState({
    client: entry?.client ?? "", project: isBreak ? "" : (entry?.project ?? ""), task: entry?.task ?? "",
    type: isBreak ? "break" : entry && !entry.billable ? "non" : "billable", from: entry?.from ?? start, to: entry?.to ?? "",
  })
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value })
  const { pending, message, run } = useRun()
  const [from, to] = [clockMinutes(f.from), clockMinutes(f.to)]
  const length = from !== null && to !== null ? (to || DAY_MINUTES) - from : 0
  const save = (e: React.FormEvent) => {
    e.preventDefault()
    run(() => saveTimesheetEntry(orgSlug, date, { client: f.client, project: f.project, task: f.task, billable: f.type === "billable", isBreak: f.type === "break", from: f.from, to: f.to }, entry?.id), onClose)
  }
  const label = "mb-1.5 block text-xs font-medium text-muted"
  return (
    <form onSubmit={save} aria-label={entry ? "Change entry" : "New entry"} className="border-t border-line bg-page/50 px-4 py-4 sm:px-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <label className="col-span-2 lg:col-span-1"><span className={label}>Type</span>
          <select value={f.type} onChange={set("type")} className={field}>
            <option value="billable">Billable</option>
            <option value="non">Non-billable</option>
            <option value="break">Break</option>
          </select>
        </label>
        {f.type !== "break" && (
          <>
            <label className="col-span-2 sm:col-span-1 lg:col-span-2"><span className={label}>Client (optional)</span>
              <input list="ts-clients" value={f.client} onChange={set("client")} maxLength={80} className={field} />
              <datalist id="ts-clients">{clients.map((c) => <option key={c} value={c} />)}</datalist>
            </label>
            <label className="col-span-2 sm:col-span-1 lg:col-span-3"><span className={label}>Project</span>
              <input list="ts-projects" value={f.project} onChange={set("project")} maxLength={80} required className={field} />
              <datalist id="ts-projects">{projects.map((p) => <option key={p} value={p} />)}</datalist>
            </label>
          </>
        )}
        <label className={cn("col-span-2", f.type === "break" ? "lg:col-span-5" : "lg:col-span-4")}><span className={label}>Task</span>
          <input value={f.task} onChange={set("task")} maxLength={120} placeholder={f.type === "break" ? "e.g. Lunch break" : "What did you work on?"} className={field} />
        </label>
        <label><span className={label}>From</span><input type="time" value={f.from} onChange={set("from")} required className={field} /></label>
        <label><span className={label}>To</span><input type="time" value={f.to} onChange={set("to")} required className={field} /></label>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="submit" disabled={pending} className={cn(primary, "h-9")}>{pending ? "Saving…" : entry ? "Save entry" : "Add"}</button>
        <button type="button" onClick={onClose} className={cn(secondary, "h-9")}>Cancel</button>
        {length > 0 && <span className="text-sm tabular-nums text-muted">{duration(length)} hours</span>}
        <RunMessage message={message} onlyErrors />
      </div>
    </form>
  )
}

/** A timesheet of a whole week, from before they were sent per day. */
function OldWeek({ old }: { old: NonNullable<MyWeek["old"]> }) {
  const show = useDisplay()
  const sent = old.status === "submitted" || old.status === "approved"
  return (
    <details className={cn(card, "px-4 py-3 text-sm sm:px-5")} open>
      <summary className="cursor-pointer font-semibold text-ink">
        Weekly timesheet · {old.hours} hours · {sent ? STATE[old.status as DayState].label : "Not sent"}
      </summary>
      <p className="mt-2 text-muted">{sent ? "This week was sent as one timesheet, so its days cannot be changed." : "Timesheets are now sent per day. This old draft was not sent: add these hours to the days below."}</p>
      <ul className="mt-2 divide-y divide-line">
        {old.rows.map((r) => (
          <li key={r.id} className="flex gap-3 py-2">
            <span className="w-24 flex-shrink-0 text-muted">{show.day(r.date, { weekday: "short", day: "numeric", month: "short" })}</span>
            <span className="min-w-0 flex-1 break-words text-ink">{r.project}</span>
            <span className="font-semibold tabular-nums text-ink">{r.hours}</span>
          </li>
        ))}
      </ul>
    </details>
  )
}

function Figure({ dot, label, minutes }: { dot?: string; label: string; minutes: number }) {
  return (
    <div className="flex items-center justify-between py-2.5">
      <dt className="flex items-center gap-2 text-muted">{dot && <span className={cn("h-2 w-2 rounded-full", dot)} aria-hidden />}{label}</dt>
      <dd className="font-semibold tabular-nums text-ink">{duration(minutes)}</dd>
    </div>
  )
}

function WeekLink({ href, label, children }: { href: string | null; label: string; children: React.ReactNode }) {
  const cls = "flex h-9 w-9 items-center justify-center rounded-lg border border-line"
  return href ? <Link href={href} aria-label={label} className={cn(cls, "bg-white text-ink hover:bg-page")}>{children}</Link> : <span aria-hidden className={cn(cls, "bg-page text-gray-300")}>{children}</span>
}

function IconButton({ label, children, ...p }: { label: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" aria-label={label} title={label} className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-page hover:text-ink disabled:opacity-60" {...p}>{children}</button>
}
