import Link from "next/link"
import { Building2, MapPin, Hash, ArrowUpRight } from "lucide-react"
import type { PersonCard as Person } from "@/server/employees-people"

// Status badge colours: green = in, amber = on leave, red = not checked in yet, grey = off or left
const BADGE: Record<string, { dot: string; badge: string }> = {
  office: { dot: "bg-emerald-500", badge: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  wfh: { dot: "bg-emerald-500", badge: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  leave: { dot: "bg-amber-500", badge: "bg-amber-50 text-amber-800 ring-amber-200" },
  pending: { dot: "bg-green-700", badge: "bg-green-50 text-green-800 ring-green-200" },
  off: { dot: "bg-gray-400", badge: "bg-gray-50 text-gray-600 ring-gray-200" },
  exited: { dot: "bg-gray-400", badge: "bg-gray-50 text-gray-600 ring-gray-200" },
}

/** Names imported in capitals ("ASHUTOSH MISHRA") read better in normal case. */
export function displayName(name: string) {
  return name === name.toUpperCase()
    ? name.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())
    : name
}

/** One person as a profile card: status, avatar, name, role, details, View profile. */
export function PersonTile({ person, orgSlug }: { person: Person; orgSlug: string }) {
  const b = BADGE[person.status] ?? BADGE.off
  const name = displayName(person.name)
  const href = `/${orgSlug}/people/${person.id}`

  return (
    <article className="group relative flex h-full flex-col rounded-xl border border-line bg-white p-5 transition hover:border-brand/40 hover:shadow-[0_8px_24px_rgba(10,39,53,0.08)]">
      <span
        className={`absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${b.badge}`}
      >
        <span className={`h-1.5 w-1.5 rounded-full ${b.dot}`} aria-hidden />
        {person.statusLabel}
      </span>

      <div className="mt-4 flex flex-col items-center text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-brand-tint text-lg font-semibold text-brand ring-4 ring-white shadow-sm">
          {person.initials}
        </span>
        <h3 className="mt-3 w-full truncate text-[15px] font-semibold text-ink">
          {/* The whole card is clickable through this link */}
          <Link href={href} className="after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none">
            {name}
          </Link>
        </h3>
        <p className="w-full truncate text-[13px] text-muted">{person.designation}</p>
      </div>

      <dl className="mt-4 space-y-1.5 border-t border-line pt-4 text-[13px]">
        <div className="flex items-center gap-2 min-w-0">
          <dt className="sr-only">Department</dt>
          <Building2 className="h-3.5 w-3.5 flex-shrink-0 text-gray-400" aria-hidden />
          <dd className="truncate text-ink">{person.department}</dd>
        </div>
        <div className="flex items-center gap-2 min-w-0">
          <dt className="sr-only">Location</dt>
          <MapPin className="h-3.5 w-3.5 flex-shrink-0 text-gray-400" aria-hidden />
          <dd className="truncate text-ink">{person.location}</dd>
        </div>
        <div className="flex items-center gap-2 min-w-0">
          <dt className="sr-only">Employee code</dt>
          <Hash className="h-3.5 w-3.5 flex-shrink-0 text-gray-400" aria-hidden />
          <dd className="truncate text-muted tabular-nums">{person.code}</dd>
        </div>
      </dl>

      <span
        aria-hidden
        className="mt-4 inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-line text-sm font-semibold text-ink transition-colors group-hover:border-brand group-hover:bg-brand group-hover:text-white"
      >
        View profile <ArrowUpRight className="h-4 w-4" />
      </span>
    </article>
  )
}

/** Responsive grid of person cards. */
export function PersonGrid({ people, orgSlug }: { people: Person[]; orgSlug: string }) {
  return (
    <ul className="grid grid-cols-1 min-[480px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4">
      {people.map((p) => (
        <li key={p.id}>
          <PersonTile person={p} orgSlug={orgSlug} />
        </li>
      ))}
    </ul>
  )
}
