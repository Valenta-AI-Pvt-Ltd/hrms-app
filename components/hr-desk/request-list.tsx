"use client"

import { useState } from "react"
import { Lock } from "lucide-react"
import { Person, Tag } from "@/components/it-assets/parts"
import { NOT_SET, PAGE_SIZES, STATUS, STATUSES, type RequestFilters, type RequestStatus } from "@/lib/hr-desk"
import { cn } from "@/lib/utils"
import type { RequestRow } from "@/server/hr-desk"
import { RequestDetail, STATUS_TONE } from "./request-detail"
import { useAddress } from "./use-address"

const PRIORITY_TONE: Record<string, "red" | "amber" | "grey"> = { High: "red", Medium: "amber", Low: "grey" }
const HEADS = ["Raised on", "Description", "Added time", "HR category", "Priority", "Attachment", "Status", "HR response by", "Resolution / comments", "Experience rating", "Proposed solution"]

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

const none = <span className="text-muted">—</span>
/** One line; the whole text is in the detail window and in the hint. */
const Cut = ({ text, width = "max-w-44" }: { text: string | null; width?: string }) => (text ? <span title={text} className={cn("block truncate", width)}>{text}</span> : none)
const Moment = ({ at }: { at: { day: string; time: string } }) => (
  <span className="block whitespace-nowrap">
    {at.day}
    <span className="block text-xs text-muted">{at.time}</span>
  </span>
)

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
  const first = (page - 1) * filters.size + 1

  return (
    <div className="space-y-4" aria-busy={pending}>
      <div className="flex flex-wrap items-center gap-2 text-[13px]" role="group" aria-label="Status">
        <span className="font-semibold text-ink" aria-hidden>Status</span>
        {(["all", ...STATUSES] as const).map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={on === s}
            onClick={() => go({ status: s === "all" ? "" : s })}
            className={cn("rounded-full border px-3.5 py-2", on === s ? "border-ink bg-ink text-white" : "border-line bg-white text-ink hover:border-brand/50")}
          >
            {s === "all" ? "All" : STATUS[s]} <span className="ml-1 font-semibold tabular-nums">{counts[s]}</span>
          </button>
        ))}
      </div>

      {total === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-14 text-center">
          <p className="text-[15px] font-semibold text-ink">No requests in this view</p>
          <p className="mt-1 text-sm text-muted">Raise a request when you need help from HR, or change the filters.</p>
        </div>
      ) : (
        <div className="rounded-2xl border border-line bg-white">
          <div role="region" aria-label="HR support requests" tabIndex={0} className="relative overflow-x-auto rounded-t-2xl">
            <table className="w-full min-w-[1560px] text-left text-sm text-ink">
              <thead>
                <tr className="[&>th]:whitespace-nowrap [&>th]:border-b [&>th]:border-line [&>th]:bg-page [&>th]:px-3 [&>th]:py-3 [&>th]:text-[11px] [&>th]:font-semibold [&>th]:uppercase [&>th]:tracking-wide [&>th]:text-muted">
                  <th scope="col" className="z-10 border-r sm:sticky sm:left-0">Employee</th>
                  {HEADS.map((h) => (
                    <th key={h} scope="col">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line [&_td]:px-3 [&_td]:py-3">
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="z-10 whitespace-nowrap border-r border-line bg-white sm:sticky sm:left-0"><Person orgSlug={orgSlug} person={r.person} line={`#${r.person.code}`} /></td>
                    <td><Moment at={r.raised} /></td>
                    <td>
                      <button type="button" onClick={() => setOpenId(r.id)} title={r.description} className="flex max-w-56 items-center gap-1.5 text-left font-semibold text-brand hover:underline">
                        {r.isPrivate && <Lock className="h-3.5 w-3.5 flex-shrink-0" role="img" aria-label="Private to HR" />}
                        <span className="truncate">{r.description}</span>
                      </button>
                    </td>
                    <td><Moment at={r.added} /></td>
                    <td className="whitespace-nowrap"><Tag tone="grey">{r.category}</Tag></td>
                    <td className="whitespace-nowrap">{r.priority ? <Tag tone={PRIORITY_TONE[r.priority] ?? "grey"}>{r.priority}</Tag> : <span className="text-muted">{NOT_SET}</span>}</td>
                    <td>{r.file ? <a href={`/api/hr-requests/${r.id}`} target="_blank" rel="noreferrer" title={r.file} className="block max-w-36 truncate font-semibold text-brand underline">{r.file}</a> : none}</td>
                    <td className="whitespace-nowrap"><Tag tone={STATUS_TONE[r.status]}>{STATUS[r.status]}</Tag></td>
                    <td className="text-muted">{r.respondedBy ?? "Not assigned"}</td>
                    <td>{r.resolution ? <Cut text={r.resolution} /> : <span className="text-muted">Waiting for HR</span>}</td>
                    <td className="whitespace-nowrap">{r.rating ? `${r.rating} ★` : <span className="text-muted">Not rated</span>}</td>
                    <td><Cut text={r.proposedSolution} width="max-w-40" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-[13px] text-muted">
            <p>
              Showing {first}–{first + rows.length - 1} of {total} {total === 1 ? "request" : "requests"} · Select a description to read everything
            </p>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-2">
                Rows per page
                <select value={filters.size} onChange={(e) => go({ size: e.target.value })} className="h-9 rounded-lg border border-gray-300 bg-white px-2 text-ink">
                  {PAGE_SIZES.map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
              <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => go({ page: String(page - 1) })} className="h-9 w-9 rounded-lg border border-gray-300 text-ink disabled:opacity-40">‹</button>
              <button type="button" aria-label="Next page" disabled={page >= pages} onClick={() => go({ page: String(page + 1) })} className="h-9 w-9 rounded-lg border border-gray-300 text-ink disabled:opacity-40">›</button>
            </div>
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
