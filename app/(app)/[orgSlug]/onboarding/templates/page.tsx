import { notFound } from "next/navigation"
import { OnboardingTabs } from "@/components/onboarding/tabs"
import { TemplateManager } from "@/components/onboarding/template-manager"
import { requireActor } from "@/lib/access"
import { isHr } from "@/server/it-assets"
import { listTemplateDetails } from "@/server/form-templates"

export const metadata = { title: "Onboarding · Form templates" }

export default async function TemplatesPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  let actor
  try {
    actor = await requireActor(orgSlug)
  } catch {
    notFound()
  }
  if (!isHr(actor)) notFound()

  const templates = await listTemplateDetails(actor)

  return (
    <div className="space-y-5">
      <OnboardingTabs orgSlug={orgSlug} page="templates" />
      <p className="text-sm text-muted">Build reusable onboarding forms. Add country-specific documents and custom fields; the candidate fills them in along with the standard form. Deleting a template never removes answers candidates have already submitted.</p>
      <TemplateManager orgSlug={orgSlug} templates={templates} />
    </div>
  )
}
