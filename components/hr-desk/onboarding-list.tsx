"use client"

import { useState } from "react"
import { Check, Trash2, X } from "lucide-react"
import { Bar, Person } from "@/components/it-assets/parts"
import { Panel, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { PAGE_SIZES } from "@/lib/hr-desk"
import { GROUPS, ITEMS, KEYS, percent, PROGRESS, type ItemKey, type OnboardingFilters, type Progress } from "@/lib/onboarding"
import { cn } from "@/lib/utils"
import { removeOnboarding, setOnboardingItem } from "@/server/actions/onboarding"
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
  const [problem, setProblem] = useState("")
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
      {problem && <p role="alert" className="text-sm text-red-600">{problem}</p>}
      {total === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-14 text-center">
          <p className="text-[15px] font-semibold text-ink">No new joiners in this view</p>
          <p className="mt-1 text-sm text-muted">{isHr ? "Add a new joiner to start their checklist, or change the filters." : "HR adds new joiners here. You can also change the filters."}</p>
        </div>
      ) : (
        <div className="rounded-2xl border border-line bg-white">
          <div role="region" aria-label="Onboarding checklists" tabIndex={0} className="relative overflow-x-auto rounded-t-2xl">
            <table className="w-full min-w-[1780px] border-separate border-spacing-0 text-left text-sm text-ink">
              <thead className="align-bottom">
                <tr>
                  <th scope="col" rowSpan={2} className={cn(head, "z-10 border-r px-3 uppercase tracking-wide sm:sticky sm:left-0")}>Employee</th>
                  <th scope="col" rowSpan={2} className={cn(head, "px-3 uppercase tracking-wide")}>Added time</th>
                  <th scope="col" rowSpan={2} className={cn(head, "px-3 uppercase tracking-wide")}>Progress</th>
                  {GROUPS.map((g) => (
                    <th key={g.label} scope="colgroup" colSpan={g.items.length} className={cn(head, "border-l bg-brand-tint text-center uppercase tracking-wide text-brand-dark")}>{g.label}</th>
                  ))}
                  <th scope="col" rowSpan={2} className={cn(head, "border-l px-3 uppercase tracking-wide")}>Modified by</th>
                  <th scope="col" rowSpan={2} className={cn(head, "px-3 uppercase tracking-wide")}>Modified time</th>
                  {isHr && <th scope="col" rowSpan={2} className={head}><span className="sr-only">Remove</span></th>}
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
                      <Item key={i.key} orgSlug={orgSlug} row={r} item={i.key} label={i.label} onProblem={setProblem} />
                    ))}
                    <td className="whitespace-nowrap border-l px-3">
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
                    {isHr && (
                      <td className="px-2">
                        <button type="button" onClick={() => setRemoving(r)} aria-label={`Remove the checklist of ${r.person.name}`} className="flex h-10 w-10 items-center justify-center rounded-lg text-muted hover:bg-page hover:text-red-700">
                          <Trash2 className="h-4 w-4" aria-hidden />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={page} pages={pages} size={filters.size} sizes={PAGE_SIZES} shown={rows.length} total={total} one="new joiner" many="new joiners" hint={mayAny ? "Select a mark to change it" : "Only HR and the new joiner can change these"} />
        </div>
      )}
      {removing && <Remove orgSlug={orgSlug} row={removing} onClose={() => setRemoving(null)} />}
    </div>
  )
}

/** One mark. A button for the people who may change it. */
function Item({ orgSlug, row, item, label, onProblem }: { orgSlug: string; row: ChecklistRow; item: ItemKey; label: string; onProblem: (text: string) => void }) {
  const { pending, run } = useRun()
  const done = row.done.includes(item)
  return (
    <td className={cn("border-l text-center", !done && "bg-red-50/60")}>
      {row.may.includes(item) ? (
        <button
          type="button"
          role="checkbox"
          aria-checked={done}
          aria-label={`${label}, ${row.person.name}`}
          title={done ? "Change to No" : "Change to Yes"}
          disabled={pending}
          onClick={() =>
            run(async () => {
              onProblem("")
              const r = await setOnboardingItem(orgSlug, row.id, item, !done).catch(() => ({ ok: false, message: "Could not reach the server. Check your connection and try again." }))
              if (!r.ok) onProblem(r.message ?? "Something went wrong")
              return r
            })
          }
          className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg hover:bg-page focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-40"
        >
          <Mark done={done} />
        </button>
      ) : (
        <span className="inline-flex h-11 w-11 items-center justify-center">
          <Mark done={done} />
          <span className="sr-only">{done ? "Yes" : "No"}</span>
        </span>
      )}
    </td>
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
