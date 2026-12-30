"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { CalendarHeart, CalendarRange, ChevronRight, FlaskConical, Mail, Settings2, ShieldCheck, SlidersHorizontal, UsersRound } from "lucide-react"
import { cn } from "@/lib/utils"

type Group = { title: string; items: { label: string; href: string }[] }

// Icon and one-line hint for each section, by its link
const META: Record<string, { icon: typeof Settings2; hint: string }> = {
  "/security": { icon: ShieldCheck, hint: "Password and privacy" },
  "/preferences": { icon: SlidersHorizontal, hint: "Notifications, dates, language" },
  "/users": { icon: UsersRound, hint: "Access, roles and invites" },
  "/leave": { icon: CalendarRange, hint: "Leave types and allowances" },
  "/email-templates": { icon: Mail, hint: "Design, To and CC of emails" },
  "/sandbox": { icon: FlaskConical, hint: "Try changes safely first" },
  "/holidays": { icon: CalendarHeart, hint: "Weekends and holidays" },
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
          <div key={g.title} className={cn("p-2", gi > 0 && "border-t border-line")}>
            <p className="px-3 pb-1.5 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted">{g.title}</p>
            <ul className="space-y-0.5">
              {g.items.map((i) => {
                const href = `/${orgSlug}/settings${i.href}`
                const on = isActive(href)
                const meta = META[i.href]
                const Icon = meta?.icon ?? Settings2
                return (
                  <li key={i.href}>
                    <Link
                      href={href}
                      aria-current={on ? "page" : undefined}
                      className={cn("group flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors", on ? "bg-brand-tint" : "hover:bg-page")}
                    >
                      <span
                        className={cn(
                          "flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl",
                          on ? "bg-ink text-white" : "bg-page text-muted group-hover:text-ink"
                        )}
                        aria-hidden
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={cn("block truncate text-sm", on ? "font-semibold text-brand-dark" : "font-medium text-ink")}>{i.label}</span>
                        {meta && <span className="block truncate text-xs text-muted">{meta.hint}</span>}
                      </span>
                      {on && <ChevronRight className="h-4 w-4 flex-shrink-0 text-brand" aria-hidden />}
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
