import { cn } from "@/lib/utils"
import { duration } from "@/lib/time-log"
import type { EntryRow } from "@/server/timesheets"
import { ProjectNoteLine } from "./project-note"

const th = "px-3 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-muted"

type Extra = { head: React.ReactNode; cell: (r: EntryRow) => React.ReactNode }

/** The work of one day. `first` and `last` add a column before and after, such as a tick or an edit button. */
export function EntriesTable({ rows, first, last }: { rows: EntryRow[]; first?: Extra; last?: Extra }) {
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[680px] text-sm print:min-w-0">
        <thead>
          <tr className="border-b border-line bg-page/60">
            {first && <th scope="col" className={cn(th, "pl-4 sm:pl-5")}>{first.head}</th>}
            <th scope="col" className={cn(th, !first && "pl-4 sm:pl-5")}>Client / project</th>
            <th scope="col" className={th}>Task</th>
            <th scope="col" className={th}>Type</th>
            <th scope="col" className={th}>From – to</th>
            <th scope="col" className={cn(th, "pr-4 text-right sm:pr-5")}>Hours</th>
            {last && <th scope="col" className={cn(th, "w-24")}>{last.head}</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={r.id}>
              {first && <td className="py-3.5 pl-4 pr-3 sm:pl-5">{first.cell(r)}</td>}
              <td className={cn("max-w-[14rem] px-3 py-3.5", !first && "pl-4 sm:pl-5")}>
                <span className="block break-words font-semibold text-ink">{r.client || r.project}</span>
                <span className="block break-words text-xs text-muted">{r.client ? r.project : "—"}</span>
                <ProjectNoteLine note={r.projectNote} />
              </td>
              <td className="max-w-[20rem] break-words px-3 py-3.5 text-ink">{r.task || "—"}</td>
              <td className="px-3 py-3.5">
                <span className={cn("whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold", r.billable ? "bg-brand-tint text-brand-dark" : "bg-page text-muted")}>
                  {r.billable ? "Billable" : "Non-billable"}
                </span>
              </td>
              <td className="whitespace-nowrap px-3 py-3.5 tabular-nums text-muted">{r.from ? `${r.from} – ${r.to}` : "—"}</td>
              <td className="px-3 py-3.5 pr-4 text-right font-semibold tabular-nums text-ink sm:pr-5">{duration(r.minutes)}</td>
              {last && <td className="px-3 py-3.5">{last.cell(r)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
