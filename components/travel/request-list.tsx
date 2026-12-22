"use client"

import { useState } from "react"
import { Plane, Trash2 } from "lucide-react"
import { Person, Tag } from "@/components/it-assets/parts"
import { Pager } from "@/components/hr-desk/desk-bar"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { PAGE_SIZES } from "@/lib/hr-desk"
import { cn } from "@/lib/utils"
import { decideTravelRequestAction, removeTravelRequestAction } from "@/server/actions/travel"
import type { TravelPerson, TravelRequestRow } from "@/server/travel"
import { RequestForm } from "./request-form"
import { StatusTag } from "./status-tag"

const HEADS = ["Travel ID", "Employee", "From → To", "Dates", "Purpose", "Billable", "Per diem", "Status", "Added by / time"]

type Props = { orgSlug: string; rows: TravelRequestRow[]; total: number; page: number; pages: number; size: number; choices: TravelPerson[]; isHr: boolean; selfId: string | null }

export function RequestList({ orgSlug, rows, total, page, pages, size, choices, isHr, selfId }: Props) {
  const [editing, setEditing] = useState<TravelRequestRow | null>(null)
  const { pending, message, run } = useRun()
  const anyAction = rows.some((r) => r.may || r.mayDecide)
  const th = "whitespace-nowrap border-b border-line bg-page px-4 py-3 text-[11px] font-semibold uppercase tracking-wide text-muted"

  const reject = (r: TravelRequestRow) => {
    const note = window.prompt(`Reject ${r.code}? You can add a reason for ${r.person.name} (optional):`, "")
    if (note === null) return
    run(() => decideTravelRequestAction(orgSlug, r.id, "reject", note))
  }

  if (total === 0)
    return (
      <div className="rounded-2xl border border-line bg-white px-6 py-14 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-brand-tint text-brand"><Plane className="h-6 w-6" aria-hidden /></span>
        <p className="mt-3 text-[15px] font-semibold text-ink">No travel requests in this view</p>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted">Ask to travel for work here. Once approved, you can claim the trip&apos;s cost as a travel expense.</p>
      </div>
    )

  return (
    <div className="rounded-2xl border border-line bg-white">
      <RunMessage message={message} />
      <div role="region" aria-label="Travel requests" tabIndex={0} className="overflow-x-auto rounded-t-2xl">
        <table className="w-full min-w-[1300px] border-separate border-spacing-0 text-left text-sm text-ink">
          <thead>
            <tr>
              {HEADS.map((h) => <th key={h} scope="col" className={th}>{h}</th>)}
              {anyAction && <th scope="col" className={th}><span className="sr-only">Actions</span></th>}
            </tr>
          </thead>
          <tbody className="[&_tr:not(:last-child)>td]:border-b [&_td]:border-line">
            {rows.map((r) => (
              <tr key={r.id} className={cn("align-top", r.draft && "bg-page/60")}>
                <td className="whitespace-nowrap px-4 py-3 font-semibold tabular-nums">{r.code}</td>
                <td className="px-4 py-3"><Person orgSlug={orgSlug} person={r.person} line={`#${r.person.code}`} /></td>
                <td className="whitespace-nowrap px-4 py-3">{r.fromCity} → {r.toCity}</td>
                <td className="whitespace-nowrap px-4 py-3 text-[13px]">{r.departureText}<span className="block text-xs text-muted">to {r.returnText}</span></td>
                <td className="max-w-60 px-4 py-3"><p className="line-clamp-3 break-words" title={r.purpose}>{r.purpose}</p></td>
                <td className="px-4 py-3">{r.billable ? <Tag tone="blue">{r.customerName || "Billable"}</Tag> : <span className="text-muted">No</span>}</td>
                <td className="whitespace-nowrap px-4 py-3 text-[13px]">{r.perDiem ?? "—"}</td>
                <td className="whitespace-nowrap px-4 py-3">
                  <StatusTag status={r.status} label={r.statusText} />
                  {r.status === "REJECTED" && r.rejectionNote && <p className="mt-1 max-w-48 text-xs text-muted" title={r.rejectionNote}>{r.rejectionNote}</p>}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-[13px] text-muted">{r.added}</td>
                {anyAction && (
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <span className="inline-flex items-center gap-1">
                      {r.mayDecide && (
                        <>
                          <button type="button" disabled={pending} onClick={() => run(() => decideTravelRequestAction(orgSlug, r.id, "approve", ""))} className="h-9 rounded-lg border border-emerald-300 bg-emerald-50 px-3 text-sm font-semibold text-emerald-800 hover:bg-emerald-100">Approve</button>
                          <button type="button" disabled={pending} onClick={() => reject(r)} className="h-9 rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold hover:bg-page">Reject</button>
                        </>
                      )}
                      {r.may && r.draft && <button type="button" onClick={() => setEditing(r)} className="h-9 rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold hover:bg-page">Continue</button>}
                      {r.may && !r.draft && isHr && <button type="button" onClick={() => setEditing(r)} className="h-9 rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold hover:bg-page">Edit</button>}
                      {r.may && (r.status === "PENDING" || r.status === "DRAFT") && !r.mayDecide && (
                        <button type="button" disabled={pending} onClick={() => window.confirm(`Cancel ${r.code}?`) && run(() => decideTravelRequestAction(orgSlug, r.id, "cancel", ""))} className="h-9 rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold text-muted hover:bg-page">Cancel</button>
                      )}
                      {r.may && r.draft && (
                        <button type="button" disabled={pending} onClick={() => window.confirm(`Remove draft ${r.code}?`) && run(() => removeTravelRequestAction(orgSlug, r.id))} aria-label={`Remove draft ${r.code}`} className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-red-50 hover:text-red-700">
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
      <Pager page={page} pages={pages} size={size} sizes={PAGE_SIZES} shown={rows.length} total={total} one="travel request" many="travel requests" hint="Approve one to let its expense be claimed" />
      {editing && <RequestForm orgSlug={orgSlug} choices={choices} isHr={isHr} selfId={selfId} editing={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}
