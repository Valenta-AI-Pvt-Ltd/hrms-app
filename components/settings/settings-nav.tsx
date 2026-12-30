"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Building2, CalendarHeart, CalendarRange, CheckCheck, FlaskConical, KeyRound, Mail, Network, Settings2, ShieldCheck, SlidersHorizontal, UsersRound } from "lucide-react"
import { cn } from "@/lib/utils"

type Group = { title: string; items: { label: string; href: string }[] }

// An icon for each section, by its link. What each one is for is on the Settings home page.
const META: Record<string, { icon: typeof Settings2 }> = {
  "/security": { icon: ShieldCheck },
  "/preferences": { icon: SlidersHorizontal },
  "/company": { icon: Building2 },
  "/users": { icon: UsersRound },
  "/structure": { icon: Network },
  "/leave": { icon: CalendarRange },
  "/holidays": { icon: CalendarHeart },
  "/approvals": { icon: CheckCheck },
  "/general": { icon: Settings2 },
  "/email-templates": { icon: Mail },
  "/sandbox": { icon: FlaskConical },
  "/api-keys": { icon: KeyRound },
}

export function SettingsNav({ orgSlug, groups }: { orgSlug: string; groups: Group[] }) {
  const pathname = usePathname()
  const isActive = (href: string) => pathname === href || pathname.startsWith(href + "/")

  return (
    <nav aria-label="Settings sections">
      {/* Phones and tablets: one row of pills */}
      <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:hidden [&::-webkit-scrollbar]:hidden">
        {groups.flatMap((g) => g.items).map((i) => {
          const href = `/${orgSlug}/settings${i.href}`
          const on = isActive(href)
          const Icon = META[i.href]?.icon ?? Settings2
          return (
            <li key={i.href} className="flex-shrink-0">
              <Link
                href={href}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "inline-flex h-10 items-center gap-2 rounded-full border px-4 text-sm",
                  on ? "border-ink bg-ink font-semibold text-white" : "border-line bg-white font-medium text-ink hover:border-brand-light"
                )}
              >
                <Icon className="h-4 w-4" aria-hidden /> {i.label}
              </Link>
            </li>
          )
        })}
      </ul>

      {/* Desktop: grouped list in a card */}
      <div className="hidden overflow-hidden rounded-2xl border border-line bg-white lg:block">
        {groups.map((g, gi) => (
          <div key={g.title} className={cn("p-1.5", gi > 0 && "border-t border-line")}>
            <p className="px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted">{g.title}</p>
            <ul className="space-y-0.5">
              {g.items.map((i) => {
                const href = `/${orgSlug}/settings${i.href}`
                const on = isActive(href)
                const Icon = META[i.href]?.icon ?? Settings2
                return (
                  <li key={i.href}>
                    <Link
                      href={href}
                      aria-current={on ? "page" : undefined}
                      className={cn("group flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 transition-colors", on ? "bg-brand-tint" : "hover:bg-page")}
                    >
                      <span
                        className={cn(
                          "flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg",
                          on ? "bg-ink text-white" : "bg-page text-muted group-hover:text-ink"
                        )}
                        aria-hidden
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <span className={cn("min-w-0 flex-1 text-[13px] leading-snug", on ? "font-semibold text-brand-dark" : "font-medium text-ink")}>{i.label}</span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </div>
    </nav>
  )
}
