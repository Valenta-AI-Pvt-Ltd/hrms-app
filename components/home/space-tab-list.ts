import {
  Briefcase, CalendarCheck, CalendarDays, ClipboardCheck, FileText, FolderOpen, Inbox, LifeBuoy, MessageSquareHeart, Newspaper, Sheet, Sparkles, Target, Timer,
  UserRound, type LucideIcon,
} from "lucide-react"

type Tab = { id: string; label: string; icon: LucideIcon; hint: string; more?: boolean }

/** Tabs on the Home overview, in order. Activities is always shown; "more" ones sit in the More menu. */
export const SPACE_TABS = [
  { id: "activities", label: "Activities", icon: Inbox, hint: "Greeting, to-dos and your week" },
  { id: "feeds", label: "Feeds", icon: Newspaper, hint: "Posts from your company and department" },
  { id: "profile", label: "Profile", icon: UserRound, hint: "Your work and contact details" },
  { id: "approvals", label: "Approvals", icon: ClipboardCheck, hint: "Waiting for you, and what you sent" },
  { id: "leave", label: "Leave", icon: CalendarDays, hint: "Balances and booked days" },
  { id: "attendance", label: "Attendance", icon: CalendarCheck, hint: "Check-ins this week" },
  { id: "logs", label: "Time Logs", icon: Timer, hint: "Timer and logged hours" },
  { id: "timesheets", label: "Timesheets", icon: Sheet, hint: "Your weeks and their status" },
  { id: "jobs", label: "Jobs", icon: Briefcase, hint: "Work you log time against" },
  { id: "files", label: "Files", icon: FolderOpen, hint: "Your documents" },
  { id: "cases", label: "Cases", icon: LifeBuoy, hint: "Your help desk tickets" },
  { id: "goals", label: "Goals", icon: Target, hint: "Your goals and progress", more: true },
  { id: "feedback", label: "Feedback", icon: MessageSquareHeart, hint: "Given and received", more: true },
  { id: "related", label: "Related Data", icon: FileText, hint: "Assets, training and travel", more: true },
  { id: "assistant", label: "HR assistant", icon: Sparkles, hint: "Ask questions about HR", more: true },
] as const satisfies readonly Tab[]

export type SpaceTab = (typeof SPACE_TABS)[number]["id"]
export const isMore = (t: Tab) => !!t.more
