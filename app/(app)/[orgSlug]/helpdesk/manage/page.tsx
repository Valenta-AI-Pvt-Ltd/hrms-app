import { notFound } from "next/navigation"
import { CasesTabs } from "@/components/helpdesk/cases-tabs"
import { ManageCases } from "@/components/helpdesk/manage-cases"
import { requireActor } from "@/lib/access"
import { isHrRole, manageData } from "@/server/helpdesk-cases"

export const metadata = { title: "Manage help desk" }

export default async function ManageCasesPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  let actor
  try {
    actor = await requireActor(orgSlug)
  } catch {
    notFound()
  }
  if (!isHrRole(actor.role)) notFound()
  const { categories, faqs } = await manageData(actor)

  return (
    <div className="space-y-5">
      <CasesTabs orgSlug={orgSlug} page="manage" isHr />
      <ManageCases orgSlug={orgSlug} categories={categories} faqs={faqs} />
    </div>
  )
}
