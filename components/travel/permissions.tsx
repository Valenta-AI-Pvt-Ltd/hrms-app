import { Check, Minus } from "lucide-react"
import { APPROVAL_RULES, TRAVEL_ROLES, TRAVEL_ROLE_LABEL, type TravelAccessRow, type TravelRole } from "@/lib/travel"

/**
 * The role × action grid, shown as a read-only reference of how travel approvals actually work.
 * Approvals are driven by the workspace's reporting lines (the same routing leave and timesheets use),
 * so this grid is a guide rather than an editable policy: nothing here is saved or enforced on its own.
 */
export function TravelPermissions({ rows }: { rows: TravelAccessRow[] }) {
  return (
    <div className="space-y-6">
      <p className="text-[13px] text-muted">
        How travel requests and claims are approved, by role. This is a reference: approvals follow the
        workspace&apos;s reporting lines, the same way leave and timesheets do.
      </p>
      <div className="overflow-x-auto rounded-2xl border border-line bg-white">
        <table className="w-full min-w-[46rem] border-collapse text-sm">
          <thead>
            <tr className="border-b border-line">
              <th scope="col" className="px-4 py-3 text-left font-semibold text-ink">What a person can do</th>
              {TRAVEL_ROLES.map((r) => (
                <th key={r} scope="col" className="px-3 py-3 text-center font-semibold text-ink">
                  {TRAVEL_ROLE_LABEL[r].label}
                  <span className="block text-[11px] font-normal text-muted">{TRAVEL_ROLE_LABEL[r].note}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.action} className="border-b border-line last:border-0">
                <th scope="row" className="px-4 py-3 text-left align-top font-medium text-ink">
                  {row.action}
                  <span className="block text-[12px] font-normal text-muted">{row.note}</span>
                </th>
                {TRAVEL_ROLES.map((r) => {
                  const on = row.cells[r].on
                  const note = row.cells[r].note
                  return (
                    <td key={r} className="px-3 py-3 text-center align-top">
                      <span
                        role="img"
                        aria-label={`${row.action} — ${TRAVEL_ROLE_LABEL[r as TravelRole].label}: ${on ? "allowed" : "not allowed"}`}
                        className={`inline-flex h-7 w-7 items-center justify-center rounded-full ${on ? "bg-brand text-white" : "bg-page text-gray-400"}`}
                      >
                        {on ? <Check className="h-4 w-4" aria-hidden /> : <Minus className="h-4 w-4" aria-hidden />}
                      </span>
                      {on && note && <span className="mt-1 block text-[11px] text-muted">{note}</span>}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <section aria-labelledby="approval-rules">
        <h2 id="approval-rules" className="text-sm font-semibold text-ink">Approval rules</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {APPROVAL_RULES.map((rule) => (
            <div key={rule.title} className="rounded-2xl border border-line bg-white p-4">
              <p className="text-sm font-semibold text-ink">{rule.title}</p>
              <p className="mt-1 text-[13px] text-muted">{rule.body}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
