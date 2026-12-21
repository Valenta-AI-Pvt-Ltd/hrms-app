import Link from "next/link"
import { cn } from "@/lib/utils"

const PAGES = {
  askus: { path: "", label: "Ask Us", hr: false },
  requests: { path: "/requests", label: "My Requests", hr: false },
  faq: { path: "/faq", label: "FAQ", hr: false },
  tickets: { path: "/tickets", label: "All tickets", hr: true },
  manage: { path: "/manage", label: "Manage", hr: true },
} as const
export type CasesPage = keyof typeof PAGES

/** The Help desk header with the Ask Us / My Requests / FAQ tabs, plus the HR-only tabs. */
export function CasesTabs({ orgSlug, page, isHr }: { orgSlug: string; page: CasesPage; isHr: boolean }) {
  const tabs = (Object.keys(PAGES) as CasesPage[]).filter((k) => isHr || !PAGES[k].hr)
  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
      <div>
        <h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">Help desk</h1>
        <p className="mt-1 text-[13px] text-muted">Ask a question, raise a request, and find answers.</p>
      </div>
      <nav aria-label="Help desk" className="max-w-full self-start overflow-x-auto rounded-full border border-line bg-white p-1 [scrollbar-width:none] lg:self-center">
        <ul className="flex">
          {tabs.map((k) => (
            <li key={k}>
              <Link
                href={`/${orgSlug}/helpdesk${PAGES[k].path}`}
                aria-current={k === page ? "page" : undefined}
                className={cn("flex items-center gap-2 whitespace-nowrap rounded-full px-4 py-2.5 text-sm font-semibold", k === page ? "bg-ink text-white" : "text-muted hover:text-ink")}
              >
                {PAGES[k].label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
