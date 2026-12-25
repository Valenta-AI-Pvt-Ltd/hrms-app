"use client"

import Link from "next/link"
import { ChevronRight, SquareCheckBig } from "lucide-react"
import { Avatar } from "@/components/ui/avatar"
import { STEPS, stepOf, type ClearanceFilters } from "@/lib/clearance"
import { PAGE_SIZES } from "@/lib/hr-desk"
import { cn } from "@/lib/utils"
import type { ClearanceRow } from "@/server/clearance"
import { Pager } from "./desk-bar"
import { useAddress } from "./use-address"

type Props = { orgSlug: string; isHr: boolean; today: string; filters: ClearanceFilters; rows: ClearanceRow[]; opened: ClearanceRow | null; total: number; page: number; pages: number }


export function ClearanceList({ orgSlug, isHr, filters, rows, total, page, pages }: Props) {
  const { pending } = useAddress()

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
        <div className="@container overflow-hidden rounded-2xl border border-line bg-white">
          <div className="hidden grid-cols-[minmax(0,1.3fr)_10rem_minmax(0,1.2fr)_6rem] gap-6 border-b border-line bg-page/50 px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted @3xl:grid">
            <span>Employee</span><span>Last day</span><span>Sign-offs</span><span className="sr-only">Open</span>
          </div>
          <ul aria-label="Exit clearances" className="divide-y divide-line">
            {rows.map((r) => (
              <li key={r.id}>
                <Link
                  href={`/${orgSlug}/hr-desk/clearance/${r.id}`}
                  aria-label={`Open the clearance of ${r.person.name}`}
                  className="group grid min-w-0 gap-3 px-4 py-4 transition-colors hover:bg-page/40 sm:px-5 @3xl:grid-cols-[minmax(0,1.3fr)_10rem_minmax(0,1.2fr)_6rem] @3xl:items-center @3xl:gap-6"
                >
                  {/* Who */}
                  <span className="flex min-w-0 items-center gap-3">
                    <Avatar name={r.person.name} image={r.person.image} className="h-10 w-10 text-xs" />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-ink group-hover:text-brand">{r.person.name}</span>
                      <span className="block truncate text-xs text-muted">{[r.designation, r.department].filter(Boolean).join(" · ") || `#${r.person.code}`}</span>
                    </span>
                  </span>

                  {/* When */}
                  <span className="flex items-baseline gap-2 pl-[3.25rem] text-sm @3xl:block @3xl:pl-0">
                    <span className="block whitespace-nowrap font-medium text-ink">{r.relievingText}</span>
                    {r.cleared ? (
                      <span className="block text-xs text-emerald-700">Cleared</span>
                    ) : (
                      <span className={cn("block text-xs", r.overdue ? "font-semibold text-red-700" : "text-muted")}>{r.overdue ? `Overdue, ${r.when}` : r.when}</span>
                    )}
                  </span>

                  <span className="pl-[3.25rem] @3xl:pl-0"><Progress row={r} /></span>

                  <span className="ml-[3.25rem] inline-flex h-9 w-fit items-center justify-center gap-1 justify-self-start rounded-full border border-line bg-white px-4 text-sm font-semibold text-ink transition-colors group-hover:border-brand group-hover:bg-brand group-hover:text-white @3xl:ml-0 @3xl:justify-self-end">
                    Open <ChevronRight className="h-4 w-4" aria-hidden />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="border-t border-line [&>div]:border-t-0">
            <Pager page={page} pages={pages} size={filters.size} sizes={PAGE_SIZES} shown={rows.length} total={total} one="person leaving" many="people leaving" hint="Open a clearance to see every item" />
          </div>
        </div>
      )}
    </div>
  )
}

/** The five sign-offs as small bars: done, next and waiting. */
function Progress({ row: r }: { row: ClearanceRow }) {
  return (
    <span className="block min-w-0">
      <span className="flex items-baseline justify-between gap-3 text-xs">
        <span className="font-semibold text-ink">{r.signed.length} of {STEPS.length} signed</span>
        <span className="truncate text-muted">{r.next ? `Next: ${stepOf(r.next).team}` : "All done"}</span>
      </span>
      <span className="mt-2 flex gap-1" aria-label="Sign-offs" role="img">
        {STEPS.map((s) => {
          const done = r.signed.includes(s.key)
          const next = r.next === s.key
          return <span key={s.key} title={`${s.title}: ${done ? "signed" : next ? "next" : "waiting"}`} className={cn("h-1.5 flex-1 rounded-full", done ? (r.cleared ? "bg-emerald-500" : "bg-brand") : next ? "bg-amber-400" : "bg-line")} />
        })}
      </span>
    </span>
  )
}
