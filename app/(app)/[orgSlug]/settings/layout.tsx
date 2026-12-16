import { SettingsNav } from "@/components/settings/settings-nav"
import { getSettingsActor, visibleGroups } from "@/lib/settings-nav"

export default async function SettingsLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ orgSlug: string }>
}) {
  const { orgSlug } = await params
  const actor = await getSettingsActor(orgSlug)
  const groups = visibleGroups(actor.role)

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">Settings</h1>
        <p className="mt-1 text-sm text-muted">Your account, and how the workspace runs.</p>
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[17rem_minmax(0,1fr)] lg:items-start">
        <aside className="lg:sticky lg:top-20">
          <SettingsNav orgSlug={orgSlug} groups={groups} />
        </aside>
        <div className="min-w-0 space-y-5">{children}</div>
      </div>
    </div>
  )
}
