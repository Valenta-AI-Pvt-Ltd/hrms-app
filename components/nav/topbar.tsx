"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Bell, Menu, ChevronRight, Home as HomeIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { QuickAdd } from "./quick-add"
import { UserMenu } from "./user-menu"

const ROUTE_LABELS: Record<string, string> = {
  "": "Home",
  agent: "AI Agent",
  me: "My profile",
  notifications: "Notifications",
  celebrations: "Celebrations",
  people: "Employees",
  recruitment: "Recruitment",
  onboarding: "Onboarding",
  offboarding: "Offboarding",
  leave: "Leave",
  attendance: "Attendance",
  timesheets: "Timesheets",
  performance: "Performance",
  compensation: "Compensation",
  learning: "Learning",
  engagement: "Engagement",
  helpdesk: "Help Desk",
  "it-assets": "IT & Assets",
  "hr-desk": "HR Desk",
  general: "General",
  analytics: "Analytics",
  forecasting: "Forecasting",
  documents: "Documents",
  account: "Account",
  import: "Import employees",
  admin: "Admin",
  billing: "Billing",
  settings: "Settings",
}

const SUB_LABELS: Record<string, string> = {
  directory: "Directory",
  "org-chart": "Org chart",
  approvals: "Approvals",
  print: "Print",
  reports: "Reports",
  team: "Your team",
  "work-from-home": "Work from home",
  "loss-of-pay": "Loss of pay",
  users: "Users and roles",
  holidays: "Holidays",
  onboarding: "Onboarding checklist",
  clearance: "Clearance",
  "exit-interviews": "Exit interviews",
  security: "Password and security",
  preferences: "Personal preferences",
  "take-home": "Take-home passes",
  "security-hygiene": "Security hygiene",
  faq: "FAQ",
  requests: "My requests",
  tickets: "All tickets",
  manage: "Manage",
  workforce: "Workforce",
  attendance: "Attendance",
  leave: "Leave",
  recruitment: "Recruitment",
  payroll: "Payroll",
  performance: "Performance",
  me: "My analytics",
  headcount: "Headcount",
  attrition: "People leaving",
  scenarios: "Scenarios",
  accuracy: "Accuracy",
  settings: "Settings",
  sandbox: "Sandbox",
  changes: "Compare and publish",
  history: "History",
  emails: "Held emails",
  "email-templates": "Email templates",
  company: "Company",
  structure: "Departments and locations",
  general: "General",
  "api-keys": "API keys",
}

type Props = {
  orgSlug: string
  orgName: string
  userName: string
  userImage: string | null
  role?: string
  unread?: number
  menuOpen?: boolean
  onMenu?: () => void
}

export function Topbar({ orgSlug, orgName, userName, userImage, role = "EMPLOYEE", unread = 0, menuOpen = false, onMenu }: Props) {
  const pathname = usePathname()
  const parts = pathname.replace(`/${orgSlug}`, "").split("/").filter(Boolean)

  // Breadcrumb trail: Home > Section > Sub page. Unknown ids (e.g. an employee) show as "Details".
  const crumbs: { label: string; href: string }[] = [{ label: "Home", href: `/${orgSlug}` }]
  parts.forEach((p, i) => {
    const label = i === 0
      ? ROUTE_LABELS[p] ?? p
      : SUB_LABELS[p] ?? (/^[a-z0-9]{12,}$/i.test(p) ? "Details" : p.charAt(0).toUpperCase() + p.slice(1).replace(/-/g, " "))
    crumbs.push({ label, href: `/${orgSlug}/${parts.slice(0, i + 1).join("/")}` })
  })

  return (
    <header
      className={cn(
        "print:hidden fixed top-0 right-0 left-0 h-14 border-b border-line bg-white/90 backdrop-blur z-20",
        "lg:left-60 3xl:left-72"
      )}
    >
      <div className="mx-auto flex h-full w-full max-w-[1920px] items-center gap-2 px-3 sm:gap-4 sm:px-6 lg:px-8">
      <button
        type="button"
        onClick={onMenu}
        aria-label="Open menu"
        aria-controls="app-sidebar"
        aria-expanded={menuOpen}
        className="lg:hidden h-10 w-10 rounded-lg flex items-center justify-center text-ink hover:bg-page"
      >
        <Menu className="h-5 w-5" />
      </button>
      <nav aria-label="Breadcrumb" className="min-w-0">
        <ol className="flex items-center gap-1.5 text-sm min-w-0">
          <li className="hidden sm:flex items-center gap-1.5 text-muted">
            <HomeIcon className="h-4 w-4" aria-hidden />
            <span className="truncate max-w-[10rem]">{orgName}</span>
          </li>
          {crumbs.map((c, i) => {
            const last = i === crumbs.length - 1
            // Home is already shown by the workspace name, except when it is the current page
            if (i === 0 && !last) return null
            return (
              <li key={c.href} className={`flex items-center gap-1.5 min-w-0 ${last ? "" : "hidden sm:flex"}`}>
                <ChevronRight className="hidden sm:block h-3.5 w-3.5 text-gray-400 flex-shrink-0" aria-hidden />
                {last ? (
                  <span aria-current="page" className="font-semibold text-ink truncate text-[15px] sm:text-sm">{c.label}</span>
                ) : (
                  <Link href={c.href} className="text-muted hover:text-brand truncate">{c.label}</Link>
                )}
              </li>
            )
          })}
        </ol>
      </nav>

      <div className="ml-auto flex items-center gap-2">
        <QuickAdd orgSlug={orgSlug} role={role} />
        <Link
          href={`/${orgSlug}/notifications`}
          aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
          className="relative h-10 w-10 rounded-lg flex items-center justify-center text-ink hover:bg-page"
        >
          <Bell className="h-5 w-5" />
          {unread > 0 && (
            <span className="absolute top-2 right-2 h-2.5 w-2.5 rounded-full bg-brand ring-2 ring-white" />
          )}
        </Link>
        <UserMenu orgSlug={orgSlug} userName={userName} userImage={userImage} role={role} />
      </div>
      </div>
    </header>
  )
}
