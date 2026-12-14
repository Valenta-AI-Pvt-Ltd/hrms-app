import { CalendarCheck, CalendarDays, Inbox, Sparkles, Timer, UserRound, type LucideIcon } from "lucide-react"

export type SpaceTab = "activities" | "profile" | "leave" | "attendance" | "time" | "assistant"

/** Tabs on the Home overview, in order. Activities is always shown. */
export const SPACE_TABS: { id: SpaceTab; label: string; icon: LucideIcon; hint: string }[] = [
  { id: "activities", label: "Activities", icon: Inbox, hint: "Greeting, to-dos and your week" },
  { id: "profile", label: "Profile", icon: UserRound, hint: "Your work and contact details" },
  { id: "leave", label: "Leave", icon: CalendarDays, hint: "Balances and booked days" },
  { id: "attendance", label: "Attendance", icon: CalendarCheck, hint: "Check-ins this week" },
  { id: "time", label: "Time", icon: Timer, hint: "Timesheets and time logs" },
  { id: "assistant", label: "HR assistant", icon: Sparkles, hint: "Ask questions about HR" },
]
