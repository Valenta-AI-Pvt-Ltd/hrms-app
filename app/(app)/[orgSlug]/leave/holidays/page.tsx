import Link from "next/link"
import { YearSelect } from "@/components/leave/year-select"
import { requireActor } from "@/lib/access"
import { orgToday } from "@/lib/dates"
import { getDisplay } from "@/lib/preferences"
import { getOrgSettings } from "@/lib/settings"
import { cn } from "@/lib/utils"
import { holidayList } from "@/server/holiday-list"

export const metadata = { title: "Holidays" }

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
  const [list, show] = await Promise.all([holidayList(actor, orgToday(timezone), await searchParams), getDisplay()])
  const base = `/${orgSlug}/leave/holidays`
  const hrefOf = (country: string | null, year: number) => `${base}?${new URLSearchParams({ ...(country ? { country } : {}), year: String(year) })}`
  const manage = actor.role === "SUPER_ADMIN" || actor.role === "HR_ADMIN"

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Country">
          <ul className="flex flex-wrap gap-2">
            {list.countries.map((c) => (
              <li key={c}>
                <Link
                  href={hrefOf(c, list.year)}
                  aria-current={c === list.country ? "page" : undefined}
                  className={cn("inline-flex h-9 items-center rounded-full border px-4 text-sm", c === list.country ? "border-ink bg-ink font-semibold text-white" : "border-gray-300 bg-white text-ink hover:bg-page")}
                >
                  {c}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex items-center gap-3">
          {manage && (
            <Link href={`/${orgSlug}/settings/holidays`} className="text-sm font-semibold text-brand hover:text-brand-dark">
              Manage holidays
            </Link>
          )}
          <YearSelect year={list.year} options={list.years.map((y) => ({ year: y, href: hrefOf(list.country, y) }))} />
        </div>
      </div>

      {list.cards.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-300 px-6 py-14 text-center">
          <p className="font-semibold text-ink">No holidays for {list.year} yet</p>
          <p className="mt-1 text-sm text-muted">HR adds them in Settings, under Holidays and working week.</p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {list.cards.map((h) => (
            <li key={h.date + h.name} className="flex overflow-hidden rounded-2xl border border-line bg-white">
              <div className={cn("flex w-24 flex-shrink-0 flex-col items-center justify-center py-5 sm:w-28", h.past ? "bg-page text-muted" : "bg-ink text-white")}>
                <span className="text-[28px] font-semibold leading-none tabular-nums">{show.day(h.date, { day: "numeric" })}</span>
                <span className="mt-1.5 text-sm">{show.day(h.date, { month: "short" })}</span>
              </div>
              <div className="min-w-0 self-center px-5 py-4">
                <h2 className="break-words font-semibold text-ink">{h.name}</h2>
                <p className="text-sm text-muted">
                  {show.day(h.date, { weekday: "long" })} · {h.optional ? "Optional holiday" : "Public holiday"}
                  {h.where && ` · Only ${h.where}`}
                </p>
                {h.next && <span className="mt-2 inline-block rounded-full bg-brand-tint px-2.5 py-1 text-xs font-semibold text-brand-dark">{h.next}</span>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
