import { notFound } from "next/navigation"
import { AskUs } from "@/components/helpdesk/ask-us"
import { CasesTabs } from "@/components/helpdesk/cases-tabs"
import { requireActor } from "@/lib/access"
import { askUsCategories, isHrRole } from "@/server/helpdesk-cases"

export const metadata = { title: "Help desk" }

export default async function HelpdeskAskUsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  let actor
  try {
    actor = await requireActor(orgSlug)
  } catch {
    notFound()
  }
  const categories = await askUsCategories(actor)

  return (
    <div className="space-y-5">
      <CasesTabs orgSlug={orgSlug} page="askus" isHr={isHrRole(actor.role)} />
      <AskUs orgSlug={orgSlug} categories={categories} isHr={isHrRole(actor.role)} />
    </div>
  )
}
