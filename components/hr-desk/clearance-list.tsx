"use client"

import { useState } from "react"
import { SquareCheckBig } from "lucide-react"
import { Person } from "@/components/it-assets/parts"
import { STEPS, stepOf, type ClearanceFilters } from "@/lib/clearance"
import { PAGE_SIZES } from "@/lib/hr-desk"
import { cn } from "@/lib/utils"
import type { ClearanceRow } from "@/server/clearance"
import { ClearanceDetail } from "./clearance-detail"
import { Pager } from "./desk-bar"
import { useAddress } from "./use-address"

type Props = { orgSlug: string; isHr: boolean; today: string; filters: ClearanceFilters; rows: ClearanceRow[]; opened: ClearanceRow | null; total: number; page: number; pages: number }

const HEADS = ["Designation", "Department", "Relieving date", "Reporting to", "Clearance progress"]
const none = <span className="text-muted">—</span>

export function ClearanceList({ orgSlug, isHr, today, filters, rows, opened, total, page, pages }: Props) {
  const { go, pending } = useAddress()
  const [openId, setOpenId] = useState(opened?.id ?? null)
  const [notice, setNotice] = useState(opened?.id ?? null)
  // Another notice was followed while this page was already open
  if ((opened?.id ?? null) !== notice) {
    setNotice(opened?.id ?? null)
    if (opened) setOpenId(opened.id)
  }
  const detail = rows.find((r) => r.id === openId) ?? (opened?.id === openId ? opened : null)

  return (
    <div className="rounded-2xl border border-line bg-white" aria-busy={pending}>
      <div role="region" aria-label="Exit clearances" tabIndex={0} className="relative overflow-x-auto rounded-t-2xl">
        <table className={cn("w-full text-left text-sm text-ink", total > 0 && "min-w-[980px]")}>
          <thead className={cn(total === 0 && "sr-only sm:not-sr-only sm:table-header-group")}>
            <tr className="[&>th]:whitespace-nowrap [&>th]:border-b [&>th]:border-line [&>th]:bg-page [&>th]:px-3 [&>th]:py-3 [&>th]:text-[11px] [&>th]:font-semibold [&>th]:uppercase [&>th]:tracking-wide [&>th]:text-muted">
              <th scope="col" className="z-10 sm:sticky sm:left-0">Name</th>
              {HEADS.map((h) => (
                <th key={h} scope="col">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line [&_td]:px-3 [&_td]:py-3">
            {total === 0 && (
              <tr>
                <td colSpan={HEADS.length + 1}>
                  <div className="flex flex-col items-center px-3 py-9 text-center">
                    <span aria-hidden className="flex h-16 w-16 items-center justify-center rounded-full bg-brand-tint text-brand"><SquareCheckBig className="h-6 w-6" /></span>
                    <p className="mt-4 text-base font-semibold text-ink">No one in this view is leaving</p>
                    <p className="mt-1 max-w-md text-sm text-muted">
                      {isHr ? "When someone resigns, start their clearance here." : "When someone resigns, HR starts their clearance here."} Each team signs off before the relieving date, and you can track every step in one place.
                    </p>
                  </div>
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="z-10 whitespace-nowrap bg-white sm:sticky sm:left-0"><Person orgSlug={orgSlug} person={r.person} line={`#${r.person.code}`} /></td>
                <td>{r.designation ?? none}</td>
                <td>{r.department ?? none}</td>
                <td className="whitespace-nowrap">
                  {r.relievingText}
                  {/* How late does not matter once everything is signed */}
                  {!r.cleared && <span className={cn("block text-xs", r.overdue ? "font-semibold text-red-700" : "text-muted")}>{r.overdue ? `Overdue, ${r.when}` : r.when}</span>}
                </td>
                <td className="whitespace-nowrap">{r.manager?.name ?? none}</td>
                <td><Progress row={r} onOpen={() => setOpenId(r.id)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {total > 0 && <Pager page={page} pages={pages} size={filters.size} sizes={PAGE_SIZES} shown={rows.length} total={total} one="person leaving" many="people leaving" hint="Select the progress to see every item" />}
      {detail && (
        <ClearanceDetail
          key={detail.id}
          orgSlug={orgSlug}
          isHr={isHr}
          today={today}
          row={detail}
          onClose={() => {
            setOpenId(null)
            if (opened) go({}) // takes the notice out of the address, so a reload does not open it again
          }}
        />
      )}
    </div>
  )
}

/** Five parts, one for each sign-off in their order, and who is next. */
function Progress({ row: r, onOpen }: { row: ClearanceRow; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} aria-label={`Open the clearance of ${r.person.name}`} className="group block w-56 text-left">
      <span aria-hidden className="flex gap-1">
        {STEPS.map((s) => (
          <span key={s.key} title={s.title} className={cn("h-1.5 flex-1 rounded-full", !r.signed.includes(s.key) ? "bg-gray-200" : r.cleared ? "bg-emerald-600" : "bg-brand")} />
        ))}
      </span>
      <span className="mt-1.5 flex items-baseline justify-between gap-3">
        <span className="font-semibold text-ink group-hover:text-brand group-hover:underline">{r.cleared ? "Cleared" : `${r.signed.length} of ${STEPS.length} signed`}</span>
        <span className="text-xs text-muted">{r.next ? `With ${stepOf(r.next).team}` : r.clearedOn}</span>
      </span>
    </button>
  )
}
