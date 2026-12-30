import "server-only"
import { randomUUID } from "crypto"
import type { Prisma, Role, Sandbox } from "@prisma/client"
import { SANDBOX_ROLES, type Actor } from "@/lib/access"
import { audit, AUDIT_ACTIONS } from "@/lib/audit"
import { UserError } from "@/lib/employee-edit"
import { unscopedPrisma } from "@/lib/prisma"
import { SANDBOX_EVENTS, SANDBOX_NAME_MAX, type Fields, type Item, type SandboxEventName } from "@/lib/sandbox"
import { mapRefs, type Mapping } from "@/lib/sandbox-compare"
import { loadConfig, type AccessPolicy } from "@/server/sandbox/config"

/*
 * Making, resetting and archiving a sandbox. See docs/sandbox.md for how it all fits together.
 * Nothing here deletes a company's records: a reset makes a new copy and leaves the old one unused.
 */

export type Tx = Prisma.TransactionClient
const OWNERS: Role[] = ["SUPER_ADMIN"]

/** The sandbox tools work from the real company only, for admins; `owner` limits them to Super Admins. */
export function mustManage(actor: Actor, owner = false) {
  if (actor.sandbox) throw new UserError("Leave the sandbox first. This is done from your real company.")
  if (!SANDBOX_ROLES.includes(actor.role)) throw new UserError("You do not have permission to do this")
  if (owner && !OWNERS.includes(actor.role)) throw new UserError("Only a Super Admin can do this")
}
export const isOwner = (role: Role) => OWNERS.includes(role)

/**
 * Runs a change under the company's lock, which settings and publishing share. Serializable: if somebody
 * changes a record this one read or writes, one of the two is stopped instead of both going through.
 * The person's role is read again inside, so losing it a moment ago counts.
 */
export async function lockedChange<T>(actor: Actor, owner: boolean, fn: (tx: Tx) => Promise<T>): Promise<T> {
  mustManage(actor, owner)
  const go = () => unscopedPrisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${actor.orgId}))`
    const me = await tx.user.findFirst({ where: { id: actor.userId, orgId: actor.orgId, isActive: true, org: { is: { sandboxOfId: null } } }, select: { role: true } })
    if (!me || !(owner ? OWNERS : SANDBOX_ROLES).includes(me.role)) throw new UserError("You do not have permission to do this")
    return fn(tx)
  }, { isolationLevel: "Serializable", maxWait: 10_000, timeout: 60_000 })
  try {
    return await go()
  } catch (e) {
    if ((e as { code?: string })?.code === "P2034") return go()
    throw e
  }
}

export const findOpen = (db: Tx | typeof unscopedPrisma, orgId: string) => db.sandbox.findUnique({ where: { activeKey: orgId } })
/** The open sandbox and its copy, with the link between the two checked before anything uses it. */
export async function openSandbox(db: Tx | typeof unscopedPrisma, orgId: string): Promise<Sandbox & { copyOrgId: string }> {
  const box = await findOpen(db, orgId)
  if (!box?.copyOrgId) throw new UserError("There is no open sandbox")
  const copy = await db.organization.findUnique({ where: { id: box.copyOrgId }, select: { sandboxOfId: true } })
  if (box.orgId !== orgId || copy?.sandboxOfId !== orgId) throw new Error("The sandbox is not linked to this company")
  return box as Sandbox & { copyOrgId: string }
}

export const logEvent = (db: Tx | typeof unscopedPrisma, actor: Actor, sandboxId: string, action: SandboxEventName, more: { message?: string; status?: "OK" | "FAILED"; after?: Prisma.InputJsonValue } = {}) =>
  db.sandboxEvent.create({ data: { orgId: actor.orgId, sandboxId, userId: actor.userId, action, ...more } })

export const readMappings = async (db: Tx | typeof unscopedPrisma, sandboxId: string): Promise<Mapping[]> =>
  (await db.sandboxItem.findMany({ where: { sandboxId } })).map((m) => ({ type: m.type as Mapping["type"], productionId: m.productionId, sandboxItemId: m.sandboxItemId, base: m.base as Fields }))

const newId = () => randomUUID().replace(/-/g, "")

// Made-up people, one for each role. No password, so nobody can sign in as them, and an address that can
// never receive email (.invalid is reserved for this).
const PEOPLE: { key: string; first: string; last: string; role: Role; job: string; boss: string | null }[] = [
  { key: "super-admin", first: "Test", last: "Super Admin", role: "SUPER_ADMIN", job: "Head of Company", boss: null },
  { key: "hr-admin", first: "Test", last: "HR Admin", role: "HR_ADMIN", job: "Head of HR", boss: "super-admin" },
  { key: "hr-manager", first: "Test", last: "HR Manager", role: "HR_MANAGER", job: "HR Executive", boss: "hr-admin" },
  { key: "manager", first: "Test", last: "Manager", role: "MANAGER", job: "Team Lead", boss: "super-admin" },
  { key: "employee-1", first: "Test", last: "Employee One", role: "EMPLOYEE", job: "Associate", boss: "manager" },
  { key: "employee-2", first: "Test", last: "Employee Two", role: "EMPLOYEE", job: "Associate", boss: "manager" },
]

/** Nothing planned in an old copy will ever run, so it does not stay in the list of the daily job. */
const dropPlans = (tx: Tx, copyOrgId: string) => tx.joiner.updateMany({ where: { orgId: copyOrgId, scheduledConvertAt: { not: null } }, data: { scheduledConvertAt: null } })

/** Makes the hidden company: the same configuration, made-up people, nothing else. Records what each copy stands for. */
async function makeCopy(tx: Tx, actor: Actor, sandboxId: string): Promise<string> {
  const { orgId } = actor
  const [org, access, items] = await Promise.all([
    tx.organization.findUniqueOrThrow({ where: { id: orgId } }),
    tx.onboardingAccess.findUnique({ where: { orgId } }),
    loadConfig(tx, orgId),
  ])
  const copyId = newId()
  const slug = `${org.slug.slice(0, 40)}-sandbox-${copyId.slice(0, 6)}`
  await tx.organization.create({
    data: {
      id: copyId, sandboxOfId: orgId, slug, name: org.name, domain: org.domain, plan: org.plan, features: org.features as Prisma.InputJsonValue,
      settings: org.settings as Prisma.InputJsonValue, country: org.country, currency: org.currency, timezone: org.timezone,
      billingStatus: org.billingStatus, maxSeats: 50, // AI calls count for the real company, see lib/tenant
    },
  })

  // Ids are chosen first, so records that point at each other can be written in one go
  const ids = new Map(items.map((i) => [`${i.type}:${i.id}`, ["setting", "company", "onboardingAccess"].includes(i.type) ? i.id : newId()]))
  const of = (type: Item["type"]) => items.filter((i) => i.type === type).map((i) => ({ ...mapRefs(type, i.fields, (ref, id) => ids.get(`${ref}:${id}`) ?? id), id: ids.get(`${type}:${i.id}`)!, orgId: copyId }))
  const departments = of("department")
  const locations = of("location")
  await tx.department.createMany({ data: departments as unknown as Prisma.DepartmentCreateManyInput[] })
  await tx.location.createMany({ data: locations as unknown as Prisma.LocationCreateManyInput[] })
  await tx.leaveType.createMany({ data: of("leaveType") as unknown as Prisma.LeaveTypeCreateManyInput[] })
  await tx.holiday.createMany({ data: of("holiday").map((h) => ({ ...h, date: new Date(`${String((h as Fields).date)}T00:00:00.000Z`) })) as unknown as Prisma.HolidayCreateManyInput[] })

  const people = PEOPLE.map((p, i) => ({ ...p, userId: newId(), employeeId: newId(), code: `T${String(i + 1).padStart(3, "0")}` }))
  await tx.user.createMany({ data: people.map((p) => ({ id: p.userId, orgId: copyId, email: `${p.key}@${slug}.invalid`, name: `${p.first} ${p.last}`, role: p.role, isActive: true })) })
  const joinDate = new Date(Date.UTC(new Date().getUTCFullYear() - 1, 0, 1))
  // Managers come before their people in the list, so each boss already exists
  for (const p of people) {
    await tx.employee.create({
      data: {
        id: p.employeeId, orgId: copyId, userId: p.userId, employeeCode: p.code, firstName: p.first, lastName: p.last, designation: p.job, joinDate,
        managerId: people.find((x) => x.key === p.boss)?.employeeId ?? null, departmentId: departments[0]?.id ?? null, locationId: locations[0]?.id ?? null,
      },
    })
  }
  const owner = people[0].userId
  await tx.helpDeskCategory.createMany({ data: of("helpdeskCategory").map((c) => ({ ...c, createdById: owner })) as unknown as Prisma.HelpDeskCategoryCreateManyInput[] })
  await tx.helpDeskFaq.createMany({ data: of("helpdeskFaq").map((c) => ({ ...c, createdById: owner })) as unknown as Prisma.HelpDeskFaqCreateManyInput[] })
  if (access) await tx.onboardingAccess.create({ data: { orgId: copyId, policy: access.policy as AccessPolicy } })

  await tx.sandboxItem.createMany({ data: items.map((i) => ({ sandboxId, type: i.type, productionId: i.id, sandboxItemId: ids.get(`${i.type}:${i.id}`)!, base: i.fields as Prisma.InputJsonValue })) })
  return copyId
}

export async function createSandbox(actor: Actor, input: { name: string; description: string }): Promise<string> {
  const name = input.name.trim()
  if (name.length < 2 || name.length > SANDBOX_NAME_MAX) throw new UserError(`The name must be 2 to ${SANDBOX_NAME_MAX} characters`)
  await lockedChange(actor, true, async (tx) => {
    if (await findOpen(tx, actor.orgId)) throw new UserError("Your company already has an open sandbox. Archive it before making another one.")
    const box = await tx.sandbox.create({ data: { orgId: actor.orgId, activeKey: actor.orgId, name, description: input.description.trim() || null, createdById: actor.userId } })
    const copyOrgId = await makeCopy(tx, actor, box.id)
    await tx.sandbox.update({ where: { id: box.id }, data: { copyOrgId } })
    await logEvent(tx, actor, box.id, SANDBOX_EVENTS.created, { message: name })
    await audit(tx, actor, { action: AUDIT_ACTIONS.sandboxCreated, entity: "sandbox", entityId: box.id, after: { name } })
  })
  return "Sandbox created"
}

/** Starts again from today's production. Every change in the sandbox is lost; production is not touched. */
export async function resetSandbox(actor: Actor, sandboxId: string): Promise<string> {
  await lockedChange(actor, true, async (tx) => {
    const box = await openSandbox(tx, actor.orgId)
    if (box.id !== sandboxId) throw new UserError("This sandbox is not open any more. Reload the page.")
    // Only the notes about the old copy go; the old copy itself stays, linked to nothing, so nobody can open it
    await tx.sandboxItem.deleteMany({ where: { sandboxId: box.id } })
    await dropPlans(tx, box.copyOrgId)
    const copyOrgId = await makeCopy(tx, actor, box.id)
    await tx.sandbox.update({
      where: { id: box.id },
      data: { copyOrgId, copyNumber: { increment: 1 }, copiedAt: new Date(), lastModifiedAt: null, testingSince: null, lastValidatedAt: null, lastValidatedRev: null, lastErrors: 0, lastWarnings: 0 },
    })
    await logEvent(tx, actor, box.id, SANDBOX_EVENTS.reset)
    await audit(tx, actor, { action: AUDIT_ACTIONS.sandboxReset, entity: "sandbox", entityId: box.id })
  })
  return "Sandbox reset. It is a fresh copy of production again."
}

export async function archiveSandbox(actor: Actor, sandboxId: string): Promise<string> {
  await lockedChange(actor, true, async (tx) => {
    const box = await openSandbox(tx, actor.orgId)
    if (box.id !== sandboxId) throw new UserError("This sandbox is not open any more. Reload the page.")
    await dropPlans(tx, box.copyOrgId)
    await tx.sandbox.update({ where: { id: box.id }, data: { activeKey: null, copyOrgId: null, archivedAt: new Date(), testingSince: null } })
    await logEvent(tx, actor, box.id, SANDBOX_EVENTS.archived)
    await audit(tx, actor, { action: AUDIT_ACTIONS.sandboxArchived, entity: "sandbox", entityId: box.id, before: { name: box.name } })
  })
  return "Sandbox archived. Its history is kept."
}

export async function setTesting(actor: Actor, on: boolean): Promise<string> {
  await lockedChange(actor, false, async (tx) => {
    const box = await openSandbox(tx, actor.orgId)
    if (!!box.testingSince === on) return
    await tx.sandbox.update({ where: { id: box.id }, data: { testingSince: on ? new Date() : null } })
    await logEvent(tx, actor, box.id, on ? SANDBOX_EVENTS.testingStarted : SANDBOX_EVENTS.testingStopped)
  })
  return on ? "Marked as testing" : "Testing stopped"
}

