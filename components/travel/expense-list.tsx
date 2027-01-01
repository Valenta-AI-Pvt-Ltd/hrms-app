"use client"

import { useState } from "react"
import { BadgeCheck, CalendarDays, Check, Link2, MapPin, Pencil, Receipt, Trash2, X } from "lucide-react"
import { Person } from "@/components/it-assets/parts"
import { Pager } from "@/components/hr-desk/desk-bar"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { PAGE_SIZES } from "@/lib/hr-desk"
import { money } from "@/lib/travel"
import { cn } from "@/lib/utils"
import { decideTravelExpenseAction, markPaidExpenseAction, removeTravelExpenseAction } from "@/server/actions/travel"
import type { TravelExpenseRow, TravelPerson } from "@/server/travel"
import { ExpenseForm } from "./expense-form"
import { StatusTag } from "./status-tag"
import { btn, Chip, tripDays } from "./ticket"

type Links = { id: string; employeeId: string; label: string }[]

// The parts of a claim, in the order and colours of the bar
const PARTS = [
  { key: "tickets", label: "Tickets", color: "bg-brand" },
  { key: "lodging", label: "Stay", color: "bg-violet-500" },
  { key: "incidentals", label: "Meals", color: "bg-amber-400" },
  { key: "localConveyance", label: "Local travel", color: "bg-emerald-500" },
  { key: "misc", label: "Other", color: "bg-gray-400" },
] as const

// Where a claim is on its way to being paid
const STEPS = ["Claimed", "Approved", "Paid"]
const reached = (s: TravelExpenseRow["status"]) => (s === "PAID" ? 3 : s === "APPROVED" ? 2 : s === "PENDING" ? 1 : 0)

type Props = { orgSlug: string; rows: TravelExpenseRow[]; total: number; page: number; pages: number; size: number; choices: TravelPerson[]; isHr: boolean; selfId: string | null; links: Links; currency: string }

export function ExpenseList({ orgSlug, rows, total, page, pages, size, choices, isHr, selfId, links, currency }: Props) {
  const amount = (n: number) => money(n, currency)
  const [editing, setEditing] = useState<TravelExpenseRow | null>(null)
  const { pending, message, run } = useRun()

  const reject = (r: TravelExpenseRow) => {
    const note = window.prompt(`Reject ${r.code}? You can add a reason for ${r.person.name} (optional):`, "")
    if (note === null) return
    run(() => decideTravelExpenseAction(orgSlug, r.id, "reject", note))
  }

  if (total === 0)
    return (
      <div className="rounded-2xl border border-line bg-white px-6 py-14 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-tint text-brand"><Receipt className="h-7 w-7" aria-hidden /></span>
        <p className="mt-3 text-[15px] font-semibold text-ink">No travel expenses in this view</p>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted">Claim what a trip cost here. Break it down by tickets, lodging and the rest, and send it for approval.</p>
      </div>
    )

  return (
    <div className="space-y-3">
      <RunMessage message={message} />
      <ul aria-label="Travel expenses" className="space-y-3">
        {rows.map((r) => {
          const days = tripDays(r.tripStartDate, r.tripEndDate)
          const parts = PARTS.map((p) => ({ ...p, value: r.parts[p.key] })).filter((p) => p.value > 0)
          const step = reached(r.status)
          const actions = r.mayDecide || r.mayPay || r.may
          return (
            <li key={r.id} className={cn("@container overflow-hidden rounded-2xl border bg-white transition hover:shadow-sm", r.draft ? "border-dashed border-gray-300" : "border-line")}>
              <div className="min-w-0 flex-1">
                {/* Top line: id, status, the request it belongs to, who added it */}
                <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5 sm:px-5">
                  <span className="rounded-lg bg-page px-2 py-0.5 text-xs font-bold tabular-nums text-ink">{r.code}</span>
                  <StatusTag status={r.status} label={r.statusText} />
                  {r.requestCode && <Chip icon={Link2} cls="bg-brand-tint text-brand-dark">For {r.requestCode}</Chip>}
                  <span className="ml-auto text-xs text-muted">{r.added}</span>
                </div>

                <div className="grid gap-4 px-4 py-4 sm:px-5 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] @3xl:gap-6">
                  {/* The trip and who claims */}
                  <div className="min-w-0 space-y-3">
                    <div className="flex items-start gap-3">
                      <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-brand-tint text-brand" aria-hidden><MapPin className="h-5 w-5" /></span>
                      <div className="min-w-0">
                        <p className="truncate text-lg font-semibold leading-tight text-ink">{r.placeOfVisit}</p>
                        <p className="line-clamp-2 break-words text-sm text-muted" title={r.purpose}>{r.purpose}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Chip icon={CalendarDays} cls="bg-page text-ink">{r.tripStartText} – {r.tripEndText}</Chip>
                      {days && <Chip icon={CalendarDays} cls="bg-page text-muted">{days} {days === 1 ? "day" : "days"}</Chip>}
                    </div>
                    <Person orgSlug={orgSlug} person={r.person} line={`#${r.person.code}`} />
                  </div>

                  {/* The money */}
                  <div className="min-w-0 rounded-xl bg-page/60 p-3.5 @3xl:p-4">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="text-xs text-muted">Total claimed</p>
                      <p className="text-xl font-semibold tabular-nums text-ink">{amount(r.totalAmount)}</p>
                    </div>
                    {r.totalAmount > 0 && (
                      <span className="mt-2.5 flex h-2 overflow-hidden rounded-full bg-white" aria-hidden>
                        {parts.map((p) => <span key={p.key} className={p.color} style={{ width: `${(p.value / r.totalAmount) * 100}%` }} />)}
                      </span>
                    )}
                    <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                      {(parts.length ? parts : PARTS.map((p) => ({ ...p, value: 0 })).slice(0, 2)).map((p) => (
                        <div key={p.key} className="flex items-center justify-between gap-2">
                          <dt className="flex min-w-0 items-center gap-1.5 text-muted"><span className={cn("h-2 w-2 flex-shrink-0 rounded-full", p.color)} aria-hidden /><span className="truncate">{p.label}</span></dt>
                          <dd className="font-medium tabular-nums text-ink">{amount(p.value)}</dd>
                        </div>
                      ))}
                    </dl>

                    {step > 0 && (
                      <ol className="mt-3.5 flex items-center border-t border-line pt-3" aria-label="Progress">
                        {STEPS.map((s, i) => {
                          const done = i < step
                          return (
                            <li key={s} className="flex flex-1 items-center last:flex-none">
                              <span className="flex items-center gap-1.5">
                                <span className={cn("flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold", done ? "bg-emerald-500 text-white" : "bg-white text-muted ring-1 ring-line")}>
                                  {done ? <Check className="h-3 w-3" aria-hidden /> : i + 1}
                                </span>
                                <span className={cn("text-xs", done ? "font-semibold text-ink" : "text-muted")}>{s}</span>
                              </span>
                              {i < STEPS.length - 1 && <span className={cn("mx-2 h-0.5 flex-1 rounded-full", i < step - 1 ? "bg-emerald-500" : "bg-line")} aria-hidden />}
                            </li>
                          )
                        })}
                      </ol>
                    )}
                    {r.inPayroll && r.status === "APPROVED" && <p className="mt-2 text-xs font-medium text-muted">Will be paid with the salary</p>}
                    {r.status === "PAID" && r.paidText && <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-emerald-700"><BadgeCheck className="h-3.5 w-3.5" aria-hidden /> Paid {r.inPayroll ? "with the salary " : ""}{r.paidText}</p>}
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
                        <button type="button" disabled={pending} onClick={() => run(() => decideTravelExpenseAction(orgSlug, r.id, "approve", ""))} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"><Check className="h-4 w-4" aria-hidden /> Approve</button>
                      </>
                    )}
                    {r.mayPay && (
                      <button type="button" disabled={pending} onClick={() => window.confirm(`Mark ${r.code} as paid? This records the reimbursement.`) && run(() => markPaidExpenseAction(orgSlug, r.id))} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60">
                        <BadgeCheck className="h-4 w-4" aria-hidden /> Mark as paid
                      </button>
                    )}
                    {r.may && r.draft && (
                      <button type="button" disabled={pending} onClick={() => window.confirm(`Remove draft ${r.code}?`) && run(() => removeTravelExpenseAction(orgSlug, r.id))} aria-label={`Remove draft ${r.code}`} className={cn(btn, "w-9 px-0 text-muted hover:border-red-200 hover:bg-red-50 hover:text-red-700")}>
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </button>
                    )}
                    {r.may && r.status === "PENDING" && !r.mayDecide && (
                      <button type="button" disabled={pending} onClick={() => window.confirm(`Cancel ${r.code}?`) && run(() => decideTravelExpenseAction(orgSlug, r.id, "cancel", ""))} className={cn(btn, "text-muted")}>Cancel claim</button>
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
        <Pager page={page} pages={pages} size={size} sizes={PAGE_SIZES} shown={rows.length} total={total} one="travel expense" many="travel expenses" hint="Link one to an approved request for the trip" />
      </div>
      {editing && <ExpenseForm orgSlug={orgSlug} choices={choices} isHr={isHr} selfId={selfId} links={links} currency={currency} editing={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}
