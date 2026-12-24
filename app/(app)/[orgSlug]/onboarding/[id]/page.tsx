import { notFound } from "next/navigation"
import { Review } from "@/components/onboarding/review"
import { requireActor } from "@/lib/access"
import { isHr, managerChoices, reviewData } from "@/server/joiners"

export const metadata = { title: "Review candidate" }

export default async function ReviewPage({ params }: { params: Promise<{ orgSlug: string; id: string }> }) {
  const { orgSlug, id } = await params
  let actor
  try {
    actor = await requireActor(orgSlug)
  } catch {
    notFound()
  }
  if (!isHr(actor)) notFound()

  let data
  try {
    data = await reviewData(actor, id)
  } catch {
    notFound()
  }
  const managers = await managerChoices(actor)

  return <Review orgSlug={orgSlug} data={data} managers={managers} />
}
