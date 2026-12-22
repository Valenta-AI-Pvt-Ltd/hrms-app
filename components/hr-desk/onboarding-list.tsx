"use client"

import { useState } from "react"
import { Check, Pencil, Trash2, X } from "lucide-react"
import { Bar, Person } from "@/components/it-assets/parts"
import { FormButtons, Panel, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { PAGE_SIZES } from "@/lib/hr-desk"
import { GROUPS, ITEMS, KEYS, MAX_NOTE, percent, PROGRESS, type ItemKey, type OnboardingFilters, type Progress } from "@/lib/onboarding"
import { cn } from "@/lib/utils"
import { removeOnboarding, saveOnboarding } from "@/server/actions/onboarding"
import type { ChecklistRow } from "@/server/onboarding"
import { CountButtons, Pager } from "./desk-bar"

type Props = { orgSlug: string; isHr: boolean; filters: OnboardingFilters; rows: ChecklistRow[]; counts: Record<Progress | "all", number>; total: number; page: number; pages: number }

const OPTIONS = Object.entries(PROGRESS) as [Progress, string][]
const Mark = ({ done }: { done: boolean }) => (
  <span aria-hidden className={cn("flex h-6 w-6 items-center justify-center rounded-full", done ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-700")}>
    {done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : <X className="h-3.5 w-3.5" strokeWidth={3} />}
  </span>
)

export function OnboardingList({ orgSlug, isHr, filters, rows, counts, total, page, pages }: Props) {
  const [removing, setRemoving] = useState<ChecklistRow | null>(null)
  const [editing, setEditing] = useState<ChecklistRow | null>(null)
  const mayAny = rows.some((r) => r.may.length)
  const head = "border-b border-line bg-page px-2 py-2 text-[11px] font-semibold text-muted"
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CountButtons label="Progress" name="progress" options={OPTIONS} value={filters.progress || "all"} counts={counts} />
        <p className="flex items-center gap-2 text-[13px] text-muted">
          <Mark done /> Yes <span className="w-1" /> <Mark done={false} /> No
        </p>
      </div>
      {total === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-14 text-center">
          <p className="text-[15px] font-semibold text-ink">No new joiners in this view</p>
          <p className="mt-1 text-sm text-muted">{isHr ? "Add a new joiner to start their checklist, or change the filters." : "HR adds new joiners here. You can also change the filters."}</p>
        </div>
      ) : (
        <div className="rounded-2xl border border-line bg-white">
          <div role="region" aria-label="Onboarding checklists" tabIndex={0} className="relative overflow-x-auto rounded-t-2xl">
            <table className="w-full min-w-[2020px] border-separate border-spacing-0 text-left text-sm text-ink">
              <thead className="align-bottom">
                <tr>
                  <th scope="col" rowSpan={2} className={cn(head, "z-10 border-r px-3 uppercase tracking-wide sm:sticky sm:left-0")}>Employee</th>
                  <th scope="col" rowSpan={2} className={cn(head, "px-3 uppercase tracking-wide")}>Added time</th>
                  <th scope="col" rowSpan={2} className={cn(head, "px-3 uppercase tracking-wide")}>Progress</th>
                  {GROUPS.map((g) => (
                    <th key={g.label} scope="colgroup" colSpan={g.items.length} className={cn(head, "border-l bg-brand-tint text-center uppercase tracking-wide text-brand-dark")}>{g.label}</th>
                  ))}
                  <th scope="col" rowSpan={2} className={cn(head, "border-l px-3 uppercase tracking-wide")}>Comment</th>
                  <th scope="col" rowSpan={2} className={cn(head, "px-3 uppercase tracking-wide")}>Modified by</th>
                  <th scope="col" rowSpan={2} className={cn(head, "px-3 uppercase tracking-wide")}>Modified time</th>
                  {mayAny && <th scope="col" rowSpan={2} className={cn(head, "px-3 uppercase tracking-wide")}>Actions</th>}
                </tr>
                <tr>
                  {ITEMS.map((i) => (
                    <th key={i.key} scope="col" className={cn(head, "w-24 border-l text-center leading-snug")}>{i.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="[&_td]:border-line [&_tr:not(:last-child)>td]:border-b">
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="z-10 whitespace-nowrap border-r bg-white px-3 py-3 sm:sticky sm:left-0"><Person orgSlug={orgSlug} person={r.person} line={`#${r.person.code}`} /></td>
                    <td className="whitespace-nowrap px-3">{r.added}</td>
                    <td className="px-3">
                      <span className="mb-1.5 flex w-28 items-baseline justify-between">
                        <span className={cn("font-semibold tabular-nums", r.done.length === KEYS.length ? "text-emerald-800" : "text-red-700")}>{r.done.length}/{KEYS.length}</span>
                        <span className="text-xs tabular-nums text-muted">{percent(r.done.length, KEYS.length)}%</span>
                      </span>
                      <Bar percent={percent(r.done.length, KEYS.length)} />
                    </td>
                    {ITEMS.map((i) => (
                      <td key={i.key} className={cn("border-l text-center", !r.done.includes(i.key) && "bg-red-50/60")}>
                        <span className="inline-flex h-11 w-11 items-center justify-center">
                          <Mark done={r.done.includes(i.key)} />
                          <span className="sr-only">{r.done.includes(i.key) ? "Yes" : "No"}</span>
                        </span>
                      </td>
                    ))}
                    <td className="min-w-52 max-w-72 border-l px-3">
                      {r.note ? <span title={r.note} className="line-clamp-2 whitespace-pre-line break-words text-[13px]">{r.note}</span> : <span className="text-muted">—</span>}
                    </td>
                    <td className="whitespace-nowrap px-3">
                      {r.changedBy ? (
                        <>
                          {r.changedBy.name}
                          {r.changedBy.code && <span className="block text-xs text-muted">#{r.changedBy.code}</span>}
                        </>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3">{r.changed ?? <span className="text-muted">Not changed yet</span>}</td>
                    {mayAny && (
                      <td className="whitespace-nowrap px-2">
                        <span className="flex items-center gap-1">
                          {r.may.length > 0 && (
                            <button type="button" onClick={() => setEditing(r)} aria-label={`Edit the checklist of ${r.person.name}`} className="inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-brand hover:bg-page">
                              <Pencil className="h-4 w-4" aria-hidden /> Edit
                            </button>
                          )}
                          {isHr && (
                            <button type="button" onClick={() => setRemoving(r)} aria-label={`Remove the checklist of ${r.person.name}`} className="flex h-10 w-10 items-center justify-center rounded-lg text-muted hover:bg-page hover:text-red-700">
                              <Trash2 className="h-4 w-4" aria-hidden />
                            </button>
                          )}
                        </span>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={page} pages={pages} size={filters.size} sizes={PAGE_SIZES} shown={rows.length} total={total} one="new joiner" many="new joiners" hint={mayAny ? "Select Edit to change the items or add a comment" : "Only HR and the new joiner can change these"} />
        </div>
      )}
      {removing && <Remove orgSlug={orgSlug} row={removing} onClose={() => setRemoving(null)} />}
      {editing && <Edit orgSlug={orgSlug} row={editing} onClose={() => setEditing(null)} />}
    </div>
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
          <p className="text-sm text-muted">
            <span className="font-semibold tabular-nums text-ink">{done.length}/{KEYS.length}</span> done
          </p>
          <span className="flex gap-1">
            <button type="button" onClick={() => setMine(true)} className="rounded-lg px-2.5 py-1.5 text-[13px] font-semibold text-brand hover:bg-page">Tick all</button>
            <button type="button" onClick={() => setMine(false)} className="rounded-lg px-2.5 py-1.5 text-[13px] font-semibold text-muted hover:bg-page">Clear all</button>
          </span>
        </div>
        {GROUPS.map((g) => (
          <fieldset key={g.label}>
            <legend className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-brand-dark">{g.label}</legend>
            <div className="divide-y divide-line rounded-xl border border-line">
              {g.items.map((i) => {
                const may = mine.includes(i.key)
                return (
                  <label key={i.key} className={cn("flex min-h-11 items-center gap-3 px-3 py-2 text-sm", may ? "cursor-pointer hover:bg-page" : "text-muted")}>
                    <input type="checkbox" checked={done.includes(i.key)} disabled={!may} onChange={() => flip(i.key)} className="h-4 w-4 accent-brand" />
                    <span className="flex-1">{i.label}</span>
                    {!may && <span className="text-xs">HR or the new joiner</span>}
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
            className="mt-1.5 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-normal text-ink placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-brand/20"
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
