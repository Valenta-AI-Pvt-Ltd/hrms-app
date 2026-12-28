import { notFound } from "next/navigation"
import { Network, Users, Layers, CalendarOff } from "lucide-react"
import { auth } from "@/lib/auth"
import { getOrgChart, type OrgNode } from "@/server/employees-people"
import { OrgTree } from "@/components/people/org-tree"

/** How many levels the tree goes down, and everyone in it. */
function measure(nodes: OrgNode[], depth = 1): { people: number; levels: number; leave: number } {
  let people = 0
  let levels = nodes.length ? depth : 0
  let leave = 0
  for (const n of nodes) {
    people++
    if (n.status === "leave") leave++
    const sub = measure(n.children, depth + 1)
    people += sub.people
    leave += sub.leave
    levels = Math.max(levels, sub.levels)
  }
  return { people, levels, leave }
}

export default async function OrgChartPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>
  searchParams: Promise<{ root?: string; path?: string }>
}) {
  const { orgSlug } = await params
  const sp = await searchParams
  const session = await auth()

  let c
  try {
    c = await getOrgChart(orgSlug, { userId: session?.user?.id, orgId: session?.user?.orgId }, sp)
  } catch {
    notFound()
  }

  if (!c.root) {
    return (
      <div className="rounded-2xl border border-dashed border-brand-light/60 bg-white px-6 py-14 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-tint text-brand" aria-hidden><Network className="h-5 w-5" /></span>
        <p className="mt-3 text-[15px] font-semibold text-ink">No employees yet</p>
        <p className="mt-1 text-sm text-muted">Add or import employees to see the org chart.</p>
      </div>
    )
  }

  const m = measure(c.tree)
  const stats = [
    { label: "People", value: m.people, icon: Users },
    { label: "Levels", value: m.levels, icon: Layers },
    { label: "On leave today", value: m.leave, icon: CalendarOff },
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-ink text-white" aria-hidden>
            <Network className="h-6 w-6" />
          </span>
          <div>
            <h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">Org chart</h1>
            <p className="mt-0.5 text-sm text-muted">The whole organisation, top down. Open a team to see who reports to whom.</p>
          </div>
        </div>
        <dl className="grid grid-cols-3 gap-2 sm:gap-3">
          {stats.map((s) => (
            <div key={s.label} className="flex items-center gap-2.5 rounded-2xl border border-brand-light/40 bg-white px-3 py-2.5 sm:px-4">
              <span className="hidden h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-brand-tint text-brand sm:flex" aria-hidden>
                <s.icon className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <dt className="truncate text-[11px] font-medium text-muted sm:text-xs">{s.label}</dt>
                <dd className="text-lg font-semibold tabular-nums leading-tight text-ink">{s.value.toLocaleString("en-IN")}</dd>
              </div>
            </div>
          ))}
        </dl>
      </div>

      <OrgTree tree={c.tree} orgSlug={orgSlug} />
    </div>
  )
}
