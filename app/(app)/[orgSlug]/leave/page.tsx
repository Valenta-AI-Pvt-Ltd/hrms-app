import { redirect } from "next/navigation"
import { unscopedPrisma } from "@/lib/prisma"
import { requireActor, type Actor } from "@/lib/access"
import { LeaveDashboard } from "@/components/leave/leave-dashboard"
import { getOrgSettings } from "@/lib/settings"
import { orgYear } from "@/lib/dates"
import { ensureBalances } from "@/lib/leave-balances"
import { approvalsFor, canSeeApprovals } from "@/server/approvals"
import { loadCalendar } from "@/lib/holidays"

export const metadata = { title: "Leave" }


export default async function LeavePage({
  params,
}: {
  params: Promise<{ orgSlug: string }>
}) {
  const { orgSlug } = await params

  let actor: Actor | null = null
  try {
    actor = await requireActor(orgSlug)
  } catch {
    actor = null
  }
  if (!actor) redirect("/login")

  const employee = actor.employeeId
    ? await unscopedPrisma.employee.findFirst({
        where: { id: actor.employeeId, orgId: actor.orgId },
        select: { id: true, firstName: true, lastName: true, locationId: true },
      })
    : null

  if (!employee) {
    return (
      <div className="flex items-center justify-center py-20">
        <p className="text-gray-500">No employee record found for your account.</p>
      </div>
    )
  }

  const orgId = actor.orgId
  const { timezone } = await getOrgSettings(orgId)
  const currentYear = orgYear(timezone)

  // Requests waiting for this person, by the workspace's approval routing (the same rule the
  // approve and reject actions check). HR roles and anyone with reports get the approvals view.
  const approvals = await approvalsFor(actor)
  const isManager = canSeeApprovals(approvals.routing, actor)
  const pendingIds = approvals.mine.leave.slice(0, 100).map((p) => p.id)

  // Creates this year's balance rows (with any carry forward) if they do not exist yet.
  // The same function runs when applying, on the profile page and in the chat.
  await ensureBalances(unscopedPrisma, orgId, [employee.id], currentYear)

  // The form counts days the same way the server will: weekend days from settings and this
  // person's holidays. Requests can be for this year or next.
  const calendarRange = loadCalendar(orgId, new Date(Date.UTC(currentYear, 0, 1)), new Date(Date.UTC(currentYear + 1, 11, 31)))

  const [leaveTypes, balances, myRequests, pendingRequests, calendar] = await Promise.all([
    // Only active types can be chosen for a new request
    unscopedPrisma.leaveType.findMany({
      where: { orgId, isActive: true },
      orderBy: { name: "asc" },
    }),

    // Archived types still show here while the person has a balance for them
    unscopedPrisma.leaveBalance.findMany({
      where: { orgId, employeeId: employee.id, year: currentYear },
      include: { leaveType: true },
    }),

    unscopedPrisma.leaveRequest.findMany({
      where: { orgId, employeeId: employee.id },
      include: { leaveType: { select: { name: true, code: true } } },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),

    isManager
      ? unscopedPrisma.leaveRequest.findMany({
          where: { orgId, status: "PENDING", id: { in: pendingIds } },
          include: {
            leaveType: { select: { name: true, code: true } },
            employee: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                user: { select: { name: true } },
                department: { select: { name: true } },
              },
            },
          },
          orderBy: { createdAt: "asc" },
          take: 100,
        })
      : Promise.resolve([]),
    calendarRange,
  ])

  const leaveBalances = balances.sort(
    (a, b) => Number(b.leaveType.isActive) - Number(a.leaveType.isActive) || a.leaveType.name.localeCompare(b.leaveType.name)
  )

  return (
    <LeaveDashboard
      orgId={orgId}
      orgSlug={orgSlug}
      employeeId={employee.id}
      employeeName={employee.firstName + " " + employee.lastName}
      isManager={isManager}
      leaveTypes={leaveTypes}
      leaveBalances={leaveBalances}
      myRequests={myRequests}
      pendingRequests={pendingRequests}
      year={currentYear}
      calendar={calendar}
      locationId={employee.locationId}
    />
  )
}