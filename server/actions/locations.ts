"use server"

import { revalidatePath } from "next/cache"
import type { Role } from "@prisma/client"
import { unscopedPrisma } from "@/lib/prisma"
import { requireActor } from "@/lib/access"
import { allowCall } from "@/lib/rate-limit"
import { audit, AUDIT_ACTIONS, changedFields } from "@/lib/audit"
import { updateOrgSettings } from "@/lib/settings"
import { parseLocation, structureFailure, UserError, type StructureResult } from "@/lib/org-structure"

const ADMINS: Role[] = ["SUPER_ADMIN", "HR_ADMIN"]

function guard(userId: string) {
  if (!allowCall(`structure:${userId}`, 60, 60 * 60 * 1000)) throw new UserError("Too many changes. Try again later.")
}

function checkId(id: string) {
  if (!id || id.length > 100) throw new UserError("Location not found")
}

export async function createLocation(orgSlug: string, input: unknown): Promise<StructureResult> {
  try {
    const actor = await requireActor(orgSlug, ADMINS)
    guard(actor.userId)
    const p = parseLocation(input)
    if (!p.ok) throw new UserError(p.message)
    const v = p.value
    const orgId = actor.orgId

    await unscopedPrisma.$transaction(async (tx) => {
      const dup = await tx.location.findFirst({
        where: { orgId, name: { equals: v.name, mode: "insensitive" } },
        select: { id: true },
      })
      if (dup) throw new UserError(`A location called "${v.name}" already exists`)

      const loc = await tx.location.create({ data: { orgId, ...v } })
      await audit(tx, actor, {
        action: AUDIT_ACTIONS.locationCreated,
        entity: "location",
        entityId: loc.id,
        after: { ...v },
      })
    })

    revalidatePath(`/${orgSlug}/settings/structure`)
    return { ok: true, message: "Location added" }
  } catch (e) {
    return structureFailure(e)
  }
}

export async function updateLocation(orgSlug: string, locationId: string, input: unknown): Promise<StructureResult> {
  try {
    const actor = await requireActor(orgSlug, ADMINS)
    guard(actor.userId)
    checkId(locationId)
    const p = parseLocation(input)
    if (!p.ok) throw new UserError(p.message)
    const v = p.value
    const orgId = actor.orgId

    await unscopedPrisma.$transaction(async (tx) => {
      const loc = await tx.location.findFirst({ where: { id: locationId, orgId } })
      if (!loc) throw new UserError("Location not found")

      const dup = await tx.location.findFirst({
        where: { orgId, id: { not: loc.id }, name: { equals: v.name, mode: "insensitive" } },
        select: { id: true },
      })
      if (dup) throw new UserError(`A location called "${v.name}" already exists`)

      const before = { name: loc.name, city: loc.city, country: loc.country, state: loc.state, timezone: loc.timezone, latitude: loc.latitude, longitude: loc.longitude, radiusM: loc.radiusM }
      const diff = changedFields(before, { ...v })
      if (!diff) return // nothing changed: no write, no audit entry

      await tx.location.update({ where: { id: loc.id }, data: { ...v } })
      await audit(tx, actor, {
        action: AUDIT_ACTIONS.locationUpdated,
        entity: "location",
        entityId: loc.id,
        before: diff.before,
        after: diff.after,
      })
    })

    revalidatePath(`/${orgSlug}/settings/structure`)
    return { ok: true, message: "Saved" }
  } catch (e) {
    return structureFailure(e)
  }
}

export async function deleteLocation(orgSlug: string, locationId: string): Promise<StructureResult> {
  try {
    const actor = await requireActor(orgSlug, ADMINS)
    guard(actor.userId)
    checkId(locationId)
    const orgId = actor.orgId

    await unscopedPrisma.$transaction(async (tx) => {
      const loc = await tx.location.findFirst({
        where: { id: locationId, orgId },
        include: { _count: { select: { employees: true, holidays: true } } },
      })
      if (!loc) throw new UserError("Location not found")

      const { employees, holidays } = loc._count
      if (employees + holidays > 0) {
        const parts: string[] = []
        if (employees) parts.push(`${employees} ${employees === 1 ? "person" : "people"}`)
        if (holidays) parts.push(`${holidays} holiday${holidays === 1 ? "" : "s"}`)
        throw new UserError(`${loc.name} cannot be deleted while it has ${parts.join(" and ")}. Move or remove them first.`)
      }

      await tx.location.delete({ where: { id: loc.id } })
      await audit(tx, actor, {
        action: AUDIT_ACTIONS.locationDeleted,
        entity: "location",
        entityId: loc.id,
        before: { name: loc.name, city: loc.city, country: loc.country, state: loc.state, timezone: loc.timezone },
      })
    })

    revalidatePath(`/${orgSlug}/settings/structure`)
    return { ok: true, message: "Location deleted" }
  } catch (e) {
    return structureFailure(e)
  }
}
/**
 * Saves the check-in location rule (geo-fencing): off, allowed outside with a reason, or blocked
 * outside the office area. Validation, the workspace lock and the audit entry are in updateOrgSettings.
 */
export async function saveGeofenceMode(orgSlug: string, mode: unknown): Promise<StructureResult> {
  try {
    const actor = await requireActor(orgSlug, ADMINS)
    const r = await updateOrgSettings(actor, { geofence: mode })
    if (!r.ok) return { ok: false, message: r.message === "Not allowed" ? "You do not have permission to do this" : "Choose one of the options" }
    revalidatePath(`/${orgSlug}`, "layout")
    return { ok: true, message: "Saved. The rule applies from the next check-in." }
  } catch (e) {
    return structureFailure(e)
  }
}
