"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { CalendarPlus, LifeBuoy, Plus, Target, Timer, Upload, UserPlus, type LucideIcon } from "lucide-react"

const HR_ROLES = ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"]

/** The "+" in the top bar: shortcuts to create things, HR shortcuts first. */
export function QuickAdd({ orgSlug, role }: { orgSlug: string; role: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const base = `/${orgSlug}`

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false)
    document.addEventListener("mousedown", onDown)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [open])

  const groups: { title: string; items: { label: string; href: string; icon: LucideIcon }[] }[] = [
    ...(HR_ROLES.includes(role)
      ? [{
          title: "People",
          items: [
            { label: "Add employee", href: `${base}/people?add=1`, icon: UserPlus },
            { label: "Import employees", href: `${base}/import`, icon: Upload },
          ],
        }]
      : []),
    {
      title: "For me",
      items: [
        { label: "Apply leave", href: `${base}/leave`, icon: CalendarPlus },
        { label: "Log time", href: `${base}/timesheets?tab=logs`, icon: Timer },
        { label: "New ticket", href: `${base}/helpdesk`, icon: LifeBuoy },
        { label: "Add goal", href: `${base}/performance`, icon: Target },
      ],
    },
  ]

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Create"
        className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand text-white hover:bg-brand-dark"
      >
        <Plus className="h-5 w-5" aria-hidden />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-11 z-30 w-60 overflow-hidden rounded-xl border border-line bg-white py-1.5 shadow-xl">
          {groups.map((g, gi) => (
            <div key={g.title} className={gi > 0 ? "mt-1.5 border-t border-line pt-1.5" : ""}>
              <p className="px-3.5 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wider text-muted">{g.title}</p>
              {g.items.map(({ label, href, icon: Icon }) => (
                <Link
                  key={label}
                  href={href}
                  role="menuitem"
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-3 px-3.5 py-2 text-sm font-medium text-ink hover:bg-page"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-md bg-brand-tint text-brand" aria-hidden>
                    <Icon className="h-4 w-4" />
                  </span>
                  {label}
                </Link>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
