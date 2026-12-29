import Link from "next/link"
import { notFound } from "next/navigation"
import { MailX } from "lucide-react"
import { card, Empty, Pager, SandboxTabs } from "@/components/sandbox/parts"
import { SettingsHeader } from "@/components/settings/settings-header"
import { SANDBOX_ROLES } from "@/lib/access"
import { getDisplay } from "@/lib/preferences"
import { unscopedPrisma } from "@/lib/prisma"
import { getSettingsActor } from "@/lib/settings-nav"
import { findOpen } from "@/server/sandbox/core"
import { heldEmails } from "@/server/sandbox/pages"

export const metadata = { title: "Held emails" }

export default async function HeldEmailsPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<{ page?: string }> }) {
  const [{ orgSlug }, sp] = await Promise.all([params, searchParams])
  const actor = await getSettingsActor(orgSlug)
  if (!actor.sandbox && !SANDBOX_ROLES.includes(actor.role)) notFound()
  const ready = !!actor.sandbox || !!(await findOpen(unscopedPrisma, actor.orgId))
  const [data, show] = await Promise.all([ready ? heldEmails(actor, Number(sp.page)) : null, getDisplay()])
  return (
    <>
      <SettingsHeader icon={MailX} title="Held emails" description="Emails the sandbox would have sent. None of them left the app. Links in them open the sandbox’s own pages." />
      {!actor.sandbox && <SandboxTabs orgSlug={orgSlug} page="emails" />}
      {!data ? (
        <Empty title="There is no open sandbox"><Link href={`/${orgSlug}/settings/sandbox`} className="font-medium text-brand hover:underline">Go to the overview</Link></Empty>
      ) : !data.rows.length ? (
        <Empty title="No emails yet">When something in the sandbox would send an email, such as a candidate’s form link, it shows here.</Empty>
      ) : (
        <ul className="space-y-2.5">
          {data.rows.map((m) => (
            <li key={m.id} className={card}>
              <details>
                <summary className="cursor-pointer text-sm"><span className="font-semibold text-ink">{m.subject}</span><span className="block break-words text-muted">To {m.to} · {show.dateTime(new Date(m.at))}</span></summary>
                {/* No scripts and no access to this page; a link opens in a new tab */}
                <iframe title={m.subject} sandbox="allow-popups allow-popups-to-escape-sandbox" srcDoc={`<base target="_blank"><body style="font-family:sans-serif;font-size:14px">${m.html}</body>`} className="mt-3 h-72 w-full rounded-xl border border-line bg-white" />
              </details>
            </li>
          ))}
        </ul>
      )}
      {data && <Pager base={`/${orgSlug}/settings/sandbox/emails`} page={data.page} pages={data.pages} />}
    </>
  )
}
