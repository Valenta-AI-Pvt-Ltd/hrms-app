import { notFound } from "next/navigation"
import { KeyRound } from "lucide-react"
import { ApiKeys } from "@/components/settings/api-keys"
import { SettingsHeader } from "@/components/settings/settings-header"
import { requirePageRole } from "@/lib/access"
import { getDisplay } from "@/lib/preferences"
import { unscopedPrisma } from "@/lib/prisma"

export const metadata = { title: "API keys" }

export default async function ApiKeysPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN"])
  if (actor.sandbox) notFound() // keys act on the real company
  const [keys, show] = await Promise.all([
    unscopedPrisma.apiKey.findMany({ where: { orgId: actor.orgId }, orderBy: [{ revokedAt: { sort: "desc", nulls: "first" } }, { createdAt: "desc" }], take: 100 }),
    getDisplay(),
  ])
  const users = new Map((await unscopedPrisma.user.findMany({ where: { orgId: actor.orgId, id: { in: keys.map((k) => k.createdById) } }, select: { id: true, name: true, email: true } })).map((u) => [u.id, u.name || u.email]))
  return (
    <>
      <SettingsHeader icon={KeyRound} title="API keys" description="Let another system add employees to this workspace, for example your old HR tool or a payroll system. Only Super Admins see this page." />
      <ApiKeys
        orgSlug={orgSlug}
        keys={keys.map((k) => ({ id: k.id, name: k.name, prefix: k.prefix, by: users.get(k.createdById) ?? "Someone who left", created: show.day(k.createdAt), used: k.lastUsedAt ? show.on(k.lastUsedAt) : null, revoked: k.revokedAt ? show.day(k.revokedAt) : null }))}
      />
    </>
  )
}
