"use client"

import { useState } from "react"
import { ArrowRight, CalendarRange, Layers, MapPin, Pencil, Trash2, Users } from "lucide-react"
import { Person } from "@/components/it-assets/parts"
import { Pager } from "@/components/hr-desk/desk-bar"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { type AllocationStatus } from "@/lib/general"
import { PAGE_SIZES } from "@/lib/hr-desk"
import { cn } from "@/lib/utils"
import { removeAllocationLog } from "@/server/actions/allocations-exits"
import type { AllocationPerson, AllocationRow } from "@/server/allocations"
import { AllocationForm } from "./allocation-form"

const LOOK: Record<AllocationStatus, { chip: string; dot: string }> = {
  full_time: { chip: "bg-emerald-50 text-emerald-800", dot: "bg-emerald-500" },
  part_time: { chip: "bg-brand-tint text-brand", dot: "bg-brand" },
  bench: { chip: "bg-amber-50 text-amber-900", dot: "bg-amber-400" },
}
const SHORT: Record<AllocationStatus, string> = { full_time: "Full time", part_time: "Part time", bench: "Bench" }
const COLS = "@4xl:grid-cols-[minmax(0,1.5fr)_minmax(0,0.8fr)_minmax(0,1.1fr)_minmax(0,1.4fr)_minmax(0,0.8fr)_7.5rem]"
const HEADS = ["Employee", "Status", "Period", "Service line", "Location"]

type Props = { orgSlug: string; rows: AllocationRow[]; total: number; page: number; pages: number; size: number; choices: AllocationPerson[]; lines: string[]; regions: string[]; places: string[]; canAdd: boolean }

export function AllocationList({ orgSlug, rows, total, page, pages, size, choices, lines, regions, places, canAdd }: Props) {
  const [editing, setEditing] = useState<AllocationRow | null>(null)
  const { pending, message, run } = useRun()
  const remove = (r: AllocationRow) => window.confirm(`Remove the allocation of ${r.person.name} from ${r.startText}?`) && run(() => removeAllocationLog(orgSlug, r.id))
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
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <button type="button" onClick={() => setEditing(r)} aria-label={`Edit the allocation of ${r.person.name} from ${r.startText}`} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-white px-3 text-xs font-semibold text-ink hover:border-brand hover:text-brand">
          <Pencil className="h-3.5 w-3.5" aria-hidden /> Edit
        </button>
        <button type="button" disabled={pending} onClick={() => remove(r)} aria-label={`Remove the allocation of ${r.person.name} from ${r.startText}`} className="flex h-8 w-8 items-center justify-center rounded-full border border-line text-muted hover:border-red-200 hover:bg-red-50 hover:text-red-700">
          <Trash2 className="h-3.5 w-3.5" aria-hidden />
        </button>
      </span>
    )
  return (
    <div className="space-y-3">
      <RunMessage message={message} />
      <div className="@container overflow-hidden rounded-2xl border border-line bg-white">
        <div className="flex items-center gap-2.5 border-b border-line px-4 py-3.5 sm:px-5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-tint text-brand" aria-hidden><Layers className="h-4 w-4" /></span>
          <h2 className="text-[15px] font-semibold text-ink">Allocations</h2>
          <span className="rounded-full bg-page px-2.5 py-0.5 text-xs font-semibold text-muted tabular-nums">{total}</span>
        </div>
        <div className={cn("hidden gap-4 border-b border-line bg-page/50 px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted @4xl:grid", COLS)} aria-hidden>
          {HEADS.map((h) => <span key={h}>{h}</span>)}
          <span />
        </div>
        <ul aria-label="Allocation logs" className="divide-y divide-line">
          {rows.map((r) => (
            <li key={r.id} className={cn("grid grid-cols-2 items-stretch gap-3 px-4 py-3.5 transition hover:bg-page/40 sm:px-5 @4xl:items-center @4xl:gap-4", COLS, r.draft && "bg-page/60")}>
              <div className="col-span-2 flex min-w-0 items-start justify-between gap-3 @4xl:col-span-1">
                <Person orgSlug={orgSlug} person={r.person} line={`#${r.person.code}`} />
                <span className="@4xl:hidden"><Status r={r} /></span>
              </div>
              <div className="hidden @4xl:block"><Status r={r} /></div>
              <Cell icon={CalendarRange} label="Period"><Period r={r} /></Cell>
              <Cell icon={Layers} label="Service line" className="order-1 col-span-2 @4xl:order-none @4xl:col-span-1"><Service r={r} /></Cell>
              <Cell icon={MapPin} label="Location">{r.place ? <span className="inline-flex items-center gap-1.5"><MapPin className="hidden h-3.5 w-3.5 text-muted @4xl:inline" aria-hidden />{r.place}</span> : <span className="text-muted">Not set</span>}</Cell>
              <div className={cn("order-2 col-span-2 flex justify-end @4xl:order-none @4xl:col-span-1", !r.may && "hidden @4xl:flex")}>{actions(r)}</div>
            </li>
          ))}
        </ul>
        <div className="border-t border-line [&>div]:border-t-0">
          <Pager page={page} pages={pages} size={size} sizes={PAGE_SIZES} shown={rows.length} total={total} one="allocation" many="allocations" hint="An allocation with no end date is current" />
        </div>
      </div>
      {editing && <AllocationForm orgSlug={orgSlug} choices={choices} lines={lines} regions={regions} places={places} editing={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function Status({ r }: { r: AllocationRow }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold", LOOK[r.status].chip)}>
        <span className={cn("h-1.5 w-1.5 rounded-full", LOOK[r.status].dot)} aria-hidden />{SHORT[r.status]}
      </span>
      {r.draft && <span className="whitespace-nowrap rounded-full bg-page px-2.5 py-1 text-xs font-semibold text-muted">Draft</span>}
    </span>
  )
}

/** On wide boxes a plain table cell; on narrow ones a labelled line with an icon. */
function Cell({ icon: Icon, label, className, children }: { icon: React.ComponentType<{ className?: string }>; label: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("flex min-w-0 items-start gap-2 rounded-xl bg-page/60 px-3 py-2.5 text-sm text-ink @4xl:rounded-none @4xl:bg-transparent @4xl:p-0", className)}>
      <Icon className="mt-0.5 h-4 w-4 flex-shrink-0 text-muted @4xl:hidden" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted @4xl:sr-only">{label}</p>
        <div className="mt-0.5 @4xl:mt-0">{children}</div>
      </div>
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

