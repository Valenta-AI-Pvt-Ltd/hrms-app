"use client"

import { useState } from "react"
import { Trash2 } from "lucide-react"
import { Person, Tag } from "@/components/it-assets/parts"
import { Pager } from "@/components/hr-desk/desk-bar"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { ALLOCATION_STATUS, type AllocationStatus } from "@/lib/general"
import { PAGE_SIZES } from "@/lib/hr-desk"
import { removeAllocationLog } from "@/server/actions/allocations-exits"
import type { AllocationPerson, AllocationRow } from "@/server/allocations"
import { AllocationForm } from "./allocation-form"

const TONE: Record<AllocationStatus, "green" | "blue" | "amber"> = { full_time: "green", part_time: "blue", bench: "amber" }
const HEADS = ["Employee", "Status", "Start date", "End date", "Duration", "Service region", "Service line", "Location"]

type Props = { orgSlug: string; rows: AllocationRow[]; total: number; page: number; pages: number; size: number; choices: AllocationPerson[]; lines: string[]; regions: string[]; places: string[]; canAdd: boolean }

export function AllocationList({ orgSlug, rows, total, page, pages, size, choices, lines, regions, places, canAdd }: Props) {
  const [editing, setEditing] = useState<AllocationRow | null>(null)
  const { pending, message, run } = useRun()
  const anyMay = rows.some((r) => r.may)
  const th = "whitespace-nowrap border-b border-line bg-page px-4 py-3 text-[11px] font-semibold uppercase tracking-wide text-muted"
  if (total === 0)
    return (
      <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-14 text-center">
        <p className="text-[15px] font-semibold text-ink">No allocations in this view</p>
        <p className="mt-1 text-sm text-muted">{canAdd ? "Add an allocation, import them from a file, or change the filters." : "Your manager or HR adds allocations here. You can also change the filters."}</p>
      </div>
    )
  return (
    <div className="rounded-2xl border border-line bg-white">
      <RunMessage message={message} />
      <div role="region" aria-label="Allocation logs" tabIndex={0} className="overflow-x-auto rounded-t-2xl">
        <table className="w-full min-w-[1100px] border-separate border-spacing-0 text-left text-sm text-ink">
          <thead>
            <tr>
              {HEADS.map((h) => <th key={h} scope="col" className={th}>{h}</th>)}
              {anyMay && <th scope="col" className={th}><span className="sr-only">Actions</span></th>}
            </tr>
          </thead>
          <tbody className="[&_tr:not(:last-child)>td]:border-b [&_td]:border-line">
            {rows.map((r) => (
              <tr key={r.id} className={r.draft ? "bg-page/60" : undefined}>
                <td className="px-4 py-3"><Person orgSlug={orgSlug} person={r.person} line={`#${r.person.code}`} /></td>
                <td className="px-4">
                  <Tag tone={TONE[r.status]}>{ALLOCATION_STATUS[r.status]}</Tag>
                  {r.draft && <span className="ml-1.5"><Tag tone="grey">Draft</Tag></span>}
                </td>
                <td className="whitespace-nowrap px-4">{r.startText}</td>
                <td className="whitespace-nowrap px-4">{r.end ? r.endText : <span className="text-emerald-800">Ongoing</span>}</td>
                <td className="whitespace-nowrap px-4 text-muted">{r.duration}</td>
                <td className="px-4"><span className="rounded-md bg-page px-2 py-1 text-xs font-semibold">{r.region}</span></td>
                <td className="px-4">{r.line}</td>
                <td className="px-4 text-muted">{r.place ?? "Not set"}</td>
                {anyMay && (
                  <td className="whitespace-nowrap px-4 text-right">
                    {r.may && (
                      <span className="inline-flex items-center gap-1">
                        <button type="button" onClick={() => setEditing(r)} aria-label={`Edit the allocation of ${r.person.name} from ${r.startText}`} className="h-9 rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold hover:bg-page">Edit</button>
                        <button type="button" disabled={pending} onClick={() => window.confirm(`Remove the allocation of ${r.person.name} from ${r.startText}?`) && run(() => removeAllocationLog(orgSlug, r.id))} aria-label={`Remove the allocation of ${r.person.name} from ${r.startText}`} className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-red-50 hover:text-red-700">
                          <Trash2 className="h-4 w-4" aria-hidden />
                        </button>
                      </span>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={page} pages={pages} size={size} sizes={PAGE_SIZES} shown={rows.length} total={total} one="allocation" many="allocations" hint="An allocation with no end date is current" />
      {editing && <AllocationForm orgSlug={orgSlug} choices={choices} lines={lines} regions={regions} places={places} editing={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}
