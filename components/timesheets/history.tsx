import type { SheetEvent } from "@/server/timesheets"

const WORDS: Record<string, string> = { submitted: "Submitted", approved: "Approved", sent_back: "Sent back" }

/** What happened to a timesheet, newest first. */
export function History({ events }: { events: SheetEvent[] }) {
  return (
    <section aria-label="History">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">History</h3>
      <ol className="mt-2 space-y-2.5 text-sm">
        {events.map((e) => (
          <li key={e.id}>
            <span className="font-semibold text-ink">{WORDS[e.action] ?? e.action}</span> <span className="text-muted">by {e.by}, {e.at}</span>
            {e.note && <span className="block break-words text-ink">{e.note}</span>}
          </li>
        ))}
      </ol>
    </section>
  )
}
