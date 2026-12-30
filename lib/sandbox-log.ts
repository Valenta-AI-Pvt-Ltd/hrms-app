import type { Prisma } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { cleanAuditValue, type AuditFields } from "@/lib/audit-values"
import { COMPANY_FIELDS, SANDBOX_EVENTS, type ItemType } from "@/lib/sandbox"

// The audit entries that are about configuration. Everything else done in a sandbox (test leave, test
// people) is left out, so names typed in while testing do not end up in the history.
const CONFIG: Record<string, ItemType> = {
  leave_type: "leaveType", holiday: "holiday", department: "department", location: "location",
  helpdesk_category: "helpdeskCategory", helpdesk_faq: "helpdeskFaq", onboarding_access: "onboardingAccess",
}

type Entry = { action: string; entity: string; entityId?: string | null; before?: AuditFields | null; after?: AuditFields | null }

/** Records a configuration change made inside a sandbox. Does nothing outside one. */
export async function logSandboxEdit(tx: Prisma.TransactionClient, actor: Actor, e: Entry) {
  const box = actor.sandbox
  if (!box) return
  const row = { orgId: box.homeOrgId, sandboxId: box.id, userId: box.realUserId, action: SANDBOX_EVENTS.configChanged, message: e.action }
  let rows: (typeof row & { itemType: string; itemId: string | null; before?: Prisma.InputJsonValue; after?: Prisma.InputJsonValue })[] = []
  if (e.entity === "organization") {
    // One entry for each setting, so each change shows who made it
    rows = Object.keys({ ...e.before, ...e.after }).map((k) => ({
      ...row, itemType: e.action.startsWith("company") && (COMPANY_FIELDS as readonly string[]).includes(k) ? "company" : "setting", itemId: k,
      before: cleanAuditValue({ [k]: e.before?.[k] }), after: cleanAuditValue({ [k]: e.after?.[k] }),
    }))
  } else if (CONFIG[e.entity]) {
    rows = [{ ...row, itemType: CONFIG[e.entity], itemId: e.entityId ?? null, before: cleanAuditValue(e.before), after: cleanAuditValue(e.after) }]
  }
  if (!rows.length) return
  await tx.sandboxEvent.createMany({ data: rows })
  await tx.sandbox.update({ where: { id: box.id }, data: { lastModifiedAt: new Date() } })
}
