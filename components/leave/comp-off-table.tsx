"use client"

import { Fragment } from "react"
import { useDecide } from "@/components/leave/decide"
import { StatusChip } from "@/components/leave/status-chip"
import { PersonCell } from "@/components/leave/team-requests"
import { CalendarCheck2, AlertTriangle, Hourglass } from "lucide-react"
import { cn } from "@/lib/utils"
import { answerCompOff } from "@/server/actions/leave-extra"
import type { CreditRow } from "@/server/leave-credits"

// Fits the page without sideways scrolling: dates and days share a column, less on small screens
const COLUMNS = [
  { label: "Employee", cls: "" },
  { label: "Worked on", cls: "" },
  { label: "Days", cls: "hidden sm:table-cell" },
  { label: "Reason", cls: "hidden lg:table-cell" },
  { label: "Action", cls: "hidden text-right sm:table-cell" },
]
const td = "px-3 py-3.5 align-top first:pl-5 last:pr-5 sm:px-4"

function Days({ r }: { r: CreditRow }) {
  if (r.status !== "APPROVED")
    return <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-200"><Hourglass className="h-3 w-3" aria-hidden />{r.days} asked</span>
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 text-xs">
      <span className="rounded-full bg-brand-tint px-2 py-0.5 font-semibold text-brand">{r.days} credited</span>
      <span className="text-muted">{r.taken} taken</span>
      <span className="font-semibold text-ink">{r.left} left</span>
    </span>
  )
}

export function CompOffTable({ rows, orgSlug }: { rows: CreditRow[]; orgSlug: string }) {
  const decide = useDecide((id, reject) => answerCompOff(orgSlug, id, reject))
  return (
    <section aria-label="Comp off requests" className="overflow-hidden rounded-2xl border border-line bg-white">
      {decide.message}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line bg-page/60 text-left text-xs uppercase tracking-wide text-muted">
              {COLUMNS.map((h) => (
                <th key={h.label} scope="col" className={cn("px-3 py-3 font-semibold first:pl-5 last:pr-5 sm:px-4", h.cls)}>
                  {h.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={COLUMNS.length} className="px-6 py-14 text-center">
                  <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-page text-muted"><CalendarCheck2 className="h-6 w-6" aria-hidden /></span>
                  <p className="font-semibold text-ink">No comp off requests from your team</p>
                  <p className="mt-1 text-sm text-muted">When a reportee asks for comp off, it shows here for you to approve.</p>
                </td>
              </tr>
            )}
            {rows.map((r) => {
              const asked = { id: r.id, name: r.person.name, what: "comp off" }
              return (
                <Fragment key={r.id}>
                  <tr className="border-t border-line first:border-t-0">
                    <td className={td}>
                      <PersonCell person={r.person} />
                      {r.reason && <p className="mt-2 max-w-xs break-words rounded-lg bg-page/70 px-2.5 py-1.5 text-xs text-muted lg:hidden">{r.reason}</p>}
                    </td>
                    <td className={td}>
                      <p className="flex items-center gap-1.5 whitespace-nowrap font-medium text-ink"><CalendarCheck2 className="h-4 w-4 text-muted" aria-hidden />{r.workedOn}</p>
                      <p className={cn("mt-1 whitespace-nowrap text-xs", r.expired ? "font-semibold text-red-700" : "text-muted")}>{r.expired ? "Expired" : "Use by"} {r.validUntil}</p>
                      {r.note && <p className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-amber-50 px-1.5 py-0.5 text-xs font-semibold text-amber-800"><AlertTriangle className="h-3 w-3" aria-hidden />{r.note}</p>}
                      <div className="mt-2 sm:hidden"><Days r={r} /></div>
                      <div className="mt-3 sm:hidden [&_.flex]:justify-start">
                      {r.canDecide ? (
                        decide.buttons(asked, r.workedOn)
                      ) : (
                        <>
                          <div className="flex justify-end"><StatusChip status={r.status} /></div>
                          {r.by && <p className="mt-1 text-xs text-muted">by {r.by}</p>}
                          {r.answer && <p className="max-w-56 break-words text-xs text-muted">Reason: {r.answer}</p>}
                        </>
                      )}
                      </div>
                    </td>
                    <td className={cn(td, "hidden sm:table-cell")}><Days r={r} /></td>
                    <td className={cn(td, "hidden max-w-64 break-words text-muted lg:table-cell")}>{r.reason}</td>
                    <td className={cn(td, "hidden text-right sm:table-cell [&>div]:flex-wrap [&>div]:justify-end")}>
                      {r.canDecide ? (
                        decide.buttons(asked, r.workedOn)
                      ) : (
                        <>
                          <div className="flex justify-end"><StatusChip status={r.status} /></div>
                          {r.by && <p className="mt-1 text-xs text-muted">by {r.by}</p>}
                          {r.answer && <p className="max-w-56 break-words text-xs text-muted">Reason: {r.answer}</p>}
                        </>
                      )}
                    </td>
                  </tr>
                  {r.canDecide && decide.reasonRow(asked, COLUMNS.length)}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}
