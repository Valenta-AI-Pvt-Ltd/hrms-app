import "server-only"
import { randomUUID } from "crypto"
import type { Prisma } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { isHrApprover } from "@/lib/approval-routing"
import { audit, AUDIT_ACTIONS } from "@/lib/audit"
import { DAY_MS, isoDay } from "@/lib/dates"
import { cleanFileName, contentTypeOf } from "@/lib/document-types"
import { UserError } from "@/lib/employee-edit"
import { employeeContext } from "@/lib/holidays"
import { CERTIFICATE_TYPES, certificateDue, certificateNeed, leaveKind, MAX_CERTIFICATE_BYTES } from "@/lib/leave-fields"
import { unscopedPrisma } from "@/lib/prisma"
import { openFile, saveFile } from "@/lib/storage"
import { approverFor, canAct, loadRouting, needsNoApproval } from "@/server/approvals"
import { discard } from "@/server/documents"
import { ACTIVE_STATUSES } from "@/server/employees-people"
import { me } from "@/server/run"
import { tellApprover } from "@/server/tell-approver"

const nameOf = (e: { firstName: string; lastName: string; displayName: string | null }) => e.displayName ?? `${e.firstName} ${e.lastName}`.trim()
const person = { id: true, firstName: true, lastName: true, displayName: true } as const

/* ---------------- What the form shows next to the fields ---------------- */

export type Teammate = { id: string; name: string; away: { from: string; to: string; fromHalf: string | null; toHalf: string | null; isHalfDay: boolean }[] }

/**
 * The people who work with this person: the same manager, or else the same department. With their
 * approved leave of the coming year, without its type, so the form can say who is away those days.
 */
export async function applyHelp(actor: Actor) {
  const employeeId = me(actor)
  const { orgId } = actor
  const self = await unscopedPrisma.employee.findFirst({ where: { id: employeeId, orgId }, select: { managerId: true, departmentId: true } })
  const near: Prisma.EmployeeWhereInput[] = [
    ...(self?.managerId ? [{ managerId: self.managerId }, { id: self.managerId }] : []),
    ...(self?.departmentId ? [{ departmentId: self.departmentId }] : []),
  ]
  const today = new Date(Date.now() - DAY_MS)
  const [people, routing, draft] = await Promise.all([
    near.length
      ? unscopedPrisma.employee.findMany({
          where: { orgId, id: { not: employeeId }, status: { in: [...ACTIVE_STATUSES] }, OR: near },
          select: {
            ...person,
            leaveRequests: {
              where: { status: { in: ["APPROVED", "AUTO_APPROVED"] }, toDate: { gte: today }, fromDate: { lte: new Date(today.getTime() + 400 * DAY_MS) } },
              select: { fromDate: true, toDate: true, fromHalf: true, toHalf: true, isHalfDay: true },
            },
          },
          orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
          take: 50,
        })
      : [],
    loadRouting(unscopedPrisma, orgId),
    unscopedPrisma.leaveDraft.findUnique({ where: { employeeId } }),
  ])
  const to = approverFor(routing, "leave", employeeId)
  const approver = to ? await unscopedPrisma.employee.findFirst({ where: { id: to, orgId }, select: person }) : null
  return {
    team: people.map((p): Teammate => ({
      id: p.id,
      name: nameOf(p),
      away: p.leaveRequests.map((l) => ({ from: isoDay(l.fromDate), to: isoDay(l.toDate), fromHalf: l.fromHalf, toHalf: l.toHalf, isHalfDay: l.isHalfDay })),
    })),
    approver: approver ? nameOf(approver) : needsNoApproval(routing, employeeId) ? "Not needed" : "HR",
    draft: draft ? { ...(draft.data as Record<string, string>), savedAt: draft.updatedAt.toISOString() } : null,
  }
}

/* ---------------- Drafts ---------------- */

export async function saveDraft(actor: Actor, data: Record<string, string>) {
  const employeeId = me(actor)
  await unscopedPrisma.leaveDraft.upsert({
    where: { employeeId },
    create: { orgId: actor.orgId, employeeId, data },
    update: { data },
  })
}

export async function deleteDraft(actor: Actor) {
  await unscopedPrisma.leaveDraft.deleteMany({ where: { orgId: actor.orgId, employeeId: me(actor) } })
}

/* ---------------- Certificates ---------------- */

/** When a request needs a certificate and has none: the day it is due. */
export async function certificateState(
  orgId: string,
  l: { employeeId: string; days: number; createdAt: Date; fileUrl: string | null; leaveType: { name: string; code: string; madeByApp: boolean } }
) {
  const need = certificateNeed(leaveKind(l.leaveType), l.days)
  if (l.fileUrl || need === "none") return { need, due: null }
  const ctx = await employeeContext(orgId, l.employeeId, l.createdAt, new Date(l.createdAt.getTime() + 30 * DAY_MS))
  return { need, due: isoDay(certificateDue(ctx, l.createdAt)) }
}

/**
 * The person adds the certificate of their own request. While it waits it can be changed; once it is
 * decided, it can only be added when there is none yet.
 */
export async function addCertificate(actor: Actor, id: string, file: { name: string; data: Uint8Array }) {
  const employeeId = me(actor)
  const { orgId } = actor
  const row = await unscopedPrisma.leaveRequest.findFirst({ where: { id, orgId, employeeId }, include: { leaveType: { select: { name: true } } } })
  if (!row) throw new UserError("This leave request was not found")
  if (!["PENDING", "APPROVED", "AUTO_APPROVED"].includes(row.status)) throw new UserError("This request was cancelled or rejected, so no file can be added")
  if (row.status !== "PENDING" && row.fileUrl) throw new UserError("This request is decided and already has its file")
  if (file.data.length > MAX_CERTIFICATE_BYTES) throw new UserError("The file is larger than 5 MB")
  const fileType = contentTypeOf(file.name, file.data)
  if (!fileType || !CERTIFICATE_TYPES.includes(fileType)) throw new UserError("Choose a PDF, JPG or PNG file")
  const fileUrl = await saveFile(`${orgId}/${employeeId}/leave-${randomUUID()}`, file.data, fileType)
  try {
    await unscopedPrisma.$transaction(async (tx) => {
      // Only the version that was read: two uploads at once keep one file, not a lost one
      const { count } = await tx.leaveRequest.updateMany({
        where: { id, orgId, updatedAt: row.updatedAt },
        data: { fileUrl, fileName: cleanFileName(file.name), fileType, fileSize: file.data.length, fileAddedAt: new Date() },
      })
      if (!count) throw new UserError("This request was just changed. Reload the page.")
      await audit(tx, actor, { action: AUDIT_ACTIONS.leaveFileAdded, entity: "leave_request", entityId: id, after: { replaced: !!row.fileUrl } })
    })
  } catch (e) {
    await discard(fileUrl)
    throw e
  }
  if (row.fileUrl) await discard(row.fileUrl)
  if (row.status === "PENDING") await tellApprover(actor, "Certificate added", `added the certificate for ${row.leaveType.name.toLowerCase()} from ${row.fromDate.toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" })}.`, "team?tab=requests")
}

/** The file of a request, for the person, HR, and whoever approves or approved it. Never other managers. */
export async function openCertificate(actor: Actor, id: string) {
  const row = await unscopedPrisma.leaveRequest.findFirst({ where: { id, orgId: actor.orgId } })
  if (!row?.fileUrl) return null
  const self = !!actor.employeeId && row.employeeId === actor.employeeId
  const decided = !!actor.employeeId && row.approverId === actor.employeeId
  if (!self && !decided && !isHrApprover(actor.role)) {
    if (row.status !== "PENDING" || !canAct(await loadRouting(unscopedPrisma, actor.orgId), actor, "leave", row.employeeId)) return null
  }
  const body = await openFile(row.fileUrl)
  if (!body) {
    console.error("[leave] the file of request", id, "is missing")
    return null
  }
  try {
    await audit(unscopedPrisma, actor, { action: AUDIT_ACTIONS.leaveFileOpened, entity: "leave_request", entityId: id })
  } catch (e) {
    await body.cancel()
    throw e
  }
  return { name: row.fileName ?? "certificate", contentType: row.fileType, size: row.fileSize, body }
}
