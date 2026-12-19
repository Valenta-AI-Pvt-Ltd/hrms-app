import Link from "next/link"
import { cn } from "@/lib/utils"

const PAGES = {
  allocations: { path: "", label: "Allocation logs", title: "Allocation logs", about: "Who is allocated to which service line and region, and since when" },
  exits: { path: "/exit-interviews", label: "Exit interviews", title: "Exit interviews", about: "Feedback from people leaving, and the start of their clearance" },
} as const
export type GeneralPage = keyof typeof PAGES

/** The title of a General page, and the tabs to the other one with their numbers. */
export function GeneralHeader({ orgSlug, page, counts }: { orgSlug: string; page: GeneralPage; counts: Record<GeneralPage, number> }) {
  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
      <div>
        <p className="text-[13px] text-muted">General</p>
        <h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">{PAGES[page].title}</h1>
        <p className="mt-1 text-[13px] text-muted">{PAGES[page].about}</p>
      </div>
      <nav aria-label="General" className="max-w-full self-start overflow-x-auto rounded-full border border-line bg-white p-1 [scrollbar-width:none] lg:self-center">
        <ul className="flex">
          {(Object.keys(PAGES) as GeneralPage[]).map((k) => (
            <li key={k}>
              <Link
                href={`/${orgSlug}/general${PAGES[k].path}`}
                aria-current={k === page ? "page" : undefined}
                className={cn("flex items-center gap-2 whitespace-nowrap rounded-full px-4 py-2.5 text-sm font-semibold", k === page ? "bg-ink text-white" : "text-muted hover:text-ink")}
              >
                {PAGES[k].label}
                <span className={cn("rounded-full px-1.5 text-xs leading-5 tabular-nums", k === page ? "bg-brand text-white" : "bg-page text-ink")}>{counts[k]}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
