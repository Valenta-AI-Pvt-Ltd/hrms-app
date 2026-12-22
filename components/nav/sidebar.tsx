"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  LayoutDashboard, Bot, Users, UserPlus, ClipboardList, DoorOpen,
  CalendarOff, Timer, Clock, TrendingUp, DollarSign, GraduationCap,
  Heart, Headphones, BarChart2, FileText, Settings,
  Laptop, ChevronRight, ChevronUp, User, Lock, LogOut, SlidersHorizontal, X,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { Avatar } from "@/components/ui/avatar"
import { signOutAction } from "@/server/actions/signout"

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  LayoutDashboard, Bot, Users, UserPlus, ClipboardList, DoorOpen,
  CalendarOff, Timer, Clock, TrendingUp, DollarSign, GraduationCap,
  Heart, Headphones, BarChart2, FileText, Settings, Laptop,
}

const ALL = ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER", "MANAGER", "EMPLOYEE"]
const HR = ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"]

type Item = {
  label: string
  href: string
  icon: string
  roles: string[]
  employeeHref?: string // where the link goes for a plain employee
  match?: string // path used to decide if the item is highlighted
}

const NAV: { section: string; items: Item[] }[] = [
  {
    section: "Workspace",
    items: [
      { label: "Home", href: "", icon: "LayoutDashboard", roles: ALL },
    ],
  },
  {
    section: "People",
    items: [
      { label: "Employees", href: "/people", icon: "Users", roles: ALL, employeeHref: "/people/directory", match: "/people" },
      { label: "Recruitment", href: "/recruitment", icon: "UserPlus", roles: HR },
      { label: "Onboarding", href: "/onboarding", icon: "ClipboardList", roles: HR },
      { label: "Offboarding", href: "/offboarding", icon: "DoorOpen", roles: HR },
    ],
  },
  {
    section: "Time",
    items: [
      { label: "Leave", href: "/leave", icon: "CalendarOff", roles: ALL },
      { label: "Attendance", href: "/attendance", icon: "Timer", roles: ALL },
      { label: "Timesheets", href: "/timesheets", icon: "Clock", roles: ALL },
    ],
  },
  {
    section: "Performance",
    items: [
      { label: "Performance", href: "/performance", icon: "TrendingUp", roles: ALL },
      { label: "Compensation", href: "/compensation", icon: "DollarSign", roles: HR },
    ],
  },
  {
    section: "Culture",
    items: [
      { label: "Learning", href: "/learning", icon: "GraduationCap", roles: ALL },
      { label: "Engagement", href: "/engagement", icon: "Heart", roles: ALL },
    ],
  },
  {
    section: "Operations",
    items: [
      { label: "IT & Assets", href: "/it-assets", icon: "Laptop", roles: ALL },
      { label: "Help Desk", href: "/helpdesk", icon: "Headphones", roles: ALL },
    ],
  },
  {
    section: "Intelligence",
    items: [
      { label: "Analytics", href: "/analytics", icon: "BarChart2", roles: HR },
      { label: "Documents", href: "/documents", icon: "FileText", roles: ALL },
    ],
  },
  {
    section: "Settings",
    items: [
      { label: "Settings", href: "/settings", icon: "Settings", roles: ALL },
    ],
  },
]

type Props = {
  orgSlug: string
  orgName: string
  plan: string
  userName: string
  userEmail: string
  userImage: string | null
  role: string
  unread?: number // not shown here: the bell in the top bar carries the count
  /** Mobile only: whether the slide-out menu is open. Always visible from lg up. */
  open?: boolean
  onClose?: () => void
}

// A button that opens a plain list of links. Escape and a click outside close it, and focus
// returns to the button. Following a link also closes the mobile drawer.
function UserMenu({
  orgSlug,
  userName,
  userImage,
  role,
  onClose,
}: {
  orgSlug: string
  userName: string
  userImage: string | null
  role: string
  onClose?: () => void
}) {
  const [open, setOpen] = useState(false)
  const wrapperRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return

    function onMouseDown(e: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) setOpen(false)
    }

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false)
        buttonRef.current?.focus()
      }
    }

    document.addEventListener("mousedown", onMouseDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("mousedown", onMouseDown)
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [open])

  function follow() {
    setOpen(false)
    onClose?.()
  }

  const itemClass =
    "flex w-full items-center gap-2.5 h-11 lg:h-9 px-3 rounded-lg text-[15px] lg:text-sm text-white/90 hover:bg-white/10 hover:text-white focus:bg-white/10 focus:outline-none"

  return (
    <div ref={wrapperRef} className="relative px-3 py-3 border-t border-white/10 flex-shrink-0">
      {open && (
        <ul
          id="user-menu"
          aria-label="Your account"
          className="absolute bottom-full left-3 right-3 mb-1 rounded-xl border border-white/10 bg-ink-soft p-1 shadow-lg z-30"
        >
          <li>
            <Link href={`/${orgSlug}/me`} onClick={follow} className={itemClass}>
              <User className="h-4 w-4 flex-shrink-0" aria-hidden />
              My profile
            </Link>
          </li>
          <li>
            <Link href={`/${orgSlug}/settings/preferences`} onClick={follow} className={itemClass}>
              <SlidersHorizontal className="h-4 w-4 flex-shrink-0" aria-hidden />
              Personal preferences
            </Link>
          </li>
          <li>
            <Link href={`/${orgSlug}/settings/security`} onClick={follow} className={itemClass}>
              <Lock className="h-4 w-4 flex-shrink-0" aria-hidden />
              Password and security
            </Link>
          </li>
          <li>
            {/* Server action sign-out: goes straight to the login page */}
            <form action={signOutAction}>
              <button type="submit" className={itemClass}>
                <LogOut className="h-4 w-4 flex-shrink-0" aria-hidden />
                Sign out
              </button>
            </form>
          </li>
        </ul>
      )}

      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="user-menu"
        className="flex w-full items-center gap-2.5 rounded-lg px-1 py-1 text-left hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-light"
      >
        <Avatar name={userName} image={userImage} className="h-9 w-9 bg-white/10 text-xs font-bold text-white" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold truncate">{userName}</p>
          <p className="text-xs text-white/60 truncate capitalize">{role.replace(/_/g, " ").toLowerCase()}</p>
        </div>
        <ChevronUp
          aria-hidden
          className={cn("h-4 w-4 flex-shrink-0 text-white/60 transition-transform", open ? "" : "rotate-180")}
        />
      </button>
    </div>
  )
}
export function Sidebar({ orgSlug, orgName, plan, userName, userImage, role, open = false, onClose }: Props) {
  const pathname = usePathname()

  // Only show the items this role can use, and drop sections that end up empty
  const groups = NAV.map((g) => ({
    section: g.section,
    items: g.items.filter((i) => i.roles.includes(role)),
  })).filter((g) => g.items.length > 0)

  return (
    <aside
      id="app-sidebar"
      className={cn(
        "print:hidden fixed left-0 top-0 h-dvh w-72 max-w-[85vw] lg:w-60 bg-ink text-white flex flex-col z-40 lg:z-20 overflow-hidden",
        "transition-transform duration-200 ease-out lg:translate-x-0",
        open ? "translate-x-0 shadow-2xl" : "-translate-x-full"
      )}
    >

      <div className="px-4 pt-5 pb-3 flex-shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-lg bg-brand flex items-center justify-center flex-shrink-0 font-bold">
            {orgName.charAt(0).toUpperCase() || "V"}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold truncate">{orgName}</p>
            <p className="text-xs text-white/60 capitalize">{plan.toLowerCase()} plan</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="lg:hidden h-10 w-10 -mr-1 rounded-lg flex items-center justify-center text-white/80 hover:bg-white/10"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 pb-3 [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.2)_transparent]">
        {groups.map((group) => (
          <div key={group.section} className="mt-4">
            <p className="text-[11px] font-bold text-white/50 uppercase tracking-[0.12em] px-2.5 mb-1.5">
              {group.section}
            </p>
            {group.items.map((item) => {
              const target = role === "EMPLOYEE" && item.employeeHref ? item.employeeHref : item.href
              const href = `/${orgSlug}${target}`
              const base = `/${orgSlug}${item.match ?? item.href}`
              const isActive = item.href === ""
                ? pathname === `/${orgSlug}`
                : pathname.startsWith(base)
              const Icon = ICON_MAP[item.icon]
              return (
                <Link
                  key={item.label}
                  href={href}
                  aria-current={isActive ? "page" : undefined}
                  onClick={onClose}
                  className={cn(
                    "flex items-center gap-2.5 h-11 lg:h-9 px-2.5 rounded-lg text-[15px] lg:text-sm transition-colors mb-0.5",
                    isActive
                      ? "bg-brand text-white font-semibold"
                      : "text-white/80 hover:bg-white/10 hover:text-white"
                  )}
                >
                  {Icon && <Icon className="h-[18px] w-[18px] flex-shrink-0" />}
                  <span className="truncate">{item.label}</span>
                  {isActive && <ChevronRight className="h-3.5 w-3.5 ml-auto opacity-70" />}
                </Link>
              )
            })}
          </div>
        ))}
      </nav>

      <UserMenu orgSlug={orgSlug} userName={userName} userImage={userImage} role={role} onClose={onClose} />

    </aside>
  )
}