import { notFound } from "next/navigation"
import { Pipeline } from "@/components/onboarding/pipeline"
import { OnboardingTabs } from "@/components/onboarding/tabs"
import { requireActor } from "@/lib/access"
import { listTemplates } from "@/server/form-templates"
import { isHr, joinerPipeline, managerChoices } from "@/server/joiners"

export const metadata = { title: "Onboarding" }

export default async function OnboardingPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  let actor
  try {
    actor = await requireActor(orgSlug)
  } catch {
    notFound()
  }
  if (!isHr(actor)) notFound()

  // Load the whole pipeline so the client-side search can reach every candidate, not just the first page.
  const data = await joinerPipeline(actor, { q: "", stage: [], from: "", to: "", page: 1, size: 100000 })
  const managers = await managerChoices(actor)
  const templates = (await listTemplates(actor)).map((t) => ({ id: t.id, name: t.name, country: t.country }))

  return (
    <div className="space-y-5">
      <OnboardingTabs orgSlug={orgSlug} page="candidates" />
      <Pipeline orgSlug={orgSlug} rows={data.rows} counts={data.counts} managers={managers} templates={templates} />
    </div>
  )
}
