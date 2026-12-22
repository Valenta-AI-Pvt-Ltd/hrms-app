import { notFound } from "next/navigation"
import { CasesTabs } from "@/components/helpdesk/cases-tabs"
import { RequestsList } from "@/components/helpdesk/requests-list"
import { requireActor } from "@/lib/access"
import { isHrRole, myRequests } from "@/server/helpdesk-cases"

export const metadata = { title: "My requests" }

export default async function MyRequestsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  let actor
  try {
    actor = await requireActor(orgSlug)
  } catch {
    notFound()
  }
  const requests = await myRequests(actor)

  return (
    <div className="space-y-5">
      <CasesTabs orgSlug={orgSlug} page="requests" isHr={isHrRole(actor.role)} />
      <RequestsList orgSlug={orgSlug} requests={requests} />
    </div>
  )
}
