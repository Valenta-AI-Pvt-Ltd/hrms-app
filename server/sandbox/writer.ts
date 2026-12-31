import "server-only"
import type { Prisma } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { audit, AUDIT_ACTIONS, changedFields, type AuditFields } from "@/lib/audit"
import { UserError } from "@/lib/employee-edit"
import { leaveTypeSchema } from "@/lib/leave-type-schema"
import { COMPANY_FIELDS, REFS, type ChangeKind, type Fields, type ItemType, type Json } from "@/lib/sandbox"
import { mergeSettings, settingsPatchSchema, storedSettings } from "@/lib/settings-schema"
import { addLeaveType, changeLeaveType, switchLeaveType } from "@/server/leave-types"
import { ACCESS_ID, type AccessPolicy } from "@/server/sandbox/config"

/*
 * Writes one configuration change to a company. The only place where the sandbox feature changes
 * configuration, in either direction. It always writes to actor.orgId: every query below is limited to it,
 * so a wrong id finds nothing instead of another company's record. Runs inside the caller's transaction.
 */

type Tx = Prisma.TransactionClient
export type Write = { type: ItemType; kind: ChangeKind; id: string | null; name: string; fields: Fields | null }
/** kept: told who keeps the old allowance of a leave type, because they already used more than the new one. */
export type WriteOptions = { applyAllowances: boolean; year: number; kept?: (people: string[]) => void }

const day = (v: Json | undefined) => new Date(`${String(v)}T00:00:00.000Z`)
const gone = (name: string): never => { throw new UserError(`${name} no longer exists. Compare again.`) }

/** Returns the id of the record, which is new for a created one. Reference fields must hold ids of this company. */
export async function writeItem(tx: Tx, actor: Actor, w: Write, opt: WriteOptions): Promise<string> {
  const { orgId } = actor
  const f = w.fields ?? {}
  for (const [field, ref] of Object.entries(REFS[w.type] ?? {})) {
    const v = f[field]
    if (typeof v !== "string" || !v) continue
    const found = ref === "location" ? await tx.location.count({ where: { id: v, orgId } }) : await tx.helpDeskCategory.count({ where: { id: v, orgId } })
    if (!found) throw new UserError(`${w.name} uses a ${ref === "location" ? "location" : "category"} that does not exist there yet`)
  }
  const log = (action: (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS], entity: string, entityId: string, before: Fields | null, after: Fields | null) =>
    audit(tx, actor, { action, entity, entityId, before: before as AuditFields | null, after: after as AuditFields | null })
  const diff = (before: Record<string, unknown>) => changedFields(Object.fromEntries(Object.keys(f).map((k) => [k, before[k]])) as AuditFields, f as AuditFields)

  switch (w.type) {
    case "setting": {
      const parsed = settingsPatchSchema.safeParse({ [w.id!]: w.id === "ai" ? f : f.value })
      if (!parsed.success) throw new UserError(`${w.name}: ${parsed.error.issues[0]?.message ?? "not valid"}`)
      const org = await tx.organization.findUniqueOrThrow({ where: { id: orgId }, select: { settings: true } })
      await tx.organization.update({ where: { id: orgId }, data: { settings: mergeSettings(storedSettings(org.settings), parsed.data) as Prisma.InputJsonValue } })
      await log(AUDIT_ACTIONS.settingsUpdated, "organization", orgId, null, { [w.id!]: w.id === "ai" ? f : f.value })
      return w.id!
    }
    case "company": {
      const field = COMPANY_FIELDS.find((k) => k === w.id)
      if (!field) return gone(w.name)
      const org = await tx.organization.findUniqueOrThrow({ where: { id: orgId } })
      const value = f.value === null || f.value === "" ? null : String(f.value)
      if (value === null && field !== "domain") throw new UserError(`${w.name} cannot be empty`)
      await tx.organization.update({ where: { id: orgId }, data: { [field]: value } })
      await log(AUDIT_ACTIONS.companyUpdated, "organization", orgId, { [field]: org[field] ?? "" }, { [field]: value ?? "" })
      return field
    }
    case "onboardingAccess": {
      const saved = await tx.onboardingAccess.findUnique({ where: { orgId } })
      const policy: AccessPolicy = structuredClone((saved?.policy ?? {}) as AccessPolicy)
      for (const [cell, on] of Object.entries(f)) {
        const [action, role] = cell.split("|")
        policy[action] = { ...policy[action], [role]: on === true }
      }
      await tx.onboardingAccess.upsert({ where: { orgId }, create: { orgId, policy, updatedBy: actor.userId }, update: { policy, updatedBy: actor.userId } })
      await log(AUDIT_ACTIONS.onboardingAccessChanged, "onboarding_access", ACCESS_ID, null, f)
      return ACCESS_ID
    }
    case "leaveType": {
      const { isActive, ...rules } = f
      const values = (from: Fields) => leaveTypeSchema.parse({ ...from, description: from.description ?? undefined })
      if (w.kind === "CREATED") {
        const id = await addLeaveType(tx, actor, values(rules))
        if (isActive === false) await switchLeaveType(tx, actor, id, false)
        return id
      }
      const now = await tx.leaveType.findFirst({ where: { id: w.id!, orgId, madeByApp: false } })
      if (!now) return gone(w.name)
      if (w.kind === "DELETED") {
        // Only undoing a publish gets here, and only for a type nobody has used
        await tx.leaveType.delete({ where: { id: now.id } })
        await log(AUDIT_ACTIONS.leaveTypeArchived, "leave_type", now.id, { name: now.name, code: now.code }, { removed: true })
        return now.id
      }
      if (Object.keys(rules).length) {
        const { skipped } = await changeLeaveType(tx, actor, now.id, values({ ...(now as unknown as Fields), ...rules }), opt.applyAllowances, opt.year)
        if (skipped.length) opt.kept?.(skipped)
      }
      if (typeof isActive === "boolean") await switchLeaveType(tx, actor, now.id, isActive)
      return now.id
    }
    case "department": {
      const data = f as { name: string; code: string }
      if (w.kind === "CREATED") {
        const d = await tx.department.create({ data: { orgId, name: data.name, code: data.code } })
        await log(AUDIT_ACTIONS.departmentCreated, "department", d.id, null, f)
        return d.id
      }
      const now = await tx.department.findFirst({ where: { id: w.id!, orgId }, include: { _count: { select: { employees: true, children: true, jobPostings: true } } } })
      if (!now) return gone(w.name)
      if (w.kind === "DELETED") {
        if (now._count.employees + now._count.children + now._count.jobPostings > 0) throw new UserError(`${now.name} is still in use`)
        await tx.department.delete({ where: { id: now.id } })
        await log(AUDIT_ACTIONS.departmentDeleted, "department", now.id, { name: now.name, code: now.code }, null)
        return now.id
      }
      const d = diff(now)
      await tx.department.update({ where: { id: now.id }, data })
      if (d) await audit(tx, actor, { action: AUDIT_ACTIONS.departmentUpdated, entity: "department", entityId: now.id, ...d })
      return now.id
    }
    case "location": {
      const data = f as unknown as { name: string; city: string; country: string; state: string | null; timezone: string; latitude: number | null; longitude: number | null; radiusM: number }
      if (w.kind === "CREATED") {
        const l = await tx.location.create({ data: { ...data, orgId } })
        await log(AUDIT_ACTIONS.locationCreated, "location", l.id, null, f)
        return l.id
      }
      const now = await tx.location.findFirst({ where: { id: w.id!, orgId }, include: { _count: { select: { employees: true, holidays: true } } } })
      if (!now) return gone(w.name)
      if (w.kind === "DELETED") {
        // Deleting a location would delete its holidays with it, so it must be empty
        if (now._count.employees + now._count.holidays > 0) throw new UserError(`${now.name} is still in use`)
        await tx.location.delete({ where: { id: now.id } })
        await log(AUDIT_ACTIONS.locationDeleted, "location", now.id, { name: now.name, city: now.city }, null)
        return now.id
      }
      const d = diff(now)
      await tx.location.update({ where: { id: now.id }, data })
      if (d) await audit(tx, actor, { action: AUDIT_ACTIONS.locationUpdated, entity: "location", entityId: now.id, ...d })
      return now.id
    }
    case "holiday": {
      const data = { ...(f.date !== undefined ? { date: day(f.date) } : {}), ...(f.name !== undefined ? { name: String(f.name) } : {}), ...(f.locationId !== undefined ? { locationId: (f.locationId as string | null) || null } : {}) }
      if (w.kind === "CREATED") {
        // The database does not stop two holidays for everyone on one date, so it is checked here
        if (await tx.holiday.count({ where: { orgId, date: day(f.date), locationId: (f.locationId as string | null) || null } })) throw new UserError(`${w.name}: there is already a holiday on that date`)
        const h = await tx.holiday.create({ data: { orgId, date: day(f.date), name: String(f.name), locationId: (f.locationId as string | null) || null } })
        await log(AUDIT_ACTIONS.holidayCreated, "holiday", h.id, null, f)
        return h.id
      }
      const now = await tx.holiday.findFirst({ where: { id: w.id!, orgId } })
      if (!now) return gone(w.name)
      if (w.kind === "DELETED") {
        await tx.holiday.delete({ where: { id: now.id } })
        await log(AUDIT_ACTIONS.holidayDeleted, "holiday", now.id, { date: now.date.toISOString().slice(0, 10), name: now.name, locationId: now.locationId }, null)
        return now.id
      }
      await tx.holiday.update({ where: { id: now.id }, data })
      await log(AUDIT_ACTIONS.holidayUpdated, "holiday", now.id, null, f)
      return now.id
    }
    case "helpdeskCategory": {
      const data = f as unknown as { name: string; description: string; icon: string | null; active: boolean; order: number }
      if (w.kind === "CREATED") {
        const c = await tx.helpDeskCategory.create({ data: { ...data, orgId, createdById: actor.userId } })
        await log(AUDIT_ACTIONS.helpdeskCategoryChanged, "helpdesk_category", c.id, null, f)
        return c.id
      }
      const done = w.kind === "DELETED" ? await tx.helpDeskCategory.deleteMany({ where: { id: w.id!, orgId } }) : await tx.helpDeskCategory.updateMany({ where: { id: w.id!, orgId }, data })
      if (!done.count) return gone(w.name)
      await log(AUDIT_ACTIONS.helpdeskCategoryChanged, "helpdesk_category", w.id!, null, w.kind === "DELETED" ? { removed: true } : f)
      return w.id!
    }
    case "helpdeskFaq": {
      const data = f as unknown as { question: string; answer: string; categoryId: string | null; published: boolean; order: number }
      if (w.kind === "CREATED") {
        const q = await tx.helpDeskFaq.create({ data: { ...data, orgId, createdById: actor.userId } })
        await log(AUDIT_ACTIONS.helpdeskFaqChanged, "helpdesk_faq", q.id, null, f)
        return q.id
      }
      const done = w.kind === "DELETED" ? await tx.helpDeskFaq.deleteMany({ where: { id: w.id!, orgId } }) : await tx.helpDeskFaq.updateMany({ where: { id: w.id!, orgId }, data })
      if (!done.count) return gone(w.name)
      await log(AUDIT_ACTIONS.helpdeskFaqChanged, "helpdesk_faq", w.id!, null, w.kind === "DELETED" ? { removed: true } : f)
      return w.id!
    }
  }
}
