import { Check, Info, Minus, ShieldCheck } from "lucide-react"
import { APPROVAL_RULES, TRAVEL_ROLES, TRAVEL_ROLE_LABEL, type TravelAccessRow } from "@/lib/travel"

/**
 * The role × action grid, shown as a read-only reference of how travel approvals actually work.
 * Approvals are driven by the workspace's reporting lines (the same routing leave and timesheets use),
 * so this grid is a guide rather than an editable policy: nothing here is saved or enforced on its own.
 */
export function TravelPermissions({ rows }: { rows: TravelAccessRow[] }) {
  return (
    <div className="space-y-4">
      {/* What this page is */}
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-4 sm:flex-row sm:items-center">
        <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-brand-tint text-brand" aria-hidden><ShieldCheck className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold text-ink">How travel requests and claims are approved</p>
          <p className="text-[13px] text-muted">A reference by role. Approvals follow the reporting lines, the same way leave and timesheets do.</p>
        </div>
      </div>

      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5"><Mark on /> Allowed</span>
        <span className="inline-flex items-center gap-1.5"><Mark on={false} /> Not allowed</span>
        <span>A small note under a tick narrows it, for example <b className="font-semibold text-ink">own</b> or <b className="font-semibold text-ink">reportees</b></span>
      </p>

      {/* Wide boxes: the grid, fitted to the box */}
      <div className="hidden overflow-hidden rounded-2xl border border-line bg-white md:block">
        <table className="w-full table-fixed text-left text-sm">
          <caption className="sr-only">Who can do what in Travel</caption>
          <thead className="border-b border-line bg-page/50">
            <tr>
              <th scope="col" className="w-[36%] px-4 py-3 align-bottom text-[11px] font-semibold uppercase tracking-wide text-muted lg:px-5">Action</th>
              {TRAVEL_ROLES.map((r) => (
                <th key={r} scope="col" className="px-2 py-3 text-center align-bottom font-normal">
                  <span className="block text-xs font-semibold leading-tight text-ink">{TRAVEL_ROLE_LABEL[r].label}</span>
                  <span className="mt-0.5 block text-[11px] leading-tight text-muted">{TRAVEL_ROLE_LABEL[r].note}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((row) => (
              <tr key={row.action} className="transition hover:bg-page/40">
                <th scope="row" className="px-4 py-3 text-left font-normal lg:px-5">
                  <span className="block font-semibold text-ink">{row.action}</span>
                  <span className="block text-xs text-muted">{row.note}</span>
                </th>
                {TRAVEL_ROLES.map((r) => {
                  const { on, note } = row.cells[r]
                  return (
                    <td key={r} className="px-2 py-3 text-center">
                      <span role="img" aria-label={`${TRAVEL_ROLE_LABEL[r].label}: ${on ? "allowed" : "not allowed"}`} className="inline-flex"><Mark on={on} /></span>
                      {on && note && <span className="mt-0.5 block text-[10px] font-medium text-muted">{note}</span>}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Narrow boxes: one card per action, with the roles that may do it */}
      <ul className="space-y-2.5 md:hidden">
        {rows.map((row) => (
          <li key={row.action} className="rounded-2xl border border-line bg-white p-4">
            <p className="font-semibold text-ink">{row.action}</p>
            <p className="text-xs text-muted">{row.note}</p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {TRAVEL_ROLES.map((r) => {
                const { on, note } = row.cells[r]
                return (
                  <span key={r} className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${on ? "bg-emerald-50 text-emerald-800" : "bg-page text-muted"}`}>
                    {on ? <Check className="h-3 w-3" strokeWidth={3} aria-hidden /> : <Minus className="h-3 w-3" aria-hidden />}
                    {TRAVEL_ROLE_LABEL[r].label}
                    {on && note && <span className="font-normal">· {note}</span>}
                  </span>
                )
              })}
            </div>
          </li>
        ))}
      </ul>

      <section aria-labelledby="approval-rules" className="pt-2">
        <h2 id="approval-rules" className="flex items-center gap-2 text-[15px] font-semibold text-ink">
          Approval rules
          <span className="rounded-full bg-page px-2.5 py-0.5 text-xs font-semibold tabular-nums text-muted">{APPROVAL_RULES.length}</span>
        </h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {APPROVAL_RULES.map((rule) => (
            <div key={rule.title} className="flex gap-3 rounded-2xl border border-line bg-white p-4">
              <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-brand-tint text-brand" aria-hidden><Info className="h-4 w-4" /></span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink">{rule.title}</p>
                <p className="mt-0.5 text-[13px] leading-relaxed text-muted">{rule.body}</p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}

/** Read only: a green tick or a quiet dash, so nothing looks like a box to click. */
function Mark({ on }: { on: boolean }) {
  return on ? (
    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-50 text-emerald-600" aria-hidden><Check className="h-3.5 w-3.5" strokeWidth={3} /></span>
  ) : (
    <span className="flex h-6 w-6 items-center justify-center text-gray-300" aria-hidden><Minus className="h-4 w-4" /></span>
  )
}
