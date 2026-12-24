import { notFound } from "next/navigation"
import { AccessGrid } from "@/components/onboarding/access-grid"
import { OnboardingTabs } from "@/components/onboarding/tabs"
import { requireActor } from "@/lib/access"
import { ACCESS_ROLES, ACCESS_ROLE_LABEL } from "@/lib/joiners"
import { getAccess, isHr } from "@/server/joiners"

export const metadata = { title: "Onboarding · Access & visibility" }

export default async function AccessPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  let actor
  try {
    actor = await requireActor(orgSlug)
  } catch {
    notFound()
  }
  if (!isHr(actor)) notFound()

  const rows = await getAccess(actor)
  const roles = ACCESS_ROLES.map((r) => ({ key: r, ...ACCESS_ROLE_LABEL[r] }))

  return (
    <div className="space-y-5">
      <OnboardingTabs orgSlug={orgSlug} page="access" />
      <AccessGrid orgSlug={orgSlug} rows={rows} roles={roles} canEdit={actor.role === "SUPER_ADMIN" || actor.role === "HR_ADMIN"} />
    </div>
  )
}
