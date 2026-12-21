import { notFound } from "next/navigation"
import { Pipeline } from "@/components/onboarding/pipeline"
import { OnboardingTabs } from "@/components/onboarding/tabs"
import { requireActor } from "@/lib/access"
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

  const data = await joinerPipeline(actor, { q: "", stage: [], from: "", to: "", page: 1, size: 500 })
  const managers = await managerChoices(actor)

  return (
    <div className="space-y-5">
      <OnboardingTabs orgSlug={orgSlug} page="candidates" />
      <Pipeline orgSlug={orgSlug} rows={data.rows} counts={data.counts} managers={managers} />
    </div>
  )
}
