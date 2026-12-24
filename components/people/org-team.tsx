"use client"

import { useState } from "react"
import Link from "next/link"
import { ChevronDown, Users } from "lucide-react"
import { Avatar } from "@/components/ui/avatar"
import type { OrgCard } from "@/server/employees-people"
import { STATUS_DOT, STATUS_PILL } from "./org-status"

function niceName(name: string) {
  return name === name.toUpperCase() ? name.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : name
}

export type TeamMember = OrgCard & { href: string; reports: (OrgCard & { href: string })[] }

function PersonAvatar({ p, size = "md" }: { p: OrgCard; size?: "md" | "sm" }) {
  const box = size === "md" ? "h-11 w-11 text-sm" : "h-9 w-9 text-xs"
  return (
    <span className="relative flex-shrink-0" title={p.statusLabel}>
      <Avatar name={p.name} image={p.image} className={box} />
      <span className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-white ${STATUS_DOT[p.status] ?? "bg-gray-300"}`} aria-hidden />
    </span>
  )
}

/**
 * The people reporting to the person in focus, as cards hanging from one line.
 * A card with a team can open to show that team; "Expand all" opens them all.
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
      <div className="flex flex-wrap items-center justify-center gap-3">
        <h2 id="team-heading" className="rounded-full border border-brand-light/50 bg-white px-3.5 py-1.5 text-sm text-muted shadow-sm shadow-ink/[0.03]">
          Reporting to <span className="font-semibold text-ink">{niceName(focusName)}</span>
          <span className="ml-1.5 rounded-full bg-brand-tint px-1.5 text-xs font-semibold tabular-nums text-brand">{members.length}</span>
        </h2>
        {withTeams.length > 0 && (
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-brand-light/50 bg-white py-1 pl-3.5 pr-1.5 text-sm text-ink shadow-sm shadow-ink/[0.03]">
            Expand all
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
        )}
      </div>

      {members.length === 0 ? (
        <p className="mx-auto max-w-sm rounded-2xl border border-dashed border-brand-light/60 bg-white py-6 text-center text-sm text-muted">{niceName(focusName)} has no direct reports.</p>
      ) : (
        <div className="md:pt-6">
          {/* Each card hangs from the line by its own stem; the line runs from the first card to the last */}
          <div className="flex flex-col gap-4 md:flex-row md:flex-wrap md:items-start md:justify-center">
            {members.map((m, i) => {
              const isOpen = !!open[m.id]
              return (
                <article
                  key={m.id}
                  className={`relative rounded-2xl border border-brand-light/50 bg-white shadow-sm shadow-ink/[0.03] transition hover:border-brand-light hover:shadow-md motion-safe:animate-rise md:w-[calc(50%-0.5rem)] xl:w-[calc(33.333%-0.667rem)] md:before:absolute md:before:-top-6 md:before:left-1/2 md:before:h-6 md:before:w-0.5 md:before:-translate-x-1/2 md:before:bg-brand-light/70 md:before:content-[''] ${members.length > 1 ? "md:after:absolute md:after:-top-6 md:after:h-0.5 md:after:bg-brand-light/70 md:after:content-[''] md:after:-left-2 md:after:-right-2 md:first:after:left-1/2 md:last:after:right-1/2" : ""}`}
                  style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}
                >
                  <div className="flex items-center gap-2 pr-2">
                    <Link href={m.href} className="group flex min-w-0 flex-1 items-center gap-3 rounded-l-2xl px-4 py-3.5">
                      <PersonAvatar p={m} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-ink group-hover:text-brand">{niceName(m.name)}</span>
                        <span className="block truncate text-xs text-muted">
                          {m.designation}
                          {m.location && ` · ${m.location}`}
                        </span>
                        <span className={`mt-1 inline-flex max-w-full items-center gap-1 truncate rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${STATUS_PILL[m.status] ?? STATUS_PILL.off}`}>
                          <span className={`h-1.5 w-1.5 flex-shrink-0 rounded-full ${STATUS_DOT[m.status] ?? "bg-gray-300"}`} aria-hidden />
                          {m.statusLabel}
                        </span>
                      </span>
                    </Link>
                    {m.reports.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setOpen((o) => ({ ...o, [m.id]: !o[m.id] }))}
                        aria-expanded={isOpen}
                        aria-label={`${isOpen ? "Hide" : "Show"} ${niceName(m.name)}'s team`}
                        className={`inline-flex h-9 flex-shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold transition-colors ${isOpen ? "bg-ink text-white" : "bg-brand-tint text-brand hover:bg-brand-light/40"}`}
                      >
                        <Users className="h-3.5 w-3.5" aria-hidden />
                        <span className="tabular-nums">{m.size}</span>
                        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${isOpen ? "rotate-180" : ""}`} aria-hidden />
                      </button>
                    )}
                  </div>

                  {isOpen && (
                    <ul className="space-y-1 rounded-b-2xl border-t border-line bg-page/60 p-2">
                      {m.reports.map((r) => (
                        <li key={r.id}>
                          <Link href={r.href} className="group flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors hover:bg-white">
                            <PersonAvatar p={r} size="sm" />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-medium text-ink group-hover:text-brand">{niceName(r.name)}</span>
                              <span className="block truncate text-xs text-muted">{r.designation}</span>
                            </span>
                            {r.size > 0 && (
                              <span className="inline-flex flex-shrink-0 items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-muted ring-1 ring-inset ring-line">
                                <Users className="h-3 w-3" aria-hidden />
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
        </div>
      )}
    </section>
  )
}
