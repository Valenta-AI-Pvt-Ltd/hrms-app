"use client"

import { useState } from "react"
import { Building2, Check, Pencil, Plane, Trash2, Wallet, X } from "lucide-react"
import { Person } from "@/components/it-assets/parts"
import { Pager } from "@/components/hr-desk/desk-bar"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { PAGE_SIZES } from "@/lib/hr-desk"
import { cn } from "@/lib/utils"
import { decideTravelRequestAction, removeTravelRequestAction } from "@/server/actions/travel"
import type { TravelPerson, TravelRequestRow } from "@/server/travel"
import { RequestForm } from "./request-form"
import { StatusTag } from "./status-tag"
import { btn, Chip, EDGE, tripDays } from "./ticket"

type Props = { orgSlug: string; rows: TravelRequestRow[]; total: number; page: number; pages: number; size: number; choices: TravelPerson[]; isHr: boolean; selfId: string | null }

export function RequestList({ orgSlug, rows, total, page, pages, size, choices, isHr, selfId }: Props) {
  const [editing, setEditing] = useState<TravelRequestRow | null>(null)
  const { pending, message, run } = useRun()

  const reject = (r: TravelRequestRow) => {
    const note = window.prompt(`Reject ${r.code}? You can add a reason for ${r.person.name} (optional):`, "")
    if (note === null) return
    run(() => decideTravelRequestAction(orgSlug, r.id, "reject", note))
  }

  if (total === 0)
    return (
      <div className="rounded-2xl border border-line bg-white px-6 py-14 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-tint text-brand"><Plane className="h-7 w-7" aria-hidden /></span>
        <p className="mt-3 text-[15px] font-semibold text-ink">No travel requests in this view</p>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted">Ask to travel for work here. Once approved, you can claim the trip&apos;s cost as a travel expense.</p>
      </div>
    )

  return (
    <div className="space-y-3">
      <RunMessage message={message} />
      <ul aria-label="Travel requests" className="space-y-3">
        {rows.map((r) => {
          const days = tripDays(r.departureDate, r.returnDate)
          const actions = r.mayDecide || r.may
          return (
            <li key={r.id} className={cn("@container flex overflow-hidden rounded-2xl border bg-white transition hover:shadow-sm", r.draft ? "border-dashed border-gray-300" : "border-line")}>
              <span className={cn("w-1.5 flex-shrink-0", EDGE[r.status])} aria-hidden />
              <div className="min-w-0 flex-1">
                {/* Top line: id, status, who added it */}
                <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5 sm:px-5">
                  <span className="rounded-lg bg-page px-2 py-0.5 text-xs font-bold tabular-nums text-ink">{r.code}</span>
                  <StatusTag status={r.status} label={r.statusText} />
                  <span className="ml-auto text-xs text-muted">{r.added}</span>
                </div>

                <div className="grid gap-4 px-4 py-4 sm:px-5 @3xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] @3xl:gap-6">
                  {/* The route */}
                  <div className="flex items-center gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">From</p>
                      <p className="truncate text-lg font-semibold text-ink">{r.fromCity}</p>
                      <p className="text-xs text-muted">{r.departureText}</p>
                    </div>
                    <div className="flex min-w-16 flex-1 flex-col items-center px-1">
                      <span className="flex w-full items-center gap-1.5 text-brand-light" aria-hidden>
                        <span className="h-1.5 w-1.5 flex-shrink-0 rounded-full border border-current" />
                        <span className="h-px flex-1 border-t border-dashed border-current" />
                        <Plane className="h-4 w-4 flex-shrink-0 text-brand" />
                        <span className="h-px flex-1 border-t border-dashed border-current" />
                        <span className="h-1.5 w-1.5 flex-shrink-0 rounded-full bg-current" />
                      </span>
                      {days && <span className="mt-1 rounded-full bg-brand-tint px-2 py-0.5 text-[11px] font-semibold text-brand-dark">{days} {days === 1 ? "day" : "days"}</span>}
                    </div>
                    <div className="min-w-0 text-right">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">To</p>
                      <p className="truncate text-lg font-semibold text-ink">{r.toCity}</p>
                      <p className="text-xs text-muted">{r.returnText}</p>
                    </div>
                  </div>

                  {/* Who and why */}
                  <div className="min-w-0 space-y-2.5 @3xl:border-l @3xl:border-line @3xl:pl-6">
                    <Person orgSlug={orgSlug} person={r.person} line={`#${r.person.code}`} />
                    <p className="line-clamp-2 break-words text-sm text-ink" title={r.purpose}>{r.purpose}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {r.billable ? (
                        <Chip icon={Building2} cls="bg-brand-tint text-brand-dark">{r.customerName ? `Billable · ${r.customerName}` : "Billable"}</Chip>
                      ) : (
                        <Chip icon={Building2} cls="bg-page text-muted">Not billable</Chip>
                      )}
                      {r.perDiem && <Chip icon={Wallet} cls="bg-violet-50 text-violet-800">Per diem · {r.perDiem}</Chip>}
                    </div>
                  </div>
                </div>

                {r.status === "REJECTED" && r.rejectionNote && (
                  <p className="mx-4 mb-4 flex gap-2 rounded-xl bg-red-50 px-3 py-2.5 text-sm text-red-800 sm:mx-5">
                    <X className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden /><span><strong>Reason:</strong> {r.rejectionNote}</span>
                  </p>
                )}

                {actions && (
                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-page/40 px-4 py-2.5 sm:px-5">
                    {r.mayDecide && (
                      <>
                        <button type="button" disabled={pending} onClick={() => reject(r)} className={cn(btn, "hover:border-red-200 hover:bg-red-50 hover:text-red-700")}><X className="h-4 w-4" aria-hidden /> Reject</button>
                        <button type="button" disabled={pending} onClick={() => run(() => decideTravelRequestAction(orgSlug, r.id, "approve", ""))} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"><Check className="h-4 w-4" aria-hidden /> Approve</button>
                      </>
                    )}
                    {r.may && r.draft && (
                      <button type="button" disabled={pending} onClick={() => window.confirm(`Remove draft ${r.code}?`) && run(() => removeTravelRequestAction(orgSlug, r.id))} aria-label={`Remove draft ${r.code}`} className={cn(btn, "w-9 px-0 text-muted hover:border-red-200 hover:bg-red-50 hover:text-red-700")}>
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </button>
                    )}
                    {r.may && r.status === "PENDING" && !r.mayDecide && (
                      <button type="button" disabled={pending} onClick={() => window.confirm(`Cancel ${r.code}?`) && run(() => decideTravelRequestAction(orgSlug, r.id, "cancel", ""))} className={cn(btn, "text-muted")}>Cancel request</button>
                    )}
                    {r.may && !r.draft && isHr && <button type="button" onClick={() => setEditing(r)} className={btn}><Pencil className="h-4 w-4" aria-hidden /> Edit</button>}
                    {r.may && r.draft && <button type="button" onClick={() => setEditing(r)} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark"><Pencil className="h-4 w-4" aria-hidden /> Continue</button>}
                  </div>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      <div className="overflow-hidden rounded-2xl border border-line bg-white [&>div]:border-t-0">
        <Pager page={page} pages={pages} size={size} sizes={PAGE_SIZES} shown={rows.length} total={total} one="travel request" many="travel requests" hint="Approve one to let its expense be claimed" />
      </div>
      {editing && <RequestForm orgSlug={orgSlug} choices={choices} isHr={isHr} selfId={selfId} editing={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

