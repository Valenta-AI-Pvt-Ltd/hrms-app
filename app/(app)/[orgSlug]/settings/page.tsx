import Link from "next/link"
import { ChevronRight } from "lucide-react"
import { getSettingsActor, visibleGroups } from "@/lib/settings-nav"

// A page of its own, not a redirect to the first section: a page that only redirects while
// the loading screen streams trips React's timing marks in development, and a list helps anyway.
const WHAT: Record<string, string> = {
  "/security": "Change the password you use to sign in.",
  "/preferences": "How the app looks and what it tells you. Only for you.",
  "/company": "Company name, country, currency and time zone.",
  "/users": "Who can sign in, and what each person can do.",
  "/structure": "Departments and locations.",
  "/leave": "Leave types, days per year and what carries over.",
  "/holidays": "Weekend days and holidays, for everyone or per location.",
  "/approvals": "Who approves requests, and when to remind them.",
  "/general": "Timesheets, the HR assistant and help desk lists.",
  "/email-templates": "Every email the app sends, and who gets it.",
  "/sandbox": "Try new settings on made-up people before publishing.",
  "/api-keys": "Let another system add employees to this workspace.",
}

export default async function SettingsIndexPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  const actor = await getSettingsActor(orgSlug)
  const groups = visibleGroups(actor.role, !!actor.sandbox)
  return (
    <div className="space-y-5">
      {groups.map((g) => (
        <section key={g.title} aria-labelledby={`settings-${g.title}`} className="space-y-2.5">
          <h2 id={`settings-${g.title}`} className="text-xs font-semibold uppercase tracking-wide text-muted">{g.title}</h2>
          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {g.items.map((i) => (
              <li key={i.href}>
                <Link href={`/${orgSlug}/settings${i.href}`} className="group flex h-full items-center gap-3 rounded-2xl border border-line bg-white px-5 py-4 transition-colors hover:border-brand">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold text-ink">{i.label}</span>
                    {WHAT[i.href] && <span className="mt-0.5 block text-[13px] leading-relaxed text-muted">{WHAT[i.href]}</span>}
                  </span>
                  <ChevronRight className="h-4 w-4 flex-shrink-0 text-muted group-hover:text-brand" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
