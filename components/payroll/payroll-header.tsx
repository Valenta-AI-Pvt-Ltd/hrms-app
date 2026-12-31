import Link from "next/link"
import { BookOpen, CalendarDays, ChartColumn, DoorOpen, HandCoins, History, Landmark, Layers, Receipt, ReceiptText, Send, Settings, Wallet } from "lucide-react"
import { TabStrip } from "@/components/payroll/tab-strip"
import { cn } from "@/lib/utils"

const PAGES = {
  months: { label: "Months", title: "Payroll months", about: "One-time pay, deductions and unpaid days of each month", icon: CalendarDays },
  salaries: { label: "Salaries", title: "Salaries", about: "What each person earns, and the changes that wait for approval", icon: Wallet },
  claims: { label: "Claims", title: "Claims", about: "Work costs and travel claims that are paid with the salary", icon: Receipt },
  loans: { label: "Loans", title: "Loans and advances", about: "Money that people pay back from their salary", icon: HandCoins },
  arrears: { label: "Arrears", title: "Arrears", about: "Pay for months that are finished, for example after a late raise", icon: History },
  leavers: { label: "Leavers", title: "Leavers", about: "The final settlement of people who leave", icon: DoorOpen },
  payments: { label: "Payments", title: "Bank payments", about: "Pay the salaries of a locked month, and record what the bank did", icon: Landmark },
  returns: { label: "Returns", title: "Returns", about: "What the company pays and files for PF, ESI and taxes", icon: Send },
  reports: { label: "Reports", title: "Payroll reports", about: "Lists of the locked months, to check and to download", icon: ChartColumn },
  accounts: { label: "Accounts", title: "Payroll accounts", about: "The journal of each payroll for your accounting software", icon: BookOpen },
  structures: { label: "Structures", title: "Salary structures", about: "How a yearly CTC is split into basic, HRA and other components", icon: Layers },
  tax: { label: "Tax", title: "Tax declarations", about: "What people declare to save income tax, their proofs, and pay from an earlier employer", icon: ReceiptText },
  settings: { label: "Settings", title: "Payroll settings", about: "Approval and the legal rules that your payroll adviser confirms", icon: Settings },
} as const
export type PayrollPage = keyof typeof PAGES

/** admin: false for an HR manager, who sees only the months, without amounts */
export function PayrollHeader({ orgSlug, page, title, waiting = 0, admin = true }: { orgSlug: string; page: PayrollPage; title?: string; waiting?: number; admin?: boolean }) {
  const Icon = PAGES[page].icon
  return (
    <div className="flex flex-col gap-4">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-ink text-white" aria-hidden><Icon className="h-6 w-6" /></span>
        <div className="min-w-0">
          <p className="truncate text-[13px] text-muted">Pay · Payroll</p>
          <h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">{title ?? PAGES[page].title}</h1>
          <p className="mt-0.5 text-[13px] text-muted">{PAGES[page].about}</p>
        </div>
      </div>
      <TabStrip page={page}>
          {(Object.keys(PAGES) as PayrollPage[]).filter((k) => admin || k === "months").map((k) => {
            const TabIcon = PAGES[k].icon, on = k === page
            return (
              <li key={k}>
                <Link href={`/${orgSlug}/payroll/${k}`} aria-current={on ? "page" : undefined} className={cn("flex items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2.5 text-sm font-semibold", on ? "bg-ink text-white" : "text-muted hover:bg-page hover:text-ink")}>
                  <TabIcon className="h-4 w-4" aria-hidden />
                  {PAGES[k].label}
                  {k === "salaries" && waiting > 0 && <span className="rounded-full bg-amber-400 px-1.5 text-xs leading-5 tabular-nums text-ink" title="Waiting for approval">{waiting}</span>}
                </Link>
              </li>
            )
          })}
      </TabStrip>
    </div>
  )
}
