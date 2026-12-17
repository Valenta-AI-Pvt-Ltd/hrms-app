import "server-only"
import { getDisplay } from "@/lib/preferences"
import { randomUUID } from "crypto"
import type { Prisma, Role } from "@prisma/client"
import { AuthError, type Actor } from "@/lib/access"
import { audit, AUDIT_ACTIONS } from "@/lib/audit"
import {
  cleanFileName, contentTypeOf, documentType, MAX_DOCUMENT_BYTES, MAX_FILES_PER_TYPE, TOO_LARGE, WRONG_FILE,
} from "@/lib/document-types"
import { UserError } from "@/lib/employee-edit"
import { mayChange, type FormName } from "@/lib/related-forms"
import { unscopedPrisma } from "@/lib/prisma"
import { isAbove } from "@/server/reporting-line"
import { openFile, removeFile, saveFile } from "@/lib/storage"

const HR_ROLES: Role[] = ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"]

// HR and the person; not their manager
const maySee = (actor: Actor, employeeId: string) => HR_ROLES.includes(actor.role) || actor.employeeId === employeeId

// Signed asset agreements are also shown to the people this person reports to, on the IT & Assets page
const mayOpen = async (actor: Actor, d: { employeeId: string; type: string }) =>
  maySee(actor, d.employeeId) || (d.type === "asset_agreement" && (await isAbove(actor, d.employeeId)))

export type DocumentRow = { id: string; type: string; formId: string | null; name: string; contentType: string | null; size: number; addedOn: string; addedBy: string }

/** The documents of one person, newest first. The page decides who may see them. */
export async function documentRows(orgId: string, employeeId: string): Promise<DocumentRow[]> {
  const rows = await unscopedPrisma.employeeDocument.findMany({
    where: { orgId, employeeId },
    orderBy: { createdAt: "desc" },
    select: { id: true, type: true, formId: true, name: true, contentType: true, fileSize: true, createdAt: true, uploadedBy: true },
  })
  const ids = [...new Set(rows.map((r) => r.uploadedBy).filter((x) => x !== null))]
  const users = await unscopedPrisma.user.findMany({ where: { orgId, id: { in: ids } }, select: { id: true, name: true } })
  const nameOf = new Map(users.map((u) => [u.id, u.name]))
  const show = await getDisplay()
  return rows.map((r) => ({
    id: r.id,
    type: r.type,
    formId: r.formId,
    name: r.name,
    contentType: r.contentType,
    size: r.fileSize ?? 0,
    addedOn: show.on(r.createdAt),
    addedBy: (r.uploadedBy && nameOf.get(r.uploadedBy)) || "Unknown",
  }))
}

// The file name is left out of the log: people put names and numbers in it
const log = (tx: Parameters<typeof audit>[0], actor: Actor, action: "documentUploaded" | "documentOpened" | "documentDeleted", employeeId: string, id: string, type: string) =>
  audit(tx, actor, { action: AUDIT_ACTIONS[action], entity: "employee", entityId: employeeId, after: { document: id, type } })

export async function addDocument(actor: Actor, employeeId: string, type: string, file: { name: string; data: Uint8Array }, formId: string | null = null) {
  if (!maySee(actor, employeeId)) throw new AuthError("Not allowed")
  const kind = documentType(type)
  if (!kind || !!kind.form !== !!formId) throw new UserError("Choose which document this is")
  if (file.data.length > MAX_DOCUMENT_BYTES) throw new UserError(TOO_LARGE)
  const name = cleanFileName(file.name)
  const contentType = contentTypeOf(name, file.data)
  if (!contentType) throw new UserError(WRONG_FILE)

  const { orgId } = actor
  const emp = await unscopedPrisma.employee.findFirst({ where: { id: employeeId, orgId }, select: { id: true } })
  if (!emp) throw new AuthError("Not found")
  if (formId) {
    const entry = await unscopedPrisma.employeeForm.findFirst({ where: { id: formId, orgId, employeeId, form: kind.form }, select: { status: true } })
    if (!entry) throw new UserError("This entry was deleted. Reload the page.")
    const who = { isHr: HR_ROLES.includes(actor.role), isSelf: actor.employeeId === employeeId }
    if (!mayChange(who, kind.form as FormName, entry.status)) throw new UserError("You can no longer add files here")
  }
  const checkLimit = async (db: Prisma.TransactionClient) => {
    const max = kind.max ?? MAX_FILES_PER_TYPE
    if ((await db.employeeDocument.count({ where: { orgId, employeeId, type, formId } })) >= max)
      throw new UserError(`${kind.label}: at most ${max} files. Ask HR to delete an old one.`)
  }
  await checkLimit(unscopedPrisma) // before the file is sent to the storage

  // First the file, then the row: a row never points to a file that is not there
  const fileUrl = await saveFile(`${orgId}/${employeeId}/${randomUUID()}`, file.data, contentType)
  try {
    await unscopedPrisma.$transaction(async (tx) => {
      // One upload at a time per person, so two at the same moment cannot both take the last place
      await tx.$queryRaw`SELECT "id" FROM "employees" WHERE "id" = ${employeeId} FOR NO KEY UPDATE`
      await checkLimit(tx)
      if (formId) await touchEntry(tx, actor, employeeId, formId)
      const row = await tx.employeeDocument.create({
        data: { orgId, employeeId, type, formId, name, contentType, fileUrl, fileSize: file.data.length, uploadedBy: actor.userId },
      })
      await log(tx, actor, "documentUploaded", employeeId, row.id, type)
    })
  } catch (e) {
    await discard(fileUrl)
    throw e
  }
}

// A new file is a change of the entry: whoever is about to approve it must look again. An entry that
// was decided or deleted while the file was on its way does not take it.
async function touchEntry(tx: Prisma.TransactionClient, actor: Actor, employeeId: string, formId: string) {
  const ownRequest = !HR_ROLES.includes(actor.role) || actor.employeeId === employeeId
  const { count } = await tx.employeeForm.updateMany({
    where: { id: formId, orgId: actor.orgId, ...(ownRequest ? { OR: [{ status: null }, { status: { in: ["PENDING", "REJECTED"] } }] } : {}) },
    data: { changedById: actor.userId, changedAt: new Date() },
  })
  if (!count) throw new UserError("This entry was just changed. Reload the page.")
}

/** The file of a document this person may open, or null. Every opening is in the audit log. */
export async function openDocument(actor: Actor, id: string) {
  const row = await unscopedPrisma.employeeDocument.findFirst({ where: { id, orgId: actor.orgId } })
  if (!row || !(await mayOpen(actor, row))) return null
  const body = await openFile(row.fileUrl)
  if (!body) {
    console.error("[documents] the file of document", id, "is missing")
    return null
  }
  try {
    await log(unscopedPrisma, actor, "documentOpened", row.employeeId, row.id, row.type)
  } catch (e) {
    await body.cancel()
    throw e
  }
  return { name: row.name, contentType: row.contentType, size: row.fileSize, body }
}

export async function deleteDocument(actor: Actor, id: string) {
  if (!HR_ROLES.includes(actor.role)) throw new AuthError("Not allowed")
  const row = await unscopedPrisma.$transaction(async (tx) => {
    const found = await tx.employeeDocument.findFirst({ where: { id, orgId: actor.orgId } })
    const { count } = await tx.employeeDocument.deleteMany({ where: { id, orgId: actor.orgId } })
    if (!found || !count) throw new UserError("This document was already deleted")
    await log(tx, actor, "documentDeleted", found.employeeId, found.id, found.type)
    return found
  })
  await discard(row.fileUrl)
  return row.employeeId
}

// The row is what people see. A file that could not be removed is named in the log, to be removed by hand.
export async function discard(fileUrl: string) {
  await removeFile(fileUrl).catch((e) => console.error("[documents] could not remove", fileUrl, e))
}
