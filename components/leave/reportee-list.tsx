"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { Search, X, Users, Building2, CalendarOff, Clock, Moon, Hourglass, ChevronRight } from "lucide-react"
import { Avatar } from "@/components/ui/avatar"
import { cn } from "@/lib/utils"
import type { LiveStatus } from "@/server/employees-people"
import type { Reportee } from "@/server/leave-team"

const STATUS: Record<LiveStatus, { label?: string; cls: string; dot: string }> = {
  wfh: { label: "Working from home", cls: "bg-sky-50 text-sky-800 ring-sky-200", dot: "bg-sky-500" },
  office: { label: "In the office", cls: "bg-emerald-50 text-emerald-800 ring-emerald-200", dot: "bg-emerald-500" },
  leave: { label: "On leave today", cls: "bg-violet-50 text-violet-800 ring-violet-200", dot: "bg-violet-500" },
  pending: { label: "Yet to check in", cls: "bg-amber-50 text-amber-800 ring-amber-200", dot: "bg-amber-500" },
  off: { cls: "bg-page text-muted ring-line", dot: "bg-gray-400" }, // "Weekend", or the name of the holiday
  exited: { cls: "bg-page text-muted ring-line", dot: "bg-gray-400" },
}

type Filter = "all" | "in" | "leave" | "pending" | "off" | "waiting"

const FILTERS: { key: Filter; label: string; icon: React.ComponentType<{ className?: string }>; match: (p: Reportee) => boolean }[] = [
  { key: "all", label: "Everyone", icon: Users, match: () => true },
  { key: "in", label: "Working", icon: Building2, match: (p) => p.status === "office" || p.status === "wfh" },
  { key: "leave", label: "On leave", icon: CalendarOff, match: (p) => p.status === "leave" },
  { key: "pending", label: "Yet to check in", icon: Clock, match: (p) => p.status === "pending" },
  { key: "off", label: "Off today", icon: Moon, match: (p) => p.status === "off" || p.status === "exited" },
  { key: "waiting", label: "Waiting for you", icon: Hourglass, match: (p) => p.waiting },
]

const PAGE = 24

/** Everyone who reports to me, built to stay usable with a big team: search, filters, a compact list. */
export function ReporteeList({ people, orgSlug }: { people: Reportee[]; orgSlug: string }) {
  const [q, setQ] = useState("")
  const [filter, setFilter] = useState<Filter>("all")
  const [limit, setLimit] = useState(PAGE)

  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.key, people.filter(f.match).length])) as Record<Filter, number>, [people])
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const match = FILTERS.find((f) => f.key === filter)!.match
    return people.filter((p) => match(p) && (!needle || p.name.toLowerCase().includes(needle) || p.code.toLowerCase().includes(needle)))
  }, [people, q, filter])

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="space-y-3 rounded-2xl border border-line bg-white p-2.5 sm:p-3">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Search your team</span>
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
            <input
              value={q}
              onChange={(e) => { setQ(e.target.value); setLimit(PAGE) }}
              placeholder="Search by name or employee code"
              className="h-10 w-full rounded-xl border border-line bg-page/60 pl-10 pr-9 text-sm text-ink placeholder:text-gray-400 focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/20"
            />
            {q && (
              <button type="button" onClick={() => setQ("")} aria-label="Clear search" className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted hover:bg-page hover:text-ink">
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            )}
          </label>
          <p className="px-1 text-sm text-muted" aria-live="polite">
            Showing <span className="font-semibold text-ink tabular-nums">{shown.length}</span> of {people.length}
          </p>
        </div>
        <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none]" role="group" aria-label="Filter by status">
          {FILTERS.map(({ key, label, icon: Icon }) => {
            const on = filter === key
            if (key !== "all" && counts[key] === 0) return null
            return (
              <button
                key={key}
                type="button"
                aria-pressed={on}
                onClick={() => { setFilter(key); setLimit(PAGE) }}
                className={cn(
                  "inline-flex flex-shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition-colors",
                  on ? "bg-ink text-white" : "bg-page/70 text-muted hover:bg-page hover:text-ink"
                )}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden />
                {label}
                <span className={cn("rounded-full px-1.5 text-xs font-semibold tabular-nums", on ? "bg-white/15" : "bg-white text-ink")}>{counts[key]}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* List */}
      {shown.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-line bg-white px-6 py-12 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-page text-muted"><Search className="h-5 w-5" aria-hidden /></span>
          <p className="text-sm font-semibold text-ink">No one matches</p>
          <p className="text-sm text-muted">Try another name, or pick Everyone.</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-line bg-white">
          <div className="hidden grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_auto] gap-4 border-b border-line bg-page/50 px-5 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted md:grid">
            <span>Employee</span>
            <span>Today</span>
            <span>Leave request</span>
            <span className="sr-only">Open</span>
          </div>
          <ul className="divide-y divide-line">
            {shown.slice(0, limit).map((p) => {
              const look = STATUS[p.status]
              return (
                <li key={p.id}>
                  <Link
                    href={`/${orgSlug}/people/${p.id}#leave`}
                    aria-label={`View leave of ${p.name}`}
                    className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3 transition-colors hover:bg-page/50 sm:px-5 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="relative flex-shrink-0">
                        <Avatar name={p.name} image={p.image} className="h-10 w-10 text-xs" />
                        <span className={cn("absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-white", look.dot)} aria-hidden />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-ink">{p.name}</span>
                        <span className="block truncate text-xs text-muted">#{p.code}</span>
                      </span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-gray-400 transition-transform group-hover:translate-x-0.5 group-hover:text-brand md:order-last" aria-hidden />
                    <span className="col-span-2 flex flex-wrap gap-1.5 pl-[3.25rem] md:col-span-1 md:pl-0">
                      <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset", look.cls)}>
                        <span className={cn("h-1.5 w-1.5 rounded-full", look.dot)} aria-hidden />
                        {look.label ?? p.label}
                      </span>
                      {p.waiting && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-brand-tint px-2.5 py-1 text-xs font-semibold text-brand md:hidden">
                          <Hourglass className="h-3 w-3" aria-hidden />Waiting for you
                        </span>
                      )}
                    </span>
                    <span className="hidden md:block">
                      {p.waiting ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-brand-tint px-2.5 py-1 text-xs font-semibold text-brand">
                          <Hourglass className="h-3 w-3" aria-hidden />Waiting for you
                        </span>
                      ) : (
                        <span className="text-xs text-muted">Nothing waiting</span>
                      )}
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
          {shown.length > limit && (
            <div className="border-t border-line bg-page/40 px-4 py-2.5 text-center">
              <button type="button" onClick={() => setLimit(limit + PAGE)} className="rounded-full px-4 py-1.5 text-sm font-semibold text-brand hover:bg-brand-tint">
                Show {Math.min(PAGE, shown.length - limit)} more
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
