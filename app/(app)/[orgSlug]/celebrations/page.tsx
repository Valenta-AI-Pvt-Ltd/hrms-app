import Link from "next/link"
import { notFound } from "next/navigation"
import { Cake, PartyPopper, UserPlus, CalendarHeart } from "lucide-react"
import { requireActor } from "@/lib/access"
import { getHomeData } from "@/server/home"
import { getOrgSettings } from "@/lib/settings"
import { formatDay, isoDay, orgToday, DAY_MS } from "@/lib/dates"

// "2026-12-14" (a calendar day) as a Date at midnight UTC
const asDate = (iso: string) => new Date(`${iso}T00:00:00Z`)

function initialsOf(name: string) {
  return name.split(" ").filter(Boolean).map((p) => p[0]).join("").slice(0, 2).toUpperCase()
}

type Event = {
  key: string
  id: string
  name: string
  designation: string | null
  kind: "birthday" | "anniversary"
  years?: number
}

export default async function CelebrationsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  let actor
  try {
    actor = await requireActor(orgSlug)
  } catch {
    notFound()
  }

  // Same rules as Home (names, job titles and dates only), but every person, not the first 10
  const [{ today }, { timezone }] = await Promise.all([
    getHomeData(actor, new Date(), { listLimit: 1000 }),
    getOrgSettings(actor.orgId),
  ])
  const base = `/${orgSlug}`
  const birthdays = today?.birthdays ?? []
  const anniversaries = today?.anniversaries ?? []
  const newJoiners = today?.newJoiners ?? []

  // Birthdays and anniversaries together, grouped by day, earliest first
  const byDay = new Map<string, Event[]>()
  for (const b of birthdays) {
    ;(byDay.get(b.on) ?? byDay.set(b.on, []).get(b.on)!).push({ key: `b-${b.id}`, id: b.id, name: b.name, designation: b.designation, kind: "birthday" })
  }
  for (const a of anniversaries) {
    ;(byDay.get(a.on) ?? byDay.set(a.on, []).get(a.on)!).push({ key: `a-${a.id}`, id: a.id, name: a.name, designation: a.designation, kind: "anniversary", years: a.years })
  }
  const days = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b))

  const todayIso = isoDay(orgToday(timezone))
  const tomorrowIso = isoDay(new Date(orgToday(timezone).getTime() + DAY_MS))
  const relative = (iso: string) => (iso === todayIso ? "Today" : iso === tomorrowIso ? "Tomorrow" : null)

  const figures = [
    { label: "Birthdays", value: birthdays.length, icon: Cake, href: "#coming-up" },
    { label: "Work anniversaries", value: anniversaries.length, icon: PartyPopper, href: "#coming-up" },
    { label: "New joiners", value: newJoiners.length, icon: UserPlus, href: "#new-joiners" },
  ]

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-semibold text-ink leading-tight">Celebrations</h1>
        <p className="text-sm text-muted mt-1">Birthdays and work anniversaries coming up, and the people who joined recently.</p>
      </div>

      {/* Summary strip, same style as Home */}
      <section aria-label="Summary" className="grid grid-cols-1 sm:grid-cols-3 rounded-xl border border-line overflow-hidden bg-line gap-px">
        {figures.map(({ label, value, icon: Icon, href }) => (
          <a key={label} href={href} className="relative bg-white px-5 py-4 hover:bg-page transition-colors">
            <span className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-lg bg-brand-tint text-brand" aria-hidden>
              <Icon className="h-[18px] w-[18px]" />
            </span>
            <span className="block text-[28px] font-semibold leading-none text-ink tabular-nums">{value}</span>
            <span className="mt-2 block text-sm text-muted">{label}</span>
          </a>
        ))}
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
        {/* Coming up: one block per day */}
        <section id="coming-up" aria-labelledby="coming-up-heading" className="xl:col-span-2 min-w-0 scroll-mt-20 rounded-xl border border-line bg-white">
          <div className="flex items-center gap-2.5 px-5 pt-4 pb-3">
            <CalendarHeart className="h-[18px] w-[18px] text-brand" aria-hidden />
            <h2 id="coming-up-heading" className="text-[15px] font-semibold text-ink">Coming up</h2>
          </div>

          {days.length === 0 ? (
            <p className="px-5 pb-6 text-sm text-muted">No birthdays or work anniversaries coming up.</p>
          ) : (
            <ol className="border-t border-line">
              {days.map(([iso, events]) => {
                const d = asDate(iso)
                const rel = relative(iso)
                return (
                  <li key={iso} className="flex gap-4 border-b border-line px-5 py-4 last:border-b-0">
                    {/* Date block */}
                    <div
                      className={`flex h-14 w-14 flex-shrink-0 flex-col items-center justify-center rounded-xl ${
                        rel === "Today" ? "bg-brand text-white" : "bg-page text-ink"
                      }`}
                    >
                      <span className="text-[11px] font-medium leading-none opacity-80">
                        {d.toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" })}
                      </span>
                      <span className="mt-1 text-lg font-semibold leading-none tabular-nums">
                        {d.toLocaleDateString("en-GB", { day: "numeric", timeZone: "UTC" })}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="mb-2 text-xs font-medium text-muted">
                        {rel ? <span className="font-semibold text-brand">{rel}, </span> : null}
                        {formatDay(d)}
                      </p>
                      <ul className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {events.map((e) => (
                          <li key={e.key} className="min-w-0">
                            <Link
                              href={`${base}/people/${e.id}`}
                              className="group flex items-center gap-3 rounded-lg border border-line px-3 py-2 hover:border-brand/40 hover:bg-brand-tint/30 transition-colors"
                            >
                              <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-brand-tint text-xs font-semibold text-brand">
                                {initialsOf(e.name)}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-semibold text-ink group-hover:text-brand">{e.name}</span>
                                {e.designation && <span className="block truncate text-xs text-muted">{e.designation}</span>}
                              </span>
                              <span className="inline-flex flex-shrink-0 items-center gap-1 rounded-full bg-page px-2 py-0.5 text-[11px] font-medium text-ink">
                                {e.kind === "birthday" ? (
                                  <>
                                    <Cake className="h-3 w-3 text-brand" aria-hidden /> Birthday
                                  </>
                                ) : (
                                  <>
                                    <PartyPopper className="h-3 w-3 text-brand" aria-hidden /> {e.years} {e.years === 1 ? "year" : "years"}
                                  </>
                                )}
                              </span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </li>
                )
              })}
            </ol>
          )}
        </section>

        {/* New joiners */}
        <section id="new-joiners" aria-labelledby="new-joiners-heading" className="min-w-0 scroll-mt-20 rounded-xl border border-line bg-white">
          <div className="flex items-center gap-2.5 px-5 pt-4 pb-3">
            <UserPlus className="h-[18px] w-[18px] text-brand" aria-hidden />
            <h2 id="new-joiners-heading" className="text-[15px] font-semibold text-ink">
              New joiners <span className="font-normal text-muted tabular-nums">{newJoiners.length}</span>
            </h2>
          </div>
          {newJoiners.length === 0 ? (
            <p className="px-5 pb-6 text-sm text-muted">No one has joined recently.</p>
          ) : (
            <ul className="divide-y divide-line border-t border-line">
              {newJoiners.map((p) => (
                <li key={p.id}>
                  <Link href={`${base}/people/${p.id}`} className="group flex items-center gap-3 px-5 py-3 hover:bg-brand-tint/30">
                    <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-brand-tint text-xs font-semibold text-brand">
                      {initialsOf(p.name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-ink group-hover:text-brand">{p.name}</span>
                      {p.designation && <span className="block truncate text-xs text-muted">{p.designation}</span>}
                    </span>
                    <span className="flex-shrink-0 text-right text-xs text-muted whitespace-nowrap">
                      Joined
                      <span className="block font-medium text-ink">{formatDay(asDate(p.joined))}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
