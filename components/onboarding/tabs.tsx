import Link from "next/link"
import { ClipboardList, FileInput, Shuffle, ShieldCheck, UserPlus } from "lucide-react"
import { cn } from "@/lib/utils"

const PAGES = {
  candidates: { path: "", label: "Candidates", icon: UserPlus },
  form: { path: "/form", label: "Candidate form", icon: FileInput },
  "field-map": { path: "/field-map", label: "Field map", icon: Shuffle },
  access: { path: "/access", label: "Access & visibility", icon: ShieldCheck },
} as const
export type OnboardingPage = keyof typeof PAGES

/** The Onboarding header with its four tabs. */
export function OnboardingTabs({ orgSlug, page }: { orgSlug: string; page: OnboardingPage }) {
  return (
    <div className="flex flex-col gap-4 2xl:flex-row 2xl:items-center 2xl:justify-between">
      <div className="flex items-start gap-3.5">
        <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-ink text-white" aria-hidden><ClipboardList className="h-6 w-6" /></span>
        <div className="min-w-0">
          <p className="text-[13px] text-muted">Operations · HR</p>
          <h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">Onboarding</h1>
          <p className="mt-0.5 text-[13px] text-muted">Send the pre-onboarding link, review what joiners send, and turn them into employees</p>
        </div>
      </div>
      <nav aria-label="Onboarding" className="max-w-full self-start overflow-x-auto rounded-2xl border border-line bg-white p-1 [scrollbar-width:none] 2xl:self-center">
        <ul className="flex">
          {(Object.keys(PAGES) as OnboardingPage[]).map((k) => {
            const Icon = PAGES[k].icon
            return (
              <li key={k}>
                <Link
                  href={`/${orgSlug}/onboarding${PAGES[k].path}`}
                  aria-current={k === page ? "page" : undefined}
                  className={cn("flex items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-[13px] font-semibold", k === page ? "bg-ink text-white" : "text-muted hover:bg-page hover:text-ink")}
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
