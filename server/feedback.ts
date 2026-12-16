import "server-only"
import type { Actor } from "@/lib/access"
import { UserError } from "@/lib/employee-edit"
import { getDisplay } from "@/lib/preferences"
import { unscopedPrisma } from "@/lib/prisma"
import { ACTIVE_STATUSES } from "@/server/employees-people"
import { me } from "@/server/run"
import { FEEDBACK_KINDS, type FeedbackKind } from "@/lib/feedback"

export type FeedbackRow = { id: string; kind: string; person: string; image: string | null; message: string; at: string }

/** What the person received and gave. Nobody else sees feedback, HR and managers included. */
export async function feedbackRows(actor: Actor): Promise<{ received: FeedbackRow[]; given: FeedbackRow[] }> {
  const id = actor.employeeId
  if (!id) return { received: [], given: [] }
  const kinds = Object.keys(FEEDBACK_KINDS)
  const rows = await unscopedPrisma.recognition.findMany({
    where: { orgId: actor.orgId, type: { in: kinds }, OR: [{ toId: id }, { fromId: id }] },
    orderBy: { createdAt: "desc" },
    take: 200,
  })
  const people = await unscopedPrisma.employee.findMany({
    where: { orgId: actor.orgId, id: { in: rows.map((r) => (r.toId === id ? r.fromId : r.toId)) } },
    select: { id: true, firstName: true, lastName: true, user: { select: { image: true } } },
  })
  const show = await getDisplay()
  const toRow = (r: (typeof rows)[number], otherId: string): FeedbackRow => {
    const p = people.find((x) => x.id === otherId)
    return {
      id: r.id,
      kind: FEEDBACK_KINDS[r.type as FeedbackKind],
      person: p ? `${p.firstName} ${p.lastName}`.trim() : "Somebody who left",
      image: p?.user.image ?? null,
      message: r.message,
      at: show.on(r.createdAt),
    }
  }
  return {
    received: rows.filter((r) => r.toId === id).map((r) => toRow(r, r.fromId)),
    given: rows.filter((r) => r.fromId === id).map((r) => toRow(r, r.toId)),
  }
}

export async function giveFeedback(actor: Actor, toId: string, kind: FeedbackKind, message: string) {
  const fromId = me(actor)
  if (toId === fromId) throw new UserError("Choose a colleague, not yourself")
  const to = await unscopedPrisma.employee.findFirst({ where: { id: toId, orgId: actor.orgId, status: { in: [...ACTIVE_STATUSES] } }, select: { id: true } })
  if (!to) throw new UserError("Choose a colleague from the list")
  await unscopedPrisma.recognition.create({
    data: { orgId: actor.orgId, fromId, toId, type: kind, title: FEEDBACK_KINDS[kind], message, isPublic: false },
  })
}

export async function takeBackFeedback(actor: Actor, id: string) {
  const { count } = await unscopedPrisma.recognition.deleteMany({
    where: { id, orgId: actor.orgId, fromId: me(actor), type: { in: Object.keys(FEEDBACK_KINDS) } },
  })
  if (!count) throw new UserError("This was already deleted. Reload the page.")
}

/** Colleagues to choose from, by name. Only what the Directory shows to everyone. */
export async function colleagues(actor: Actor, managedBy?: string) {
  const people = await unscopedPrisma.employee.findMany({
    where: {
      orgId: actor.orgId,
      status: { in: [...ACTIVE_STATUSES] },
      ...(managedBy ? { OR: [{ id: managedBy }, { managerId: managedBy }] } : {}),
    },
    select: { id: true, firstName: true, lastName: true, employeeCode: true },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  })
  return people.map((p) => ({ id: p.id, name: `${p.firstName} ${p.lastName}`.trim(), code: p.employeeCode }))
}
export type Colleague = { id: string; name: string; code: string }
