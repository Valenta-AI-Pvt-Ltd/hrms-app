import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { TemplateGallery } from "@/components/email-templates/event-templates"
import { Recipients } from "@/components/email-templates/recipients"
import { requirePageRole } from "@/lib/access"
import { eventOf } from "@/lib/email-templates"
import { cn } from "@/lib/utils"
import { eventPage, templatePictures } from "@/server/email-templates"

export const metadata = { title: "Email" }

export default async function EmailEventPage({ params }: { params: Promise<{ orgSlug: string; event: string }> }) {
  const { orgSlug, event: key } = await params
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])
  const event = eventOf(key)
  if (!event || actor.sandbox) notFound()
  const [{ row, people, view }, pictures] = await Promise.all([eventPage(actor, key), templatePictures(actor, key)])
  return (
    <>
      <Link href={`/${orgSlug}/settings/email-templates`} className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"><ArrowLeft className="h-4 w-4" aria-hidden /> All emails</Link>
      <section className="rounded-2xl border border-line bg-white p-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">{event.group}</p>
        <h2 className="mt-1 flex flex-wrap items-center gap-2 text-xl font-bold text-ink">{event.title}<span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", row.enabled ? "bg-emerald-50 text-emerald-800" : "bg-page text-muted")}>{event.always ? "Always on" : row.enabled ? "On" : "Off"}</span></h2>
        <dl className="mt-3 grid grid-cols-1 gap-x-8 gap-y-2 text-sm sm:grid-cols-[auto_minmax(0,1fr)]">
          <dt className="font-semibold text-ink">Sent when</dt><dd className="text-muted">{event.when}</dd>
          <dt className="font-semibold text-ink">To</dt><dd className="break-words text-muted">{[event.to, ...row.to].join(", ")}</dd>
          {row.cc.length > 0 && <><dt className="font-semibold text-ink">CC</dt><dd className="break-words text-muted">{row.cc.join(", ")}</dd></>}
        </dl>
      </section>
      <TemplateGallery orgSlug={orgSlug} row={row} pictures={pictures} />
      <Recipients orgSlug={orgSlug} eventKey={key} saved={view} people={people} />
    </>
  )
}
