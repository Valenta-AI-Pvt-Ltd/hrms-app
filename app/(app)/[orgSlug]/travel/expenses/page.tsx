import { BadgeCheck, Hourglass, Receipt, Wallet } from "lucide-react"
import { TravelFigures } from "@/components/travel/figures"
import { ExpenseList } from "@/components/travel/expense-list"
import { TravelBar } from "@/components/travel/travel-bar"
import { TravelHeader } from "@/components/travel/travel-header"
import { requirePageRole } from "@/lib/access"
import { canExport } from "@/lib/export"
import type { Search } from "@/lib/it-assets"
import { readTravelFilters } from "@/lib/travel"
import { isHr } from "@/server/it-assets"
import { travelCount, travelPage } from "@/server/travel"

export const metadata = { title: "Travel expenses" }

export default async function TravelExpensesPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<Search> }) {
  const { orgSlug } = await params
  const sp = await searchParams
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER", "MANAGER", "EMPLOYEE"])
  const filters = readTravelFilters(sp)
  const [r, requests] = await Promise.all([travelPage(actor, "expenses", filters), travelCount(actor, "requests")])
  const hr = isHr(actor)
  const links = r.tab === "expenses" ? r.links : []

  return (
    <div className="space-y-4">
      <TravelHeader orgSlug={orgSlug} page="expenses" counts={{ requests, expenses: r.total }} showPermissions={hr} />
      <TravelBar orgSlug={orgSlug} tab="expenses" filters={filters} mayExport={canExport(actor.role)} canAdd={r.canAdd} isHr={hr} choices={r.choices} selfId={actor.employeeId} links={links} currency={r.currency} />
      <TravelFigures
        items={[
          { label: "Claimed", value: r.figures.total, note: "in this view", icon: Receipt, tone: "brand" },
          { label: "Waiting approval", value: r.figures.pending, note: "with the manager", icon: Hourglass, tone: "amber", alert: r.figures.pending > 0 },
          { label: "Waiting payment", value: r.figures.approved, note: "with Finance", icon: Wallet, tone: "violet" },
          { label: "Paid", value: r.figures.paid, note: "reimbursed", icon: BadgeCheck, tone: "green" },
        ]}
      />
      <ExpenseList orgSlug={orgSlug} rows={r.rows} total={r.total} page={r.page} pages={r.pages} size={filters.size} choices={r.choices} isHr={hr} selfId={actor.employeeId} links={links} currency={r.currency} />
    </div>
  )
}
