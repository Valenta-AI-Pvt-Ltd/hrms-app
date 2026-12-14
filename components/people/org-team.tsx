"use client"

import { useState } from "react"
import Link from "next/link"
import { ChevronDown, Users } from "lucide-react"
import type { OrgCard } from "@/server/employees-people"

// Status dot on the avatar: green = in, amber = on leave, red = not checked in yet, grey = off
const DOT: Record<string, string> = {
  office: "bg-emerald-500",
  wfh: "bg-emerald-500",
  leave: "bg-amber-500",
  pending: "bg-green-700",
  off: "bg-gray-300",
  exited: "bg-gray-300",
}

function niceName(name: string) {
  return name === name.toUpperCase() ? name.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : name
}
const initialsOf = (name: string) =>
  niceName(name).split(" ").filter(Boolean).map((p) => p[0]).join("").slice(0, 2).toUpperCase()

export type TeamMember = OrgCard & { href: string; reports: (OrgCard & { href: string })[] }

function Avatar({ p, size = "md" }: { p: OrgCard; size?: "md" | "sm" }) {
  const box = size === "md" ? "h-11 w-11 text-sm" : "h-9 w-9 text-xs"
  return (
    <span className="relative flex-shrink-0" title={p.statusLabel}>
      <span className={`flex ${box} items-center justify-center rounded-full bg-brand-tint font-semibold text-brand`}>{initialsOf(p.name)}</span>
      <span className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-white ${DOT[p.status] ?? "bg-gray-300"}`} aria-hidden />
    </span>
  )
}

function Meta({ p }: { p: OrgCard }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-sm font-semibold text-ink group-hover:text-brand">{niceName(p.name)}</span>
      <span className="block truncate text-xs text-muted">{p.designation}</span>
      {p.location && <span className="block truncate text-xs text-muted">{p.location}</span>}
      <span className="sr-only">, {p.statusLabel}</span>
    </span>
  )
}

/**
 * The people reporting to the person in focus, as cards in columns.
 * A card with a team can open to show that team; "Expand team" opens them all.
 */
export function OrgTeam({ focusName, members }: { focusName: string; members: TeamMember[] }) {
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const withTeams = members.filter((m) => m.reports.length > 0)
  const allOpen = withTeams.length > 0 && withTeams.every((m) => open[m.id])

  function toggleAll() {
    const next = !allOpen
    setOpen(Object.fromEntries(withTeams.map((m) => [m.id, next])))
  }

  return (
    <section aria-labelledby="team-heading" className="space-y-4">
      <div className="flex items-center gap-4">
        <span className="h-px flex-1 bg-line" aria-hidden />
        <h2 id="team-heading" className="text-sm text-muted">
          People reporting to <span className="font-semibold text-ink">{niceName(focusName)}</span>
          <span className="ml-1.5 tabular-nums">({members.length})</span>
        </h2>
        <span className="h-px flex-1 bg-line" aria-hidden />
      </div>

      {members.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">{niceName(focusName)} has no direct reports.</p>
      ) : (
        <>
          {withTeams.length > 0 && (
            <div className="flex justify-end">
              <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm text-ink">
                Expand team
                <button
                  type="button"
                  role="switch"
                  aria-checked={allOpen}
                  onClick={toggleAll}
                  className={`relative h-6 w-11 rounded-full transition-colors ${allOpen ? "bg-brand" : "bg-gray-300"}`}
                >
                  <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${allOpen ? "left-[1.375rem]" : "left-0.5"}`} />
                  <span className="sr-only">Expand every team</span>
                </button>
              </label>
            </div>
          )}

          <div className="columns-1 md:columns-2 xl:columns-3 gap-4">
            {members.map((m) => {
              const isOpen = !!open[m.id]
              return (
                <article key={m.id} className="mb-4 break-inside-avoid overflow-hidden rounded-xl border border-line bg-white">
                  <div className="flex items-center gap-2 pr-2">
                    <Link href={m.href} className="group flex min-w-0 flex-1 items-center gap-3 px-4 py-3.5 hover:bg-page/60">
                      <Avatar p={m} />
                      <Meta p={m} />
                    </Link>
                    {m.reports.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setOpen((o) => ({ ...o, [m.id]: !o[m.id] }))}
                        aria-expanded={isOpen}
                        aria-label={`${isOpen ? "Hide" : "Show"} ${niceName(m.name)}'s team`}
                        className="inline-flex h-9 flex-shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-ink hover:bg-page"
                      >
                        <Users className="h-3.5 w-3.5 text-brand" aria-hidden />
                        <span className="tabular-nums">{m.size}</span>
                        <ChevronDown className={`h-4 w-4 text-muted transition-transform ${isOpen ? "rotate-180" : ""}`} aria-hidden />
                      </button>
                    )}
                  </div>

                  {isOpen && (
                    <ul className="divide-y divide-line border-t border-line bg-page/50">
                      {m.reports.map((r) => (
                        <li key={r.id}>
                          <Link href={r.href} className="group flex items-center gap-3 px-4 py-2.5 hover:bg-white">
                            <Avatar p={r} size="sm" />
                            <Meta p={r} />
                            {r.size > 0 && (
                              <span className="inline-flex flex-shrink-0 items-center gap-1 text-xs text-muted">
                                <Users className="h-3.5 w-3.5" aria-hidden />
                                <span className="tabular-nums">{r.size}</span>
                              </span>
                            )}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </article>
              )
            })}
          </div>
        </>
      )}
    </section>
  )
}
