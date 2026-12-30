"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  LayoutDashboard, Bot, Users, UserPlus, ClipboardList, DoorOpen,
  CalendarOff, Timer, Clock, TrendingUp, DollarSign, GraduationCap,
  Heart, Headphones, BarChart2, FileText, Settings,
  Laptop, MessagesSquare, Building2, Plane, ChartSpline, ChevronRight, X,
} from "lucide-react"
import { cn } from "@/lib/utils"

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  LayoutDashboard, Bot, Users, UserPlus, ClipboardList, DoorOpen,
  CalendarOff, Timer, Clock, TrendingUp, DollarSign, GraduationCap,
  Heart, Headphones, BarChart2, FileText, Settings, Laptop, MessagesSquare, Building2, Plane, ChartSpline,
}

const ALL = ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER", "MANAGER", "EMPLOYEE"]
const HR = ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"]
const LEADS = [...HR, "MANAGER"]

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
      { label: "Travel", href: "/travel", icon: "Plane", roles: ALL },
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
      { label: "HR Desk", href: "/hr-desk", icon: "MessagesSquare", roles: ALL },
      { label: "General", href: "/general", icon: "Building2", roles: ALL },
      { label: "IT & Assets", href: "/it-assets", icon: "Laptop", roles: ALL },
      { label: "Help Desk", href: "/helpdesk", icon: "Headphones", roles: ALL },
    ],
  },
  {
    section: "Intelligence",
    items: [
      { label: "Analytics", href: "/analytics", icon: "BarChart2", roles: LEADS },
      { label: "Forecasting", href: "/forecasting", icon: "ChartSpline", roles: LEADS },
      { label: "My analytics", href: "/analytics/me", icon: "BarChart2", roles: ["EMPLOYEE"] },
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
  role: string
  sandbox?: boolean
  /** Phone and tablet: whether the slide-out menu is open. */
  open?: boolean
  onClose?: () => void
}

export function Sidebar({ orgSlug, orgName, plan, role, sandbox = false, open = false, onClose }: Props) {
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
        "print:hidden fixed left-0 top-0 h-dvh w-72 max-w-[85vw] lg:w-60 3xl:w-72 bg-ink text-white flex flex-col z-40 lg:z-20 overflow-hidden",
        // invisible: the links of a closed menu cannot be reached with the keyboard either
        "transition-[transform,visibility] duration-200 ease-out motion-reduce:transition-none",
        open ? "translate-x-0 shadow-2xl" : "invisible -translate-x-full",
        "lg:visible lg:translate-x-0" // always open from lg up
      )}
    >

      <div className="px-4 pt-5 pb-3 flex-shrink-0 3xl:px-5 3xl:pt-7 3xl:pb-4">
        <div className="flex items-center gap-2.5 3xl:gap-3">
          <div className="h-9 w-9 3xl:h-11 3xl:w-11 3xl:rounded-xl 3xl:text-lg rounded-lg bg-brand flex items-center justify-center flex-shrink-0 font-bold">
            {orgName.charAt(0).toUpperCase() || "V"}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[15px] 3xl:text-base font-semibold truncate">{orgName}</p>
            {sandbox ? (
              <p className="mt-0.5 inline-block rounded bg-amber-400 px-1.5 text-[11px] font-bold uppercase tracking-wide text-ink">Sandbox</p>
            ) : (
              <p className="text-xs 3xl:text-[13px] text-white/60 capitalize">{plan.toLowerCase()} plan</p>
            )}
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

      <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 pb-3 3xl:px-4 [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.2)_transparent]">
        {groups.map((group) => (
          <div key={group.section} className="mt-4 3xl:mt-6">
            <p className="text-[11px] font-bold text-white/50 uppercase tracking-[0.12em] px-2.5 mb-1.5 3xl:px-3 3xl:mb-2 3xl:text-xs">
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
                    "flex items-center gap-2.5 h-11 lg:h-9 px-2.5 rounded-lg text-[15px] lg:text-sm transition-colors mb-0.5 3xl:h-11 3xl:gap-3 3xl:px-3 3xl:rounded-xl 3xl:text-[15px] 3xl:mb-1",
                    isActive
                      ? "bg-brand text-white font-semibold"
                      : "text-white/80 hover:bg-white/10 hover:text-white"
                  )}
                >
                  {Icon && <Icon className="h-[18px] w-[18px] 3xl:h-5 3xl:w-5 flex-shrink-0" />}
                  <span className="truncate">{item.label}</span>
                  {isActive && <ChevronRight className="h-3.5 w-3.5 ml-auto opacity-70" />}
                </Link>
              )
            })}
          </div>
        ))}
      </nav>

    </aside>
  )
}