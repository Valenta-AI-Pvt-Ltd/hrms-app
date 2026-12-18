import "server-only"
import type { Actor } from "@/lib/access"
import { DAY_MS, isoDay, mondayOf } from "@/lib/dates"
import { SHORT_DATE } from "@/lib/display"
import { getDisplay } from "@/lib/preferences"
import { unscopedPrisma } from "@/lib/prisma"
import { entryCode, isFormName, RELATED_FORMS } from "@/lib/related-forms"
import { duration, WEEKS_BACK } from "@/lib/time-log"
import { weekTotals, type SheetWeek } from "@/server/work-totals"

export type RequestState = "waiting" | "approved" | "rejected" | "sent_back" | "withdrawn"
export type MyRequest = { id: string; what: string; detail: string; state: RequestState; sent: string; reason: string | null; href: string }

const STATE: Record<string, RequestState> = {
  PENDING: "waiting", submitted: "waiting", APPROVED: "approved", AUTO_APPROVED: "approved", approved: "approved", draft: "sent_back", REJECTED: "rejected",
}

/** What the person sent for approval, newest first: leave, timesheets, profile changes and forms. */
export async function myRequests(actor: Actor): Promise<MyRequest[]> {
  const { orgId, employeeId } = actor
  if (!employeeId) return []
  const own = { orgId, employeeId }
  const newest = { orderBy: { createdAt: "desc" as const }, take: 20 }
  const [leaves, sheets, changes, forms] = await Promise.all([
    unscopedPrisma.leaveRequest.findMany({ where: own, ...newest, include: { leaveType: { select: { name: true } } } }),
    // A draft that was sent before is one that came back
    unscopedPrisma.timesheet.findMany({
      where: { ...own, OR: [{ status: { in: ["submitted", "approved"] } }, { status: "draft", events: { some: { action: "sent_back" } } }] },
      include: { events: { where: { action: "sent_back" }, orderBy: { createdAt: "desc" }, take: 1 } },
      orderBy: { updatedAt: "desc" },
      take: 20,
    }),
    unscopedPrisma.profileChangeRequest.findMany({ where: own, ...newest, select: { id: true, status: true, reason: true, fields: true, createdAt: true } }),
    unscopedPrisma.employeeForm.findMany({ where: { ...own, status: { not: null } }, ...newest, select: { id: true, form: true, number: true, status: true, reason: true, createdAt: true } }),
  ])
  const show = await getDisplay()
  const base = `/${actor.orgSlug}`
  const rows: (Omit<MyRequest, "sent"> & { at: Date })[] = [
    ...leaves.map((l) => ({
      id: l.id, what: l.leaveType.name, detail: `${show.range(l.fromDate, l.toDate)}, ${l.days} ${l.days === 1 ? "day" : "days"}`,
      state: STATE[l.status] ?? "withdrawn", reason: l.rejectionNote, at: l.createdAt, href: `${base}/leave`,
    })),
    ...sheets.map((s) => ({
      id: s.id, what: "Timesheet", detail: `${s.day ? "" : "Week of "}${show.day(s.day ?? s.weekStart, SHORT_DATE)}, ${duration(Math.round(s.totalHours * 60))} hours`,
      state: STATE[s.status] ?? "withdrawn", reason: (s.status === "draft" && s.events[0]?.note) || null, at: s.updatedAt, href: `${base}/timesheets?${s.day ? `day=${isoDay(s.day)}` : `week=${isoDay(s.weekStart)}`}`,
    })),
    ...changes.map((c) => ({
      id: c.id, what: "Profile change", detail: `${c.fields.length} ${c.fields.length === 1 ? "detail" : "details"}`,
      state: STATE[c.status] ?? "withdrawn", reason: c.reason, at: c.createdAt, href: `${base}/me`,
    })),
    ...forms.flatMap((f) =>
      isFormName(f.form)
        ? { id: f.id, what: RELATED_FORMS[f.form].title, detail: entryCode(f.form, f.number), state: STATE[f.status!] ?? "withdrawn", reason: f.reason, at: f.createdAt, href: `${base}?tab=related` }
        : []
    ),
  ]
  return rows
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, 30)
    .map(({ at, ...r }) => ({ ...r, sent: show.on(at) }))
}

/** This week and the weeks before it that can still be opened. */
export async function myWeeks(actor: Actor, today: Date): Promise<SheetWeek[]> {
  if (!actor.employeeId) return []
  const monday = mondayOf(today).getTime()
  const weeks = Array.from({ length: WEEKS_BACK + 1 }, (_, i) => new Date(monday - i * 7 * DAY_MS))
  return weekTotals(actor.orgId, actor.employeeId, weeks)
}
