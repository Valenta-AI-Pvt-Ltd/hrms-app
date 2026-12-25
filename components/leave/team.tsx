import Link from "next/link"
import { Users, CalendarOff, CalendarClock, Hourglass, PartyPopper, CalendarDays, MapPin } from "lucide-react"
import { Avatar } from "@/components/ui/avatar"
import { ReporteeList } from "./reportee-list"
import { cn } from "@/lib/utils"
import type { AwayRow, Reportee } from "@/server/leave-team"

const chip = "inline-block rounded-full px-2.5 py-1 text-xs font-semibold"
const card = "rounded-2xl border border-line bg-white"

/** One card for each person who reports to me. */
export function Reportees({ people, orgSlug }: { people: Reportee[]; orgSlug: string }) {
  if (people.length === 0)
    return (
      <div className="flex flex-col items-center rounded-2xl border border-dashed border-line bg-white px-6 py-14 text-center">
        <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-page text-muted"><Users className="h-6 w-6" aria-hidden /></span>
        <p className="font-semibold text-ink">Nobody reports to you</p>
        <p className="mt-1 text-sm text-muted">People show here when you are set as their manager. Leave requests for you are in the Leave requests tab.</p>
      </div>
    )
  return <ReporteeList people={people} orgSlug={orgSlug} />
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const dayOf = (iso: string) => ({ day: Number(iso.slice(8, 10)), month: MONTHS[Number(iso.slice(5, 7)) - 1], key: iso.slice(0, 7) })
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1

export function OnLeave({ today, next, more, date, everyone, orgSlug }: { today: AwayRow[]; next: AwayRow[]; more: boolean; date: string; everyone: boolean; orgSlug: string }) {
  const waiting = next.filter((r) => !r.approved).length
  return (
    <div className="space-y-5">
      {/* Summary */}
      <dl className="grid grid-cols-3 gap-3">
        {[
          { label: "Away today", value: today.length, icon: CalendarOff, tone: "bg-violet-50 text-violet-700" },
          { label: "Coming up", value: next.length + (more ? "+" : ""), icon: CalendarClock, tone: "bg-brand-tint text-brand" },
          { label: "Awaiting approval", value: waiting, icon: Hourglass, tone: "bg-amber-50 text-amber-700" },
        ].map(({ label, value, icon: Icon, tone }) => (
          <div key={label} className="flex items-center gap-3 rounded-2xl border border-line bg-white p-3 sm:p-4">
            <span className={cn("hidden h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl sm:flex", tone)} aria-hidden><Icon className="h-5 w-5" /></span>
            <div className="min-w-0">
              <dt className="truncate text-xs text-muted sm:text-sm">{label}</dt>
              <dd className="text-xl font-semibold tabular-nums text-ink sm:text-2xl">{value}</dd>
            </div>
          </div>
        ))}
      </dl>

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        {/* Away today */}
        <section className={cn(card, "overflow-hidden")}>
          <Head icon={CalendarOff} tone="bg-violet-50 text-violet-700" title="Away today" sub={`${date} · ${everyone ? "everyone in the company" : "your team"}`} count={today.length} />
          {today.length === 0 ? (
            <Empty icon={PartyPopper} text="Nobody is on leave today." />
          ) : (
            <ul className="space-y-2 p-4 sm:p-5">
              {today.map((r) => (
                <li key={r.key}>
                  <Link href={`/${orgSlug}/people/${r.id}#leave`} className="group flex items-center gap-3 rounded-xl border border-line p-3 transition-colors hover:bg-page/50">
                    <span className="relative flex-shrink-0">
                      <Avatar name={r.name} image={r.image} className="h-10 w-10 text-xs" />
                      <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-violet-500 ring-2 ring-white" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-ink group-hover:text-brand">{r.name}</span>
                      <Facts r={r} showDates={r.start !== r.end} />
                    </span>
                    <span className={cn(chip, "flex-shrink-0 bg-violet-50 text-violet-800 ring-1 ring-inset ring-violet-200")}>
                      {r.end > r.start ? `Back after ${dayOf(r.end).day} ${dayOf(r.end).month}` : "Today"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Coming up, grouped by month */}
        <section className={cn(card, "overflow-hidden")}>
          <Head icon={CalendarClock} tone="bg-brand-tint text-brand" title="Coming up" sub={more ? "The next 50 requests" : "Approved and waiting leave ahead"} count={next.length} />
          {next.length === 0 ? (
            <Empty icon={CalendarClock} text="No leave is planned." />
          ) : (
            <div className="max-h-[36rem] space-y-4 overflow-y-auto p-4 [scrollbar-width:thin] sm:p-5">
              {Object.entries(next.reduce<Record<string, AwayRow[]>>((g, r) => ((g[dayOf(r.start).key] ??= []).push(r), g), {})).map(([key, rows]) => (
                <div key={key}>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
                    {MONTHS[Number(key.slice(5, 7)) - 1]} {key.slice(0, 4)} <span className="font-medium normal-case tracking-normal">· {rows.length}</span>
                  </h3>
                  <ul className="space-y-2">
                    {rows.map((r) => {
                      const d = dayOf(r.start)
                      return (
                        <li key={r.key}>
                          <Link href={`/${orgSlug}/people/${r.id}#leave`} className="group flex items-center gap-3 rounded-xl border border-line p-3 transition-colors hover:bg-page/50">
                            <span className="flex h-12 w-12 flex-shrink-0 flex-col items-center justify-center rounded-xl bg-ink text-white">
                              <span className="text-base font-bold leading-none">{d.day}</span>
                              <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-wide text-brand-light">{d.month}</span>
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="flex min-w-0 items-center gap-2">
                                <Avatar name={r.name} image={r.image} className="h-5 w-5 text-[9px]" />
                                <span className="truncate text-sm font-semibold text-ink group-hover:text-brand">{r.name}</span>
                              </span>
                              <Facts r={r} showDates asked />
                            </span>
                            <span className={cn(chip, "flex-shrink-0 ring-1 ring-inset", r.approved ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-amber-50 text-amber-800 ring-amber-200")}>
                              {r.approved ? "Approved" : "Waiting"}
                            </span>
                          </Link>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

function Head({ icon: Icon, tone, title, sub, count }: { icon: React.ComponentType<{ className?: string }>; tone: string; title: string; sub: string; count: number }) {
  return (
    <div className="flex items-center gap-3 border-b border-line px-5 py-3.5">
      <span className={cn("flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl", tone)} aria-hidden><Icon className="h-[18px] w-[18px]" /></span>
      <div className="min-w-0 flex-1">
        <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
        <p className="truncate text-xs text-muted">{sub}</p>
      </div>
      <span className="rounded-full bg-page px-2.5 py-0.5 text-xs font-semibold tabular-nums text-ink">{count}</span>
    </div>
  )
}

function Empty({ icon: Icon, text }: { icon: React.ComponentType<{ className?: string }>; text: string }) {
  return (
    <div className="m-5 flex flex-col items-center gap-2 rounded-xl border border-dashed border-line px-4 py-8 text-center">
      <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-page text-muted"><Icon className="h-5 w-5" aria-hidden /></span>
      <p className="text-sm text-muted">{text}</p>
    </div>
  )
}

function Facts({ r, showDates, asked }: { r: AwayRow; showDates?: boolean; asked?: boolean }) {
  const n = daysBetween(r.start, r.end)
  return (
    <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
      <span className="rounded-md bg-violet-50 px-1.5 py-0.5 font-medium text-violet-700">{r.type}</span>
      {showDates && <span className="inline-flex items-center gap-1"><CalendarDays className="h-3 w-3" aria-hidden />{r.when}{n > 1 ? ` · ${n} days` : ""}</span>}
      {r.location && <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" aria-hidden />{r.location}</span>}
      <span className="text-gray-400">#{r.code}</span>
      {asked && <span className="text-gray-400">Asked {r.asked}</span>}
    </span>
  )
}
