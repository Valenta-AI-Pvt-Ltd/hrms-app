"use client"

import { useState } from "react"
import { CalendarPlus, Check, CheckCheck, ChevronRight, Lock, RotateCcw, FileText, Handshake, History, Hourglass, Laptop, MessageSquareText, PartyPopper, Pencil, ShieldCheck, Trash2, UserPlus } from "lucide-react"
import { Person } from "@/components/it-assets/parts"
import { FormButtons, Panel, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { PAGE_SIZES } from "@/lib/hr-desk"
import { GROUPS, KEYS, MAX_NOTE, percent, PROGRESS, type ItemKey, type OnboardingFilters, type Progress } from "@/lib/onboarding"
import { cn } from "@/lib/utils"
import { removeOnboarding, saveOnboarding } from "@/server/actions/onboarding"
import type { ChecklistRow } from "@/server/onboarding"
import { CountButtons, Pager } from "./desk-bar"

type Props = { orgSlug: string; isHr: boolean; filters: OnboardingFilters; rows: ChecklistRow[]; counts: Record<Progress | "all", number>; total: number; page: number; pages: number }

// How each group of items looks
const GROUP_LOOK: Record<string, { icon: React.ComponentType<{ className?: string }>; tile: string }> = {
  Paperwork: { icon: FileText, tile: "bg-brand-tint text-brand" },
  "IT & Access": { icon: Laptop, tile: "bg-sky-50 text-sky-700" },
  Welcome: { icon: Handshake, tile: "bg-violet-50 text-violet-700" },
  "Training & Policies": { icon: ShieldCheck, tile: "bg-emerald-50 text-emerald-700" },
}
const OPTIONS = Object.entries(PROGRESS) as [Progress, string][]
// A status mark, not a tick box: items are changed with Edit, so nothing here looks clickable
const Mark = ({ done }: { done: boolean }) =>
  done ? (
    <Check aria-hidden className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-emerald-600" strokeWidth={3} />
  ) : (
    <span aria-hidden className="mt-[0.45rem] h-1.5 w-1.5 flex-shrink-0 rounded-full bg-amber-400 mx-1" />
  )

export function OnboardingList({ orgSlug, isHr, filters, rows, counts, total, page, pages }: Props) {
  const [removing, setRemoving] = useState<ChecklistRow | null>(null)
  const [editing, setEditing] = useState<ChecklistRow | null>(null)
  const mayAny = rows.some((r) => r.may.length)
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CountButtons label="Progress" name="progress" options={OPTIONS} value={filters.progress || "all"} counts={counts} />
        <p className="flex items-center gap-3 text-[13px] text-muted">
          <span className="inline-flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-emerald-600" strokeWidth={3} aria-hidden /> Done</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-amber-400" aria-hidden /> To do</span>
          {mayAny && <span className="hidden items-center gap-1.5 sm:inline-flex"><Pencil className="h-3 w-3" aria-hidden /> Use Edit to tick items</span>}
        </p>
      </div>
      {total === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-14 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-tint text-brand" aria-hidden><UserPlus className="h-7 w-7" /></span>
          <p className="mt-3 text-[15px] font-semibold text-ink">No new joiners in this view</p>
          <p className="mt-1 text-sm text-muted">{isHr ? "Add a new joiner to start their checklist, or change the filters." : "HR adds new joiners here. You can also change the filters."}</p>
        </div>
      ) : (
        <div className="space-y-3">
          <ul aria-label="Onboarding checklists" className="space-y-3">
            {rows.map((r) => {
              const pct = percent(r.done.length, KEYS.length)
              const complete = r.done.length === KEYS.length
              return (
                <li key={r.id} className="@container overflow-hidden rounded-2xl border border-line bg-white">
                  <div>
                    {/* Who and how far */}
                    <div className="flex flex-wrap items-center gap-4 border-b border-line px-4 py-4 sm:px-5">
                      <Ring pct={pct} complete={complete} />
                      <div className="min-w-0 flex-1">
                        <Person orgSlug={orgSlug} person={r.person} line={`#${r.person.code}`} />
                        <p className="mt-1.5 flex flex-wrap gap-1.5 text-xs">
                          <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-semibold", complete ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900")}>
                            {complete ? <PartyPopper className="h-3 w-3" aria-hidden /> : <Hourglass className="h-3 w-3" aria-hidden />}
                            {complete ? "Fully onboarded" : `${KEYS.length - r.done.length} to do`}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full bg-page px-2.5 py-1 text-muted"><CalendarPlus className="h-3 w-3" aria-hidden />Added {r.added}</span>
                        </p>
                      </div>
                      {(r.may.length > 0 || isHr) && (
                        <span className="flex w-full items-center justify-end gap-1.5 sm:w-auto">
                          {r.may.length > 0 && (
                            <button type="button" onClick={() => setEditing(r)} aria-label={`Edit the checklist of ${r.person.name}`} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark">
                              <Pencil className="h-4 w-4" aria-hidden /> Edit
                            </button>
                          )}
                          {isHr && (
                            <button type="button" onClick={() => setRemoving(r)} aria-label={`Remove the checklist of ${r.person.name}`} className="flex h-9 w-9 items-center justify-center rounded-full border border-line text-muted hover:border-red-200 hover:bg-red-50 hover:text-red-700">
                              <Trash2 className="h-4 w-4" aria-hidden />
                            </button>
                          )}
                        </span>
                      )}
                    </div>

                    {/* The groups: a bar each, the items still to do, and the done ones folded away */}
                    <div className="grid gap-3 p-4 sm:grid-cols-2 sm:p-5 @4xl:grid-cols-4">
                      {GROUPS.map((g) => {
                        const look = GROUP_LOOK[g.label] ?? GROUP_LOOK.Paperwork
                        const done = g.items.filter((i) => r.done.includes(i.key))
                        const todo = g.items.filter((i) => !r.done.includes(i.key))
                        const all = todo.length === 0
                        return (
                          <section key={g.label} aria-label={g.label} className="cursor-default select-text rounded-xl border border-line p-3.5">
                            <div className="flex items-center gap-2.5">
                              <span className={cn("flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg", look.tile)} aria-hidden><look.icon className="h-4 w-4" /></span>
                              <span className="min-w-0 flex-1 text-[13px] font-semibold leading-tight text-ink">{g.label}</span>
                              <span className={cn("text-xs font-semibold tabular-nums", all ? "text-emerald-700" : "text-muted")}>{done.length}/{g.items.length}</span>
                            </div>
                            <span className="mt-3 block h-1.5 overflow-hidden rounded-full bg-page" aria-hidden>
                              <span className={cn("block h-full rounded-full", all ? "bg-emerald-500" : "bg-brand")} style={{ width: `${(done.length / g.items.length) * 100}%` }} />
                            </span>
                            {all ? (
                              <p className="mt-2.5 flex items-center gap-1.5 text-xs font-semibold text-emerald-700"><Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden /> All done</p>
                            ) : (
                              <>
                              <p className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-muted">Still to do</p>
                              <ul className="mt-1.5 space-y-1.5" aria-label="To do">
                                {todo.map((i) => (
                                  <li key={i.key} className="flex items-start gap-2 text-[13px] leading-snug text-ink">
                                    <Mark done={false} />{i.label}
                                  </li>
                                ))}
                              </ul>
                              </>
                            )}
                            {done.length > 0 && (
                              <details className="group mt-2">
                                <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-xs font-medium text-muted hover:text-ink [&::-webkit-details-marker]:hidden">
                                  <ChevronRight className="h-3.5 w-3.5 transition-transform group-open:rotate-90" aria-hidden />
                                  {all ? "See the items" : `${done.length} done`}
                                </summary>
                                <ul className="mt-1.5 space-y-1.5">
                                  {done.map((i) => (
                                    <li key={i.key} className="flex items-start gap-2 text-[13px] leading-snug text-muted">
                                      <Mark done />{i.label}
                                    </li>
                                  ))}
                                </ul>
                              </details>
                            )}
                          </section>
                        )
                      })}
                    </div>

                    {/* The comment and the last change */}
                    <div className="flex flex-col gap-2 border-t border-line bg-page/40 px-4 py-2.5 text-xs sm:flex-row sm:items-center sm:gap-4 sm:px-5">
                      <span className="flex min-w-0 items-start gap-1.5 text-ink sm:flex-1">
                        <MessageSquareText className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-muted" aria-hidden />
                        {r.note ? <span title={r.note} className="line-clamp-2 whitespace-pre-line break-words">{r.note}</span> : <span className="text-muted">No comment</span>}
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-muted">
                        <History className="h-3.5 w-3.5" aria-hidden />
                        {r.changedBy ? <>Changed by <strong className="font-semibold text-ink">{r.changedBy.name}</strong>{r.changed && ` · ${r.changed}`}</> : "Not changed yet"}
                      </span>
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
          <div className="overflow-hidden rounded-2xl border border-line bg-white [&>div]:border-t-0">
            <Pager page={page} pages={pages} size={filters.size} sizes={PAGE_SIZES} shown={rows.length} total={total} one="new joiner" many="new joiners" hint={mayAny ? "Select Edit to change the items or add a comment" : "Only HR and the new joiner can change these"} />
          </div>
        </div>
      )}
      {removing && <Remove orgSlug={orgSlug} row={removing} onClose={() => setRemoving(null)} />}
      {editing && <Edit orgSlug={orgSlug} row={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

/** How far a checklist is, as a ring with the number of items in the middle. */
function Ring({ pct, complete }: { pct: number; complete: boolean }) {
  return (
    <span className="relative h-14 w-14 flex-shrink-0 sm:h-16 sm:w-16" aria-hidden>
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
        <circle cx="50" cy="50" r="42" fill="none" strokeWidth="9" className="stroke-page" />
        {pct > 0 && <circle cx="50" cy="50" r="42" fill="none" strokeWidth="9" strokeLinecap="round" pathLength={100} strokeDasharray="100" strokeDashoffset={100 - pct} className={complete ? "stroke-emerald-500" : "stroke-brand"} />}
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-sm font-bold tabular-nums text-ink">{pct}%</span>
      </span>
    </span>
  )
}

/** The whole checklist in one form: the items this person may change, and a comment. */
function Edit({ orgSlug, row, onClose }: { orgSlug: string; row: ChecklistRow; onClose: () => void }) {
  const { pending, message, run } = useRun()
  const [done, setDone] = useState<ItemKey[]>(row.done)
  const [note, setNote] = useState(row.note ?? "")
  const mine = row.may
  const flip = (k: ItemKey) => setDone((d) => (d.includes(k) ? d.filter((x) => x !== k) : [...d, k]))
  const setMine = (on: boolean) => setDone((d) => (on ? [...new Set([...d, ...mine])] : d.filter((k) => !mine.includes(k))))
  return (
    <Panel title={`Edit checklist: ${row.person.name}`} side busy={pending} onClose={onClose}>
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault()
          run(() => saveOnboarding(orgSlug, row.id, { done, note, version: row.version }), onClose)
        }}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm text-muted"><span className="font-semibold tabular-nums text-ink">{done.length}/{KEYS.length}</span> done</p>
            <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-page" aria-hidden>
              <span className={cn("block h-full rounded-full transition-all", done.length === KEYS.length ? "bg-emerald-500" : "bg-brand")} style={{ width: `${(done.length / KEYS.length) * 100}%` }} />
            </span>
          </div>
          <span className="flex gap-1">
            <button type="button" onClick={() => setMine(true)} className="inline-flex h-8 items-center gap-1 rounded-full border border-line px-3 text-xs font-semibold text-brand hover:border-brand-light hover:bg-brand-tint"><CheckCheck className="h-3.5 w-3.5" aria-hidden /> Tick all</button>
            <button type="button" onClick={() => setMine(false)} className="inline-flex h-8 items-center gap-1 rounded-full border border-line px-3 text-xs font-semibold text-muted hover:bg-page hover:text-ink"><RotateCcw className="h-3.5 w-3.5" aria-hidden /> Clear all</button>
          </span>
        </div>
        {GROUPS.map((g) => (
          <fieldset key={g.label}>
            <legend className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-ink">
              {(() => { const look = GROUP_LOOK[g.label] ?? GROUP_LOOK.Paperwork; return <span className={cn("flex h-6 w-6 items-center justify-center rounded-md", look.tile)} aria-hidden><look.icon className="h-3.5 w-3.5" /></span> })()}
              {g.label}
              <span className="font-semibold tabular-nums text-muted">{g.items.filter((i) => done.includes(i.key)).length}/{g.items.length}</span>
            </legend>
            <div className="divide-y divide-line overflow-hidden rounded-xl border border-line">
              {g.items.map((i) => {
                const may = mine.includes(i.key)
                return (
                  <label key={i.key} className={cn("flex min-h-11 items-center gap-3 px-3 py-2 text-sm transition", may ? "cursor-pointer hover:bg-page" : "bg-page/40 text-muted", done.includes(i.key) && may && "bg-emerald-50/50")}>
                    <input type="checkbox" checked={done.includes(i.key)} disabled={!may} onChange={() => flip(i.key)} className="peer sr-only" />
                    <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full ring-1 ring-gray-300 transition peer-checked:bg-emerald-500 peer-checked:text-white peer-checked:ring-emerald-500 peer-focus-visible:ring-2 peer-focus-visible:ring-brand" aria-hidden>
                      {done.includes(i.key) && <Check className="h-3 w-3" strokeWidth={3} />}
                    </span>
                    <span className="flex-1">{i.label}</span>
                    {!may && <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px] ring-1 ring-line"><Lock className="h-3 w-3" aria-hidden />HR or the new joiner</span>}
                  </label>
                )
              })}
            </div>
          </fieldset>
        ))}
        <label className="block text-[13px] font-semibold text-ink">
          Comment <span className="font-normal text-muted">(optional)</span>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={MAX_NOTE}
            rows={4}
            placeholder="For example: ID card form sent to admin on Monday"
            className="mt-1.5 w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-sm font-normal text-ink placeholder:text-gray-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
          />
          <span className="mt-1 block text-xs font-normal text-muted">HR, {row.person.name} and the managers above can read it. {note.length}/{MAX_NOTE}</span>
        </label>
        <RunMessage message={message} onlyErrors />
        <FormButtons pending={pending} label="Save" onClose={onClose} />
      </form>
    </Panel>
  )
}

function Remove({ orgSlug, row, onClose }: { orgSlug: string; row: ChecklistRow; onClose: () => void }) {
  const { pending, message, run } = useRun()
  return (
    <Panel title="Remove checklist" busy={pending} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-ink">
          Remove the onboarding checklist of <span className="font-semibold">{row.person.name}</span>? The {row.done.length} ticked items are lost. The employee stays in the system.
        </p>
        <RunMessage message={message} onlyErrors />
        <div className="flex gap-2.5">
          <button type="button" disabled={pending} onClick={() => run(() => removeOnboarding(orgSlug, row.id), onClose)} className="inline-flex h-10 items-center rounded-full bg-red-700 px-5 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-60">
            {pending ? "Removing…" : "Remove"}
          </button>
          <button type="button" disabled={pending} onClick={onClose} className={plainBtn}>Cancel</button>
        </div>
      </div>
    </Panel>
  )
}
