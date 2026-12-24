"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { CalendarHeart } from "lucide-react"
import { CountBadge } from "@/components/leave/count-badge"
import { cn } from "@/lib/utils"

/** Title and main menu of the leave tracker. It stays in place while the page below changes. */
export function LeaveHeader({ orgSlug, name, team, waiting, wfh }: { orgSlug: string; name: string; team: boolean; waiting: number; wfh: number }) {
  const pathname = usePathname()
  const base = `/${orgSlug}/leave`
  const items = [
    { label: "My leave", title: "My leave", href: base, count: 0 },
    ...(team ? [{ label: "Team", title: "Your team", href: `${base}/team`, count: waiting }] : []),
    { label: "Holidays", title: "Holidays", href: `${base}/holidays`, count: 0 },
    { label: "Work from home", title: "Work from home", href: `${base}/work-from-home`, count: wfh },
    { label: "Loss of pay", title: "Loss of pay", href: `${base}/loss-of-pay`, count: 0 },
  ]
  const active = items.find((i) => i.href !== base && pathname.startsWith(i.href)) ?? items[0]
  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-ink text-white" aria-hidden>
          <CalendarHeart className="h-6 w-6" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm text-muted">Leave tracker · {name}</p>
          <h1 className="mt-0.5 text-xl font-semibold leading-tight text-ink sm:text-2xl">{active.title}</h1>
        </div>
      </div>
      <nav aria-label="Leave tracker" className="relative max-w-full self-start overflow-x-auto rounded-full border border-line bg-white p-1 [scrollbar-width:none] md:self-auto">
        <ul className="flex min-w-max gap-1">
          {items.map((i) => {
            const on = i === active
            return (
              <li key={i.href}>
                <Link
                  href={i.href}
                  aria-current={on ? "page" : undefined}
                  className={cn("flex h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors", on ? "bg-ink text-white" : "text-ink hover:bg-page")}
                >
                  {i.label}
                  <CountBadge count={i.count} label="waiting for you" light={on} />
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>
    </div>
  )
}
