import Link from "next/link"
import { Plane, Receipt, ShieldCheck } from "lucide-react"
import { cn } from "@/lib/utils"

const PAGES = {
  requests: { path: "", label: "Travel requests", title: "Travel requests", about: "Ask to travel for work, and get it approved before the trip", icon: Plane },
  expenses: { path: "/expenses", label: "Travel expenses", title: "Travel expenses", about: "Claim what a trip cost, with receipts, for reimbursement", icon: Receipt },
  permissions: { path: "/permissions", label: "Permissions", title: "Permissions", about: "Who can add, approve and pay reimbursements", icon: ShieldCheck },
} as const
export type TravelPage = keyof typeof PAGES

/** The title of a Travel page, and the tabs to the others. Permissions is shown to HR only. */
export function TravelHeader({ orgSlug, page, counts, showPermissions = false }: { orgSlug: string; page: TravelPage; counts: Record<"requests" | "expenses", number>; showPermissions?: boolean }) {
  const tabs = (Object.keys(PAGES) as TravelPage[]).filter((k) => k !== "permissions" || showPermissions)
  const Icon = PAGES[page].icon
  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-ink text-white" aria-hidden>
          <Icon className="h-6 w-6" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-[13px] text-muted">Operations · Reimbursements</p>
          <h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">{PAGES[page].title}</h1>
          <p className="mt-0.5 text-[13px] text-muted">{PAGES[page].about}</p>
        </div>
      </div>
      <nav aria-label="Travel" className="relative max-w-full self-start overflow-x-auto rounded-2xl border border-line bg-white p-1 [scrollbar-width:none] lg:self-center">
        <ul className="flex">
          {tabs.map((k) => {
            const TabIcon = PAGES[k].icon
            const on = k === page
            return (
              <li key={k}>
                <Link
                  href={`/${orgSlug}/travel${PAGES[k].path}`}
                  aria-current={on ? "page" : undefined}
                  className={cn("flex items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2.5 text-sm font-semibold", on ? "bg-ink text-white" : "text-muted hover:bg-page hover:text-ink")}
                >
                  <TabIcon className="h-4 w-4" aria-hidden />
                  {PAGES[k].label}
                  {k !== "permissions" && <span className={cn("rounded-full px-1.5 text-xs leading-5 tabular-nums", on ? "bg-white/15 text-white" : "bg-page text-ink")}>{counts[k]}</span>}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>
    </div>
  )
}
