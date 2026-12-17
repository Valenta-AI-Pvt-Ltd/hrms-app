"use client"

import { Fragment } from "react"
import { useDecide } from "@/components/leave/decide"
import { StatusChip } from "@/components/leave/status-chip"
import { PersonCell } from "@/components/leave/team-requests"
import { cn } from "@/lib/utils"
import { answerCompOff } from "@/server/actions/leave-extra"
import type { CreditRow } from "@/server/leave-credits"

const COLUMNS = ["Employee", "Worked on", "Expires", "Credited", "Taken", "Balance", "Reason", "Action"]
const td = "px-4 py-3 align-top first:pl-5 last:pr-5"

export function CompOffTable({ rows, orgSlug }: { rows: CreditRow[]; orgSlug: string }) {
  const decide = useDecide((id, reject) => answerCompOff(orgSlug, id, reject))
  return (
    <section aria-label="Comp off requests" className="overflow-hidden rounded-2xl border border-line bg-white">
      {decide.message}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[980px] text-sm">
          <thead>
            <tr className="border-b border-line bg-page text-left text-xs uppercase tracking-wide text-muted">
              {COLUMNS.map((h) => (
                <th key={h} scope="col" className="px-4 py-3 font-semibold first:pl-5 last:pr-5">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={COLUMNS.length} className="px-6 py-14 text-center">
                  <p className="font-semibold text-ink">No comp off requests from your team</p>
                  <p className="mt-1 text-sm text-muted">When a reportee asks for comp off, it shows here for you to approve.</p>
                </td>
              </tr>
            )}
            {rows.map((r) => {
              const asked = { id: r.id, name: r.person.name, what: "comp off" }
              const given = r.status === "APPROVED"
              return (
                <Fragment key={r.id}>
                  <tr className="border-t border-line first:border-t-0">
                    <td className={td}>
                      <PersonCell person={r.person} />
                    </td>
                    <td className={td}>
                      <p className="whitespace-nowrap text-ink">{r.workedOn}</p>
                      {r.note && <p className="text-xs font-semibold text-amber-800">{r.note}</p>}
                    </td>
                    <td className={cn(td, "whitespace-nowrap", r.expired ? "text-red-700" : "text-ink")}>{r.validUntil}</td>
                    <td className={cn(td, "tabular-nums text-ink")}>{given ? r.days : `${r.days} asked`}</td>
                    <td className={cn(td, "tabular-nums text-ink")}>{given ? r.taken : "–"}</td>
                    <td className={cn(td, "tabular-nums text-ink")}>{given ? r.left : "–"}</td>
                    <td className={cn(td, "max-w-56 break-words text-muted")}>{r.reason}</td>
                    <td className={td}>
                      {r.canDecide ? (
                        decide.buttons(asked, r.workedOn)
                      ) : (
                        <>
                          <StatusChip status={r.status} />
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
