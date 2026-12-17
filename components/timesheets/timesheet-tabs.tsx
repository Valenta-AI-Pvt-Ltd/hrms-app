import Link from "next/link"
import { Briefcase, CalendarClock, FolderKanban, Sheet, Timer } from "lucide-react"
import { cn } from "@/lib/utils"

// "approvals" is opened with the switch at the top, not from these tabs
export type TimesheetTab = "approvals" | "logs" | "timesheet" | "jobs" | "projects" | "schedule"

const TABS: { id: TimesheetTab; label: string; icon: typeof Timer; preview?: boolean }[] = [
  { id: "timesheet", label: "Timesheet", icon: Sheet },
  { id: "logs", label: "Time logs", icon: Timer },
  { id: "jobs", label: "Jobs", icon: Briefcase },
  { id: "projects", label: "Projects", icon: FolderKanban, preview: true },
  { id: "schedule", label: "Schedule", icon: CalendarClock, preview: true },
]

/** Underlined tabs across the top of the Timesheets section; scrolls sideways on phones. */
export function TimesheetTabs({ active, hrefOf }: { active: TimesheetTab; hrefOf: (t: TimesheetTab) => string }) {
  return (
    <nav aria-label="Timesheets sections" className="-mx-4 overflow-x-auto overflow-y-hidden border-b border-line px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
      <ul className="flex min-w-max gap-1">
        {TABS.map(({ id, label, icon: Icon, preview }) => {
          const on = id === active
          return (
            <li key={id}>
              <Link
                href={hrefOf(id)}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "relative inline-flex h-11 items-center gap-2 px-3 text-sm",
                  on ? "font-semibold text-ink" : "font-medium text-muted hover:text-ink"
                )}
              >
                <Icon className={cn("h-4 w-4", on ? "text-brand" : "")} aria-hidden />
                {label}
                {preview && <span className="rounded bg-page px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted">Preview</span>}
                {on && <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-brand" aria-hidden />}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
