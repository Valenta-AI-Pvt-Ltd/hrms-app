import { notFound } from "next/navigation"
import { EmailBuilder } from "@/components/email-builder/builder"
import { requirePageRole } from "@/lib/access"
import { UserError } from "@/lib/employee-edit"
import { openDesign } from "@/server/email-templates"

export const metadata = { title: "Design email" }

export default async function EmailBuilderPage({ params }: { params: Promise<{ orgSlug: string; event: string; id: string }> }) {
  const { orgSlug, event, id } = await params
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])
  if (actor.sandbox) notFound()
  const open = await openDesign(actor, id).catch((e) => {
    if (e instanceof UserError) return null
    throw e
  })
  if (!open || open.event !== event) notFound()
  return <EmailBuilder orgSlug={orgSlug} open={open} />
}
