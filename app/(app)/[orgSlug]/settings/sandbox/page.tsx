import Link from "next/link"
import { notFound } from "next/navigation"
import { FlaskConical } from "lucide-react"
import { SandboxDashboard } from "@/components/sandbox/dashboard"
import { card, SandboxTabs } from "@/components/sandbox/parts"
import { SettingsHeader } from "@/components/settings/settings-header"
import { SANDBOX_ROLES } from "@/lib/access"
import { getSettingsActor } from "@/lib/settings-nav"
import { dashboard } from "@/server/sandbox/pages"

export const metadata = { title: "Sandbox" }

// The screens whose changes can be published. Each is the same screen as in the real company.
const TRY = [
  { href: "/settings/leave", title: "Leave policy", text: "Leave types, days, carry forward and how days are given" },
  { href: "/settings/holidays", title: "Holidays and working week", text: "Weekend days and holidays for each location" },
  { href: "/settings/approvals", title: "Approvals", text: "Who approves leave and timesheets, and reminders" },
  { href: "/settings/structure", title: "Departments and locations", text: "Teams, offices and the check-in location rule" },
  { href: "/settings/company", title: "Company", text: "Name, country, currency, time zone and date format" },
  { href: "/settings/general", title: "General", text: "Timesheet rows and the AI assistant" },
  { href: "/onboarding/access", title: "Onboarding access", text: "Who can do what with candidates" },
  { href: "/helpdesk/manage", title: "Help desk", text: "Ask Us categories and FAQs" },
]

export default async function SandboxPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<{ closed?: string }> }) {
  const [{ orgSlug }, { closed }] = await Promise.all([params, searchParams])
  const actor = await getSettingsActor(orgSlug)

  if (actor.sandbox) {
    const admin = SANDBOX_ROLES.includes(actor.role)
    return (
      <>
        <SettingsHeader icon={FlaskConical} title={`You are in the sandbox “${actor.sandbox.name}”`} description="Change settings, then use “Acting as” at the top to see what an employee, a manager or HR gets. Your real company stays as it is until a Super Admin publishes." />
        <section className={card}>
          <h3 className="text-[15px] font-semibold text-ink">What you can change and publish</h3>
          {!admin && <p className="mt-1 text-sm text-muted">Choose a test Super Admin or HR Admin under “Acting as” to change these.</p>}
          <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
            {TRY.map((t) => (
              <li key={t.href} className="rounded-xl border border-line p-3.5">
                {admin ? <Link href={`/${orgSlug}${t.href}`} className="font-semibold text-brand hover:underline">{t.title}</Link> : <span className="font-semibold text-ink">{t.title}</span>}
                <p className="text-sm text-muted">{t.text}</p>
              </li>
            ))}
          </ul>
        </section>
        <section className={card}>
          <h3 className="text-[15px] font-semibold text-ink">Good to know</h3>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-ink">
            <li>Everything else works too, such as asking for leave or adding a candidate, but stays in the sandbox and is never published.</li>
            <li>Emails are kept back. <Link href={`/${orgSlug}/settings/sandbox/emails`} className="font-medium text-brand hover:underline">Read them here</Link>, for example to open a candidate’s form link.</li>
            <li>Scheduled jobs do not run here, so attendance alerts and planned conversions do not start by themselves.</li>
            <li>Use made-up details for the people you add. Please do not type in real employees’ data.</li>
          </ul>
        </section>
      </>
    )
  }

  if (!SANDBOX_ROLES.includes(actor.role)) notFound()
  const data = await dashboard(actor)
  return (
    <>
      <SettingsHeader icon={FlaskConical} title="Sandbox" description="Try new settings on made-up people first, compare them with your real company, and publish only what you want." />
      {closed && <p role="status" className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-inset ring-amber-200">The sandbox you were in was archived or reset, so you are back in your real company.</p>}
      <SandboxTabs orgSlug={orgSlug} page="" />
      <SandboxDashboard orgSlug={orgSlug} data={data} />
    </>
  )
}
