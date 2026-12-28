import Link from "next/link"
import { cn } from "@/lib/utils"

const PAGES = {
  requests: { path: "", label: "Travel requests", title: "Travel requests", about: "Ask to travel for work, and get it approved before the trip" },
  expenses: { path: "/expenses", label: "Travel expenses", title: "Travel expenses", about: "Claim what a trip cost, with receipts, for reimbursement" },
} as const
export type TravelPage = keyof typeof PAGES

/** The title of a Travel page, and the tabs to the others. */
export function TravelHeader({ orgSlug, page, counts }: { orgSlug: string; page: TravelPage; counts: Record<"requests" | "expenses", number> }) {
  const tabs = Object.keys(PAGES) as TravelPage[]
  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
      <div>
        <p className="text-[13px] text-muted">Operations · Reimbursements</p>
        <h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">{PAGES[page].title}</h1>
        <p className="mt-1 text-[13px] text-muted">{PAGES[page].about}</p>
      </div>
      <nav aria-label="Travel" className="max-w-full self-start overflow-x-auto rounded-full border border-line bg-white p-1 [scrollbar-width:none] lg:self-center">
        <ul className="flex">
          {tabs.map((k) => (
            <li key={k}>
              <Link
                href={`/${orgSlug}/travel${PAGES[k].path}`}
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
