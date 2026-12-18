import Link from "next/link"
import { REQUEST_STATES, type RequestState } from "@/lib/request-state"
import { cn } from "@/lib/utils"

/** "Waiting for me 2", "Approved", "Rejected" above a table of requests. href already has a "?". */
export function FilterPills({ state, waiting, href }: { state: RequestState; waiting: number; href: string }) {
  return (
    <nav aria-label="Filter requests" className="p-4">
      <ul className="flex flex-wrap gap-2">
        {REQUEST_STATES.map((s) => (
          <li key={s.id}>
            <Link
              href={s.id === "waiting" ? href : `${href}&status=${s.id}`}
              aria-current={s.id === state ? "page" : undefined}
              className={cn("inline-flex h-9 items-center rounded-full border px-4 text-sm", s.id === state ? "border-ink bg-ink font-semibold text-white" : "border-gray-300 text-ink hover:bg-page")}
            >
              {s.label}
              {s.id === "waiting" && waiting > 0 && ` ${waiting}`}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
