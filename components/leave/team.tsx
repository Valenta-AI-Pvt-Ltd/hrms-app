import Link from "next/link"
import { Avatar } from "@/components/ui/avatar"
import { cn } from "@/lib/utils"
import type { LiveStatus } from "@/server/employees-people"
import type { AwayRow, Reportee } from "@/server/leave-team"

const chip = "inline-block rounded-full px-2.5 py-1 text-xs font-semibold"
const card = "rounded-2xl border border-line bg-white"

const STATUS: Record<LiveStatus, { label?: string; cls: string }> = {
  wfh: { label: "Working from home", cls: "bg-emerald-50 text-emerald-800" },
  office: { label: "In the office", cls: "bg-emerald-50 text-emerald-800" },
  leave: { label: "On leave today", cls: "bg-amber-100 text-amber-900" },
  pending: { label: "Yet to check in", cls: "bg-page text-ink" },
  off: { cls: "bg-page text-ink" }, // "Weekend", or the name of the holiday
  exited: { cls: "bg-page text-ink" },
}

/** One card for each person who reports to me. */
export function Reportees({ people, orgSlug }: { people: Reportee[]; orgSlug: string }) {
  if (people.length === 0)
    return (
      <div className={cn(card, "px-6 py-14 text-center")}>
        <p className="font-semibold text-ink">Nobody reports to you</p>
        <p className="mt-1 text-sm text-muted">People show here when you are set as their manager. Leave requests for you are in the Leave requests tab.</p>
      </div>
    )
  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {people.map((p) => (
        <li key={p.id} className={cn(card, "flex flex-col justify-between gap-4 p-5")}>
          <div className="flex items-center gap-3">
            <Avatar name={p.name} image={p.image} className="h-11 w-11 text-sm" />
            <div className="min-w-0">
              <p className="break-words font-semibold leading-snug text-ink">{p.name}</p>
              <p className="truncate text-xs text-muted">#{p.code}</p>
            </div>
          </div>
          <div className="flex items-end justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              <span className={cn(chip, STATUS[p.status].cls)}>{STATUS[p.status].label ?? p.label}</span>
              {p.waiting && <span className={cn(chip, "bg-sky-50 text-sky-900")}>Leave request pending</span>}
            </div>
            <Link href={`/${orgSlug}/people/${p.id}#leave`} aria-label={`View leave of ${p.name}`} className="flex-shrink-0 py-1 text-sm font-semibold text-brand underline underline-offset-4 hover:text-brand-dark">
              View leave
            </Link>
          </div>
        </li>
      ))}
    </ul>
  )
}

export function OnLeave({ today, next, more, date, everyone, orgSlug }: { today: AwayRow[]; next: AwayRow[]; more: boolean; date: string; everyone: boolean; orgSlug: string }) {
  return (
    <div className="space-y-5">
      <List
        title={`Away today · ${date}`}
        hint={everyone ? "Everyone in the company who is on leave today" : "Who on your team is on leave today"}
        empty="Nobody is on leave today."
        rows={today}
        orgSlug={orgSlug}
        meta={(r) => [`#${r.code}`, r.type, r.location, r.when]}
        badge={() => ({ label: "On leave", cls: "bg-amber-100 text-amber-900" })}
      />
      <List
        title="Coming up"
        hint={more ? "The next 50 requests" : undefined}
        empty="No leave is planned."
        rows={next}
        orgSlug={orgSlug}
        meta={(r) => [`#${r.code}`, r.type, r.when, `Asked on ${r.asked}`]}
        badge={(r) => (r.approved ? { label: "Approved", cls: "bg-emerald-50 text-emerald-800" } : { label: "Awaiting approval", cls: "bg-page text-ink" })}
      />
    </div>
  )
}

function List({
  title,
  hint,
  empty,
  rows,
  orgSlug,
  meta,
  badge,
}: {
  title: string
  hint?: string
  empty: string
  rows: AwayRow[]
  orgSlug: string
  meta: (r: AwayRow) => (string | null)[]
  badge: (r: AwayRow) => { label: string; cls: string }
}) {
  return (
    <section className={cn(card, "px-5")}>
      <div className="border-b border-line py-4">
        <h2 className="font-semibold text-ink">{title}</h2>
        {hint && <p className="mt-0.5 text-sm text-muted">{hint}</p>}
      </div>
      {rows.length === 0 ? (
        <p className="py-6 text-sm text-muted">{empty}</p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((r) => (
            <li key={r.key} className="flex items-center gap-3 py-3.5">
              <Avatar name={r.name} image={r.image} className="h-9 w-9 text-xs" />
              <div className="min-w-0 flex-1">
                <Link href={`/${orgSlug}/people/${r.id}#leave`} className="block truncate font-semibold text-ink hover:text-brand">
                  {r.name}
                </Link>
                <p className="text-xs text-muted">{meta(r).filter(Boolean).join(" · ")}</p>
              </div>
              <span className={cn(chip, "flex-shrink-0", badge(r).cls)}>{badge(r).label}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
