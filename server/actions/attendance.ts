"use server"

import { unscopedPrisma } from "@/lib/prisma"
import { requireActor } from "@/lib/access"
import { revalidatePath } from "next/cache"
import { getOrgSettings } from "@/lib/settings"
import { orgToday } from "@/lib/dates"
import { workAsOn } from "@/server/work-mode"

export type AttendanceResult = { ok: boolean; message?: string }

// Today in the workspace's time zone: the same rule the attendance page and dashboard use
async function today(orgId: string) {
  const { timezone } = await getOrgSettings(orgId)
  return orgToday(timezone)
}

export async function checkIn(
  orgSlug: string,
  /** "auto": the backend decides from approved work-from-home requests and the work mode */
  mode: "office" | "wfh" | "auto"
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

    const data = { checkIn: new Date(), status: mode === "wfh" ? "wfh" : "present", source: "web" }
    if (existing) {
      await unscopedPrisma.attendanceRecord.update({ where: { id: existing.id }, data })
    } else {
      await unscopedPrisma.attendanceRecord.create({
        data: { orgId: actor.orgId, employeeId: actor.employeeId, date, ...data },
      })
    }

    revalidatePath(`/${orgSlug}/attendance`)
    revalidatePath(`/${orgSlug}/people`, "layout")
    return { ok: true }
  } catch {
    return { ok: false, message: "Could not check in. Try again." }
  }
}

/** Ends today's work. The note is optional and shown with the day. */
export async function checkOut(orgSlug: string, note = ""): Promise<AttendanceResult> {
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

    const out = new Date()
    const hours = Math.round(((out.getTime() - rec.checkIn.getTime()) / 3600000) * 100) / 100
    // Only the first of two clicks at the same moment counts
    const { count } = await unscopedPrisma.attendanceRecord.updateMany({
      where: { id: rec.id, checkOut: null },
      data: { checkOut: out, hoursWorked: hours, checkOutNote: text || null },
    })
    if (!count) return { ok: false, message: "You have already checked out today" }

    revalidatePath(`/${orgSlug}/attendance`)
    revalidatePath(`/${orgSlug}/people`, "layout")
    return { ok: true }
  } catch {
    return { ok: false, message: "Could not check out. Try again." }
  }
}