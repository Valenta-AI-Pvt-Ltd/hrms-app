import { CalendarRange } from "lucide-react"
import { SettingsHeader } from "@/components/settings/settings-header"
import { requirePageRole } from "@/lib/access"
import { unscopedPrisma } from "@/lib/prisma"
import { getOrgSettings } from "@/lib/settings"
import { orgYear } from "@/lib/dates"
import { LeavePolicy, type LeaveTypeRow } from "@/components/settings/leave-policy"
import { asAccrual } from "@/lib/leave-accrual"

export const metadata = { title: "Leave policy" }

export default async function LeavePolicyPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])
  const { timezone } = await getOrgSettings(actor.orgId)
  const year = orgYear(timezone)

  const [types, pending, balances] = await Promise.all([
    unscopedPrisma.leaveType.findMany({ where: { orgId: actor.orgId, madeByApp: false }, orderBy: { name: "asc" } }),
    unscopedPrisma.leaveRequest.groupBy({
      by: ["leaveTypeId"],
      where: { orgId: actor.orgId, status: "PENDING" },
      _count: { _all: true },
    }),
    unscopedPrisma.leaveBalance.groupBy({
      by: ["leaveTypeId"],
      where: { orgId: actor.orgId, year },
      _count: { _all: true },
    }),
  ])
  const pendingBy = new Map(pending.map((p) => [p.leaveTypeId, p._count._all]))
  const balancesBy = new Map(balances.map((b) => [b.leaveTypeId, b._count._all]))

  const rows: LeaveTypeRow[] = types
    .map((t) => ({
      id: t.id,
      name: t.name,
      code: t.code,
      description: t.description,
      daysAllowed: t.daysAllowed,
      isPaid: t.isPaid,
      lopWhenShort: t.lopWhenShort,
      carryForward: t.carryForward,
      maxCarry: t.maxCarry,
      accrual: asAccrual(t.accrual),
      lapseEachPeriod: t.lapseEachPeriod,
      color: t.color,
      isActive: t.isActive,
      pendingRequests: pendingBy.get(t.id) ?? 0,
      balancesThisYear: balancesBy.get(t.id) ?? 0,
    }))
    .sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.name.localeCompare(b.name))

  return (
    <>
      <SettingsHeader
        icon={CalendarRange}
        title="Leave policy"
        description={`The leave types people can request, how many days each gives per calendar year, and what carries into the next year. Balances are counted per calendar year (${year} now).`}
      />
      <LeavePolicy orgSlug={orgSlug} year={year} types={rows} />
    </>
  )
}
