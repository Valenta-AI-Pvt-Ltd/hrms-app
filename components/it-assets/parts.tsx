import Link from "next/link"
import { FileSignature, HousePlus, Laptop, ShieldCheck } from "lucide-react"
import { Avatar } from "@/components/ui/avatar"
import { ASSET_PAGES, ROWS, type AssetPage, type Search } from "@/lib/it-assets"
import { cn } from "@/lib/utils"
import type { PersonLine } from "@/server/it-assets"

/* The parts the three IT & Assets pages share. */

const PAGE_ICON: Record<AssetPage, React.ComponentType<{ className?: string }>> = { agreements: FileSignature, takeHome: HousePlus, security: ShieldCheck }

export function AssetHeader({ orgSlug, page }: { orgSlug: string; page: AssetPage }) {
  const { label, about } = ASSET_PAGES[page]
  return (
    <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-ink text-white" aria-hidden><Laptop className="h-6 w-6" /></span>
        <div className="min-w-0">
          <p className="text-[13px] text-muted">IT · Assets &amp; security</p>
          <h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">{label}</h1>
          <p className="mt-0.5 text-[13px] text-muted">{about}</p>
        </div>
      </div>
      <nav aria-label="IT and assets" className="relative max-w-full self-start overflow-x-auto rounded-2xl border border-line bg-white p-1 [scrollbar-width:none] xl:self-center">
        <ul className="flex">
          {(Object.keys(ASSET_PAGES) as AssetPage[]).map((k) => {
            const Icon = PAGE_ICON[k]
            return (
              <li key={k}>
                <Link
                  href={`/${orgSlug}/it-assets${ASSET_PAGES[k].path}`}
                  aria-current={k === page ? "page" : undefined}
                  className={cn("flex items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2.5 text-sm font-semibold transition", k === page ? "bg-ink text-white" : "text-muted hover:bg-page hover:text-ink")}
                >
                  <Icon className="h-4 w-4" aria-hidden />
                  {ASSET_PAGES[k].label}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>
    </div>
  )
}

export type Figure = { label: string; value: string | number; note: string; alert?: boolean }
export function Figures({ items }: { items: Figure[] }) {
  return (
    <dl aria-label="Summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map((f) => (
        <div key={f.label} className="rounded-2xl border border-line bg-white px-4 py-4 sm:px-5">
          <dt className="text-xs text-muted">{f.label}</dt>
          <dd>
            <span className={cn("mt-1 block text-2xl font-semibold tabular-nums", f.alert ? "text-red-700" : "text-ink")}>{f.value}</span>
            <span className="mt-1 block text-xs text-muted">{f.note}</span>
          </dd>
        </div>
      ))}
    </dl>
  )
}

/** Scrolls sideways inside its frame on small screens, also with the keyboard. */
export function Table({ label, heads, empty, width, children }: { label: string; heads: string[]; empty: string | null; width: string; children: React.ReactNode }) {
  if (empty)
    return (
      <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-14 text-center">
        <p className="text-[15px] font-semibold text-ink">Nothing to show</p>
        <p className="mt-1 text-sm text-muted">{empty} Try another choice under Showing, or reset the filters.</p>
      </div>
    )
  return (
    <div role="region" aria-label={label} tabIndex={0} className="overflow-x-auto rounded-2xl border border-line bg-white">
      <table className={cn("w-full text-left text-sm text-ink", width)}>
        <thead className="bg-page/70">
          <tr>
            {heads.map((h) => (
              <th key={h} scope="col" className="whitespace-nowrap border-b border-line px-3 py-3 text-[11px] font-semibold uppercase tracking-wide text-muted first:pl-4 last:pr-4">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line [&_td:first-child]:pl-4 [&_td:last-child]:pr-4 [&_td]:px-3 [&_td]:py-3">{children}</tbody>
      </table>
    </div>
  )
}

export function Person({ orgSlug, person, line }: { orgSlug: string; person: PersonLine; line: string }) {
  return (
    <Link href={`/${orgSlug}/people/${person.id}`} className="group flex items-center gap-2.5">
      <Avatar name={person.name} image={person.image} className="h-9 w-9 text-[11px]" />
      <span className="min-w-0">
        <span className="block font-semibold text-ink group-hover:text-brand">{person.name}</span>
        <span className="block text-xs text-muted">{line}</span>
      </span>
    </Link>
  )
}

const TONES = {
  green: "bg-emerald-50 text-emerald-800",
  blue: "bg-brand-tint text-brand-dark",
  violet: "bg-violet-50 text-violet-800",
  amber: "bg-amber-100 text-amber-900",
  red: "bg-red-50 text-red-700",
  grey: "bg-gray-100 text-gray-700",
}
export function Tag({ tone, children }: { tone: keyof typeof TONES; children: React.ReactNode }) {
  return <span className={cn("inline-block rounded-full px-2.5 py-1 text-xs font-semibold", TONES[tone])}>{children}</span>
}

/** Decorative: the number is always written next to it. */
export function Bar({ percent }: { percent: number }) {
  return (
    <span aria-hidden className="block h-1.5 overflow-hidden rounded-full bg-gray-200">
      <span className="block h-full rounded-full bg-brand" style={{ width: `${percent}%` }} />
    </span>
  )
}

export function linkWith(path: string, sp: Search, changes: Record<string, string>) {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries({ ...sp, ...changes })) if (typeof v === "string" && v) p.set(k, v)
  return `${path}?${p}`
}

export function MoreRows({ path, sp, shown, total }: { path: string; sp: Search; shown: number; total: number }) {
  if (shown >= total) return null
  return (
    <p className="text-center text-sm text-muted">
      Showing {shown} of {total}.{" "}
      <Link scroll={false} href={linkWith(path, sp, { show: String(shown + ROWS) })} className="font-semibold text-brand hover:underline">
        Show more
      </Link>
    </p>
  )
}
