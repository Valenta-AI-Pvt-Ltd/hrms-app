import "server-only"
import type { Prisma, PrismaClient } from "@prisma/client"
import { ACCESS_MATRIX } from "@/lib/joiners"
import { accessField, COMPANY_FIELDS, LEAVE_TYPE_FIELDS, PUBLISHABLE_SETTINGS, type Fields, type Item, type ItemType, type Json } from "@/lib/sandbox"
import { parseSettings } from "@/lib/settings-schema"

export type Db = PrismaClient | Prisma.TransactionClient

const pick = (row: Record<string, unknown>, fields: readonly string[]): Fields => Object.fromEntries(fields.map((f) => [f, (row[f] ?? null) as Json]))
/** Json as it comes back from the database, so a value just written and one read later compare the same. */
const plain = <T>(v: T) => JSON.parse(JSON.stringify(v)) as T

export const CATEGORY_FIELDS = ["name", "description", "icon", "active", "order"] as const
export const FAQ_FIELDS = ["question", "answer", "categoryId", "published", "order"] as const
export const DEPARTMENT_FIELDS = ["name", "code"] as const
export const LOCATION_FIELDS = ["name", "city", "country", "state", "timezone", "latitude", "longitude", "radiusM"] as const

/** The one record of the onboarding access table; it has no id of its own. */
export const ACCESS_ID = "policy"
export type AccessPolicy = Record<string, Record<string, boolean>>

/** Everything a sandbox copies, for one company. Never reads people, leave requests or anything about them. */
export async function loadConfig(db: Db, orgId: string): Promise<Item[]> {
  const [org, departments, locations, leaveTypes, holidays, categories, faqs, access] = await Promise.all([
    db.organization.findUniqueOrThrow({ where: { id: orgId }, select: { settings: true, name: true, domain: true, country: true, currency: true, timezone: true } }),
    db.department.findMany({ where: { orgId } }),
    db.location.findMany({ where: { orgId } }),
    db.leaveType.findMany({ where: { orgId, madeByApp: false } }),
    db.holiday.findMany({ where: { orgId } }),
    db.helpDeskCategory.findMany({ where: { orgId } }),
    db.helpDeskFaq.findMany({ where: { orgId } }),
    db.onboardingAccess.findUnique({ where: { orgId } }),
  ])
  const settings = parseSettings(org.settings) as unknown as Record<string, Json>
  const rows = (type: ItemType, list: { id: string }[], fields: readonly string[]): Item[] => list.map((r) => ({ type, id: r.id, fields: pick(r as unknown as Record<string, unknown>, fields) }))
  const policy = (access?.policy ?? {}) as AccessPolicy
  return plain([
    ...PUBLISHABLE_SETTINGS.map((k): Item => ({ type: "setting", id: k, fields: k === "ai" ? (settings.ai as Fields) : { value: settings[k] } })),
    ...COMPANY_FIELDS.map((k): Item => ({ type: "company", id: k, fields: { value: org[k] ?? null } })),
    ...rows("department", departments, DEPARTMENT_FIELDS),
    ...rows("location", locations, LOCATION_FIELDS),
    ...rows("leaveType", leaveTypes, LEAVE_TYPE_FIELDS),
    {
      type: "onboardingAccess" as const, id: ACCESS_ID,
      fields: Object.fromEntries(ACCESS_MATRIX.flatMap((row) => Object.entries(row.cells).map(([role, cell]) => [accessField(row.action, role), policy[row.action]?.[role] ?? cell.on]))),
    },
    ...rows("helpdeskCategory", categories, CATEGORY_FIELDS),
    ...rows("helpdeskFaq", faqs, FAQ_FIELDS),
    ...holidays.map((h): Item => ({ type: "holiday", id: h.id, fields: { date: h.date.toISOString().slice(0, 10), name: h.name, locationId: h.locationId } })),
  ])
}
