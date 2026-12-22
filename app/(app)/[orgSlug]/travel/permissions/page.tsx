import { redirect } from "next/navigation"
import { TravelHeader } from "@/components/travel/travel-header"
import { TravelPermissions } from "@/components/travel/permissions"
import { requirePageRole } from "@/lib/access"
import { isHr } from "@/server/it-assets"
import { getTravelAccess, travelCount } from "@/server/travel"

export const metadata = { title: "Travel permissions" }

export default async function TravelPermissionsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER", "MANAGER", "EMPLOYEE"])
  if (!isHr(actor)) redirect(`/${orgSlug}/travel`)

  const [rows, requests, expenses] = await Promise.all([
    getTravelAccess(actor),
    travelCount(actor, "requests"),
    travelCount(actor, "expenses"),
  ])
  const canEdit = actor.role === "SUPER_ADMIN" || actor.role === "HR_ADMIN"

  return (
    <div className="space-y-4">
      <TravelHeader orgSlug={orgSlug} page="permissions" counts={{ requests, expenses }} showPermissions />
      <TravelPermissions rows={rows} canEdit={canEdit} />
    </div>
  )
}
