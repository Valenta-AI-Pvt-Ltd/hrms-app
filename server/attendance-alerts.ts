import "server-only"
import { attendanceDay } from "@/lib/attendance"
import { alertFor, alertText, type AlertKind } from "@/lib/attendance-alerts"
import { contextFor, dayOff, loadCalendar } from "@/lib/holidays"
import { DAY_MS, formatTime, orgToday, zonedParts } from "@/lib/dates"
import { leaveOnDay } from "@/lib/loss-of-pay"
import { esc } from "@/lib/mail"
import { notifyEmployee } from "@/lib/notify"
import { sendOrgMail } from "@/lib/org-mail"
import { unscopedPrisma } from "@/lib/prisma"
import { getOrgSettings } from "@/lib/settings"
import { parseShift } from "@/lib/shift"

/*
 * Tells the reporting manager, in the app and by email, when someone did not check in or did not
 * check out. The person gets a notice in the app too. Each person, day and kind is told once: the
 * attendance_alerts row is claimed first, so two runs at the same moment cannot both send it.
 * Runs from /api/cron/attendance-alerts (every 15 minutes) and after Home loads.
 */

// Can be expected at work. ON_LEAVE (long leave) and people who left are not.
const AT_WORK = ["ACTIVE", "NOTICE_PERIOD"] as const
// Only people who use attendance: at least one check-in in this many days. Otherwise a workspace
// that does not use check-in would alert about everybody every day.
const USES_ATTENDANCE_DAYS = 30

type Found = { employeeId: string; date: Date; kind: AlertKind; text: string; name: string; code: string; managerId: string | null }

const dayLabel = (d: Date) => d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })
const appUrl = () => (process.env.NEXT_PUBLIC_APP_URL || process.env.AUTH_URL || "").replace(/\/+$/, "")

/** Checks one workspace now. Returns how many alerts were new and how many emails went out. */
export async function runAttendanceAlerts(orgId: string, now: Date = new Date()): Promise<{ alerts: number; emails: number }> {
  const [org, settings] = await Promise.all([unscopedPrisma.organization.findUnique({ where: { id: orgId }, select: { slug: true } }), getOrgSettings(orgId)])
  if (!org) return { alerts: 0, emails: 0 }
  const tz = settings.timezone
  const today = orgToday(tz, now)
  const yesterday = new Date(today.getTime() - DAY_MS)
  const { hour, minute } = zonedParts(tz, now)
  const nowMin = hour * 60 + minute

  const people = await unscopedPrisma.employee.findMany({
    where: {
      orgId,
      status: { in: [...AT_WORK] },
      user: { isActive: true },
      attendance: { some: { checkIn: { not: null }, date: { gte: new Date(today.getTime() - USES_ATTENDANCE_DAYS * DAY_MS) } } },
    },
    select: { id: true, firstName: true, lastName: true, displayName: true, employeeCode: true, managerId: true, shiftTimings: true, joinDate: true, exitDate: true, locationId: true },
  })
  if (!people.length) return { alerts: 0, emails: await emailDue(orgId, org.slug, tz, today) }
  const ids = people.map((p) => p.id)
  const span = { gte: yesterday, lte: today }
  const [records, leaves, calendar, told] = await Promise.all([
    unscopedPrisma.attendanceRecord.findMany({ where: { orgId, employeeId: { in: ids }, date: span } }),
    unscopedPrisma.leaveRequest.findMany({
      where: { orgId, employeeId: { in: ids }, status: { in: ["APPROVED", "AUTO_APPROVED"] }, fromDate: { lte: today }, toDate: { gte: yesterday } },
      select: { employeeId: true, fromDate: true, toDate: true, isHalfDay: true, fromHalf: true, toHalf: true, lopDays: true, leaveType: { select: { name: true, isPaid: true } } },
    }),
    loadCalendar(orgId, yesterday, today),
    unscopedPrisma.attendanceAlert.findMany({ where: { orgId, date: span }, select: { employeeId: true, date: true, kind: true } }),
  ])
  const record = new Map(records.map((r) => [`${r.employeeId}|${r.date.getTime()}`, r]))
  const already = new Set(told.map((t) => `${t.employeeId}|${t.date.getTime()}|${t.kind}`))

  const found: Found[] = []
  for (const p of people) {
    const shift = parseShift(p.shiftTimings)
    const ctx = contextFor(calendar, p.locationId)
    for (const date of [yesterday, today]) {
      const r = record.get(`${p.id}|${date.getTime()}`)
      const row = attendanceDay({
        date, today, off: dayOff(ctx, date), record: r, joined: p.joinDate, left: p.exitDate,
        leaves: leaves.filter((l) => l.employeeId === p.id && l.fromDate <= date && l.toDate >= date).flatMap((l) => leaveOnDay(ctx, l, date)),
      })
      const kind = alertFor(row, date.getTime() === today.getTime(), nowMin, shift)
      if (!kind || already.has(`${p.id}|${date.getTime()}|${kind}`)) continue
      found.push({
        employeeId: p.id, date, kind, managerId: p.managerId,
        text: alertText(kind, shift, r?.checkIn ? formatTime(r.checkIn, tz) : null),
        name: p.displayName ?? `${p.firstName} ${p.lastName}`.trim(), code: p.employeeCode,
      })
    }
  }
  if (!found.length) return { alerts: 0, emails: await emailDue(orgId, org.slug, tz, today) }

  // Only a reporting manager who is at work and can sign in is told
  const managers = await unscopedPrisma.employee.findMany({
    where: { orgId, id: { in: [...new Set(found.map((f) => f.managerId).filter((m) => m !== null))] }, status: { in: [...AT_WORK] }, user: { isActive: true } },
    select: { id: true, firstName: true, user: { select: { email: true } } },
  })
  const manager = new Map(managers.map((m) => [m.id, m]))
  for (const f of found) if (f.managerId && !manager.has(f.managerId)) f.managerId = null

  // Claim first: only the rows this run inserted are told about
  const claimed = await unscopedPrisma.attendanceAlert.createManyAndReturn({
    data: found.map((f) => ({ orgId, employeeId: f.employeeId, date: f.date, kind: f.kind, managerId: f.managerId })),
    skipDuplicates: true,
    select: { id: true, employeeId: true, date: true, kind: true },
  })
  const mine = new Set(claimed.map((c) => `${c.employeeId}|${c.date.getTime()}|${c.kind}`))
  const fresh = found.filter((f) => mine.has(`${f.employeeId}|${f.date.getTime()}|${f.kind}`))

  const link = `/${org.slug}/attendance`
  for (const f of fresh) {
    const when = f.date.getTime() === today.getTime() ? "today" : `on ${dayLabel(f.date)}`
    await notifyEmployee({
      orgId, employeeId: f.employeeId, type: "attendance", link,
      title: f.kind === "no_check_in" ? `You did not check in ${when}` : `You did not check out ${when}`,
      body: `Your reporting manager was told. Check in, or ask for leave, from Attendance.`,
    })
  }

  const byManager = new Map<string, Found[]>()
  for (const f of fresh) if (f.managerId) byManager.set(f.managerId, [...(byManager.get(f.managerId) ?? []), f])
  for (const [managerId, list] of byManager) {
    const people = new Set(list.map((f) => f.employeeId)).size
    const lines = list.map((f) => `${f.name} ${f.text}${f.date.getTime() === today.getTime() ? "" : ` on ${dayLabel(f.date)}`}`)
    await notifyEmployee({
      orgId, employeeId: managerId, type: "attendance", link: people === 1 ? `/${org.slug}/people/${list[0].employeeId}` : `/${org.slug}/people`,
      title: list.length === 1 ? `${list[0].name}: ${list[0].kind === "no_check_in" ? "no check-in" : "no check-out"}` : people === 1 ? `Attendance: ${list[0].name}` : `Attendance: ${people} people on your team`,
      body: lines.join(". ") + ".",
    })
  }
  return { alerts: fresh.length, emails: await emailDue(orgId, org.slug, tz, today) }
}

/**
 * Emails each manager about the alerts whose email has not gone out: the new ones, and ones that a
 * failed email (Microsoft 365 busy, a time-out) left behind, so a later run sends them. Each row is
 * claimed before sending and freed again when sending fails, so two runs at the same moment cannot
 * both send it. Only today and yesterday: an older alert is not worth an email any more.
 */
async function emailDue(orgId: string, slug: string, tz: string, today: Date): Promise<number> {
  const due = await unscopedPrisma.attendanceAlert.findMany({
    where: { orgId, emailedAt: null, managerId: { not: null }, date: { gte: new Date(today.getTime() - DAY_MS), lte: today } },
    select: {
      id: true, employeeId: true, date: true, kind: true, managerId: true,
      employee: { select: { firstName: true, lastName: true, displayName: true, employeeCode: true, shiftTimings: true } },
    },
    orderBy: [{ date: "asc" }, { kind: "asc" }],
  })
  if (!due.length) return 0
  const [managers, records] = await Promise.all([
    unscopedPrisma.employee.findMany({
      where: { orgId, id: { in: [...new Set(due.map((d) => d.managerId!))] }, status: { in: [...AT_WORK] }, user: { isActive: true } },
      select: { id: true, firstName: true, user: { select: { email: true } } },
    }),
    unscopedPrisma.attendanceRecord.findMany({
      where: { orgId, OR: due.map((d) => ({ employeeId: d.employeeId, date: d.date })) },
      select: { employeeId: true, date: true, checkIn: true },
    }),
  ])
  const manager = new Map(managers.map((m) => [m.id, m]))
  const checkIn = new Map(records.map((r) => [`${r.employeeId}|${r.date.getTime()}`, r.checkIn]))
  const byManager = new Map<string, typeof due>()
  for (const d of due) byManager.set(d.managerId!, [...(byManager.get(d.managerId!) ?? []), d])

  let emails = 0
  const free = (ids: string[]) => unscopedPrisma.attendanceAlert.updateMany({ where: { id: { in: ids } }, data: { emailedAt: null } })
  for (const [managerId, rows] of byManager) {
    const m = manager.get(managerId)
    if (!m?.user.email) continue
    const claimed = await unscopedPrisma.attendanceAlert.updateManyAndReturn({
      where: { id: { in: rows.map((r) => r.id) }, emailedAt: null },
      data: { emailedAt: new Date() },
      select: { id: true },
    })
    const ids = claimed.map((c) => c.id)
    const list: Found[] = rows.filter((r) => ids.includes(r.id)).map((r) => {
      const inAt = checkIn.get(`${r.employeeId}|${r.date.getTime()}`)
      return {
        employeeId: r.employeeId, date: r.date, kind: r.kind as AlertKind, managerId,
        text: alertText(r.kind as AlertKind, parseShift(r.employee.shiftTimings), inAt ? formatTime(inAt, tz) : null),
        name: r.employee.displayName ?? `${r.employee.firstName} ${r.employee.lastName}`.trim(), code: r.employee.employeeCode,
      }
    })
    if (!list.length) continue
    try {
      const sent = await sendOrgMail(orgId, { to: m.user.email, subject: subjectFor(list), html: emailFor(m.firstName, list, today, slug) })
      if (sent === "off") {
        await free(ids) // email is not set up: nothing was sent
        continue
      }
      emails++
    } catch (e) {
      await free(ids) // the next run tries again
      console.error("[attendance] the email to the manager was not sent", e)
    }
  }
  return emails
}

function peopleIn(list: Found[]) {
  return new Set(list.map((f) => f.employeeId)).size
}

function subjectFor(list: Found[]) {
  const kinds = new Set(list.map((f) => f.kind))
  const what = kinds.size > 1 ? "did not check in or out" : kinds.has("no_check_in") ? "did not check in" : "did not check out"
  const people = peopleIn(list)
  return people === 1 ? `Attendance: ${list[0].name} ${what}` : `Attendance: ${people} people on your team ${what}`
}

function emailFor(firstName: string, list: Found[], today: Date, slug: string) {
  const base = appUrl()
  const people = peopleIn(list)
  const items = list
    .map((f) => {
      const when = f.date.getTime() === today.getTime() ? "Today" : dayLabel(f.date)
      const profile = base ? ` <a href="${esc(`${base}/${slug}/people/${f.employeeId}`)}">Open profile</a>` : ""
      return `<li style="margin:0 0 8px"><b>${esc(f.name)}</b> (#${esc(f.code)}) ${esc(f.text)}. <span style="color:#6b7280">${esc(when)}</span>.${profile}</li>`
    })
    .join("")
  return `<div style="font-family:Segoe UI,Arial,sans-serif;font-size:14px;color:#111827;line-height:1.5">
<p>Hello ${esc(firstName)},</p>
<p>${people === 1 ? "Someone" : `${people} people`} on your team ${people === 1 ? "needs" : "need"} a look:</p>
<ul style="padding-left:20px">${items}</ul>
<p style="color:#6b7280;font-size:12px">You get this email once for each person and day. A check-in is missed one hour after the shift starts, a check-out two hours after it ends.${base ? ` <a href="${esc(`${base}/${slug}`)}">Open HRMS</a>` : ""}</p>
</div>`
}

/** Every real workspace, one after another. For the scheduled call. Sandboxes are left out. */
export async function runAllAttendanceAlerts(now: Date = new Date()) {
  const orgs = await unscopedPrisma.organization.findMany({ where: { sandboxOfId: null }, select: { id: true } })
  let alerts = 0
  let emails = 0
  for (const o of orgs) {
    try {
      const r = await runAttendanceAlerts(o.id, now)
      alerts += r.alerts
      emails += r.emails
    } catch (e) {
      console.error("[attendance] alerts failed for a workspace", e)
    }
  }
  return { workspaces: orgs.length, alerts, emails }
}

// After Home loads, at most every 10 minutes per workspace on this server
const lastRun = new Map<string, number>()
export async function attendanceAlertsSoon(orgId: string) {
  const at = lastRun.get(orgId) ?? 0
  if (Date.now() - at < 10 * 60_000) return
  lastRun.set(orgId, Date.now())
  try {
    await runAttendanceAlerts(orgId)
  } catch (e) {
    console.error("[attendance] alerts failed", e)
  }
}
