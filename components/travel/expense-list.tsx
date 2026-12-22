"use client"

import { useState } from "react"
import { Receipt, Trash2 } from "lucide-react"
import { Person, Tag } from "@/components/it-assets/parts"
import { Pager } from "@/components/hr-desk/desk-bar"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { PAGE_SIZES } from "@/lib/hr-desk"
import { cn } from "@/lib/utils"
import { decideTravelExpenseAction, markPaidExpenseAction, removeTravelExpenseAction } from "@/server/actions/travel"
import type { TravelExpenseRow, TravelPerson } from "@/server/travel"
import { ExpenseForm } from "./expense-form"
import { StatusTag } from "./status-tag"

type Links = { id: string; employeeId: string; label: string }[]
const HEADS = ["Expense ID", "Employee", "Place", "Trip dates", "Request", "Total", "Status", "Added by / time"]
const amount = (n: number) => n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })

type Props = { orgSlug: string; rows: TravelExpenseRow[]; total: number; page: number; pages: number; size: number; choices: TravelPerson[]; isHr: boolean; selfId: string | null; links: Links }

export function ExpenseList({ orgSlug, rows, total, page, pages, size, choices, isHr, selfId, links }: Props) {
  const [editing, setEditing] = useState<TravelExpenseRow | null>(null)
  const { pending, message, run } = useRun()
  const anyAction = rows.some((r) => r.may || r.mayDecide || r.mayPay)
  const th = "whitespace-nowrap border-b border-line bg-page px-4 py-3 text-[11px] font-semibold uppercase tracking-wide text-muted"

  const reject = (r: TravelExpenseRow) => {
    const note = window.prompt(`Reject ${r.code}? You can add a reason for ${r.person.name} (optional):`, "")
    if (note === null) return
    run(() => decideTravelExpenseAction(orgSlug, r.id, "reject", note))
  }

  if (total === 0)
    return (
      <div className="rounded-2xl border border-line bg-white px-6 py-14 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-brand-tint text-brand"><Receipt className="h-6 w-6" aria-hidden /></span>
        <p className="mt-3 text-[15px] font-semibold text-ink">No travel expenses in this view</p>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted">Claim what a trip cost here. Break it down by tickets, lodging and the rest, and send it for approval.</p>
      </div>
    )

  return (
    <div className="rounded-2xl border border-line bg-white">
      <RunMessage message={message} />
      <div role="region" aria-label="Travel expenses" tabIndex={0} className="overflow-x-auto rounded-t-2xl">
        <table className="w-full min-w-[1200px] border-separate border-spacing-0 text-left text-sm text-ink">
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
                <td className="px-4 py-3">{r.placeOfVisit}<p className="line-clamp-2 max-w-48 text-xs text-muted" title={r.purpose}>{r.purpose}</p></td>
                <td className="whitespace-nowrap px-4 py-3 text-[13px]">{r.tripStartText}<span className="block text-xs text-muted">to {r.tripEndText}</span></td>
                <td className="whitespace-nowrap px-4 py-3">{r.requestCode ? <Tag tone="blue">{r.requestCode}</Tag> : <span className="text-muted">—</span>}</td>
                <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums" title={`Tickets ${amount(r.parts.tickets)} · Lodging ${amount(r.parts.lodging)} · Incidentals ${amount(r.parts.incidentals)} · Local ${amount(r.parts.localConveyance)} · Misc ${amount(r.parts.misc)}`}>{amount(r.totalAmount)}</td>
                <td className="whitespace-nowrap px-4 py-3">
                  <StatusTag status={r.status} label={r.statusText} />
                  {r.status === "PAID" && r.paidText && <p className="mt-1 text-xs text-muted">Paid {r.paidText}</p>}
                  {r.status === "REJECTED" && r.rejectionNote && <p className="mt-1 max-w-48 text-xs text-muted" title={r.rejectionNote}>{r.rejectionNote}</p>}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-[13px] text-muted">{r.added}</td>
                {anyAction && (
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <span className="inline-flex items-center gap-1">
                      {r.mayDecide && (
                        <>
                          <button type="button" disabled={pending} onClick={() => run(() => decideTravelExpenseAction(orgSlug, r.id, "approve", ""))} className="h-9 rounded-lg border border-emerald-300 bg-emerald-50 px-3 text-sm font-semibold text-emerald-800 hover:bg-emerald-100">Approve</button>
                          <button type="button" disabled={pending} onClick={() => reject(r)} className="h-9 rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold hover:bg-page">Reject</button>
                        </>
                      )}
                      {r.mayPay && <button type="button" disabled={pending} onClick={() => window.confirm(`Mark ${r.code} as paid? This records the reimbursement.`) && run(() => markPaidExpenseAction(orgSlug, r.id))} className="h-9 rounded-lg border border-brand bg-brand px-3 text-sm font-semibold text-white hover:bg-brand-dark">Mark as paid</button>}
                      {r.may && r.draft && <button type="button" onClick={() => setEditing(r)} className="h-9 rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold hover:bg-page">Continue</button>}
                      {r.may && !r.draft && isHr && <button type="button" onClick={() => setEditing(r)} className="h-9 rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold hover:bg-page">Edit</button>}
                      {r.may && (r.status === "PENDING" || r.status === "DRAFT") && !r.mayDecide && (
                        <button type="button" disabled={pending} onClick={() => window.confirm(`Cancel ${r.code}?`) && run(() => decideTravelExpenseAction(orgSlug, r.id, "cancel", ""))} className="h-9 rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold text-muted hover:bg-page">Cancel</button>
                      )}
                      {r.may && r.draft && (
                        <button type="button" disabled={pending} onClick={() => window.confirm(`Remove draft ${r.code}?`) && run(() => removeTravelExpenseAction(orgSlug, r.id))} aria-label={`Remove draft ${r.code}`} className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-red-50 hover:text-red-700">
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
      <Pager page={page} pages={pages} size={size} sizes={PAGE_SIZES} shown={rows.length} total={total} one="travel expense" many="travel expenses" hint="Link one to an approved request for the trip" />
      {editing && <ExpenseForm orgSlug={orgSlug} choices={choices} isHr={isHr} selfId={selfId} links={links} editing={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}
