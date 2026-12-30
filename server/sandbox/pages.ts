import "server-only"
import type { Actor } from "@/lib/access"
import { UserError } from "@/lib/employee-edit"
import { unscopedPrisma } from "@/lib/prisma"
import { EVENT_LABELS, fieldLabel, itemName, sandboxStatus, showValue, typeLabel, type ChangeKind, type Fields, type ItemType, type Json, type SandboxEventName, type SandboxStatus } from "@/lib/sandbox"
import { makeTicket } from "@/lib/sandbox-ticket"
import { loadComparison, refNames, showFields, userNames } from "@/server/sandbox/compare"
import { loadConfig } from "@/server/sandbox/config"
import { findOpen, isOwner, logEvent, mustManage, openSandbox } from "@/server/sandbox/core"
import { SANDBOX_EVENTS } from "@/lib/sandbox"

/* What the sandbox pages show, and moving a session into and out of a sandbox. */

const PAGE = 20

export async function dashboard(actor: Actor) {
  mustManage(actor)
  const [open, past] = await Promise.all([
    findOpen(unscopedPrisma, actor.orgId),
    unscopedPrisma.sandbox.findMany({ where: { orgId: actor.orgId, archivedAt: { not: null } }, orderBy: { archivedAt: "desc" }, take: 10 }),
  ])
  const name = await userNames([...(open ? [open.createdById] : []), ...past.map((p) => p.createdById)])
  const old = past.map((p) => ({ id: p.id, name: p.name, by: name(p.createdById), createdAt: p.createdAt.toISOString(), archivedAt: p.archivedAt!.toISOString(), publishes: p.publishCount }))
  if (!open) return { canOwn: isOwner(actor.role), open: null, past: old }

  const [l, emails] = await Promise.all([loadComparison(unscopedPrisma, actor.orgId), unscopedPrisma.heldEmail.count({ where: { orgId: open.copyOrgId ?? "" } })])
  const { box, cmp } = l
  const validatedNow = box.lastValidatedRev === l.rev
  const status: SandboxStatus = sandboxStatus({ archived: false, pending: cmp.changes.length, publishedBefore: !!box.lastPublishedAt, testing: !!box.testingSince, validatedNow, errors: box.lastErrors })
  return {
    canOwn: isOwner(actor.role), past: old,
    open: {
      id: box.id, name: box.name, description: box.description, status, version: `${box.copyNumber}.${box.publishCount}`, by: name(box.createdById),
      createdAt: box.createdAt.toISOString(), copiedAt: box.copiedAt.toISOString(), modifiedAt: box.lastModifiedAt?.toISOString() ?? null, publishedAt: box.lastPublishedAt?.toISOString() ?? null,
      validatedAt: box.lastValidatedAt?.toISOString() ?? null, validatedNow, errors: box.lastErrors, warnings: box.lastWarnings, testing: !!box.testingSince,
      pending: cmp.changes.length, conflicts: cmp.changes.filter((c) => c.conflict).length, productionOnly: cmp.productionOnly.length, emails,
      kinds: { CREATED: 0, MODIFIED: 0, DELETED: 0, ...Object.fromEntries((["CREATED", "MODIFIED", "DELETED"] as ChangeKind[]).map((k) => [k, cmp.changes.filter((c) => c.kind === k).length])) } as Record<ChangeKind, number>,
    },
  }
}

/** Finds the last page when the asked one is past the end. */
const pageOf = (asked: number, total: number) => Math.min(Math.max(1, Math.trunc(asked) || 1), Math.max(1, Math.ceil(total / PAGE)))

export async function deploymentHistory(actor: Actor, asked: number) {
  mustManage(actor)
  const where = { orgId: actor.orgId }
  const total = await unscopedPrisma.sandboxDeployment.count({ where })
  const page = pageOf(asked, total)
  const [rows, production] = await Promise.all([
    unscopedPrisma.sandboxDeployment.findMany({ where, include: { changes: { orderBy: { position: "asc" } }, sandbox: { select: { name: true } } }, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE, take: PAGE }),
    loadConfig(unscopedPrisma, actor.orgId),
  ])
  const undone = new Set((await unscopedPrisma.sandboxDeployment.findMany({ where: { orgId: actor.orgId, kind: "ROLLBACK", status: "SUCCEEDED", rollbackOfId: { in: rows.map((r) => r.id) } }, select: { rollbackOfId: true } })).map((r) => r.rollbackOfId))
  const [name, ref] = [await userNames(rows.map((r) => r.userId)), refNames(production, [])]
  return {
    canOwn: isOwner(actor.role), page, pages: Math.max(1, Math.ceil(total / PAGE)), total,
    rows: rows.map((r) => ({
      id: r.id, kind: r.kind as "PUBLISH" | "ROLLBACK", ok: r.status === "SUCCEEDED", by: name(r.userId), at: r.createdAt.toISOString(), note: r.note, message: r.message, sandbox: r.sandbox.name, count: r.changeCount,
      undone: undone.has(r.id),
      changes: r.changes.map((c) => {
        const before = (c.before ?? null) as Fields | null
        const after = (c.after ?? null) as Fields | null
        return { id: c.id, name: c.name, typeLabel: typeLabel(c.type as ItemType), kind: c.kind as ChangeKind, skipped: c.result === "SKIPPED", note: c.note, fields: showFields(c.type as ItemType, c.productionId, Object.keys(after ?? before ?? {}), before, after, ref) }
      }),
    })),
  }
}

export async function eventHistory(actor: Actor, asked: number) {
  mustManage(actor)
  const where = { orgId: actor.orgId }
  const total = await unscopedPrisma.sandboxEvent.count({ where })
  const page = pageOf(asked, total)
  const rows = await unscopedPrisma.sandboxEvent.findMany({ where, include: { sandbox: { select: { name: true } } }, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE, take: PAGE })
  const name = await userNames(rows.map((r) => r.userId))
  const words = (r: (typeof rows)[number]): string | null => {
    if (r.action !== SANDBOX_EVENTS.configChanged || !r.itemType || !r.itemId) return r.message
    const type = r.itemType as ItemType
    const before = (r.before ?? {}) as Fields
    const after = (r.after ?? {}) as Fields
    const what = `${typeLabel(type)}: ${itemName(type, r.itemId, { ...before, ...after }) || "changed"}`
    if (type === "onboardingAccess" || after.removed) return after.removed ? `${what} (removed)` : what
    const show = (k: string, v: Json | undefined) => showValue(type, r.itemId!, k, v, () => "another record").slice(0, 80)
    const known = Object.keys(after).filter((k) => fieldLabel(type, k) !== k || type === "setting" || type === "company")
    const parts = known.slice(0, 3).map((k) => (type === "setting" || type === "company" ? show("value", after[k]) : `${fieldLabel(type, k)} ${show(k, after[k])}`))
    return parts.length ? `${what} → ${parts.join(", ")}` : what
  }
  return {
    page, pages: Math.max(1, Math.ceil(total / PAGE)), total,
    rows: rows.map((r) => ({ id: r.id, label: EVENT_LABELS[r.action as SandboxEventName] ?? r.action, by: name(r.userId), at: r.createdAt.toISOString(), ok: r.status === "OK", sandbox: r.sandbox.name, detail: words(r) })),
  }
}

/** Emails the open sandbox kept back. Works from both sides. */
export async function heldEmails(actor: Actor, asked: number) {
  let orgId = actor.orgId
  if (!actor.sandbox) {
    mustManage(actor)
    orgId = (await openSandbox(unscopedPrisma, actor.orgId)).copyOrgId
  }
  const total = await unscopedPrisma.heldEmail.count({ where: { orgId } })
  const page = pageOf(asked, total)
  const rows = await unscopedPrisma.heldEmail.findMany({ where: { orgId }, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE, take: PAGE })
  return { page, pages: Math.max(1, Math.ceil(total / PAGE)), total, rows: rows.map((r) => ({ id: r.id, to: r.to, subject: r.subject, html: r.html, at: r.createdAt.toISOString() })) }
}

/* ---------------- Going in and out ---------------- */

/** The people of the sandbox the admin can act as. */
export async function testPeople(orgId: string) {
  const users = await unscopedPrisma.user.findMany({ where: { orgId, isActive: true, org: { is: { sandboxOfId: { not: null } } } }, select: { id: true, name: true, email: true, role: true, employee: { select: { firstName: true, lastName: true } } }, orderBy: [{ role: "asc" }, { createdAt: "asc" }], take: 100 })
  return users.map((u) => ({ id: u.id, name: u.employee ? `${u.employee.firstName} ${u.employee.lastName}`.trim() : u.name || u.email, role: u.role }))
}

export type Move = { ticket: string; path: string }

/** Into the open sandbox, as its test Super Admin. */
export async function enterSandbox(actor: Actor): Promise<Move> {
  mustManage(actor)
  const box = await openSandbox(unscopedPrisma, actor.orgId)
  const [real, people, copy] = await Promise.all([
    unscopedPrisma.user.findUniqueOrThrow({ where: { id: actor.userId }, select: { sessionVersion: true } }),
    testPeople(box.copyOrgId),
    unscopedPrisma.organization.findUniqueOrThrow({ where: { id: box.copyOrgId }, select: { slug: true } }),
  ])
  if (!people[0]) throw new UserError("The sandbox has no active people. Reset it to get the test people back.")
  const ticket = await makeTicket({ targetUserId: people[0].id, realUserId: actor.userId, realSessionVersion: real.sessionVersion })
  await logEvent(unscopedPrisma, actor, box.id, SANDBOX_EVENTS.opened)
  return { ticket, path: `/${copy.slug}/settings/sandbox` }
}

/** From one test person to another, inside the sandbox. */
export async function actAs(actor: Actor, userId: string): Promise<Move> {
  if (!actor.sandbox) throw new UserError("This only works inside a sandbox")
  const [target, real] = await Promise.all([
    unscopedPrisma.user.findFirst({ where: { id: userId, orgId: actor.orgId, isActive: true }, select: { id: true } }),
    unscopedPrisma.user.findUniqueOrThrow({ where: { id: actor.sandbox.realUserId }, select: { sessionVersion: true } }),
  ])
  if (!target) throw new UserError("This person is not in the sandbox any more")
  return { ticket: await makeTicket({ targetUserId: target.id, realUserId: actor.sandbox.realUserId, realSessionVersion: real.sessionVersion }), path: `/${actor.orgSlug}` }
}

/** Back to the real account from a sandbox that was archived or reset in the meantime. */
export async function leaveClosed(real: { id: string; sessionVersion: number; slug: string }): Promise<Move> {
  return { ticket: await makeTicket({ targetUserId: real.id, realUserId: real.id, realSessionVersion: real.sessionVersion, leaving: true }), path: `/${real.slug}/settings/sandbox?closed=1` }
}

/** Back to the real account. */
export async function leaveSandbox(actor: Actor, to: "dashboard" | "changes"): Promise<Move> {
  if (!actor.sandbox) throw new UserError("You are not in a sandbox")
  const real = await unscopedPrisma.user.findUniqueOrThrow({ where: { id: actor.sandbox.realUserId }, select: { id: true, sessionVersion: true } })
  return { ticket: await makeTicket({ targetUserId: real.id, realUserId: real.id, realSessionVersion: real.sessionVersion, leaving: true }), path: `/${actor.sandbox.homeSlug}/settings/sandbox${to === "changes" ? "/changes" : ""}` }
}
