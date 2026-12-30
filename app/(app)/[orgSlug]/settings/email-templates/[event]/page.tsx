import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { EventTemplates } from "@/components/email-templates/event-templates"
import { Recipients } from "@/components/email-templates/recipients"
import { requirePageRole } from "@/lib/access"
import { eventOf } from "@/lib/email-templates"
import { eventPage } from "@/server/email-templates"

export const metadata = { title: "Email" }

export default async function EmailEventPage({ params }: { params: Promise<{ orgSlug: string; event: string }> }) {
  const { orgSlug, event: key } = await params
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])
  const event = eventOf(key)
  if (!event || actor.sandbox) notFound()
  const { row, people, view } = await eventPage(actor, key)
  return (
    <>
      <Link href={`/${orgSlug}/settings/email-templates`} className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"><ArrowLeft className="h-4 w-4" aria-hidden /> All emails</Link>
      <section className="rounded-2xl border border-line bg-white p-5">
        <h2 className="text-lg font-semibold text-ink">{event.title}</h2>
        <p className="mt-1 text-sm text-muted"><b className="font-semibold text-ink">Sent when:</b> {event.when}</p>
      </section>
      <Recipients orgSlug={orgSlug} eventKey={key} saved={view} people={people} />
      <section aria-label="Templates" className="space-y-3 rounded-2xl border border-line bg-white p-5">
        <h3 className="text-[15px] font-semibold text-ink">Templates</h3>
        <EventTemplates orgSlug={orgSlug} row={row} />
      </section>
    </>
  )
}
