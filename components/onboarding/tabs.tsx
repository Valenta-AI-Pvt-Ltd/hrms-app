import Link from "next/link"
import { cn } from "@/lib/utils"

const PAGES = {
  candidates: { path: "", label: "Candidates" },
  form: { path: "/form", label: "Candidate form" },
  templates: { path: "/templates", label: "Form templates" },
  access: { path: "/access", label: "Access & visibility" },
} as const
export type OnboardingPage = keyof typeof PAGES

/** The Onboarding header with its four tabs. */
export function OnboardingTabs({ orgSlug, page }: { orgSlug: string; page: OnboardingPage }) {
  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
      <div>
        <p className="text-[13px] text-muted">Operations · HR</p>
        <h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">Onboarding</h1>
        <p className="mt-1 text-[13px] text-muted">Bring new joiners in: send the pre-onboarding link, review what they send, and turn them into employees.</p>
      </div>
      <nav aria-label="Onboarding" className="max-w-full self-start overflow-x-auto rounded-full border border-line bg-white p-1 [scrollbar-width:none] lg:self-center">
        <ul className="flex">
          {(Object.keys(PAGES) as OnboardingPage[]).map((k) => (
            <li key={k}>
              <Link
                href={`/${orgSlug}/onboarding${PAGES[k].path}`}
                aria-current={k === page ? "page" : undefined}
                className={cn("block whitespace-nowrap rounded-full px-4 py-2.5 text-sm font-semibold", k === page ? "bg-ink text-white" : "text-muted hover:text-ink")}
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
