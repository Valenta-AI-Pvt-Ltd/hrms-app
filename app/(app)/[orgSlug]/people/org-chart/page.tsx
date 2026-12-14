import Link from "next/link"
import { notFound } from "next/navigation"
import { Users, IdCard, Building2, MapPin } from "lucide-react"
import { auth } from "@/lib/auth"
import { getOrgChart, type OrgCard } from "@/server/employees-people"
import { displayName } from "@/components/people/person-card"
import { OrgTeam, type TeamMember } from "@/components/people/org-team"

// Status dot on the avatar: green = in, amber = on leave, red = not checked in yet, grey = off
const DOT: Record<string, string> = {
  office: "bg-emerald-500",
  wfh: "bg-emerald-500",
  leave: "bg-amber-500",
  pending: "bg-green-700",
  off: "bg-gray-300",
  exited: "bg-gray-300",
}

const initialsOf = (name: string) =>
  displayName(name).split(" ").filter(Boolean).map((p) => p[0]).join("").slice(0, 2).toUpperCase()

function Avatar({ p, size }: { p: OrgCard; size: "sm" | "md" | "lg" }) {
  const box = size === "lg" ? "h-20 w-20 text-2xl" : size === "md" ? "h-11 w-11 text-sm" : "h-7 w-7 text-[11px]"
  const dot = size === "lg" ? "h-4 w-4 ring-[3px]" : size === "md" ? "h-3 w-3 ring-2" : "h-2.5 w-2.5 ring-2"
  return (
    <span className="relative flex-shrink-0" title={p.statusLabel}>
      <span className={`flex ${box} items-center justify-center rounded-full bg-brand-tint font-semibold text-brand`}>{initialsOf(p.name)}</span>
      <span className={`absolute bottom-0 right-0 rounded-full ring-white ${dot} ${DOT[p.status] ?? "bg-gray-300"}`} aria-hidden />
    </span>
  )
}

/** Vertical connector between cards. */
const Stem = () => <div className="mx-auto h-5 w-px bg-gray-300" aria-hidden />

/** A manager above the person in focus: compact card, opens them. */
function ManagerCard({ p, href }: { p: OrgCard; href: string }) {
  return (
    <Link
      href={href}
      className="group mx-auto flex w-full max-w-xl items-center gap-3 rounded-xl border border-line bg-white px-4 py-3 hover:border-brand/50 hover:shadow-sm transition"
    >
      <Avatar p={p} size="md" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-ink group-hover:text-brand">{displayName(p.name)}</span>
        <span className="block truncate text-xs text-muted">{p.designation}</span>
        {p.department && <span className="block truncate text-xs text-muted">{p.department}</span>}
      </span>
      <span className="inline-flex flex-shrink-0 items-center gap-1.5 text-xs font-medium text-ink">
        <Users className="h-3.5 w-3.5 text-brand" aria-hidden />
        <span className="tabular-nums">{p.size.toLocaleString("en-IN")}</span>
      </span>
    </Link>
  )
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

  const base = `/${orgSlug}/people/org-chart`
  const profile = (id: string) => `/${orgSlug}/people/${id}`

  if (!c.root) {
    return (
      <div className="rounded-xl border border-dashed border-gray-300 px-6 py-14 text-center">
        <p className="text-[15px] font-semibold text-ink">No employees yet</p>
        <p className="mt-1 text-sm text-muted">Add or import employees to see the org chart.</p>
      </div>
    )
  }

  const root = c.root
  // The opened chain: the top person, then each chosen manager. The last one is in focus.
  const chain: OrgCard[] = [root, ...c.path.map((id, i) => c.columns[i + 1].cards.find((k) => k.id === id)).filter((x): x is OrgCard => !!x)]
  const focus = chain[chain.length - 1]
  const managers = chain.slice(0, -1)
  const pathTo = (ids: string[]) => `${base}?root=${root.id}&path=${ids.length ? ids.join(",") : "top"}`
  // Opening someone in focus: their position in the chain decides the path
  const focusHref = (ids: string[], p: OrgCard) => (p.size > 0 ? pathTo(ids) : profile(p.id))

  // Peers: everyone reporting to the same manager as the person in focus
  const peers = chain.length > 1 ? c.columns[chain.length - 1].cards : []
  const parent = managers[managers.length - 1]

  // The focus person's team, each with their own team for "expand"
  const teamOf = "teamOf" in c ? c.teamOf : {}
  const team = c.columns[c.columns.length - 1].cards
  const members: TeamMember[] = team.map((m) => ({
    ...m,
    href: focusHref([...c.path, m.id], m),
    reports: (teamOf[m.id] ?? []).map((r) => ({ ...r, href: focusHref([...c.path, m.id, r.id], r) })),
  }))

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-semibold text-ink leading-tight">Org chart</h1>
        <p className="text-sm text-muted mt-1">{c.summary}</p>
      </div>

      <div className="rounded-xl border border-line bg-page/40 px-4 py-6 sm:px-6">
        {/* Managers above the person in focus */}
        {managers.map((m, i) => (
          <div key={m.id}>
            <ManagerCard p={m} href={pathTo(c.path.slice(0, i))} />
            <Stem />
          </div>
        ))}

        {/* Peers: switch between people with the same manager */}
        {peers.length > 1 && (
          <div className="mb-1">
            <p className="mb-2 text-center text-sm text-muted">
              People reporting to <span className="font-semibold text-ink">{displayName(parent.name)}</span>
            </p>
            <nav aria-label="Colleagues" className="overflow-x-auto pb-1 [scrollbar-width:thin]">
              <ul className="mx-auto flex w-max gap-2 px-1">
                {peers.map((p) => {
                  const on = p.id === focus.id
                  return (
                    <li key={p.id}>
                      <Link
                        href={pathTo([...c.path.slice(0, -1), p.id])}
                        aria-current={on ? "page" : undefined}
                        className={`inline-flex items-center gap-2 whitespace-nowrap rounded-full border py-1 pl-1 pr-3 text-sm transition-colors ${
                          on ? "border-brand bg-brand-tint font-semibold text-brand" : "border-line bg-white text-ink hover:border-brand/50"
                        }`}
                      >
                        <Avatar p={p} size="sm" />
                        {displayName(p.name)}
                        {p.size > 0 && <span className="text-xs font-normal text-muted tabular-nums">{p.size}</span>}
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </nav>
            <Stem />
          </div>
        )}

        {/* The person in focus */}
        <article className="mx-auto w-full max-w-xl rounded-2xl border border-brand/40 bg-white p-5 shadow-[0_8px_24px_rgba(10,39,53,0.08)]">
          <div className="flex items-center gap-4">
            <Avatar p={focus} size="lg" />
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-lg font-semibold text-ink">{displayName(focus.name)}</h2>
              <p className="truncate text-sm text-ink">{focus.designation}</p>
              <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted">
                {focus.department && (
                  <span className="inline-flex items-center gap-1"><Building2 className="h-3.5 w-3.5" aria-hidden /> {focus.department}</span>
                )}
                {focus.location && (
                  <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" aria-hidden /> {focus.location}</span>
                )}
              </p>
              <p className="mt-1 text-xs text-muted">{focus.statusLabel}</p>
            </div>
          </div>
          <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-4">
            <Link
              href={profile(focus.id)}
              className="h-10 px-4 inline-flex items-center gap-2 rounded-lg bg-brand text-sm font-semibold text-white hover:bg-brand-dark"
            >
              <IdCard className="h-4 w-4" aria-hidden /> View profile
            </Link>
            <p className="text-right text-xs text-muted">
              <span className="block font-semibold text-ink tabular-nums">{focus.size.toLocaleString("en-IN")} reports</span>
              <span className="tabular-nums">{focus.direct} direct</span>
            </p>
          </div>
        </article>
        <Stem />

        {/* Their team, with expand */}
        <OrgTeam focusName={focus.name} members={members} />
      </div>

      {/* Other people at the top of the chart */}
      {c.otherRoots.length > 0 && (
        <section aria-labelledby="other-roots" className="space-y-2.5">
          <h2 id="other-roots" className="text-sm font-semibold text-ink">
            Other top-level people <span className="font-normal text-muted">{c.otherRoots.length}</span>
          </h2>
          <ul className="flex flex-wrap gap-2">
            {c.otherRoots.map((r) => (
              <li key={r.id}>
                <Link
                  href={`${base}?root=${r.id}&path=top`}
                  className="inline-flex items-center gap-2 rounded-full border border-line bg-white py-1 pl-1 pr-3 text-sm text-ink hover:border-brand/50"
                >
                  <Avatar p={r} size="sm" />
                  {displayName(r.name)}
                  {r.size > 0 && <span className="text-xs text-muted tabular-nums">{r.size}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
