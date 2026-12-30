"use client"

import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { BarChart2, Download, Settings2, UserRound } from "lucide-react"
import { RoleBadge } from "@/components/analytics/role-badge"
import { cn } from "@/lib/utils"

const link = "inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-full border border-line bg-white px-4 text-sm font-semibold text-ink hover:border-brand hover:text-brand"

/** Title, whose data it is, and the tabs this person may open. Changing the tab keeps the filters. */
export function AnalyticsHeader({ orgSlug, role, title, scope, tabs, view, canExport, canConfigure, hasOwn }: { orgSlug: string; role: string; title: string; scope: string; tabs: { id: string; label: string }[]; view: string; canExport: boolean; canConfigure: boolean; hasOwn: boolean }) {
  const path = usePathname()
  const sp = useSearchParams()
  const base = `/${orgSlug}/analytics`
  const query = sp.toString()
  const file = new URLSearchParams(sp.toString())
  file.set("orgSlug", orgSlug)
  file.set("view", view)
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <span aria-hidden className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-ink text-white"><BarChart2 className="h-6 w-6" /></span>
          <div className="min-w-0"><p className="text-[13px] text-muted">Analytics</p><div className="flex flex-wrap items-center gap-x-2.5 gap-y-1"><h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">{title}</h1><RoleBadge role={role} /></div><p className="mt-0.5 text-[13px] text-muted">{scope}</p></div>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          {hasOwn && <Link href={`${base}/me`} className={link}><UserRound className="h-4 w-4" aria-hidden /> My analytics</Link>}
          {canConfigure && <Link href={`${base}/settings`} className={link}><Settings2 className="h-4 w-4" aria-hidden /> Settings</Link>}
          {canExport && <a href={`/api/export/analytics?${file}`} download className={link}><Download className="h-4 w-4" aria-hidden /> Export CSV</a>}
        </div>
      </div>
      <nav aria-label="Analytics pages" className="-mx-4 overflow-x-auto border-b border-line px-4 [scrollbar-width:none] print:hidden sm:mx-0 sm:px-0">
        <ul className="flex min-w-max gap-1">
          {tabs.map((t) => {
            const href = t.id === "overview" ? base : `${base}/${t.id}`
            const on = path === href
            return <li key={t.id}><Link href={query ? `${href}?${query}` : href} aria-current={on ? "page" : undefined} className={cn("-mb-px inline-flex h-11 items-center border-b-2 px-3.5 text-sm", on ? "border-brand font-semibold text-ink" : "border-transparent font-medium text-muted hover:text-ink")}>{t.label}</Link></li>
          })}
        </ul>
      </nav>
    </div>
  )
}
