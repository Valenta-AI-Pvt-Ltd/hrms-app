"use client"

import Link from "next/link"
import { useDisplay } from "@/components/display-provider"
import { plainBtn } from "@/components/it-assets/panel"
import { rupees } from "@/lib/payroll/format"
import { cn } from "@/lib/utils"
import type { Leavers } from "@/server/payroll/settlements"
import { ListFilter } from "./claims-admin"

export const SETTLEMENT_STATE: Record<string, [string, string]> = {
  REVIEW: ["Calculated", "bg-brand-tint text-brand-dark"], SUBMITTED: ["Waits for approval", "bg-amber-100 text-amber-900"], APPROVED: ["Approved", "bg-brand-tint text-brand-dark"],
  LOCKED: ["Final", "bg-emerald-100 text-emerald-900"], PAID: ["Paid", "bg-emerald-100 text-emerald-900"],
}
export const CLEARANCE = { None: "No clearance started", Open: "Finance has not signed the clearance", Signed: "Finance has signed the clearance" }

export function LeaverList({ orgSlug, rows, show, q, today }: { orgSlug: string; rows: Leavers; show: string; q: string; today: string }) {
  const on = useDisplay()
  return (
    <div className="space-y-3">
      <ListFilter path={`/${orgSlug}/payroll/leavers`} show={show} q={q} tabs={[["OPEN", "To settle"], ["DONE", "Settled"]]} />
      <ul className="divide-y divide-line rounded-2xl border border-line bg-white text-sm">
        {rows.map((r) => {
          const state = r.state ? SETTLEMENT_STATE[r.state] : undefined, late = show === "OPEN" && !!r.due && r.due < today
          return (
            <li key={r.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 p-4">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 font-semibold text-ink">{r.name} <span className="font-normal text-muted">{r.code}{r.department ? `, ${r.department}` : ""}</span><span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", state?.[1] ?? "bg-page text-muted")}>{state?.[0] ?? "Not started"}</span></p>
                <p className="text-muted">Last day {on.day(r.lastDay)}{r.due && show === "OPEN" && <>, <span className={late ? "font-semibold text-red-700" : ""}>{late ? "was due" : "due"} on {on.day(r.due)}</span></>}</p>
                <p className="text-muted">{CLEARANCE[r.clearance]}</p>
              </div>
              <div className="flex items-center gap-3">{r.net && <span className="font-semibold tabular-nums text-ink">{rupees(r.net)}</span>}<Link href={`/${orgSlug}/payroll/leavers/${r.id}`} className={plainBtn} aria-label={`Open the final settlement of ${r.name}`}>Open</Link></div>
            </li>
          )
        })}
        {!rows.length && <li className="px-4 py-12 text-center text-muted">{q ? "Nothing found. Change the search." : show === "OPEN" ? "Nobody waits for a final settlement. People appear here when their last day is set." : "Nothing here yet."}</li>}
      </ul>
    </div>
  )
}
