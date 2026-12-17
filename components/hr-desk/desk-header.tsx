import Link from "next/link"
import { cn } from "@/lib/utils"

const PAGES = {
  requests: { path: "", label: "Support requests", title: "HR support requests", about: "Questions and issues raised with HR, and how each was resolved" },
  clearance: { path: "/clearance", label: "Clearance", title: "Clearance", about: "Exit sign-offs for people leaving the organisation" },
  onboarding: { path: "/onboarding", label: "Onboarding checklist", title: "Onboarding checklist", about: "Every step for each new joiner, from paperwork to first-week goals" },
} as const
type DeskPage = keyof typeof PAGES

/** The title of an HR desk page, and the tabs to the others. */
export function DeskHeader({ orgSlug, page, counts }: { orgSlug: string; page: DeskPage; counts: Record<DeskPage, number> }) {
  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
      <div>
        <p className="text-[13px] text-muted">HR · People desk</p>
        <h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">{PAGES[page].title}</h1>
        <p className="mt-1 text-[13px] text-muted">{PAGES[page].about}</p>
      </div>
      <nav aria-label="HR desk" className="max-w-full self-start overflow-x-auto rounded-full border border-line bg-white p-1 [scrollbar-width:none] lg:self-center">
        <ul className="flex">
          {(Object.keys(PAGES) as DeskPage[]).map((k) => (
            <li key={k}>
              <Link
                href={`/${orgSlug}/hr-desk${PAGES[k].path}`}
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
