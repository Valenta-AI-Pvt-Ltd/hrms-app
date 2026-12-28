import Link from "next/link"
import { BookOpen, Inbox, LifeBuoy, MessageCircleQuestion, Settings2, Ticket } from "lucide-react"
import { cn } from "@/lib/utils"

const PAGES = {
  askus: { path: "", label: "Ask Us", hr: false, icon: MessageCircleQuestion },
  requests: { path: "/requests", label: "My Requests", hr: false, icon: Inbox },
  faq: { path: "/faq", label: "FAQ", hr: false, icon: BookOpen },
  tickets: { path: "/tickets", label: "All tickets", hr: true, icon: Ticket },
  manage: { path: "/manage", label: "Manage", hr: true, icon: Settings2 },
} as const
export type CasesPage = keyof typeof PAGES

/** The Help desk header with the Ask Us / My Requests / FAQ tabs, plus the HR-only tabs. */
export function CasesTabs({ orgSlug, page, isHr }: { orgSlug: string; page: CasesPage; isHr: boolean }) {
  const tabs = (Object.keys(PAGES) as CasesPage[]).filter((k) => isHr || !PAGES[k].hr)
  return (
    <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-ink text-white" aria-hidden><LifeBuoy className="h-6 w-6" /></span>
        <div className="min-w-0">
          <p className="text-[13px] text-muted">Support</p>
          <h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">Help desk</h1>
          <p className="mt-0.5 text-[13px] text-muted">Ask a question, raise a request, and find answers.</p>
        </div>
      </div>
      <nav aria-label="Help desk" className="relative max-w-full self-start overflow-x-auto rounded-2xl border border-line bg-white p-1 [scrollbar-width:none] xl:self-center">
        <ul className="flex">
          {tabs.map((k) => {
            const Icon = PAGES[k].icon
            return (
              <li key={k}>
                <Link
                  href={`/${orgSlug}/helpdesk${PAGES[k].path}`}
                  aria-current={k === page ? "page" : undefined}
                  className={cn("flex items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2.5 text-sm font-semibold transition", k === page ? "bg-ink text-white" : "text-muted hover:bg-page hover:text-ink")}
                >
                  <Icon className="h-4 w-4" aria-hidden />
                  {PAGES[k].label}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>
    </div>
  )
}
