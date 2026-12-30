import Link from "next/link"
import { Mail, UsersRound } from "lucide-react"
import { EventTemplates, NewTemplateButton } from "@/components/email-templates/event-templates"
import { SettingsHeader } from "@/components/settings/settings-header"
import { requirePageRole } from "@/lib/access"
import { EMAIL_EVENTS } from "@/lib/email-templates"
import { mailIsOn } from "@/lib/mail"
import { cn } from "@/lib/utils"
import { listEvents } from "@/server/email-templates"

export const metadata = { title: "Email templates" }

export default async function EmailTemplatesPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])
  const header = <SettingsHeader icon={Mail} title="Email templates" description="Every email the app sends, and the event that sends it. Design your own version, and choose who else gets it." />
  if (actor.sandbox) {
    return <>{header}<p className="rounded-2xl border border-line bg-white p-5 text-sm text-muted">Email templates cannot be changed in a sandbox. Emails here use your company’s templates and are kept, not sent.</p></>
  }
  const rows = await listEvents(actor)
  const groups = [...new Set(EMAIL_EVENTS.map((e) => e.group))]

  return (
    <>
      {header}
      {!mailIsOn() && <p role="status" className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-inset ring-amber-200">Email is not set up on the server yet, so nothing is sent. You can still prepare the templates.</p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Categories" className="flex flex-wrap gap-2">{groups.map((g) => <a key={g} href={`#${slug(g)}`} className="rounded-full border border-line bg-white px-3 py-1.5 text-[13px] font-medium text-ink hover:border-brand hover:text-brand">{g}</a>)}</nav>
        <NewTemplateButton orgSlug={orgSlug} rows={rows} />
      </div>
      {groups.map((g) => (
        <section key={g} id={slug(g)} aria-label={g} className="scroll-mt-20 overflow-hidden rounded-2xl border border-line bg-white">
          <h2 className="border-b border-line px-5 py-3.5 text-[15px] font-semibold text-ink">{g}</h2>
          <ul className="divide-y divide-line">
            {EMAIL_EVENTS.filter((e) => e.group === g).map((e) => {
              const row = rows.find((r) => r.key === e.key)!
              return (
                <li key={e.key} className="space-y-3 px-5 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1 text-[13px] text-muted">
                      <h3 className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">{e.title} <span className={cn("rounded-full px-2.5 py-0.5 text-xs", row.enabled ? "bg-emerald-50 text-emerald-800" : "bg-page text-muted")}>{e.always ? "Always on" : row.enabled ? "On" : "Off"}</span></h3>
                      <p><b className="font-semibold text-ink">Sent when:</b> {e.when}</p>
                      <p className="break-words"><b className="font-semibold text-ink">To:</b> {[e.to, ...row.to].join(", ")}</p>
                      {row.cc.length > 0 && <p className="break-words"><b className="font-semibold text-ink">CC:</b> {row.cc.join(", ")}</p>}
                    </div>
                    <Link href={`/${orgSlug}/settings/email-templates/${e.key}`} className="inline-flex h-8 flex-shrink-0 items-center gap-1.5 rounded-full border border-line px-3.5 text-[13px] font-semibold text-ink hover:border-brand hover:text-brand"><UsersRound className="h-4 w-4" aria-hidden /> Recipients</Link>
                  </div>
                  <EventTemplates orgSlug={orgSlug} row={row} />
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </>
  )
}

const slug = (g: string) => g.toLowerCase().replaceAll(" ", "-")
