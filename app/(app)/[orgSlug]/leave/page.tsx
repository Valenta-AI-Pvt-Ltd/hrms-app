import { redirect } from "next/navigation"
import { unscopedPrisma } from "@/lib/prisma"
import { requireActor, type Actor } from "@/lib/access"
import { ExtraDays } from "@/components/leave/extra-days"
import { LeaveDashboard } from "@/components/leave/leave-dashboard"
import { isoDay, orgToday } from "@/lib/dates"
import { entitled } from "@/lib/leave-math"
import { myCredits } from "@/server/leave-credits"
import { getOrgSettings } from "@/lib/settings"
import { orgYear } from "@/lib/dates"
import { ensureBalances } from "@/lib/leave-balances"
import { loadCalendar } from "@/lib/holidays"
import { detailLines, halvesNote, leaveKind, type Details } from "@/lib/leave-fields"
import { applyHelp, certificateState } from "@/server/leave-apply"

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
        select: { id: true, locationId: true },
      })
    : null

  if (!employee) {
    return (
      <div className="rounded-2xl border border-line bg-white px-6 py-14 text-center">
        <p className="font-semibold text-ink">You have no leave of your own</p>
        <p className="mt-1 text-sm text-muted">Your account is not linked to an employee record.</p>
      </div>
    )
  }

  const orgId = actor.orgId
  const { timezone } = await getOrgSettings(orgId)
  const currentYear = orgYear(timezone)

  // Creates this year's balance rows (with any carry forward) if they do not exist yet.
  // The same function runs when applying, on the profile page and in the chat.
  await ensureBalances(unscopedPrisma, orgId, [employee.id], currentYear)

  // The form counts days the same way the server will: weekend days from settings and this
  // person's holidays. Requests can be for this year or next.
  const calendarRange = loadCalendar(orgId, new Date(Date.UTC(currentYear, 0, 1)), new Date(Date.UTC(currentYear + 1, 11, 31)))

  const [types, allBalances, myRequests, calendar, credits] = await Promise.all([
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
      include: { leaveType: { select: { name: true, code: true, madeByApp: true } } },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),

    calendarRange,
    myCredits(actor),
  ])
  const help = await applyHelp(actor)
  const requests = await Promise.all(
    myRequests.map(async (r) => ({
      id: r.id, fromDate: r.fromDate, toDate: r.toDate, days: r.days, lopDays: r.lopDays, reason: r.reason, status: r.status, leaveType: r.leaveType,
      note: halvesNote(r),
      lines: detailLines(leaveKind(r.leaveType), r.details as Details | null),
      fileName: r.fileUrl ? (r.fileName ?? "Certificate") : null,
      certificate: await certificateState(orgId, r),
    }))
  )

  // Comp off shows only to people who have some
  const balances = allBalances.filter((b) => !b.leaveType.madeByApp || entitled(b) > 0)
  const leaveTypes = types.filter((t) => !t.madeByApp || balances.some((b) => b.leaveTypeId === t.id))

  const leaveBalances = balances.sort(
    (a, b) => Number(b.leaveType.isActive) - Number(a.leaveType.isActive) || a.leaveType.name.localeCompare(b.leaveType.name)
  )

  return (
    <LeaveDashboard
      orgId={orgId}
      orgSlug={orgSlug}
      employeeId={employee.id}
      leaveTypes={leaveTypes}
      leaveBalances={leaveBalances}
      myRequests={requests}
      help={help}
      calendar={calendar}
      locationId={employee.locationId}
      extraCount={credits.filter((c) => c.status === "PENDING").length}
      extra={<ExtraDays orgSlug={orgSlug} rows={credits} today={isoDay(orgToday(timezone))} />}
    />
  )
}