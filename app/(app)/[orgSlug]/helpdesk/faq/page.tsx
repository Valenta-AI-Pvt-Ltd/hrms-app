import { notFound } from "next/navigation"
import { CasesTabs } from "@/components/helpdesk/cases-tabs"
import { FaqView } from "@/components/helpdesk/faq-view"
import { requireActor } from "@/lib/access"
import { faqList, isHrRole } from "@/server/helpdesk-cases"

export const metadata = { title: "FAQ" }

export default async function FaqPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<{ q?: string }> }) {
  const { orgSlug } = await params
  const sp = await searchParams
  let actor
  try {
    actor = await requireActor(orgSlug)
  } catch {
    notFound()
  }
  const faqs = await faqList(actor)

  return (
    <div className="space-y-5">
      <CasesTabs orgSlug={orgSlug} page="faq" isHr={isHrRole(actor.role)} />
      <FaqView orgSlug={orgSlug} faqs={faqs} initialQuery={typeof sp.q === "string" ? sp.q : ""} />
    </div>
  )
}
