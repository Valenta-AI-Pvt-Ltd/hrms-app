import { Clock3, Coffee } from "lucide-react"
import { cn } from "@/lib/utils"
import { BREAK, duration } from "@/lib/time-log"
import type { EntryRow } from "@/server/timesheets"
import { ProjectNoteLine } from "./project-note"

const th = "whitespace-nowrap px-3 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-muted"

type Extra = { head: React.ReactNode; cell: (r: EntryRow) => React.ReactNode }

/** The work of one day. `first` and `last` add a column before and after, such as a tick or an edit button. */
export function EntriesTable({ rows, first, last }: { rows: EntryRow[]; first?: Extra; last?: Extra }) {
  return (
    <div className="@container">
      {/* Narrow boxes: one card per entry */}
      <ul className="divide-y divide-line @xl:hidden print:hidden">
        {rows.map((r) => (
          <li key={r.id} className="flex gap-3 px-4 py-3.5">
            {first && <span className="pt-2.5">{first.cell(r)}</span>}
            <Mark r={r} />
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <Name r={r} />
                <span className="text-base font-semibold tabular-nums text-ink">{duration(r.minutes)}</span>
              </div>
              {r.task && r.project !== BREAK && <p className="mt-1 break-words text-sm text-ink">{r.task}</p>}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Type r={r} />
                {r.from && <Span r={r} />}
                {last && <span className="ml-auto">{last.cell(r)}</span>}
              </div>
            </div>
          </li>
        ))}
      </ul>

      <div className="relative hidden overflow-x-auto @xl:block print:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line bg-page/60">
              {first && <th scope="col" className={cn(th, "pl-4 sm:pl-5")}>{first.head}</th>}
              <th scope="col" className={cn(th, !first && "pl-4 sm:pl-5")}>Client / project</th>
              <th scope="col" className={th}>Task</th>
              <th scope="col" className={th}>Type</th>
              <th scope="col" className={cn(th, "hidden @4xl:table-cell")}>From – to</th>
              <th scope="col" className={cn(th, "pr-4 text-right sm:pr-5")}>Hours</th>
              {last && <th scope="col" className={cn(th, "w-20")}>{last.head}</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.id} className="transition-colors hover:bg-page/50">
                {first && <td className="py-3.5 pl-4 pr-3 sm:pl-5">{first.cell(r)}</td>}
                <td className={cn("min-w-[11rem] max-w-[16rem] px-3 py-3.5", !first && "pl-4 sm:pl-5")}>
                  <div className="flex items-start gap-3">
                    <Mark r={r} />
                    <Name r={r} />
                  </div>
                </td>
                <td className="max-w-[20rem] break-words px-3 py-3.5 text-ink">{r.task && r.project !== BREAK ? r.task : <span className="text-muted">—</span>}</td>
                <td className="px-3 py-3.5"><Type r={r} /></td>
                <td className="hidden whitespace-nowrap px-3 py-3.5 @4xl:table-cell"><Span r={r} /></td>
                <td className="whitespace-nowrap px-3 py-3.5 pr-4 text-right sm:pr-5">
                  <span className="inline-block rounded-lg bg-page px-2.5 py-1 font-semibold tabular-nums text-ink">{duration(r.minutes)}</span>
                  {r.from && <span className="mt-1 block text-[11px] tabular-nums text-muted @4xl:hidden">{r.from} – {r.to}</span>}
                </td>
                {last && <td className="py-3.5 pl-1 pr-3 sm:pr-4">{last.cell(r)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/** A small square with the first letter of the client or project, or a cup for a break. */
function Mark({ r }: { r: EntryRow }) {
  if (r.project === BREAK) {
    return <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700" aria-hidden><Coffee className="h-4 w-4" /></span>
  }
  return (
    <span className={cn("flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl text-sm font-bold", r.billable ? "bg-brand-tint text-brand-dark" : "bg-page text-muted")} aria-hidden>
      {(r.client || r.project).trim().charAt(0).toUpperCase() || "?"}
    </span>
  )
}

function Name({ r }: { r: EntryRow }) {
  if (r.project === BREAK) {
    return (
      <span className="min-w-0">
        <span className="block font-semibold text-ink">Break</span>
        <span className="block break-words text-xs text-muted">{r.task || "Not counted as work"}</span>
      </span>
    )
  }
  return (
    <span className="min-w-0">
      <span className="block break-words font-semibold text-ink">{r.client || r.project}</span>
      {r.client && <span className="block break-words text-xs text-muted">{r.project}</span>}
      <ProjectNoteLine note={r.projectNote} />
    </span>
  )
}

function Type({ r }: { r: EntryRow }) {
  if (r.project === BREAK) return <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800"><span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden />Break</span>
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold", r.billable ? "bg-brand-tint text-brand-dark" : "bg-page text-muted")}>
      <span className={cn("h-1.5 w-1.5 rounded-full", r.billable ? "bg-brand" : "bg-gray-400")} aria-hidden />
      {r.billable ? "Billable" : "Non-billable"}
    </span>
  )
}

function Span({ r }: { r: EntryRow }) {
  if (!r.from) return <span className="text-muted">—</span>
  return (
    <span className="inline-flex items-center gap-1.5 text-sm tabular-nums text-muted">
      <Clock3 className="h-3.5 w-3.5" aria-hidden />
      {r.from} – {r.to}
    </span>
  )
}
