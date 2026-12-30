import "server-only"
import type { Prisma } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { orgYear } from "@/lib/dates"
import { UserError } from "@/lib/employee-edit"
import { blockedByAllowance } from "@/lib/leave-balances"
import { unscopedPrisma } from "@/lib/prisma"
import { fieldLabel, isNewRef, NEW_PREFIX, SANDBOX_EVENTS, showValue, typeLabel, type Check, type Fields, type Item, type ItemType, type ShownChange, type ShownField } from "@/lib/sandbox"
import { sameValue, changesRev, compareConfigs, differing, keyOf, mapRefs, needsOf, writeOrder, type Change, type Comparison, type Mapping, type ProductionChange } from "@/lib/sandbox-compare"
import { countLevel, validateChanges, type Facts } from "@/lib/sandbox-validate"
import { loadConfig, type Db } from "@/server/sandbox/config"
import { lockedChange, logEvent, mustManage, openSandbox, readMappings, type Tx } from "@/server/sandbox/core"
import { writeItem } from "@/server/sandbox/writer"

/* Comparing a sandbox with production, checking the changes, and bringing newer production work into the sandbox. */

export type Loaded = { box: Awaited<ReturnType<typeof openSandbox>>; mappings: Mapping[]; production: Item[]; sandbox: Item[]; cmp: Comparison; rev: string }

export async function loadComparison(db: Db, orgId: string): Promise<Loaded> {
  const box = await openSandbox(db, orgId)
  const [mappings, production, sandbox] = await Promise.all([readMappings(db, box.id), loadConfig(db, orgId), loadConfig(db, box.copyOrgId)])
  const cmp = compareConfigs(mappings, production, sandbox)
  return { box, mappings, production, sandbox, cmp, rev: changesRev(cmp.changes) }
}

export const yearOf = (items: Item[]) => orgYear(String(items.find((i) => i.type === "company" && i.id === "timezone")?.fields.value ?? "Asia/Kolkata"))

/** The numbers from production that the checks need. Counts only: no names leave this function. */
export async function loadFacts(db: Db, orgId: string, production: Item[], changes: Change[], applyAllowances: boolean): Promise<Facts> {
  const thisYear = yearOf(production)
  const ids = (type: ItemType) => changes.filter((c) => c.type === type && c.productionId).map((c) => c.productionId!)
  const deleted = (type: ItemType) => changes.filter((c) => c.type === type && c.kind === "DELETED" && c.productionId).map((c) => c.productionId!)
  const [byDept, byLoc, children, jobs, waiting, own, tickets, hrApprovers, peopleWithoutManager] = await Promise.all([
    db.employee.groupBy({ by: ["departmentId"], where: { orgId, departmentId: { in: deleted("department") } }, _count: { _all: true } }),
    db.employee.groupBy({ by: ["locationId"], where: { orgId, locationId: { in: deleted("location") } }, _count: { _all: true } }),
    db.department.groupBy({ by: ["parentId"], where: { orgId, parentId: { in: deleted("department") } }, _count: { _all: true } }),
    db.jobPosting.groupBy({ by: ["departmentId"], where: { orgId, departmentId: { in: deleted("department") } }, _count: { _all: true } }),
    db.leaveRequest.groupBy({ by: ["leaveTypeId"], where: { orgId, status: "PENDING", leaveTypeId: { in: ids("leaveType") } }, _count: { _all: true } }),
    db.leaveType.findMany({ where: { orgId, madeByApp: true }, select: { code: true } }),
    db.helpDeskTicket.groupBy({ by: ["categoryId"], where: { orgId, categoryId: { in: deleted("helpdeskCategory") } }, _count: { _all: true } }),
    db.user.count({ where: { orgId, isActive: true, role: { in: ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"] } } }),
    db.employee.count({ where: { orgId, managerId: null, status: { in: ["ACTIVE", "NOTICE_PERIOD"] }, user: { isActive: true, role: { not: "SUPER_ADMIN" } } } }),
  ])
  const overused: Record<string, number> = {}
  for (const c of changes) {
    if (c.type !== "leaveType" || c.kind !== "MODIFIED" || !c.productionId || !c.before) continue
    overused[c.productionId] = (await overAllowance(db, orgId, c.productionId, thisYear, c.before, { ...c.before, ...c.after }, applyAllowances)).length
  }
  const add = (into: Record<string, number>, id: string | null, n: number) => { if (id) into[id] = (into[id] ?? 0) + n }
  const facts: Facts = { thisYear, peopleIn: {}, otherUses: {}, waiting: {}, ticketsIn: {}, overused, reservedLeaveCodes: own.map((t) => t.code), hrApprovers, peopleWithoutManager }
  for (const r of byDept) add(facts.peopleIn, r.departmentId, r._count._all)
  for (const r of byLoc) add(facts.peopleIn, r.locationId, r._count._all)
  for (const r of children) add(facts.otherUses, r.parentId, r._count._all)
  for (const r of jobs) add(facts.otherUses, r.departmentId, r._count._all)
  for (const r of waiting) add(facts.waiting, r.leaveTypeId, r._count._all)
  for (const r of tickets) add(facts.ticketsIn, r.categoryId, r._count._all)
  return facts
}

/**
 * Who has already used or asked for more days than a leave type would give after this change. Empty when
 * the change does not touch their balances. Writes nothing.
 */
export async function overAllowance(db: Db, orgId: string, id: string, year: number, now: Fields, next: Fields, applyAllowances: boolean): Promise<string[]> {
  if (["daysAllowed", "accrual", "lapseEachPeriod"].every((f) => sameValue(now[f], next[f]))) return []
  // Once-a-year types keep the balances people have, unless the new days are applied to them too
  if (next.accrual === "YEARLY" && now.accrual === "YEARLY" && !applyAllowances) return []
  return blockedByAllowance(db, orgId, id, year, { daysAllowed: Number(next.daysAllowed), accrual: String(next.accrual), lapseEachPeriod: next.lapseEachPeriod === true })
}

/** Names for ids, from both sides, so a change reads "Goa office" and not an id. */
export function refNames(production: Item[], sandbox: Item[]) {
  const names = new Map<string, string>()
  for (const i of sandbox) names.set(`${i.type}:${NEW_PREFIX}${i.id}`, String(i.fields.name ?? ""))
  for (const i of production) names.set(`${i.type}:${i.id}`, String(i.fields.name ?? ""))
  return (type: ItemType, id: string) => names.get(`${type}:${id}`) || (isNewRef(id) ? "A new record" : "A deleted record")
}

export function showFields(type: ItemType, id: string, keys: string[], before: Fields | null, after: Fields | null, name: ReturnType<typeof refNames>): ShownField[] {
  const show = (f: Fields | null, k: string) => (f ? showValue(type, id, k, f[k], name) : "")
  return keys.map((k) => ({ label: fieldLabel(type, k), production: show(before, k), sandbox: show(after, k) }))
}

async function shown(l: Loaded): Promise<ShownChange[]> {
  const { box, cmp } = l
  const name = refNames(l.production, l.sandbox)
  // Who changed each record last, in this copy
  const events = await unscopedPrisma.sandboxEvent.findMany({
    where: { sandboxId: box.id, action: SANDBOX_EVENTS.configChanged, createdAt: { gte: box.copiedAt }, itemId: { in: cmp.changes.map((c) => c.sandboxItemId) } },
    orderBy: { createdAt: "desc" }, distinct: ["itemType", "itemId"], select: { itemType: true, itemId: true, userId: true, createdAt: true },
  })
  const people = await userNames(events.map((e) => e.userId))
  const last = new Map(events.map((e) => [`${e.itemType}:${e.itemId}`, e]))
  return cmp.changes.map((c) => {
    const e = last.get(c.key)
    const keys = c.kind === "DELETED" ? Object.keys(c.before ?? {}) : c.changed
    return {
      key: c.key, rev: c.rev, type: c.type, typeLabel: typeLabel(c.type), module: c.module, name: c.name, kind: c.kind,
      fields: showFields(c.type, c.productionId ?? c.sandboxItemId, keys, c.before, c.after, name),
      conflict: c.conflict, needs: needsOf(c, cmp.changes), changesAllowance: c.type === "leaveType" && c.kind === "MODIFIED" && c.changed.includes("daysAllowed"),
      by: e ? people(e.userId) : null, at: e ? e.createdAt.toISOString() : null,
    }
  })
}

/** Names of the real people in the history. */
export async function userNames(ids: string[]) {
  const users = await unscopedPrisma.user.findMany({ where: { id: { in: [...new Set(ids)] } }, select: { id: true, name: true, email: true } })
  const byId = new Map(users.map((u) => [u.id, u.name || u.email]))
  return (id: string) => byId.get(id) ?? "Someone who has left"
}

export async function comparisonPage(actor: Actor) {
  mustManage(actor)
  const l = await loadComparison(unscopedPrisma, actor.orgId)
  const current = l.box.lastValidatedRev === l.rev
  const checks = current ? validateChanges(l.production, l.cmp.changes, await loadFacts(unscopedPrisma, actor.orgId, l.production, l.cmp.changes, false)) : null
  const view = (c: ProductionChange) => ({ key: c.key, name: c.name, module: c.module, typeLabel: typeLabel(c.type), kind: c.kind })
  return {
    sandboxId: l.box.id, name: l.box.name, changes: await shown(l), productionOnly: l.cmp.productionOnly.map(view),
    unchanged: l.cmp.unchanged.map((u) => ({ key: u.key, name: u.name, module: u.module, typeLabel: typeLabel(u.type) })),
    checks, validatedAt: current ? l.box.lastValidatedAt?.toISOString() ?? null : null,
  }
}

/** Checks every change and keeps the result. A later change makes it out of date by itself. */
export async function validateSandbox(actor: Actor): Promise<{ checks: Check[]; message: string }> {
  mustManage(actor)
  const l = await loadComparison(unscopedPrisma, actor.orgId)
  const checks = validateChanges(l.production, l.cmp.changes, await loadFacts(unscopedPrisma, actor.orgId, l.production, l.cmp.changes, false))
  const errors = countLevel(checks, "error")
  const warnings = countLevel(checks, "warning")
  const message = `${l.cmp.changes.length} change${l.cmp.changes.length === 1 ? "" : "s"} checked: ${errors} error${errors === 1 ? "" : "s"}, ${warnings} warning${warnings === 1 ? "" : "s"}`
  await unscopedPrisma.$transaction(async (tx) => {
    // Only while this copy is still the open one: a reset at the same moment must not get this result
    const saved = await tx.sandbox.updateMany({ where: { id: l.box.id, copyOrgId: l.box.copyOrgId }, data: { lastValidatedAt: new Date(), lastValidatedRev: l.rev, lastErrors: errors, lastWarnings: warnings } })
    if (!saved.count) throw new UserError("The sandbox was reset or archived just now. Reload the page.")
    await logEvent(tx, actor, l.box.id, SANDBOX_EVENTS.validated, { message, status: errors ? "FAILED" : "OK" })
  })
  return { checks, message }
}

/* ---------------- Bringing newer production work into the sandbox ---------------- */

/** Writes to the copy as its test Super Admin; the history names the real person. */
async function copyActor(tx: Tx, copyOrgId: string, homeOrgId: string): Promise<Actor> {
  const copy = await tx.organization.findUniqueOrThrow({ where: { id: copyOrgId }, select: { slug: true, sandboxOfId: true } })
  if (copy.sandboxOfId !== homeOrgId) throw new Error("Refused: the target is not a sandbox of this company")
  const u = await tx.user.findFirst({ where: { orgId: copyOrgId }, orderBy: [{ role: "asc" }, { createdAt: "asc" }], select: { id: true, role: true } })
  if (!u) throw new Error("The sandbox has no people")
  return { userId: u.id, orgId: copyOrgId, orgSlug: copy.slug, role: u.role, employeeId: null }
}

type Pull = { type: ItemType; name: string; mapping: Mapping | null; production: Fields | null; sandbox: Fields | null; productionId: string; keep: "production" | "sandbox" }

async function pullOne(tx: Tx, copy: Actor, sandboxId: string, p: Pull, ids: Map<string, string>, year: number) {
  const { type, name, mapping: m, production } = p
  const refs = (f: Fields) => mapRefs(type, f, (ref, id) => {
    const to = isNewRef(id) ? id.slice(NEW_PREFIX.length) : ids.get(`${ref}:${id}`)
    if (!to) throw new UserError(`${name} uses a ${typeLabel(ref).toLowerCase()} the sandbox does not have. Bring that in first.`)
    return to
  })
  const write = (kind: "CREATED" | "MODIFIED" | "DELETED", id: string | null, fields: Fields | null) =>
    writeItem(tx, copy, { type, kind, id, name, fields: fields && refs(fields) }, { applyAllowances: false, year })
  const link = async (sandboxItemId: string, base: Fields) => {
    const data = { sandboxItemId, base: base as Prisma.InputJsonValue }
    await tx.sandboxItem.upsert({ where: { sandboxId_type_productionId: { sandboxId, type, productionId: p.productionId } }, create: { sandboxId, type, productionId: p.productionId, ...data }, update: data })
    ids.set(`${type}:${p.productionId}`, sandboxItemId)
  }
  const unlink = () => tx.sandboxItem.deleteMany({ where: { sandboxId, type, productionId: p.productionId } })

  if (!production) {
    if (p.keep === "production" && p.sandbox) {
      if (type === "leaveType" && (await isLeaveTypeUsed(tx, m!.sandboxItemId))) throw new UserError(`${name} was deleted in production, but test people have used it here. Reset the sandbox to remove it.`)
      await write("DELETED", m!.sandboxItemId, null)
    }
    await unlink() // kept by the sandbox: it is now a new record that can be published
    return
  }
  if (!p.sandbox) {
    if (p.keep === "production") await link(await write("CREATED", null, production), production)
    else await link(m!.sandboxItemId, production)
    return
  }
  const fields = p.keep === "production" ? differing(production, p.sandbox) : differing(m!.base, production).filter((k) => !differing(m!.base, p.sandbox!).includes(k))
  if (fields.length) await write("MODIFIED", m!.sandboxItemId, Object.fromEntries(fields.map((k) => [k, production[k] ?? null])))
  await link(m!.sandboxItemId, production)
}

export async function isLeaveTypeUsed(db: Db, leaveTypeId: string): Promise<boolean> {
  const [a, b, c] = await Promise.all([db.leaveBalance.count({ where: { leaveTypeId } }), db.leaveRequest.count({ where: { leaveTypeId } }), db.leaveCredit.count({ where: { leaveTypeId } })])
  return a + b + c > 0
}

const sandboxFields = (l: Loaded, type: ItemType, sandboxItemId: string): Fields | null => {
  const i = l.sandbox.find((x) => x.type === type && x.id === sandboxItemId)
  if (!i) return null
  const prodOf = new Map(l.mappings.map((m) => [keyOf(m.type, m.sandboxItemId), m.productionId]))
  return mapRefs(type, i.fields, (ref, id) => prodOf.get(keyOf(ref, id)) ?? `${NEW_PREFIX}${id}`)
}
const idMap = (l: Loaded) => new Map(l.mappings.map((m) => [`${m.type}:${m.productionId}`, m.sandboxItemId]))

/** Copies everything only production changed into the sandbox. The sandbox's own changes stay as they are. */
export async function updateFromProduction(actor: Actor): Promise<string> {
  const n = await lockedChange(actor, false, async (tx) => {
    const l = await loadComparison(tx, actor.orgId)
    const copy = await copyActor(tx, l.box.copyOrgId, actor.orgId)
    const ids = idMap(l)
    for (const c of writeOrder(l.cmp.productionOnly)) {
      const mapping = l.mappings.find((m) => m.type === c.type && m.productionId === c.productionId) ?? null
      await pullOne(tx, copy, l.box.id, { ...c, mapping, production: c.fields, sandbox: mapping && sandboxFields(l, c.type, mapping.sandboxItemId), keep: "production" }, ids, yearOf(l.production))
    }
    if (l.cmp.productionOnly.length) await logEvent(tx, actor, l.box.id, SANDBOX_EVENTS.synced, { message: `${l.cmp.productionOnly.length} brought in from production` })
    return l.cmp.productionOnly.length
  })
  return n ? `${n} change${n === 1 ? "" : "s"} from production brought in` : "The sandbox already has everything from production"
}

/** Decides a record both sides changed. Keeping the sandbox's version still takes in fields only production changed. */
export async function resolveConflict(actor: Actor, key: string, rev: string, keep: "production" | "sandbox"): Promise<string> {
  return lockedChange(actor, false, async (tx) => {
    const l = await loadComparison(tx, actor.orgId)
    const c = l.cmp.changes.find((x) => x.key === key)
    if (!c?.conflict || !c.productionId || c.rev !== rev) throw new UserError("This change is different now. Reload the page.")
    const mapping = l.mappings.find((m) => m.type === c.type && m.productionId === c.productionId)!
    const production = l.production.find((i) => i.type === c.type && i.id === c.productionId)?.fields ?? null
    await pullOne(tx, await copyActor(tx, l.box.copyOrgId, actor.orgId), l.box.id, { type: c.type, name: c.name, productionId: c.productionId, mapping, production, sandbox: sandboxFields(l, c.type, mapping.sandboxItemId), keep }, idMap(l), yearOf(l.production))
    await logEvent(tx, actor, l.box.id, SANDBOX_EVENTS.synced, { message: `${c.name}: kept the ${keep} version` })
    return keep === "production" ? "Production's version kept" : "The sandbox's version kept. It can be published now."
  })
}
