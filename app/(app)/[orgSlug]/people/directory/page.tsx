import Link from "next/link"
import { ChevronRight, Building2, MapPin, Users, Briefcase, Home, Plane, Clock3, Moon, SearchX, type LucideIcon } from "lucide-react"
import { notFound } from "next/navigation"
import { auth } from "@/lib/auth"
import { getDirectory, type PersonCard } from "@/server/employees-people"
import { FilterBar } from "@/components/people/dashboard"
import { DirectorySearch } from "@/components/people/directory-search"
import { canExport } from "@/lib/export"
import { ExportButton } from "@/components/people/export-button"
import { LoadMore } from "@/components/people/load-more"
import { displayName } from "@/components/people/person-card"
import { requireActor } from "@/lib/access"
import { Avatar } from "@/components/ui/avatar"

type SP = { q?: string; view?: string; department?: string; location?: string; status?: string; show?: string }

// People are sent to the browser in batches of this size ("Load more" / scroll for the next batch)
const PAGE = 50

// Grouped views list everyone so no group is cut short
const GROUPED = ["designation", "location"]

// Status: dot colour on the avatar, and the filter chips (green = in, amber = leave, red = not checked in, grey = off)
const DOT: Record<string, string> = {
  office: "bg-emerald-500",
  wfh: "bg-emerald-500",
  leave: "bg-amber-500",
  pending: "bg-brand-light",
  off: "bg-gray-300",
  exited: "bg-gray-300",
}
const STATUS_CHIPS: { key: string; label: string; icon: LucideIcon; tile: string }[] = [
  { key: "office", label: "In office", icon: Briefcase, tile: "bg-emerald-50 text-emerald-700" },
  { key: "wfh", label: "From home", icon: Home, tile: "bg-emerald-50 text-emerald-700" },
  { key: "leave", label: "On leave", icon: Plane, tile: "bg-amber-50 text-amber-700" },
  { key: "pending", label: "Yet to check in", icon: Clock3, tile: "bg-brand-tint text-brand" },
  { key: "off", label: "Off today", icon: Moon, tile: "bg-page text-muted" },
]
const PILL: Record<string, string> = {
  office: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  wfh: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  leave: "bg-amber-50 text-amber-800 ring-amber-200",
  pending: "bg-brand-tint text-brand ring-brand-light/60",
  off: "bg-page text-muted ring-line",
  exited: "bg-page text-muted ring-line",
}

/* ---------------- People list ---------------- */

// Shared column layout for the heading row and every person row (md and up)
const COLS = "md:grid md:grid-cols-[minmax(0,2.4fr)_minmax(0,1.4fr)_minmax(0,1.2fr)_9rem_1rem] md:items-center md:gap-4"

function PersonRow({ p, orgSlug }: { p: PersonCard; orgSlug: string }) {
  return (
    <li>
      <Link
        href={`/${orgSlug}/people/${p.id}`}
        className={`group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-brand-tint/40 sm:px-5 ${COLS}`}
      >
        <span className="flex min-w-0 flex-1 items-center gap-3">
          <span className="relative flex-shrink-0" title={p.statusLabel}>
            <Avatar name={p.name} initials={p.initials} image={p.image} className="h-10 w-10 text-xs" />
            <span className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-white ${DOT[p.status] ?? "bg-gray-300"}`} aria-hidden />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-ink group-hover:text-brand">{displayName(p.name)}</span>
            <span className="block truncate text-xs text-muted">
              <span className="tabular-nums text-gray-400">{p.code}</span>
              <span className="text-gray-300"> · </span>
              {p.designation}
            </span>
          </span>
          <span className="sr-only">, {p.statusLabel}</span>
        </span>
        <span className="hidden min-w-0 items-center gap-2 text-sm text-ink md:flex">
          <Building2 className="h-4 w-4 flex-shrink-0 text-brand-light" aria-hidden /> <span className="truncate">{p.department}</span>
        </span>
        <span className="hidden min-w-0 items-center gap-2 text-sm text-muted md:flex">
          <MapPin className="h-4 w-4 flex-shrink-0 text-brand-light" aria-hidden /> <span className="truncate">{p.location}</span>
        </span>
        <span className="hidden md:block">
          <span className={`inline-flex max-w-full items-center gap-1.5 truncate rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${PILL[p.status] ?? PILL.off}`}>
            <span className={`h-1.5 w-1.5 flex-shrink-0 rounded-full ${DOT[p.status] ?? "bg-gray-300"}`} aria-hidden /> <span className="truncate">{p.statusLabel}</span>
          </span>
        </span>
        <ChevronRight className="hidden h-4 w-4 text-gray-300 transition-transform group-hover:translate-x-0.5 group-hover:text-brand md:block" aria-hidden />
      </Link>
    </li>
  )
}

function PeopleList({ people, orgSlug, groupBy }: { people: PersonCard[]; orgSlug: string; groupBy?: "designation" | "location" }) {
  if (people.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-brand-light/60 bg-white px-6 py-14 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-tint text-brand" aria-hidden><SearchX className="h-5 w-5" /></span>
        <p className="mt-3 text-[15px] font-semibold text-ink">No people match these filters</p>
        <p className="mt-1 text-sm text-muted">Try a different name, or pick All departments and All locations.</p>
      </div>
    )
  }

  const groups = groupBy
    ? Object.entries(
        people.reduce<Record<string, PersonCard[]>>((acc, p) => {
          ;(acc[p[groupBy]] ??= []).push(p)
          return acc
        }, {})
      ).sort(([, a], [, b]) => b.length - a.length)
    : [["", people] as const]

  return (
    <section aria-label="People" className="overflow-hidden rounded-2xl border border-brand-light/40 bg-white">
      <div className={`hidden ${COLS} border-b border-line bg-page/70 px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted`} aria-hidden>
        <span>Person</span>
        <span>Department</span>
        <span>Location</span>
        <span>Today</span>
        <span />
      </div>
      {groups.map(([name, list]) => (
        <div key={name || "all"}>
          {name && (
            <h2 className="flex items-center justify-between border-b border-line bg-brand-tint/40 px-5 py-2.5 text-[13px] font-semibold text-ink">
              {name}
              <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold tabular-nums text-brand ring-1 ring-inset ring-brand-light/60">{list.length}</span>
            </h2>
          )}
          <ul className="divide-y divide-line border-b border-line last:border-b-0">
            {list.map((p) => (
              <PersonRow key={p.id} p={p} orgSlug={orgSlug} />
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}

/* ---------------- Sidebar: departments and locations ---------------- */

function SideLink({ href, active, label, count }: { href: string; active: boolean; label: string; count?: number }) {
  return (
    <li>
      <Link
        href={href}
        aria-current={active ? "page" : undefined}
        className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm transition-colors ${
          active ? "bg-ink font-semibold text-white" : "text-ink hover:bg-page"
        }`}
      >
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {count !== undefined && (
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${active ? "bg-white/15 text-white" : "bg-page text-muted"}`}>{count.toLocaleString("en-IN")}</span>
        )}
      </Link>
    </li>
  )
}

/* ---------------- Department summary (when one is picked) ---------------- */

function DepartmentBar({
  department,
  members,
  orgSlug,
}: {
  department: { name: string; head: { id: string; name: string; code: string; initials: string; image: string | null } | null }
  members: number
  orgSlug: string
}) {
  return (
    <section aria-label={`${department.name} department`} className="flex flex-col gap-4 rounded-2xl border border-brand-light/40 bg-white px-5 py-4 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted">Department</p>
        <p className="text-[17px] font-semibold text-ink truncate">{department.name}</p>
      </div>
      {department.head ? (
        <Link href={`/${orgSlug}/people/${department.head.id}`} className="group flex items-center gap-3 min-w-0">
          <Avatar name={department.head.name} initials={department.head.initials} image={department.head.image} className="h-10 w-10 bg-brand text-sm text-white" />
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-ink group-hover:text-brand">
              {displayName(department.head.name)}
              <span className="ml-1.5 font-normal text-muted tabular-nums">{department.head.code}</span>
            </span>
            <span className="block text-xs text-muted">Department head</span>
          </span>
        </Link>
      ) : (
        <p className="text-sm text-muted">No department head set</p>
      )}
      <div className="sm:pl-6 sm:border-l sm:border-line sm:text-right">
        <p className="text-2xl font-semibold text-ink leading-none tabular-nums">{members.toLocaleString("en-IN")}</p>
        <p className="mt-1 text-xs text-muted">Members</p>
      </div>
    </section>
  )
}

/* ---------------- Page ---------------- */

export default async function DirectoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>
  searchParams: Promise<SP>
}) {
  const { orgSlug } = await params
  const sp = await searchParams
  const session = await auth()

  const view = sp.view ?? "all"
  const show = Math.min(5000, Math.max(PAGE, Math.round(Number(sp.show) / PAGE) * PAGE || PAGE))

  let data
  try {
    data = await getDirectory(
      orgSlug,
      { userId: session?.user?.id, orgId: session?.user?.orgId },
      sp,
      { show: GROUPED.includes(view) ? undefined : show }
    )
  } catch {
    notFound()
  }

  // Same page with some filters changed; always back to the first batch
  const link = (changes: Record<string, string | undefined>) => {
    const p = new URLSearchParams()
    for (const [k, v] of Object.entries({ ...sp, show: undefined, ...changes })) if (v) p.set(k, v)
    const s = p.toString()
    return `/${orgSlug}/people/directory${s ? "?" + s : ""}`
  }

  const subTabs = [
    { key: "all", label: `All (${sp.department ? data.total : data.activeCount})` },
    { key: "designation", label: "By designation" },
    { key: "location", label: "By location" },
    { key: "ex", label: `Ex-employees (${data.exCount})` },
  ]

  let showExport = false
  try {
    const actor = await requireActor(orgSlug)
    showExport = canExport(actor.role)
  } catch {
    showExport = false
  }
  const exportParams = new URLSearchParams({ orgSlug })
  for (const key of ["q", "view", "department", "location", "status"] as const) {
    const v = sp[key]
    if (v) exportParams.set(key, v)
  }
  const exportHref = `/api/export/directory?${exportParams.toString()}`

  const total = view === "ex" ? data.exCount : data.activeCount
  const allCount = data.departmentCounts.reduce((n, d) => n + d.count, 0)

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-ink text-white" aria-hidden>
            <Users className="h-6 w-6" />
          </span>
          <div>
            <h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">Directory</h1>
            <p className="mt-0.5 text-sm text-muted">
              {total.toLocaleString("en-IN")} {view === "ex" ? "former employees" : "people in your workspace"}
            </p>
          </div>
        </div>
        {showExport && <ExportButton href={exportHref} />}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[15rem_minmax(0,1fr)] gap-5 items-start">
        {/* Sidebar (laptop and up): departments and locations, like folders */}
        <aside className="sticky top-20 hidden max-h-[calc(100dvh-6.5rem)] overflow-y-auto rounded-2xl border border-brand-light/40 bg-white p-3 [scrollbar-width:thin] lg:block">
          <nav aria-label="Departments">
            <h2 className="flex items-center gap-2 px-3 pb-2 pt-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
              <Building2 className="h-3.5 w-3.5" aria-hidden /> Departments
            </h2>
            <ul className="space-y-0.5">
              <SideLink href={link({ department: undefined })} active={!sp.department} label="All departments" count={allCount} />
              {data.departmentCounts.map((d) => (
                <SideLink key={d.name} href={link({ department: d.name })} active={sp.department === d.name} label={d.name} count={d.count} />
              ))}
            </ul>
          </nav>
          {data.locations.length > 0 && (
            <nav aria-label="Locations" className="mt-4 border-t border-line pt-3">
              <h2 className="flex items-center gap-2 px-3 pb-2 text-[11px] font-semibold uppercase tracking-wide text-muted">
                <MapPin className="h-3.5 w-3.5" aria-hidden /> Locations
              </h2>
              <ul className="space-y-0.5">
                <SideLink href={link({ location: undefined })} active={!sp.location} label="All locations" />
                {data.locations.map((l) => (
                  <SideLink key={l} href={link({ location: l })} active={sp.location === l} label={l} />
                ))}
              </ul>
            </nav>
          )}
        </aside>

        {/* Main: search, tabs, status chips and the people list */}
        <div className="min-w-0 space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="min-w-0 flex-1">
              <DirectorySearch orgSlug={orgSlug} defaultValue={sp.q ?? ""} view={sp.view} department={sp.department} location={sp.location} />
            </div>
            {/* On phones and tablets the sidebar becomes these dropdowns */}
            <div className="lg:hidden">
              <FilterBar departments={data.departments} locations={data.locations} />
            </div>
          </div>

          {data.department && view !== "ex" && (
            <DepartmentBar department={data.department} members={data.total} orgSlug={orgSlug} />
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <nav aria-label="Directory view" className="max-w-full overflow-x-auto [scrollbar-width:none]">
              <ul className="inline-flex rounded-xl border border-line bg-white p-1">
                {subTabs.map((t) => {
                  const on = view === t.key
                  return (
                    <li key={t.key}>
                      <Link
                        href={link({ view: t.key === "all" ? undefined : t.key, status: undefined })}
                        aria-current={on ? "page" : undefined}
                        className={`block whitespace-nowrap rounded-lg px-3 py-1.5 text-sm transition-colors ${
                          on ? "bg-ink font-semibold text-white" : "font-medium text-muted hover:text-ink"
                        }`}
                      >
                        {t.label}
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </nav>

          </div>


          {view !== "ex" && (
            <ul aria-label="Filter by status" className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 xl:grid-cols-5 [&::-webkit-scrollbar]:hidden">
              {STATUS_CHIPS.map((st) => {
                const on = sp.status === st.key
                const n = data.statusCounts[st.key as keyof typeof data.statusCounts] ?? 0
                const Icon = st.icon
                return (
                  <li key={st.key} className="min-w-[9.5rem] flex-shrink-0 sm:min-w-0">
                    <Link
                      href={link({ status: on ? undefined : st.key })}
                      aria-pressed={on}
                      className={`flex items-center gap-3 rounded-2xl border p-3 transition-all ${
                        on ? "border-brand bg-brand-tint/60 ring-1 ring-brand" : n === 0 ? "border-line bg-white/60 opacity-60 hover:opacity-100" : "border-brand-light/40 bg-white hover:border-brand-light hover:shadow-sm"
                      }`}
                    >
                      <span className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl ${on ? "bg-brand text-white" : st.tile}`} aria-hidden>
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-lg font-semibold leading-tight tabular-nums text-ink">{n}</span>
                        <span className="block truncate text-xs text-muted">{st.label}</span>
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}

          <PeopleList
            people={data.cards}
            orgSlug={orgSlug}
            groupBy={view === "designation" ? "designation" : view === "location" ? "location" : undefined}
          />

          {data.hasMore ? (
            <LoadMore href={link({ show: String(show + PAGE) })} shown={data.cards.length} total={data.total} step={PAGE} />
          ) : (
            data.total > PAGE && (
              <p className="py-2 text-center text-sm text-muted">Showing all {data.total.toLocaleString("en-IN")}</p>
            )
          )}
        </div>
      </div>
    </div>
  )
}
