import "server-only"
import { cache } from "react"
import type { Prisma } from "@prisma/client"
import { unscopedPrisma } from "@/lib/prisma"
import type { Actor } from "@/lib/access"
import { audit, AUDIT_ACTIONS, changedFields, type AuditFields } from "@/lib/audit"
import {
  isValidTimeZone,
  mergeSettings,
  settingsPatchSchema,
  storedSettings,
  SUPER_ADMIN_SETTINGS,
  withDefaults,
  type OrgSettings,
} from "@/lib/settings-schema"

export type { OrgSettings, SettingsPatch } from "@/lib/settings-schema"

export const DEFAULT_TIMEZONE = "Asia/Kolkata"

export type WorkspaceSettings = OrgSettings & {
  timezone: string
  currency: string
  country: string
}

async function loadSettings(orgId: string): Promise<WorkspaceSettings> {
  const org = await unscopedPrisma.organization.findUnique({
    where: { id: orgId },
    select: { settings: true, timezone: true, currency: true, country: true },
  })
  return {
    ...withDefaults(storedSettings(org?.settings)),
    // An invalid stored time zone would break every date calculation, so fall back
    timezone: isValidTimeZone(org?.timezone) ? org.timezone : DEFAULT_TIMEZONE,
    currency: org?.currency || "INR",
    country: org?.country || "IN",
  }
}

/**
 * The settings a workspace uses, with defaults for anything not set.
 * Read once per request. Any signed-in member's code may call it: modules need these values.
 */
export const getOrgSettings = cache(loadSettings)

const WRITE_ROLES = ["SUPER_ADMIN", "HR_ADMIN"]

export type SaveSettingsResult = { ok: true; settings: OrgSettings } | { ok: false; message: string }

/**
 * Saves a partial change to the workspace settings.
 * Not a server action: call it from one, after requireActor, and pass that actor.
 *
 * The change is merged into the stored value inside a transaction that locks the workspace row,
 * so two admins saving different sections at the same moment both keep their change.
 */
export async function updateOrgSettings(actor: Actor, patch: unknown): Promise<SaveSettingsResult> {
  if (!WRITE_ROLES.includes(actor.role)) return { ok: false, message: "Not allowed" }
  // Who sees pay figures and how forecasts run are for Super Admins only, whatever form sends them
  if (actor.role !== "SUPER_ADMIN" && patch && typeof patch === "object" && SUPER_ADMIN_SETTINGS.some((k) => k in patch)) return { ok: false, message: "Not allowed" }

  const parsed = settingsPatchSchema.safeParse(patch)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    const where = issue?.path.length ? issue.path.join(".") + ": " : ""
    return { ok: false, message: where + (issue?.message ?? "Invalid settings") }
  }

  try {
    const settings = await unscopedPrisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ settings: unknown }[]>`
        SELECT settings FROM organizations WHERE id = ${actor.orgId} FOR UPDATE`
      if (rows.length === 0) throw new Error("Workspace not found")

      const stored = storedSettings(rows[0].settings)
      const next = mergeSettings(stored, parsed.data)
      const before = withDefaults(stored)
      const after = withDefaults(next)

      const diff = changedFields(before as unknown as AuditFields, after as unknown as AuditFields)
      if (!diff) return after // nothing changed: no write, no audit entry

      await tx.organization.update({
        where: { id: actor.orgId },
        data: { settings: next as Prisma.InputJsonValue },
      })
      await audit(tx, actor, {
        action: AUDIT_ACTIONS.settingsUpdated,
        entity: "organization",
        entityId: actor.orgId,
        before: diff.before,
        after: diff.after,
      })
      return after
    })
    return { ok: true, settings }
  } catch (e) {
    console.error("[settings] save failed", e)
    return { ok: false, message: "Could not save the settings. Try again." }
  }
}
