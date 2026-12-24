"use client"

import { useState } from "react"
import { Briefcase, Building2, Check, ChevronRight, SquareCheckBig, UserRound } from "lucide-react"
import { Person } from "@/components/it-assets/parts"
import { STEPS, stepOf, type ClearanceFilters } from "@/lib/clearance"
import { PAGE_SIZES } from "@/lib/hr-desk"
import { cn } from "@/lib/utils"
import type { ClearanceRow } from "@/server/clearance"
import { ClearanceDetail } from "./clearance-detail"
import { Pager } from "./desk-bar"
import { STEP_LOOK } from "./step-look"
import { useAddress } from "./use-address"

type Props = { orgSlug: string; isHr: boolean; today: string; filters: ClearanceFilters; rows: ClearanceRow[]; opened: ClearanceRow | null; total: number; page: number; pages: number }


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
    <div className="space-y-3" aria-busy={pending}>
      {total === 0 ? (
        <div className="relative overflow-hidden rounded-2xl border border-line bg-white px-6 py-12 text-center">
          <span className="pointer-events-none absolute -left-12 -top-12 h-40 w-40 rounded-full bg-brand-tint/50" aria-hidden />
          <span aria-hidden className="relative mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-ink to-brand text-white shadow-lg shadow-brand/20"><SquareCheckBig className="h-7 w-7" /></span>
          <p className="relative mt-4 text-base font-semibold text-ink">No one in this view is leaving</p>
          <p className="relative mx-auto mt-1 max-w-md text-sm text-muted">
            {isHr ? "When someone resigns, start their clearance here." : "When someone resigns, HR starts their clearance here."} Each team signs off before the relieving date, and you can track every step in one place.
          </p>
        </div>
      ) : (
        <>
          <ul aria-label="Exit clearances" className="space-y-3">
            {rows.map((r) => {
              const [day, month] = dayMonth(r.relieving)
              return (
                <li key={r.id} className="@container flex overflow-hidden rounded-2xl border border-line bg-white transition hover:shadow-sm">
                  <span className={cn("w-1.5 flex-shrink-0", r.cleared ? "bg-emerald-500" : r.overdue ? "bg-red-500" : "bg-brand")} aria-hidden />
                  <div className="grid min-w-0 flex-1 gap-4 p-4 sm:p-5 @3xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1.3fr)] @3xl:items-center @3xl:gap-6">
                    {/* Who */}
                    <div className="min-w-0 space-y-2">
                      <Person orgSlug={orgSlug} person={r.person} line={`#${r.person.code}`} />
                      <div className="flex flex-wrap gap-1.5 text-xs">
                        {r.designation && <span className="inline-flex items-center gap-1 rounded-full bg-page px-2.5 py-1 text-ink"><Briefcase className="h-3 w-3 text-muted" aria-hidden />{r.designation}</span>}
                        {r.department && <span className="inline-flex items-center gap-1 rounded-full bg-page px-2.5 py-1 text-ink"><Building2 className="h-3 w-3 text-muted" aria-hidden />{r.department}</span>}
                        <span className="inline-flex items-center gap-1 rounded-full bg-page px-2.5 py-1 text-muted"><UserRound className="h-3 w-3" aria-hidden />{r.manager?.name ? `Reports to ${r.manager.name}` : "No manager"}</span>
                      </div>
                    </div>

                    {/* When */}
                    <div className="flex items-center gap-3">
                      <span className={cn("flex h-14 w-14 flex-shrink-0 flex-col items-center justify-center rounded-2xl", r.cleared ? "bg-emerald-50 text-emerald-800" : r.overdue ? "bg-red-50 text-red-700" : "bg-ink text-white")}>
                        <span className="text-lg font-bold leading-none">{day}</span>
                        <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-wide opacity-75">{month}</span>
                      </span>
                      <span className="text-sm">
                        <span className="block text-xs text-muted">Relieving</span>
                        <span className="block font-semibold text-ink">{r.relievingText}</span>
                        {/* How late does not matter once everything is signed */}
                        {!r.cleared && <span className={cn("block text-xs", r.overdue ? "font-semibold text-red-700" : "text-muted")}>{r.overdue ? `Overdue, ${r.when}` : r.when}</span>}
                      </span>
                    </div>

                    <Progress row={r} onOpen={() => setOpenId(r.id)} />
                  </div>
                </li>
              )
            })}
          </ul>
          <div className="overflow-hidden rounded-2xl border border-line bg-white [&>div]:border-t-0">
            <Pager page={page} pages={pages} size={filters.size} sizes={PAGE_SIZES} shown={rows.length} total={total} one="person leaving" many="people leaving" hint="Open a clearance to see every item" />
          </div>
        </>
      )}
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

/** "2026-12-31" → ["31", "Dec"]. */
const dayMonth = (iso: string) => {
  const d = new Date(iso + "T00:00:00Z")
  return Number.isNaN(d.getTime()) ? ["—", ""] : [String(d.getUTCDate()), d.toLocaleString("en-GB", { month: "short", timeZone: "UTC" })]
}

/** The five sign-offs in their order, which are done, and who is next. */
function Progress({ row: r, onOpen }: { row: ClearanceRow; onOpen: () => void }) {
  return (
    <div className="min-w-0 rounded-xl bg-page/60 p-3.5">
      <ol className="flex items-center" aria-label="Sign-offs">
        {STEPS.map((s, i) => {
          const done = r.signed.includes(s.key)
          const next = r.next === s.key
          const Icon = STEP_LOOK[s.key].icon
          return (
            <li key={s.key} className="flex flex-1 items-center last:flex-none">
              <span title={`${s.title}: ${done ? "signed" : next ? "next" : "waiting"}`} className={cn("flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full", done ? (r.cleared ? "bg-emerald-500 text-white" : "bg-brand text-white") : next ? "bg-white text-brand ring-2 ring-brand" : "bg-white text-gray-400 ring-1 ring-line")}>
                {done ? <Check className="h-4 w-4" aria-hidden /> : <Icon className="h-3.5 w-3.5" aria-hidden />}
                <span className="sr-only">{s.title}: {done ? "signed" : next ? "next" : "waiting"}</span>
              </span>
              {i < STEPS.length - 1 && <span className={cn("mx-1 h-0.5 flex-1 rounded-full", done ? (r.cleared ? "bg-emerald-500" : "bg-brand") : "bg-line")} aria-hidden />}
            </li>
          )
        })}
      </ol>
      <div className="mt-3 flex items-center justify-between gap-3">
        <span className="min-w-0 text-sm">
          <span className="block font-semibold text-ink">{r.cleared ? "Cleared" : `${r.signed.length} of ${STEPS.length} signed`}</span>
          <span className="block truncate text-xs text-muted">{r.next ? `Next: ${stepOf(r.next).title} · ${stepOf(r.next).team}` : r.clearedOn}</span>
        </span>
        <button type="button" onClick={onOpen} aria-label={`Open the clearance of ${r.person.name}`} className="inline-flex h-9 flex-shrink-0 items-center gap-1 rounded-full border border-line bg-white px-3.5 text-sm font-semibold text-ink hover:border-brand-light hover:text-brand">
          Open <ChevronRight className="h-4 w-4" aria-hidden />
        </button>
      </div>
    </div>
  )
}
