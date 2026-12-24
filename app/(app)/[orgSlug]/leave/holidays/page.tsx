import Link from "next/link"
import { CalendarCheck2, CalendarRange, Check, ChevronDown, ChevronLeft, ChevronRight, Globe2, MapPin, PartyPopper, Settings2, Sofa, Sparkles, Sun } from "lucide-react"
import { requireActor } from "@/lib/access"
import { DAY_MS, orgToday } from "@/lib/dates"
import { getDisplay } from "@/lib/preferences"
import { getOrgSettings } from "@/lib/settings"
import { cn } from "@/lib/utils"
import { holidayList, type HolidayCard } from "@/server/holiday-list"

export const metadata = { title: "Holidays" }

const weekdayOf = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay()
/** A holiday next to a weekend makes a long weekend; one on a weekend is not an extra day off. */
const extra = (h: HolidayCard) => {
  const d = weekdayOf(h.date)
  return d === 0 || d === 6 ? "weekend" : d === 1 || d === 5 ? "long" : null
}

export default async function HolidaysPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>
  searchParams: Promise<{ country?: string; year?: string }>
}) {
  const { orgSlug } = await params
  const actor = await requireActor(orgSlug)
  const { timezone } = await getOrgSettings(actor.orgId)
  const today = orgToday(timezone)
  const [list, show] = await Promise.all([holidayList(actor, today, await searchParams), getDisplay()])
  const base = `/${orgSlug}/leave/holidays`
  const hrefOf = (country: string | null, year: number) => `${base}?${new URLSearchParams({ ...(country ? { country } : {}), year: String(year) })}`
  const manage = actor.role === "SUPER_ADMIN" || actor.role === "HR_ADMIN"

  const yi = list.years.indexOf(list.year)
  const prevYear = yi > 0 ? list.years[yi - 1] : null
  const nextYear = yi >= 0 && yi < list.years.length - 1 ? list.years[yi + 1] : null

  const next = list.cards.find((h) => h.next)
  const daysTo = next ? Math.round((Date.parse(`${next.date}T00:00:00Z`) - today.getTime()) / DAY_MS) : 0
  const publicCount = list.cards.filter((h) => !h.optional).length
  const optionalCount = list.cards.length - publicCount
  const ahead = list.cards.filter((h) => !h.past).length
  const longWeekends = list.cards.filter((h) => !h.optional && extra(h) === "long").length

  const upcoming = list.cards.filter((h) => !h.past)
  const earlier = list.cards.filter((h) => h.past)
  const todayKey = today.toISOString().slice(0, 7)
  // Month by month, in date order
  const months = new Map<string, HolidayCard[]>()
  for (const h of list.cards) {
    const key = h.date.slice(0, 7)
    months.set(key, [...(months.get(key) ?? []), h])
  }

  const stats = [
    { label: "Public holidays", value: publicCount, icon: CalendarCheck2, tile: "bg-brand-tint text-brand" },
    { label: "Optional", value: optionalCount, icon: Sparkles, tile: "bg-[#efeaf8] text-[#5b3f94]" },
    { label: "Still ahead", value: ahead, icon: CalendarRange, tile: "bg-emerald-50 text-emerald-700" },
    { label: "Long weekends", value: longWeekends, icon: Sofa, tile: "bg-amber-50 text-amber-700" },
  ]

  return (
    <div className="space-y-5">
      {/* Country and year */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-light/40 bg-white p-2">
        <nav aria-label="Country" className="max-w-full overflow-x-auto [scrollbar-width:none]">
          <ul className="flex gap-1">
            {list.countries.map((c) => {
              const on = c === list.country
              return (
                <li key={c}>
                  <Link
                    href={hrefOf(c, list.year)}
                    aria-current={on ? "page" : undefined}
                    className={cn("inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-xl px-4 text-sm font-semibold transition-colors", on ? "bg-ink text-white" : "text-muted hover:bg-brand-tint/50 hover:text-ink")}
                  >
                    <Globe2 className="h-4 w-4" aria-hidden />
                    {c}
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {manage && (
            <Link href={`/${orgSlug}/settings/holidays`} className="inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-brand hover:bg-brand-tint/60">
              <Settings2 className="h-4 w-4" aria-hidden /> <span className="hidden sm:inline">Manage holidays</span>
            </Link>
          )}
          <div className="flex items-center rounded-xl bg-page p-1" role="group" aria-label="Year">
            {prevYear ? (
              <Link href={hrefOf(list.country, prevYear)} aria-label={`Holidays of ${prevYear}`} className="flex h-8 w-8 items-center justify-center rounded-lg text-ink hover:bg-white"><ChevronLeft className="h-4 w-4" /></Link>
            ) : (
              <span className="flex h-8 w-8 items-center justify-center text-gray-300" aria-hidden><ChevronLeft className="h-4 w-4" /></span>
            )}
            <span className="w-14 text-center text-sm font-semibold tabular-nums text-ink">{list.year}</span>
            {nextYear ? (
              <Link href={hrefOf(list.country, nextYear)} aria-label={`Holidays of ${nextYear}`} className="flex h-8 w-8 items-center justify-center rounded-lg text-ink hover:bg-white"><ChevronRight className="h-4 w-4" /></Link>
            ) : (
              <span className="flex h-8 w-8 items-center justify-center text-gray-300" aria-hidden><ChevronRight className="h-4 w-4" /></span>
            )}
          </div>
        </div>
      </div>

      {list.cards.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-brand-light/60 bg-white px-6 py-14 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-tint text-brand" aria-hidden><PartyPopper className="h-5 w-5" /></span>
          <p className="mt-3 font-semibold text-ink">No holidays for {list.year} yet</p>
          <p className="mt-1 text-sm text-muted">HR adds them in Settings, under Holidays and working week.</p>
        </div>
      ) : (
        <>
          {/* Next holiday and the year in numbers */}
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-[minmax(0,1.5fr)_repeat(2,minmax(0,1fr))] lg:grid-rows-2">
            {next ? (
              <div className="relative col-span-2 overflow-hidden rounded-2xl bg-gradient-to-br from-ink via-[#123446] to-brand p-5 text-white shadow-lg shadow-ink/10 motion-safe:animate-[rise_.4s_ease-out] lg:col-span-1 lg:row-span-2 sm:p-6">
                <span className="pointer-events-none absolute -right-10 -top-12 h-44 w-44 rounded-full bg-white/5" aria-hidden />
                <span className="pointer-events-none absolute -bottom-16 right-20 h-36 w-36 rounded-full bg-brand-light/10" aria-hidden />
                <div className="relative flex items-start gap-4">
                  <span className="flex w-16 flex-shrink-0 flex-col overflow-hidden rounded-2xl bg-white text-center shadow-lg shadow-black/20" aria-hidden>
                    <span className="bg-amber-400 py-1 text-[11px] font-bold uppercase tracking-wide text-ink">{show.day(next.date, { month: "short" })}</span>
                    <span className="py-1.5 text-2xl font-semibold leading-none tabular-nums text-ink">{show.day(next.date, { day: "numeric" })}</span>
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-brand-light">Next holiday</p>
                    <h2 className="mt-0.5 break-words text-xl font-semibold leading-tight sm:text-2xl">{next.name}</h2>
                    <p className="mt-1 text-sm text-white/70">{show.day(next.date, { weekday: "long", day: "numeric", month: "long" })}</p>
                  </div>
                </div>
                <div className="relative mt-5 flex flex-wrap items-end justify-between gap-3">
                  <p className="flex items-baseline gap-2">
                    <span className="text-5xl font-semibold leading-none tabular-nums">{daysTo}</span>
                    <span className="text-sm text-white/70">{daysTo === 0 ? "it is today" : daysTo === 1 ? "day to go" : "days to go"}</span>
                  </p>
                  {extra(next) === "long" && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-3 py-1 text-xs font-semibold text-amber-200 ring-1 ring-inset ring-amber-300/30">
                      <Sofa className="h-3.5 w-3.5" aria-hidden /> Long weekend
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div className="col-span-2 flex items-center gap-4 rounded-2xl bg-ink p-5 text-white lg:col-span-1 lg:row-span-2">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10" aria-hidden><Check className="h-6 w-6" /></span>
                <div>
                  <p className="font-semibold">No more public holidays in {list.year}</p>
                  <p className="mt-0.5 text-sm text-white/70">{nextYear ? "See next year with the arrow above." : "Plan your leave for the rest of the year."}</p>
                </div>
              </div>
            )}
            {stats.map((s) => (
              <div key={s.label} className="flex items-center gap-3 rounded-2xl border border-brand-light/40 bg-white p-3.5 sm:p-4">
                <span className={cn("flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl", s.tile)} aria-hidden><s.icon className="h-[18px] w-[18px]" /></span>
                <div className="min-w-0">
                  <p className="text-2xl font-semibold leading-none tabular-nums text-ink">{s.value}</p>
                  <p className="mt-1 truncate text-xs text-muted sm:text-sm">{s.label}</p>
                </div>
              </div>
            ))}
          </section>

          {/* The year at a glance: each month, its holidays as dots. A month opens its part of the list. */}
          <section aria-labelledby="glance-heading" className="rounded-2xl border border-brand-light/40 bg-white p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 id="glance-heading" className="text-[15px] font-semibold text-ink">{list.year} at a glance</h2>
              <span className="flex items-center gap-3 text-[11px] font-semibold text-muted">
                <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-brand" aria-hidden />Public</span>
                <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#7a5ab8]" aria-hidden />Optional</span>
              </span>
            </div>
            <ol className="grid grid-cols-4 gap-2 sm:grid-cols-6 xl:grid-cols-12">
              {Array.from({ length: 12 }, (_, m) => {
                const key = `${list.year}-${String(m + 1).padStart(2, "0")}`
                const items = months.get(key) ?? []
                const isNow = key === todayKey
                const gone = key < todayKey
                const inner = (
                  <>
                    <span className={cn("text-xs font-semibold", isNow ? "text-white" : gone ? "text-muted" : "text-ink")}>{show.day(`${key}-01`, { month: "short" })}</span>
                    <span className="mt-1.5 flex h-2 items-center justify-center gap-1" aria-hidden>
                      {items.map((h) => <span key={h.date + h.name} className={cn("h-2 w-2 rounded-full", h.optional ? "bg-[#7a5ab8]" : isNow ? "bg-amber-300" : "bg-brand", gone && "opacity-40")} />)}
                    </span>
                    <span className={cn("mt-1 text-[10px]", isNow ? "text-white/70" : "text-muted")}>{items.length ? `${items.length} ${items.length === 1 ? "holiday" : "holidays"}` : "—"}</span>
                  </>
                )
                const box = cn("flex flex-col items-center rounded-xl px-1 py-2.5 text-center transition", isNow ? "bg-ink" : items.length ? "bg-brand-tint/50 hover:bg-brand-tint" : "bg-page/60")
                return (
                  <li key={key}>
                    {items.length ? <a href={`#m-${key}`} className={box}>{inner}</a> : <span className={box}>{inner}</span>}
                  </li>
                )
              })}
            </ol>
          </section>

          {/* Timeline: what is coming first, the rest folded away */}
          <section aria-labelledby="coming-heading" className="rounded-2xl border border-brand-light/40 bg-white">
            <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3.5 sm:px-5">
              <h2 id="coming-heading" className="flex items-center gap-2 text-[15px] font-semibold text-ink">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-tint text-brand" aria-hidden><CalendarRange className="h-4 w-4" /></span>
                {upcoming.length ? "Coming up" : `All holidays of ${list.year}`}
              </h2>
              <span className="rounded-full bg-page px-2.5 py-0.5 text-xs font-semibold tabular-nums text-muted">{upcoming.length ? upcoming.length : list.cards.length}</span>
            </div>
            {upcoming.length > 0 && (
              <ol className="px-4 py-2 sm:px-5">
                {upcoming.map((h, i) => <TimelineItem key={h.date + h.name} h={h} first={i === 0 || upcoming[i - 1].date.slice(0, 7) !== h.date.slice(0, 7)} last={i === upcoming.length - 1} show={show} daysTo={daysTo} />)}
              </ol>
            )}
            {earlier.length > 0 && (
              <details open={upcoming.length === 0} className="group border-t border-line">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3.5 text-sm font-semibold text-muted hover:bg-page/50 sm:px-5 [&::-webkit-details-marker]:hidden">
                  <span className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600" aria-hidden />
                    {upcoming.length ? `Earlier in ${list.year}` : "Past holidays"}
                    <span className="rounded-full bg-page px-2 py-0.5 text-[11px] tabular-nums">{earlier.length}</span>
                  </span>
                  <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden />
                </summary>
                <ol className="px-4 pb-2 sm:px-5">
                  {earlier.map((h, i) => <TimelineItem key={h.date + h.name} h={h} first={i === 0 || earlier[i - 1].date.slice(0, 7) !== h.date.slice(0, 7)} last={i === earlier.length - 1} show={show} daysTo={daysTo} />)}
                </ol>
              </details>
            )}
          </section>
        </>
      )}
    </div>
  )
}

type Show = Awaited<ReturnType<typeof getDisplay>>

/** One holiday on the timeline: the date, a dot on the line, and the holiday with its tags. */
function TimelineItem({ h, first, last, show, daysTo }: { h: HolidayCard; first: boolean; last: boolean; show: Show; daysTo: number }) {
  const e = extra(h)
  const isNext = !!h.next
  const month = h.date.slice(0, 7)
  return (
    <li id={first ? `m-${month}` : undefined} className="scroll-mt-24">
      {first && (
        <p className="pb-1 pt-3 text-[11px] font-bold uppercase tracking-wider text-muted">{show.day(`${month}-01`, { month: "long" })}</p>
      )}
      <div className="grid grid-cols-[3.25rem_1.25rem_minmax(0,1fr)] gap-x-2 sm:grid-cols-[4rem_1.5rem_minmax(0,1fr)] sm:gap-x-3">
        <div className="py-3 text-right">
          <p className={cn("text-2xl font-semibold leading-none tabular-nums", h.past ? "text-muted" : "text-ink")}>{show.day(h.date, { day: "numeric" })}</p>
          <p className="mt-1 text-[11px] font-semibold uppercase text-muted">{show.day(h.date, { weekday: "short" })}</p>
        </div>
        <div className="relative flex justify-center" aria-hidden>
          <span className={cn("absolute inset-y-0 w-0.5", h.past ? "bg-line" : "bg-brand-light/60", last && "bottom-1/2")} />
          <span
            className={cn(
              "relative mt-4 h-3.5 w-3.5 rounded-full ring-4 ring-white",
              h.past ? "bg-gray-300" : isNext ? "bg-brand outline outline-2 outline-offset-2 outline-brand/40 motion-safe:animate-pulse" : h.optional ? "bg-[#7a5ab8]" : "bg-brand"
            )}
          />
        </div>
        <div className="py-1.5">
          <div className={cn("rounded-xl border px-3.5 py-2.5 transition", isNext ? "border-brand bg-brand-tint/50 shadow-sm" : h.past ? "border-transparent bg-page/60" : "border-line bg-white hover:border-brand-light")}>
            <div className="flex items-start justify-between gap-2">
              <h3 className={cn("break-words text-[15px] font-semibold", h.past ? "text-muted" : "text-ink")}>{h.name}</h3>
              {isNext && <span className="flex-shrink-0 rounded-full bg-brand px-2.5 py-0.5 text-[11px] font-semibold text-white">{daysTo === 0 ? "Today" : daysTo === 1 ? "Tomorrow" : `In ${daysTo} days`}</span>}
            </div>
            <p className="mt-1.5 flex flex-wrap gap-1.5">
              <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold", h.optional ? "bg-[#efeaf8] text-[#5b3f94]" : "bg-brand-tint text-brand", h.past && "opacity-70")}>
                {h.optional ? <Sparkles className="h-3 w-3" aria-hidden /> : <Sun className="h-3 w-3" aria-hidden />}
                {h.optional ? "Optional" : "Public"}
              </span>
              {e === "long" && !h.optional && (
                <span className={cn("inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800", h.past && "opacity-70")}><Sofa className="h-3 w-3" aria-hidden /> Long weekend</span>
              )}
              {e === "weekend" && <span className="rounded-full bg-page px-2 py-0.5 text-[11px] font-semibold text-muted ring-1 ring-inset ring-line">On a weekend</span>}
              {h.where && (
                <span className="inline-flex items-center gap-1 rounded-full bg-page px-2 py-0.5 text-[11px] font-semibold text-muted ring-1 ring-inset ring-line"><MapPin className="h-3 w-3" aria-hidden /> Only {h.where}</span>
              )}
            </p>
          </div>
        </div>
      </div>
    </li>
  )
}
