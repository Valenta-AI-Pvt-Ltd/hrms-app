"use client"

import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { Download, UserRound } from "lucide-react"
import { headBtn, ModuleHead } from "@/components/analytics/module-head"

/** Title, whose data it is, and the tabs this person may open. Changing the tab keeps the filters. */
export function AnalyticsHeader({ orgSlug, role, scope, tabs, view, canExport, canConfigure, hasOwn }: { orgSlug: string; role: string; scope: string; tabs: { id: string; label: string }[]; view: string; canExport: boolean; canConfigure: boolean; hasOwn: boolean }) {
  const path = usePathname()
  const sp = useSearchParams()
  const base = `/${orgSlug}/analytics`
  const query = view === "settings" ? "" : sp.toString()
  const file = new URLSearchParams(sp.toString())
  file.set("orgSlug", orgSlug)
  file.set("view", view)
  const all = [...tabs, ...(canConfigure ? [{ id: "settings", label: "Settings" }] : [])]
  return (
    <ModuleHead
      title="Analytics" role={role} scope={scope} label="Analytics pages"
      actions={(hasOwn || (canExport && view !== "settings")) && (
        <>
          {hasOwn && <Link href={`${base}/me`} className={headBtn}><UserRound aria-hidden /> My analytics</Link>}
          {canExport && view !== "settings" && <a href={`/api/export/analytics?${file}`} download className={headBtn}><Download aria-hidden /> Export</a>}
        </>
      )}
      tabs={all.map((t) => {
        const href = t.id === "overview" ? base : `${base}/${t.id}`
        // Settings counts figures for everyone: the filters of a page do not go with it
        return { href: query && t.id !== "settings" ? `${href}?${query}` : href, label: t.label, on: path === href, ...(t.id === "payroll" ? { off: "Payroll analytics is not available yet. It needs pay runs." } : {}) }
      })}
    />
  )
}
