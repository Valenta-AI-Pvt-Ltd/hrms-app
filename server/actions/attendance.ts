"use server"

import { unscopedPrisma } from "@/lib/prisma"
import { requireActor } from "@/lib/access"
import { revalidatePath } from "next/cache"
import { getOrgSettings } from "@/lib/settings"
import { orgToday } from "@/lib/dates"
import { workAsOn } from "@/server/work-mode"
import { decideCheckIn, fenceOf, officesFor, readPoint, type GeoPoint } from "@/lib/geofence"

/** needReason: the check-in can go ahead once the person gives a reason (outside the office area). */
export type AttendanceResult = { ok: boolean; message?: string; needReason?: boolean }

// Today in the workspace's time zone: the same rule the attendance page and dashboard use
async function today(orgId: string) {
  const { timezone } = await getOrgSettings(orgId)
  return orgToday(timezone)
}

// The offices this person is checked against: see officesFor
async function officesOf(orgId: string, employeeId: string) {
  const [all, me] = await Promise.all([
    unscopedPrisma.location.findMany({ where: { orgId }, select: { id: true, name: true, latitude: true, longitude: true, radiusM: true } }),
    unscopedPrisma.employee.findFirst({ where: { id: employeeId, orgId }, select: { locationId: true } }),
  ])
  return officesFor(all, me?.locationId ?? null)
}

const pointData = (prefix: "checkIn" | "checkOut", point: GeoPoint | null) => ({
  [`${prefix}Lat`]: point?.lat ?? null,
  [`${prefix}Lng`]: point?.lng ?? null,
  [`${prefix}Accuracy`]: point?.accuracy ?? null,
})

/**
 * Starts today's work. The position comes from the browser and may be missing (no permission).
 * At the office, the workspace's location rule decides: allowed, allowed with a reason, or blocked.
 */
export async function checkIn(
  orgSlug: string,
  /** "auto": the backend decides from approved work-from-home requests and the work mode */
  mode: "office" | "wfh" | "auto",
  position: unknown = null,
  reason = ""
): Promise<AttendanceResult> {
  try {
    const actor = await requireActor(orgSlug)
    if (!actor.employeeId) return { ok: false, message: "You do not have an employee record" }
    if (mode !== "office" && mode !== "wfh" && mode !== "auto") return { ok: false, message: "Choose office or work from home" }

    const date = await today(actor.orgId)
    const existing = await unscopedPrisma.attendanceRecord.findUnique({
      where: { employeeId_date: { employeeId: actor.employeeId, date } },
    })
    if (existing?.checkIn) return { ok: false, message: "You have already checked in today" }
    if (mode === "auto") mode = await workAsOn(actor.orgId, actor.employeeId, date)

    const { geofence } = await getOrgSettings(actor.orgId)
    // With the rule off, or working from home, no position is kept: nobody's home is stored
    const point = geofence === "off" || mode === "wfh" ? null : readPoint(position)
    const decision = decideCheckIn({
      mode: geofence,
      workMode: mode,
      point,
      offices: await officesOf(actor.orgId, actor.employeeId),
      reason: typeof reason === "string" ? reason : "",
    })
    if (!decision.ok) return { ok: false, message: decision.message, needReason: decision.needReason }

    const f = decision.fence
    const data = {
      checkIn: new Date(), status: mode === "wfh" ? "wfh" : "present", source: "web",
      ...pointData("checkIn", point),
      checkInDistance: f?.distance ?? null,
      checkInInside: f?.inside ?? null,
      checkInOffice: f?.office ?? null,
      checkInReason: decision.reason,
    }
    if (existing) {
      // Only the first of two clicks at the same moment counts
      const { count } = await unscopedPrisma.attendanceRecord.updateMany({ where: { id: existing.id, checkIn: null }, data })
      if (!count) return { ok: false, message: "You have already checked in today" }
    } else {
      await unscopedPrisma.attendanceRecord.create({
        data: { orgId: actor.orgId, employeeId: actor.employeeId, date, ...data },
      })
    }

    revalidatePath(`/${orgSlug}/attendance`)
    revalidatePath(`/${orgSlug}/people`, "layout")
    return { ok: true }
  } catch (e) {
    // Two clicks at once: the second create hits the one-record-a-day rule
    if (e && typeof e === "object" && "code" in e && e.code === "P2002") return { ok: false, message: "You have already checked in today" }
    return { ok: false, message: "Could not check in. Try again." }
  }
}

/**
 * Ends today's work. The note is optional and shown with the day. Where the person was is kept,
 * but check-out is never blocked by location: nobody should be stuck checked in.
 */
export async function checkOut(orgSlug: string, note = "", position: unknown = null): Promise<AttendanceResult> {
  try {
    const actor = await requireActor(orgSlug)
    if (!actor.employeeId) return { ok: false, message: "You do not have an employee record" }

    const text = typeof note === "string" ? note.trim() : ""
    if (text.length > 200) return { ok: false, message: "The note can be up to 200 characters" }

    const rec = await unscopedPrisma.attendanceRecord.findUnique({
      where: { employeeId_date: { employeeId: actor.employeeId, date: await today(actor.orgId) } },
    })
    if (!rec?.checkIn) return { ok: false, message: "You have not checked in today" }
    if (rec.checkOut) return { ok: false, message: "You have already checked out today" }

    const { geofence } = await getOrgSettings(actor.orgId)
    const point = geofence === "off" || rec.status === "wfh" ? null : readPoint(position) // never on a work-from-home day
    const fence = point ? fenceOf(point, await officesOf(actor.orgId, actor.employeeId)) : null

    const out = new Date()
    const hours = Math.round(((out.getTime() - rec.checkIn.getTime()) / 3600000) * 100) / 100
    // Only the first of two clicks at the same moment counts
    const { count } = await unscopedPrisma.attendanceRecord.updateMany({
      where: { id: rec.id, checkOut: null },
      data: {
        checkOut: out, hoursWorked: hours, checkOutNote: text || null,
        ...pointData("checkOut", point),
        checkOutDistance: fence?.distance ?? null,
        checkOutInside: fence?.inside ?? null,
        checkOutOffice: fence?.office ?? null,
      },
    })
    if (!count) return { ok: false, message: "You have already checked out today" }

    revalidatePath(`/${orgSlug}/attendance`)
    revalidatePath(`/${orgSlug}/people`, "layout")
    return { ok: true }
  } catch {
    return { ok: false, message: "Could not check out. Try again." }
  }
}