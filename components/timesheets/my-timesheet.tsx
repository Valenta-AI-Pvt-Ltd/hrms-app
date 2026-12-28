"use client"

import { useState } from "react"
import Link from "next/link"
import { CalendarRange, ChevronLeft, ChevronRight, Clock3, ListChecks, Lock, MessageSquareText, PartyPopper, Pencil, Plus, Save, Send, Sofa, Trash2, Undo2, UserCheck } from "lucide-react"
import { useDisplay } from "@/components/display-provider"
import { RequiredMark } from "@/components/ui/required-mark"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { BREAK, clockMinutes, DAY_MINUTES, duration } from "@/lib/time-log"
import { cn } from "@/lib/utils"
import { deleteTimeLog } from "@/server/actions/time-logs"
import { saveTimesheetBlock, saveTimesheetDraft, saveTimesheetEntry, submitTimesheet } from "@/server/actions/timesheets"
import type { DayState, EntryRow, MyWeek } from "@/server/timesheets"
import { EntriesTable } from "./entries-table"
import { ProjectPicker, type NewProject } from "./project-picker"
import { History } from "./history"

const STATE: Record<DayState, { label: string; cls: string; dot: string }> = {
  none: { label: "Nothing logged", cls: "bg-page text-muted", dot: "bg-gray-400" },
  draft: { label: "Draft · not submitted", cls: "bg-amber-100 text-amber-800", dot: "bg-amber-500" },
  sent_back: { label: "Sent back · change and submit again", cls: "bg-red-50 text-red-700", dot: "bg-red-500" },
  submitted: { label: "Waiting for approval", cls: "bg-brand-tint text-brand-dark", dot: "bg-brand" },
  approved: { label: "Approved", cls: "bg-emerald-50 text-emerald-700", dot: "bg-emerald-500" },
}
const CARD_STATE: Partial<Record<DayState, string>> = { sent_back: "Sent back", submitted: "Waiting", approved: "Approved" }

const card = "rounded-2xl border border-line bg-white"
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

  // Bars are drawn against a normal working day, or the longest day if that is longer
  const scale = Math.max(8 * 60, ...days.map((d) => d.minutes))
  const share = chosen.minutes > 0 ? chosen.billable / chosen.minutes : 0
  const state = STATE[day.state]

  return (
    <div className="space-y-4">
      {/* Week */}
      <section aria-label="Week" className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-line bg-white p-2.5 sm:p-3">
        <div className="flex w-full items-center justify-between gap-1 rounded-xl bg-page p-1 sm:w-auto">
          <WeekLink href={data.prev && `${base}?week=${data.prev}`} label="Previous week"><ChevronLeft className="h-4 w-4" /></WeekLink>
          <span className="inline-flex items-center gap-2 px-2 text-sm font-semibold text-ink sm:px-3">
            <CalendarRange className="h-4 w-4 text-brand" aria-hidden />
            {show.range(days[0].date, days[6].date)}
          </span>
          <WeekLink href={data.next && `${base}?week=${data.next}`} label="Next week"><ChevronRight className="h-4 w-4" /></WeekLink>
        </div>
        <span className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold", state.cls)}>
          <span className={cn("h-1.5 w-1.5 rounded-full", state.dot)} aria-hidden />
          {state.label}
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-x-5 gap-y-2 pr-1">
          <span className="hidden text-sm text-muted sm:inline">Week <strong className="font-semibold tabular-nums text-ink">{duration(week)}</strong> hrs</span>
          <span className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-tint text-xs font-bold text-brand-dark" aria-hidden>
              {data.approver === "Not needed" ? <UserCheck className="h-4 w-4" /> : initials(data.approver)}
            </span>
            <span className="leading-tight">
              <span className="block text-[11px] text-muted">Approver</span>
              <strong className="block text-sm font-semibold text-ink">{data.approver}</strong>
            </span>
          </span>
        </div>
      </section>

      {/* Days */}
      <nav aria-label="Days" className="relative -mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]">
        {shown.map((d) => {
          const on = d.date === day.date
          const today = d.date === data.today
          const tag = CARD_STATE[d.state]
          const body = (
            <>
              <span className="flex items-start justify-between gap-2">
                <span className={cn("flex h-11 w-11 flex-shrink-0 flex-col items-center justify-center rounded-xl", on ? "bg-brand text-white" : today ? "bg-ink text-white" : "bg-page text-ink")}>
                  <span className={cn("text-[9px] font-semibold uppercase tracking-wide", on || today ? "text-white/75" : "text-muted")}>{show.day(d.date, { weekday: "short" })}</span>
                  <span className="text-base font-bold leading-none">{show.day(d.date, { day: "numeric" })}</span>
                </span>
                {tag ? (
                  <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", STATE[d.state].cls)}>{tag}</span>
                ) : d.holiday ? (
                  <PartyPopper className="h-4 w-4 text-amber-600" aria-hidden />
                ) : today ? (
                  <span className="rounded-full bg-ink px-2 py-0.5 text-[10px] font-semibold text-white">Today</span>
                ) : null}
              </span>
              <span className={cn("mt-3 block text-xl font-semibold tabular-nums", d.minutes > 0 ? "text-ink" : "text-gray-300")}>
                {duration(d.minutes)}<span className="ml-1 text-xs font-normal text-muted">hrs</span>
              </span>
              <span className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-page" aria-hidden>
                <span className="bg-brand" style={{ width: `${(d.billable / scale) * 100}%` }} />
                <span className="bg-gray-300" style={{ width: `${((d.minutes - d.billable) / scale) * 100}%` }} />
              </span>
              <span className="mt-2 block truncate text-xs text-muted">
                {d.minutes > 0 ? `${duration(d.billable)} billable · ${duration(d.minutes - d.billable)} non-bill.` : (d.holiday ?? (today ? "Nothing logged yet" : "Nothing logged"))}
              </span>
            </>
          )
          const cls = cn("w-40 flex-shrink-0 snap-start rounded-2xl border p-3 text-left transition sm:w-auto", on ? "border-brand bg-brand-tint/40 shadow-sm ring-1 ring-brand" : "border-line bg-white")
          return d.future ? (
            <div key={d.date} className={cn(cls, "opacity-60")}>{body}</div>
          ) : (
            <Link key={d.date} href={`${base}?day=${d.date}`} scroll={false} aria-current={on ? "date" : undefined} className={cn(cls, !on && "hover:-translate-y-0.5 hover:border-brand-light hover:shadow-sm")}>{body}</Link>
          )
        })}
      </nav>
      {days.some((d) => d.weekend && !d.future && d.minutes === 0) && (
        <button type="button" onClick={() => setWeekend(!weekend)} className="inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:underline">
          <Sofa className="h-4 w-4" aria-hidden />{weekend ? "Hide weekend" : "Show weekend"}
        </button>
      )}

      {data.old && <OldWeek old={data.old} />}

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-labelledby="entries-heading" className="overflow-hidden rounded-2xl border border-line bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-brand-tint text-brand" aria-hidden><ListChecks className="h-5 w-5" /></span>
              <div className="min-w-0">
                <h2 id="entries-heading" className="text-[15px] font-semibold text-ink">Time entries</h2>
                <p className="truncate text-xs text-muted">
                  {show.day(day.date, { weekday: "long", day: "numeric", month: "short" })}
                  {day.entries.length > 0 && ` · ${day.entries.length} ${day.entries.length === 1 ? "entry" : "entries"} · ${duration(chosen.minutes)} hrs`}
                </p>
              </div>
            </div>
            {day.canEdit ? (
              <button type="button" onClick={() => setEditing("new")} className={cn(primary, "h-9 px-4")}><Plus className="h-4 w-4" aria-hidden /> Add entry</button>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-page px-3 py-1.5 text-xs font-semibold text-muted"><Lock className="h-3.5 w-3.5" aria-hidden /> Can no longer be changed</span>
            )}
          </div>
          {day.state === "sent_back" && day.events[0] && (
            <div role="status" className="mx-4 mb-4 flex gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 sm:mx-5">
              <Undo2 className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden />
              <p><strong>{day.events[0].by}</strong> sent this day back: {day.events[0].note}</p>
            </div>
          )}
          {editing && day.canEdit && (
            <EntryForm
              key={editing === "new" ? "new" : editing.id}
              orgSlug={orgSlug} date={day.date} entry={editing === "new" ? null : editing} clients={data.clients} projects={data.projects} waiting={data.waiting}
              ask={{ orgSlug, canAdd: data.canAddProjects, approver: data.approver === "Not needed" ? null : data.approver }}
              start={editing === "new" ? (day.entries.findLast((e) => e.to)?.to ?? "") : ""}
              onClose={() => setEditing(null)}
            />
          )}
          {day.entries.length > 0 ? (
            <div className="border-t border-line">
              <EntriesTable
                rows={day.entries}
                last={day.canEdit ? {
                  head: <span className="sr-only">Change</span>,
                  cell: (r) => (
                    <span className="flex justify-end gap-1">
                      <IconButton label={`Edit ${r.client || r.project}`} onClick={() => setEditing(r)}><Pencil className="h-4 w-4" aria-hidden /></IconButton>
                      <IconButton label={`Delete ${r.client || r.project}`} danger disabled={pending} onClick={() => remove(r)}><Trash2 className="h-4 w-4" aria-hidden /></IconButton>
                    </span>
                  ),
                } : undefined}
              />
            </div>
          ) : (
            !editing && (
              <div className="flex flex-col items-center border-t border-line px-5 py-12 text-center">
                <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-page text-muted" aria-hidden><Clock3 className="h-7 w-7" /></span>
                <p className="mt-3 text-sm font-semibold text-ink">Nothing logged on this day yet</p>
                {day.canEdit && (
                  <p className="mt-1 max-w-xs text-sm text-muted">
                    Add an entry, or use the timer in <Link href={`${base}?tab=logs`} className="font-semibold text-brand hover:underline">Time logs</Link>.
                  </p>
                )}
              </div>
            )
          )}
          {day.running && (
            <p className="flex items-center gap-2.5 border-t border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:px-5">
              <span className="relative flex h-2.5 w-2.5" aria-hidden>
                <span className="absolute inline-flex h-full w-full rounded-full bg-amber-500 opacity-60 motion-safe:animate-ping" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-amber-500" />
              </span>
              <span>A timer is running. Stop it in <Link href={`${base}?tab=logs`} className="font-semibold underline underline-offset-2">Time logs</Link> before you submit.</span>
            </p>
          )}
          {(day.canEdit || day.note) && (
            <div className="border-t border-line bg-page/40 px-4 py-4 sm:px-5">
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="day-note" className="inline-flex items-center gap-2 text-sm font-semibold text-ink">
                  <MessageSquareText className="h-4 w-4 text-brand" aria-hidden />
                  Note for approver {day.canEdit && <span className="font-normal text-muted">(optional)</span>}
                </label>
                {day.canEdit && <span className="text-xs tabular-nums text-muted">{note.length}/500</span>}
              </div>
              <textarea id="day-note" rows={3} maxLength={500} value={note} disabled={!day.canEdit} onChange={(e) => setNote(e.target.value)} placeholder="Anything your manager should know about this day" className={cn(field, "mt-2 h-auto rounded-xl py-2.5 disabled:bg-page disabled:text-muted")} />
            </div>
          )}
        </section>

        <aside className="space-y-4" aria-label="Day total">
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-ink via-[#123446] to-brand p-5 text-white shadow-lg shadow-ink/10">
            <span className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-white/5" aria-hidden />
            <div className="relative flex items-center gap-4">
              <span className="relative h-24 w-24 flex-shrink-0" aria-hidden>
                <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
                  <circle cx="50" cy="50" r="42" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="9" />
                  {chosen.minutes > 0 && <circle cx="50" cy="50" r="42" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="9" pathLength={100} strokeDasharray="100" />}
                  {share > 0 && <circle cx="50" cy="50" r="42" fill="none" stroke="#9db8e0" strokeWidth="9" strokeLinecap="round" pathLength={100} strokeDasharray="100" strokeDashoffset={100 - share * 100} className="transition-[stroke-dashoffset] duration-700" />}
                </svg>
                <span className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-lg font-bold tabular-nums">{Math.round(share * 100)}%</span>
                  <span className="text-[10px] text-white/60">billable</span>
                </span>
              </span>
              <div className="min-w-0">
                <p className="text-xs text-white/70">{show.day(day.date, short)} · worked</p>
                <p className="mt-1 text-4xl font-semibold tabular-nums">{duration(chosen.minutes)}<span className="ml-1 text-sm font-normal text-white/60">hrs</span></p>
              </div>
            </div>
            <dl className="relative mt-5 grid grid-cols-2 gap-2">
              <Figure dot="bg-brand-light" label="Billable" minutes={chosen.billable} />
              <Figure dot="bg-white/40" label="Non-billable" minutes={chosen.minutes - chosen.billable} />
            </dl>
          </div>

          <div className="rounded-2xl border border-line bg-white p-4 sm:p-5">
            <div className="flex items-baseline justify-between">
              <p className="text-sm font-semibold text-ink">Week so far</p>
              <p className="text-sm text-muted"><strong className="font-semibold tabular-nums text-ink">{duration(week)}</strong> hrs</p>
            </div>
            <div className="mt-3 grid h-24 grid-cols-7 items-end gap-1.5" aria-hidden>
              {days.map((d) => {
                const on = d.date === day.date
                return (
                  <span key={d.date} className="flex h-full flex-col items-center justify-end gap-1">
                    <span className="flex w-full flex-1 items-end overflow-hidden rounded-md bg-page">
                      <span className={cn("w-full rounded-md", on ? "bg-brand" : d.minutes > 0 ? "bg-brand-light" : "")} style={{ height: `${(d.minutes / scale) * 100}%` }} />
                    </span>
                    <span className={cn("text-[10px] font-semibold", on ? "text-brand" : "text-muted")}>{show.day(d.date, { weekday: "narrow" })}</span>
                  </span>
                )
              })}
            </div>

            {day.canEdit ? (
              <div className="mt-4 grid gap-2 border-t border-line pt-4">
                <button type="button" disabled={pending || chosen.minutes === 0 || day.running} onClick={submit} className={cn(primary, "w-full")}><Send className="h-4 w-4" aria-hidden /> Submit for approval</button>
                <button type="button" disabled={pending} onClick={() => run(() => saveTimesheetDraft(orgSlug, day.date, note))} className={cn(secondary, "w-full gap-1.5")}><Save className="h-4 w-4" aria-hidden /> Save draft</button>
                {chosen.minutes === 0 && <p className="text-center text-xs text-muted">Add some time before you submit.</p>}
              </div>
            ) : (
              <p className={cn("mt-4 flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium", state.cls)}>
                <span className={cn("h-2 w-2 flex-shrink-0 rounded-full", state.dot)} aria-hidden />{state.label}
              </p>
            )}
            <div className="mt-3"><RunMessage message={message} /></div>
            {day.events.length > 0 && <div className="mt-4 border-t border-line pt-4"><History events={day.events} /></div>}
          </div>
        </aside>
      </div>
    </div>
  )
}

/** "Manav Rao" → "MR". */
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("")

type Line = { project: string; task: string; billable: boolean; time: string } // time: "1:30"

/** "1:30", "1.5" or "90m" → minutes. Anything else is null. */
function minutesOf(text: string): number | null {
  const t = text.trim()
  let m = /^(\d{1,2}):([0-5]\d)$/.exec(t)
  if (m) return Number(m[1]) * 60 + Number(m[2])
  m = /^(\d{1,4})m$/i.exec(t)
  if (m) return Number(m[1])
  return /^\d{1,2}(\.\d+)?$/.test(t) ? Math.round(Number(t) * 60) : null
}

/** Splits a length over the lines: whole minutes, the rest on the first lines. */
const split = (total: number, n: number) => Array.from({ length: n }, (_, i) => duration(Math.floor(total / n) + (i < total % n ? 1 : 0)))

/**
 * A new block of time, or a change to one entry. A new block can be shared by several projects worked
 * on at the same time; they are saved one after another within the block.
 */
function EntryForm({ orgSlug, date, entry, clients, projects, waiting, ask, start, onClose }: {
  orgSlug: string; date: string; entry: EntryRow | null; clients: string[]; projects: string[]; waiting: string[]; ask: NewProject; start: string; onClose: () => void
}) {
  const isBreak = entry?.project === BREAK
  const [f, setF] = useState({ client: entry?.client ?? "", isBreak, task: isBreak ? (entry?.task ?? "") : "", from: entry?.from ?? start, to: entry?.to ?? "" })
  // An old entry keeps its project even when it is not in the list any more
  const choices = entry && !isBreak && !projects.some((p) => p.toLowerCase() === entry.project.toLowerCase()) ? [entry.project, ...projects] : projects
  const [lines, setLines] = useState<Line[]>(entry ? [{ project: isBreak ? "" : entry.project, task: isBreak ? "" : entry.task, billable: entry.billable, time: "" }] : [])
  const { pending, message, run } = useRun()
  const [from, to] = [clockMinutes(f.from), clockMinutes(f.to)]
  const length = from !== null && to !== null ? (to || DAY_MINUTES) - from : 0
  const many = lines.length > 1
  const shared = lines.reduce((n, l) => n + (minutesOf(l.time) ?? 0), 0)
  const setLine = (i: number, v: Partial<Line>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...v } : l)))
  const reshare = (next: Line[]) => {
    const times = length > 0 ? split(length, next.length) : next.map(() => "")
    setLines(next.map((l, i) => ({ ...l, time: times[i] })))
  }
  // Ticking a project in the list adds its line; unticking takes it away. The time is shared again.
  const pick = (chosen: string[]) =>
    reshare(chosen.map((p) => lines.find((l) => l.project === p) ?? { project: p, task: "", billable: true, time: "" }))
  const [noPick, setNoPick] = useState(false)
  const save = (e: React.FormEvent) => {
    e.preventDefault()
    if (entry || f.isBreak) {
      const l = lines[0] ?? { project: "", task: "", billable: true, time: "" }
      return run(() => saveTimesheetEntry(orgSlug, date, { client: f.client, project: l.project, task: f.isBreak ? f.task : l.task, billable: l.billable, isBreak: f.isBreak, from: f.from, to: f.to }, entry?.id), onClose)
    }
    if (lines.length === 0) return setNoPick(true)
    run(() => saveTimesheetBlock(orgSlug, date, { from: f.from, to: f.to, lines: lines.map((l) => ({ project: l.project, task: l.task, billable: l.billable, minutes: many ? (minutesOf(l.time) ?? 0) : 0 })) }), onClose)
  }
  const label = "mb-1.5 block text-xs font-medium text-muted"
  return (
    <form onSubmit={save} aria-label={entry ? "Change entry" : "New entry"} className="space-y-3 border-t border-line bg-page/50 px-4 py-4 sm:px-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <label className="col-span-2 sm:col-span-1"><span className={label}>Kind</span>
          <select value={f.isBreak ? "break" : "work"} onChange={(e) => setF({ ...f, isBreak: e.target.value === "break" })} disabled={!!entry} className={field}>
            <option value="work">Work</option>
            <option value="break">Break</option>
          </select>
        </label>
        <label><span className={label}>From<RequiredMark /></span><input type="time" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} required className={field} /></label>
        <label><span className={label}>To<RequiredMark /></span><input type="time" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} required className={field} /></label>
        <p className="col-span-2 self-end pb-2.5 text-sm tabular-nums text-muted sm:col-span-1">{length > 0 ? `${duration(length)} hours` : ""}</p>
      </div>

      {f.isBreak ? (
        <label className="block"><span className={label}>Note</span>
          <input value={f.task} onChange={(e) => setF({ ...f, task: e.target.value })} maxLength={120} placeholder="e.g. Lunch break" className={field} />
        </label>
      ) : (
        <fieldset className="space-y-2">
          <legend className={label}>{entry ? "Project" : "Projects (pick one or more)"}<RequiredMark /></legend>
          {!entry && (
            <ProjectPicker
              choices={choices}
              waiting={waiting}
              chosen={lines.map((l) => l.project)}
              onChange={(c) => { setNoPick(false); pick(c) }}
              ask={ask}
            />
          )}
          {noPick && <p role="alert" className="text-sm font-semibold text-red-700">Choose at least one project.</p>}
          {lines.map((l, i) => (
            <div key={entry ? i : l.project} className="grid grid-cols-2 gap-2 rounded-lg border border-line bg-white p-2 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1.5fr)_9rem_auto_auto] sm:items-center">
              {entry ? (
                <select aria-label="Project" required value={l.project} onChange={(e) => setLine(i, { project: e.target.value })} className={cn(field, "col-span-2 sm:col-span-1")}>
                  <option value="">Choose a project</option>
                  {choices.map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              ) : (
                <p className="col-span-2 min-w-0 px-1 text-sm font-semibold text-ink sm:col-span-1" title={l.project}>
                  <span className="block truncate">{l.project}</span>
                  {waiting.includes(l.project) && <span className="block text-[11px] font-semibold text-amber-800">Project not approved yet</span>}
                </p>
              )}
              <input aria-label={entry ? "Task" : `Task for ${l.project}`} value={l.task} onChange={(e) => setLine(i, { task: e.target.value })} maxLength={120} placeholder="What did you work on?" className={cn(field, "col-span-2 sm:col-span-1")} />
              <select aria-label={entry ? "Type" : `Type for ${l.project}`} value={l.billable ? "billable" : "non"} onChange={(e) => setLine(i, { billable: e.target.value === "billable" })} className={field}>
                <option value="billable">Billable</option>
                <option value="non">Non-billable</option>
              </select>
              {many ? (
                <input aria-label={`Hours on ${l.project}`} value={l.time} onChange={(e) => setLine(i, { time: e.target.value })} placeholder="1:30" className={cn(field, "w-20 text-center tabular-nums")} />
              ) : <span className="hidden sm:block" />}
              {many ? (
                <button type="button" aria-label={`Remove ${l.project}`} onClick={() => reshare(lines.filter((_, j) => j !== i))} className="flex h-10 w-10 items-center justify-center rounded-lg text-muted hover:bg-page hover:text-red-700"><Trash2 className="h-4 w-4" aria-hidden /></button>
              ) : <span className="hidden sm:block" />}
            </div>
          ))}
          {!entry && (
            <div className="flex flex-wrap items-center gap-3 text-sm">
              {many && length > 0 && (
                <span className={cn("tabular-nums", shared === length ? "text-muted" : "font-semibold text-amber-800")}>
                  {shared === length ? "All the time is shared out." : `${duration(Math.abs(length - shared))} ${shared < length ? "left to share" : "too much"}`}
                </span>
              )}
            </div>
          )}
          {entry && !isBreak && (
            <label className="block"><span className={label}>Client (optional)</span>
              <input list="ts-clients" value={f.client} onChange={(e) => setF({ ...f, client: e.target.value })} maxLength={80} className={field} />
              <datalist id="ts-clients">{clients.map((c) => <option key={c} value={c} />)}</datalist>
            </label>
          )}
        </fieldset>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={pending} className={cn(primary, "h-9")}>{pending ? "Saving…" : entry ? "Save entry" : "Add"}</button>
        <button type="button" onClick={onClose} className={cn(secondary, "h-9")}>Cancel</button>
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

function Figure({ dot, label, minutes }: { dot: string; label: string; minutes: number }) {
  return (
    <div className="rounded-xl bg-white/10 px-3 py-2.5 ring-1 ring-inset ring-white/10">
      <dt className="flex items-center gap-1.5 text-xs text-white/70"><span className={cn("h-2 w-2 rounded-full", dot)} aria-hidden />{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold tabular-nums">{duration(minutes)}</dd>
    </div>
  )
}

function WeekLink({ href, label, children }: { href: string | null; label: string; children: React.ReactNode }) {
  const cls = "flex h-9 w-9 items-center justify-center rounded-lg"
  return href ? <Link href={href} aria-label={label} className={cn(cls, "bg-white text-ink shadow-sm hover:text-brand")}>{children}</Link> : <span aria-hidden className={cn(cls, "text-gray-300")}>{children}</span>
}

function IconButton({ label, danger, children, ...p }: { label: string; danger?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" aria-label={label} title={label} className={cn("flex h-8 w-8 items-center justify-center rounded-lg text-muted disabled:opacity-60", danger ? "hover:bg-red-50 hover:text-red-700" : "hover:bg-brand-tint hover:text-brand")} {...p}>{children}</button>
}
