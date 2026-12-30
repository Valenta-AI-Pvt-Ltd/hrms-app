import { Settings } from "lucide-react"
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
  const groups = visibleGroups(actor.role, !!actor.sandbox)

  return (
    <div className="space-y-5">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-ink text-white" aria-hidden><Settings className="h-6 w-6" /></span>
        <div className="min-w-0">
          <p className="text-[13px] text-muted">Account</p>
          <h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">Settings</h1>
          <p className="mt-0.5 text-[13px] text-muted">Your account, and how the workspace runs.</p>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[14.5rem_minmax(0,1fr)] lg:items-start">
        <aside className="lg:sticky lg:top-20">
          <SettingsNav orgSlug={orgSlug} groups={groups} />
        </aside>
        <div className="min-w-0 space-y-5">{children}</div>
      </div>
    </div>
  )
}
