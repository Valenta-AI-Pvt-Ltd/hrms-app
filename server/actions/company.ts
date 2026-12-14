"use server"

import { revalidatePath } from "next/cache"
import type { Role } from "@prisma/client"
import { unscopedPrisma } from "@/lib/prisma"
import { requireActor } from "@/lib/access"
import { allowCall } from "@/lib/rate-limit"
import { audit, AUDIT_ACTIONS, changedFields } from "@/lib/audit"
import { updateOrgSettings } from "@/lib/settings"
import { parseCompany } from "@/lib/company-profile"

const ADMINS: Role[] = ["SUPER_ADMIN", "HR_ADMIN"]

export type CompanyResult = { ok: boolean; message?: string }

function failure(e: unknown): CompanyResult {
  if (e instanceof Error && ["Not signed in", "Not allowed", "Not found"].includes(e.message))
    return { ok: false, message: "You do not have permission to do this" }
  console.error("[company]", e) // the real error stays in the server log
  return { ok: false, message: "Something went wrong. Please try again." }
}

// Saves the company profile. The columns (name, domain, country, currency, time zone) are saved
// here with one audit entry. The date format is a setting, so it goes through updateOrgSettings,
// which has its own validation, workspace lock and audit entry.
export async function updateCompany(orgSlug: string, input: unknown): Promise<CompanyResult> {
  try {
    const actor = await requireActor(orgSlug, ADMINS)
    if (!allowCall(`company:${actor.userId}`, 30, 60 * 60 * 1000))
      return { ok: false, message: "Too many changes. Try again later." }

    const parsed = parseCompany(input)
    if (!parsed.ok) return { ok: false, message: parsed.message }
    const v = parsed.value

    await unscopedPrisma.$transaction(async (tx) => {
      const org = await tx.organization.findUnique({
        where: { id: actor.orgId },
        select: { name: true, domain: true, country: true, currency: true, timezone: true },
      })
      if (!org) throw new Error("Not found")

      // An empty domain is written as an empty string, because the audit log keeps text only
      const before = { name: org.name, domain: org.domain ?? "", country: org.country, currency: org.currency, timezone: org.timezone }
      const after = { name: v.name, domain: v.domain ?? "", country: v.country, currency: v.currency, timezone: v.timezone }
      const diff = changedFields(before, after)
      if (!diff) return // nothing changed: no write, no audit entry

      await tx.organization.update({
        where: { id: actor.orgId },
        data: { name: v.name, domain: v.domain, country: v.country, currency: v.currency, timezone: v.timezone },
      })
      await audit(tx, actor, {
        action: AUDIT_ACTIONS.companyUpdated,
        entity: "organization",
        entityId: actor.orgId,
        before: diff.before,
        after: diff.after,
      })
    })

    const saved = await updateOrgSettings(actor, { dateFormat: v.dateFormat })
    if (!saved.ok) return { ok: false, message: saved.message }

    revalidatePath(`/${orgSlug}`, "layout")
    return { ok: true, message: "Saved" }
  } catch (e) {
    return failure(e)
  }
}