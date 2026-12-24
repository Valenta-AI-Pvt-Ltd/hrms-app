import Link from "next/link"
import { DoorOpen, Network } from "lucide-react"
import { cn } from "@/lib/utils"

const PAGES = {
  allocations: { path: "", label: "Allocation logs", title: "Allocation logs", about: "Who is allocated to which service line and region, and since when", icon: Network },
  exits: { path: "/exit-interviews", label: "Exit interviews", title: "Exit interviews", about: "Feedback from people leaving, and the start of their clearance", icon: DoorOpen },
} as const
export type GeneralPage = keyof typeof PAGES

/** The title of a General page, and the tabs to the other one with their numbers. */
export function GeneralHeader({ orgSlug, page, counts }: { orgSlug: string; page: GeneralPage; counts: Record<GeneralPage, number> }) {
  const Tile = PAGES[page].icon
  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-ink text-white" aria-hidden><Tile className="h-6 w-6" /></span>
        <div className="min-w-0">
          <p className="text-[13px] text-muted">General</p>
          <h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">{PAGES[page].title}</h1>
          <p className="mt-0.5 text-[13px] text-muted">{PAGES[page].about}</p>
        </div>
      </div>
      <nav aria-label="General" className="relative max-w-full self-start overflow-x-auto rounded-2xl border border-line bg-white p-1 [scrollbar-width:none] lg:self-center">
        <ul className="flex">
          {(Object.keys(PAGES) as GeneralPage[]).map((k) => {
            const Icon = PAGES[k].icon
            return (
              <li key={k}>
                <Link
                  href={`/${orgSlug}/general${PAGES[k].path}`}
                  aria-current={k === page ? "page" : undefined}
                  className={cn("flex items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-semibold transition", k === page ? "bg-ink text-white" : "text-muted hover:bg-page hover:text-ink")}
                >
                  <Icon className="h-4 w-4" aria-hidden />
                  {PAGES[k].label}
                  <span className={cn("rounded-full px-1.5 text-xs leading-5 tabular-nums", k === page ? "bg-white/15 text-white" : "bg-page text-ink")}>{counts[k]}</span>
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>
    </div>
  )
}
