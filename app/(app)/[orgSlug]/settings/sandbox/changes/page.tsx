import Link from "next/link"
import { GitCompare } from "lucide-react"
import { SandboxChanges } from "@/components/sandbox/changes"
import { Empty, SandboxTabs } from "@/components/sandbox/parts"
import { SettingsHeader } from "@/components/settings/settings-header"
import { requirePageRole, SANDBOX_ROLES } from "@/lib/access"
import { unscopedPrisma } from "@/lib/prisma"
import { comparisonPage } from "@/server/sandbox/compare"
import { findOpen, isOwner } from "@/server/sandbox/core"
import { notFound } from "next/navigation"

export const metadata = { title: "Compare and publish" }

export default async function SandboxChangesPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  const actor = await requirePageRole(orgSlug, SANDBOX_ROLES)
  if (actor.sandbox) notFound() // compared from the real company
  const open = await findOpen(unscopedPrisma, actor.orgId)
  const data = open && (await comparisonPage(actor))
  return (
    <>
      <SettingsHeader icon={GitCompare} title="Compare and publish" description={data ? `What “${data.name}” would change in your real company. Nothing is published until you choose it and confirm.` : "What the sandbox would change in your real company."} />
      <SandboxTabs orgSlug={orgSlug} page="changes" />
      {data
        ? <SandboxChanges orgSlug={orgSlug} data={data} canPublish={isOwner(actor.role)} />
        : <Empty title="There is no open sandbox"><Link href={`/${orgSlug}/settings/sandbox`} className="font-medium text-brand hover:underline">Go to the overview</Link></Empty>}
    </>
  )
}
