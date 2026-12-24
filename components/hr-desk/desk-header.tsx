import Link from "next/link"
import { ClipboardList, Headset, LogOut } from "lucide-react"
import { cn } from "@/lib/utils"

const PAGES = {
  requests: { path: "", label: "Support requests", title: "HR support requests", about: "Questions and issues raised with HR, and how each was resolved", icon: Headset },
  clearance: { path: "/clearance", label: "Clearance", title: "Clearance", about: "Exit sign-offs for people leaving the organisation", icon: LogOut },
  onboarding: { path: "/onboarding", label: "Onboarding checklist", title: "Onboarding checklist", about: "Every step for each new joiner, from paperwork to first-week goals", icon: ClipboardList },
} as const
type DeskPage = keyof typeof PAGES

/** The title of an HR desk page, and the tabs to the others. */
export function DeskHeader({ orgSlug, page, counts }: { orgSlug: string; page: DeskPage; counts: Record<DeskPage, number> }) {
  const Icon = PAGES[page].icon
  return (
    <div className="flex flex-col gap-4 2xl:flex-row 2xl:items-center 2xl:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-ink text-white" aria-hidden>
          <Icon className="h-6 w-6" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-[13px] text-muted">HR · People desk</p>
          <h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">{PAGES[page].title}</h1>
          <p className="mt-0.5 text-[13px] text-muted">{PAGES[page].about}</p>
        </div>
      </div>
      <nav aria-label="HR desk" className="relative max-w-full self-start overflow-x-auto rounded-2xl border border-line bg-white p-1 [scrollbar-width:none] 2xl:self-center">
        <ul className="flex">
          {(Object.keys(PAGES) as DeskPage[]).map((k) => {
            const TabIcon = PAGES[k].icon
            return (
            <li key={k}>
              <Link
                href={`/${orgSlug}/hr-desk${PAGES[k].path}`}
                aria-current={k === page ? "page" : undefined}
                className={cn("flex items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2.5 text-sm font-semibold", k === page ? "bg-ink text-white" : "text-muted hover:bg-page hover:text-ink")}
              >
                <TabIcon className="h-4 w-4" aria-hidden />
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
