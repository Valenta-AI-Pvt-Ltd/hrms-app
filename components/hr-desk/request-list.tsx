"use client"

import { useState } from "react"
import { CalendarDays, ChevronRight, Clock3, Flag, Hourglass, Inbox, Lock, MessageSquareReply, Paperclip, Star, Tags } from "lucide-react"
import { Person, Tag } from "@/components/it-assets/parts"
import { NOT_SET, PAGE_SIZES, STATUS, STATUSES, type RequestFilters, type RequestStatus } from "@/lib/hr-desk"
import { cn } from "@/lib/utils"
import type { RequestRow } from "@/server/hr-desk"
import { CountButtons, Pager } from "./desk-bar"
import { RequestDetail, STATUS_TONE } from "./request-detail"
import { useAddress } from "./use-address"

const PRIORITY_CLS: Record<string, string> = { High: "bg-red-50 text-red-700", Medium: "bg-amber-100 text-amber-900", Low: "bg-gray-100 text-gray-700" }
// The colour down the left edge of a card
const EDGE: Record<RequestStatus, string> = { OPEN: "bg-amber-400", IN_PROGRESS: "bg-brand", COMPLETED: "bg-emerald-500" }

type Props = {
  orgSlug: string
  isHr: boolean
  filters: RequestFilters
  rows: RequestRow[]
  opened: RequestRow | null // from a notice
  counts: Record<RequestStatus | "all", number>
  total: number
  page: number
  pages: number
}

export function RequestList({ orgSlug, isHr, filters, rows, opened, counts, total, page, pages }: Props) {
  const { go, pending } = useAddress()
  const [openId, setOpenId] = useState(opened?.id ?? null)
  const [notice, setNotice] = useState(opened?.id ?? null)
  // Another notice was followed while this page was already open
  if ((opened?.id ?? null) !== notice) {
    setNotice(opened?.id ?? null)
    if (opened) setOpenId(opened.id)
  }
  const detail = rows.find((r) => r.id === openId) ?? (opened?.id === openId ? opened : null)
  const on = filters.status.length === 1 ? filters.status[0] : filters.status.length ? null : "all"

  return (
    <div className="space-y-4" aria-busy={pending}>
      <CountButtons label="Status" name="status" options={STATUSES.map((x) => [x, STATUS[x]] as const)} value={on} counts={counts} />

      {total === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-14 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-tint text-brand" aria-hidden><Inbox className="h-7 w-7" /></span>
          <p className="mt-3 text-[15px] font-semibold text-ink">No requests in this view</p>
          <p className="mt-1 text-sm text-muted">Raise a request when you need help from HR, or change the filters.</p>
        </div>
      ) : (
        <div className="space-y-3">
          <ul aria-label="HR support requests" className="space-y-3">
            {rows.map((r) => (
              <li key={r.id} className="@container flex overflow-hidden rounded-2xl border border-line bg-white transition hover:shadow-sm">
                <span className={cn("w-1.5 flex-shrink-0", EDGE[r.status])} aria-hidden />
                <div className="min-w-0 flex-1">
                  {/* Who, when, and the tags */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-4 py-3 sm:px-5">
                    <Person orgSlug={orgSlug} person={r.person} line={`#${r.person.code}`} />
                    <div className="ml-auto flex flex-wrap items-center gap-1.5">
                      <Tag tone={STATUS_TONE[r.status]}>{STATUS[r.status]}</Tag>
                      {r.priority ? (
                        <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold", PRIORITY_CLS[r.priority] ?? "bg-page text-muted")}>
                          <Flag className="h-3 w-3" aria-hidden />{r.priority}
                        </span>
                      ) : (
                        <span className="rounded-full bg-page px-2.5 py-1 text-xs font-medium text-muted">Priority {NOT_SET.toLowerCase()}</span>
                      )}
                      <span className="inline-flex items-center gap-1 rounded-full bg-page px-2.5 py-1 text-xs font-medium text-ink"><Tags className="h-3 w-3 text-muted" aria-hidden />{r.category}</span>
                    </div>
                  </div>

                  <div className="grid gap-4 px-4 py-4 sm:px-5 @3xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] @3xl:gap-6">
                    {/* The question */}
                    <div className="min-w-0">
                      <button type="button" onClick={() => setOpenId(r.id)} className="group flex max-w-full items-start gap-2 text-left">
                        {r.isPrivate && <Lock className="mt-1 h-4 w-4 flex-shrink-0 text-amber-700" role="img" aria-label="Private to HR" />}
                        <span className="line-clamp-2 break-words text-[15px] font-semibold text-ink group-hover:text-brand">{r.description}</span>
                      </button>
                      <div className="mt-2.5 flex flex-wrap gap-1.5 text-xs">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-page px-2.5 py-1 text-muted"><CalendarDays className="h-3.5 w-3.5" aria-hidden />Raised {r.raised.day}, {r.raised.time}</span>
                        <span className="hidden items-center gap-1.5 rounded-full bg-page px-2.5 py-1 text-muted sm:inline-flex"><Clock3 className="h-3.5 w-3.5" aria-hidden />Added {r.added.day}, {r.added.time}</span>
                        {r.file && (
                          <a href={`/api/hr-requests/${r.id}`} target="_blank" rel="noreferrer" title={r.file} className="inline-flex max-w-56 items-center gap-1.5 rounded-full bg-brand-tint px-2.5 py-1 font-semibold text-brand-dark hover:underline">
                            <Paperclip className="h-3.5 w-3.5 flex-shrink-0" aria-hidden /><span className="truncate">{r.file}</span>
                          </a>
                        )}
                      </div>
                      <button type="button" onClick={() => setOpenId(r.id)} className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-brand hover:underline">
                        Open request <ChevronRight className="h-4 w-4" aria-hidden />
                      </button>
                    </div>

                    {/* HR's answer */}
                    <div className={cn("min-w-0 rounded-xl p-3.5 text-sm", r.resolution ? "bg-emerald-50/70" : "bg-page/70")}>
                      <p className="flex items-center justify-between gap-2 text-xs">
                        <span className={cn("inline-flex items-center gap-1.5 font-semibold", r.resolution ? "text-emerald-800" : "text-muted")}>
                          {r.resolution ? <MessageSquareReply className="h-3.5 w-3.5" aria-hidden /> : <Hourglass className="h-3.5 w-3.5" aria-hidden />}
                          {r.resolution ? "HR answer" : "Waiting for HR"}
                        </span>
                        <span className="truncate text-muted">{r.respondedBy ?? "Not assigned"}</span>
                      </p>
                      {r.resolution && <p className="mt-1.5 line-clamp-2 break-words text-ink" title={r.resolution}>{r.resolution}</p>}
                      {r.proposedSolution && <p className="mt-1.5 line-clamp-1 break-words text-xs text-muted" title={r.proposedSolution}><strong className="font-semibold text-ink">Proposed:</strong> {r.proposedSolution}</p>}
                      <p className="mt-2 flex items-center gap-0.5" aria-label={r.rating ? `Rated ${r.rating} of 5` : "Not rated"}>
                        {[1, 2, 3, 4, 5].map((n) => <Star key={n} className={cn("h-3.5 w-3.5", r.rating && n <= r.rating ? "fill-amber-400 text-amber-400" : "text-gray-300")} aria-hidden />)}
                        <span className="ml-1.5 text-xs text-muted">{r.rating ? `${r.rating} of 5` : "Not rated"}</span>
                      </p>
                    </div>
                  </div>

                </div>
              </li>
            ))}
          </ul>
          <div className="overflow-hidden rounded-2xl border border-line bg-white [&>div]:border-t-0">
            <Pager page={page} pages={pages} size={filters.size} sizes={PAGE_SIZES} shown={rows.length} total={total} one="request" many="requests" hint="Open a request to read everything" />
          </div>
        </div>
      )}
      {detail && (
        <RequestDetail
          key={detail.id}
          orgSlug={orgSlug}
          isHr={isHr}
          request={detail}
          onClose={() => {
            setOpenId(null)
            if (opened) go({}) // takes the notice out of the address, so a reload does not open it again
          }}
        />
      )}
    </div>
  )
}
