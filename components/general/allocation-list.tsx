"use client"

import { useState } from "react"
import { ArrowRight, CalendarRange, Layers, MapPin, Pencil, Trash2, Users } from "lucide-react"
import { Person, Tag } from "@/components/it-assets/parts"
import { Pager } from "@/components/hr-desk/desk-bar"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { ALLOCATION_STATUS, type AllocationStatus } from "@/lib/general"
import { PAGE_SIZES } from "@/lib/hr-desk"
import { cn } from "@/lib/utils"
import { removeAllocationLog } from "@/server/actions/allocations-exits"
import type { AllocationPerson, AllocationRow } from "@/server/allocations"
import { AllocationForm } from "./allocation-form"

const TONE: Record<AllocationStatus, "green" | "blue" | "amber"> = { full_time: "green", part_time: "blue", bench: "amber" }
const EDGE: Record<AllocationStatus, string> = { full_time: "bg-emerald-500", part_time: "bg-brand", bench: "bg-amber-400" }
const HEADS = ["Employee", "Status", "Period", "Service line", "Location"]

type Props = { orgSlug: string; rows: AllocationRow[]; total: number; page: number; pages: number; size: number; choices: AllocationPerson[]; lines: string[]; regions: string[]; places: string[]; canAdd: boolean }

export function AllocationList({ orgSlug, rows, total, page, pages, size, choices, lines, regions, places, canAdd }: Props) {
  const [editing, setEditing] = useState<AllocationRow | null>(null)
  const { pending, message, run } = useRun()
  const anyMay = rows.some((r) => r.may)
  const remove = (r: AllocationRow) => window.confirm(`Remove the allocation of ${r.person.name} from ${r.startText}?`) && run(() => removeAllocationLog(orgSlug, r.id))
  const th = "whitespace-nowrap border-b border-line bg-page/70 px-4 py-3 text-[11px] font-semibold uppercase tracking-wide text-muted"
  if (total === 0)
    return (
      <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-14 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-tint text-brand" aria-hidden><Users className="h-5 w-5" /></span>
        <p className="mt-3 text-[15px] font-semibold text-ink">No allocations in this view</p>
        <p className="mt-1 text-sm text-muted">{canAdd ? "Add an allocation, import them from a file, or change the filters." : "Your manager or HR adds allocations here. You can also change the filters."}</p>
      </div>
    )
  const actions = (r: AllocationRow) =>
    r.may && (
      <span className="inline-flex items-center gap-1.5">
        <button type="button" onClick={() => setEditing(r)} aria-label={`Edit the allocation of ${r.person.name} from ${r.startText}`} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-white px-3.5 text-sm font-semibold text-ink hover:border-brand hover:text-brand">
          <Pencil className="h-3.5 w-3.5" aria-hidden /> Edit
        </button>
        <button type="button" disabled={pending} onClick={() => remove(r)} aria-label={`Remove the allocation of ${r.person.name} from ${r.startText}`} className="flex h-9 w-9 items-center justify-center rounded-full border border-line text-muted hover:border-red-200 hover:bg-red-50 hover:text-red-700">
          <Trash2 className="h-4 w-4" aria-hidden />
        </button>
      </span>
    )
  return (
    <div className="@container space-y-3">
      <RunMessage message={message} />

      {/* Narrow boxes: one card each */}
      <ul className="space-y-3 @4xl:hidden">
        {rows.map((r) => (
          <li key={r.id} className={cn("flex overflow-hidden rounded-2xl border border-line bg-white", r.draft && "bg-page/60")}>
            <span className={cn("w-1.5 flex-shrink-0", EDGE[r.status])} aria-hidden />
            <div className="min-w-0 flex-1 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <Person orgSlug={orgSlug} person={r.person} line={`#${r.person.code}`} />
                <span className="flex flex-wrap gap-1.5">
                  <Tag tone={TONE[r.status]}>{ALLOCATION_STATUS[r.status]}</Tag>
                  {r.draft && <Tag tone="grey">Draft</Tag>}
                </span>
              </div>
              <dl className="mt-3.5 grid gap-2.5 text-sm @md:grid-cols-3">
                <Fact icon={CalendarRange} label="Period"><Period r={r} /></Fact>
                <Fact icon={Layers} label="Service line"><Service r={r} /></Fact>
                <Fact icon={MapPin} label="Location">{r.place ?? <span className="text-muted">Not set</span>}</Fact>
              </dl>
              {r.may && <div className="mt-3.5 flex justify-end border-t border-line pt-3">{actions(r)}</div>}
            </div>
          </li>
        ))}
      </ul>

      {/* Wide boxes: a table that fits without scrolling */}
      <div className="hidden overflow-hidden rounded-2xl border border-line bg-white @4xl:block">
        <table className="w-full border-separate border-spacing-0 text-left text-sm text-ink">
          <caption className="sr-only">Allocation logs</caption>
          <thead>
            <tr>
              {HEADS.map((h) => <th key={h} scope="col" className={th}>{h}</th>)}
              {anyMay && <th scope="col" className={th}><span className="sr-only">Actions</span></th>}
            </tr>
          </thead>
          <tbody className="[&_tr:not(:last-child)>td]:border-b [&_td]:border-line">
            {rows.map((r) => (
              <tr key={r.id} className={cn("transition hover:bg-page/40", r.draft && "bg-page/60")}>
                <td className="relative py-3.5 pl-5 pr-4">
                  <span className={cn("absolute inset-y-3 left-0 w-1 rounded-r-full", EDGE[r.status])} aria-hidden />
                  <Person orgSlug={orgSlug} person={r.person} line={`#${r.person.code}`} />
                </td>
                <td className="px-4">
                  <span className="flex flex-wrap gap-1.5">
                    <Tag tone={TONE[r.status]}>{ALLOCATION_STATUS[r.status]}</Tag>
                    {r.draft && <Tag tone="grey">Draft</Tag>}
                  </span>
                </td>
                <td className="px-4"><Period r={r} /></td>
                <td className="px-4"><Service r={r} /></td>
                <td className="px-4">{r.place ? <span className="inline-flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 text-muted" aria-hidden />{r.place}</span> : <span className="text-muted">Not set</span>}</td>
                {anyMay && <td className="whitespace-nowrap px-4 text-right">{actions(r)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="rounded-2xl border border-line bg-white [&>div]:border-t-0">
        <Pager page={page} pages={pages} size={size} sizes={PAGE_SIZES} shown={rows.length} total={total} one="allocation" many="allocations" hint="An allocation with no end date is current" />
      </div>
      {editing && <AllocationForm orgSlug={orgSlug} choices={choices} lines={lines} regions={regions} places={places} editing={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function Period({ r }: { r: AllocationRow }) {
  return (
    <span className="block">
      <span className="flex flex-wrap items-center gap-1.5 whitespace-nowrap">
        {r.startText}
        <ArrowRight className="h-3.5 w-3.5 text-muted" aria-label="to" />
        {r.end ? r.endText : (
          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
            <span className="relative flex h-2 w-2" aria-hidden><span className="absolute inset-0 animate-ping rounded-full bg-emerald-400 opacity-60" /><span className="relative h-2 w-2 rounded-full bg-emerald-500" /></span>
            Ongoing
          </span>
        )}
      </span>
      <span className="mt-0.5 block text-xs text-muted">{r.duration}</span>
    </span>
  )
}

function Service({ r }: { r: AllocationRow }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span className="flex-shrink-0 rounded-md bg-ink px-1.5 py-0.5 text-[11px] font-bold tracking-wide text-white" title="Service region">{r.region}</span>
      <span className="min-w-0 truncate" title={r.line}>{r.line}</span>
    </span>
  )
}

function Fact({ icon: Icon, label, children }: { icon: React.ComponentType<{ className?: string }>; label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 gap-2.5 rounded-xl bg-page/60 px-3 py-2.5">
      <Icon className="mt-0.5 h-4 w-4 flex-shrink-0 text-muted" aria-hidden />
      <div className="min-w-0">
        <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</dt>
        <dd className="mt-0.5 text-ink">{children}</dd>
      </div>
    </div>
  )
}
