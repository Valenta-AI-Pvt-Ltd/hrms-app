import { Building2, CalendarClock, FileText, HelpCircle, Laptop, Plane, Receipt, ShieldCheck, Users, Wallet } from "lucide-react"
import { asIcon } from "@/lib/helpdesk-cases"

const MAP = { HelpCircle, Laptop, Wallet, FileText, Receipt, CalendarClock, Users, Plane, Building2, ShieldCheck }

/** The lucide icon a category card shows, from the stored icon key. */
export const catIcon = (key: string | null | undefined) => MAP[asIcon(key)]
export const ICON_KEYS = Object.keys(MAP)
