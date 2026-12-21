import "server-only"
import type { Prisma } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { UserError } from "@/lib/employee-edit"
import {
  ackPercent, canUploadTo, fileKind, isFileHr, isFileManager, sectionOf, SECTIONS, validateFolder,
  type FileScope, type FileUploader, type FileVisibility, type NewFolderInput,
} from "@/lib/files"
import { notifyUser } from "@/lib/notify"
import { getDisplay } from "@/lib/preferences"
import { unscopedPrisma } from "@/lib/prisma"

/*
 * The company file library: folders of documents at three scopes — a person's own files, a team's,
 * and the whole organisation — with read-and-acknowledge tracking on the files that need it.
 */

const mustManage = (actor: Actor, scope: FileScope) => {
  if (scope === "MY") return
  if (!isFileHr(actor.role) && !(scope === "TEAM" && isFileManager(actor.role))) throw new UserError("Only HR can manage company folders")
}

async function actorLabel(actor: Actor): Promise<string> {
  if (isFileHr(actor.role)) return "HR team"
  const e = actor.employeeId ? await unscopedPrisma.employee.findUnique({ where: { id: actor.employeeId }, select: { firstName: true, lastName: true } }) : null
  if (e) return `${e.firstName} ${e.lastName}`.trim()
  const u = await unscopedPrisma.user.findUnique({ where: { id: actor.userId }, select: { name: true } })
  return u?.name ?? "A colleague"
}

async function myDepartment(actor: Actor): Promise<string | null> {
  if (!actor.employeeId) return null
  const e = await unscopedPrisma.employee.findUnique({ where: { id: actor.employeeId }, select: { department: { select: { name: true } } } })
  return e?.department?.name ?? null
}

/* ---------------- Who can see a folder, and who must acknowledge ---------------- */

function visibleWhere(actor: Actor, scope: FileScope, dept: string | null): Prisma.FileFolderWhereInput {
  if (scope === "MY") return { scope: "MY", ownerId: actor.userId }
  if (scope === "TEAM") {
    if (isFileHr(actor.role)) return { scope: "TEAM" }
    return { scope: "TEAM", OR: [{ team: dept ?? "\u0000" }, { visibility: "EVERYONE" }] }
  }
  // ORG
  if (isFileHr(actor.role)) return { scope: "ORG" }
  const allowed: FileVisibility[] = ["EVERYONE"]
  if (isFileManager(actor.role)) allowed.push("MANAGERS")
  return { scope: "ORG", OR: [{ visibility: { in: allowed } }, ...(dept ? [{ visibility: "TEAM" as const, team: dept }] : [])] }
}

/** The user ids who should see (and so may need to acknowledge) a folder's files. */
async function eligibleUserIds(orgId: string, folder: { visibility: FileVisibility; team: string | null }): Promise<string[]> {
  const active = { orgId, status: { not: "SEPARATED" as const } }
  if (folder.visibility === "TEAM" && folder.team) {
    const es = await unscopedPrisma.employee.findMany({ where: { ...active, department: { name: folder.team } }, select: { userId: true } })
    return es.map((e) => e.userId)
  }
  if (folder.visibility === "HR" || folder.visibility === "MANAGERS") {
    const roles = folder.visibility === "HR" ? ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"] : ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER", "MANAGER"]
    const es = await unscopedPrisma.employee.findMany({ where: { ...active, user: { role: { in: roles as never } } }, select: { userId: true } })
    return es.map((e) => e.userId)
  }
  const es = await unscopedPrisma.employee.findMany({ where: active, select: { userId: true } })
  return es.map((e) => e.userId)
}

/* ---------------- The library (grouped folders) ---------------- */

const folderInclude = { files: { select: { id: true, readRequired: true } } } satisfies Prisma.FileFolderInclude

export type FolderCard = {
  id: string; name: string; description: string | null; section: string; scope: FileScope
  tone: string | null; badge: string | null; pinned: boolean; fileCount: number; readRequired: boolean
  visibility: FileVisibility; canManage: boolean
}

export async function library(actor: Actor, scope: FileScope) {
  const dept = await myDepartment(actor)
  const folders = await unscopedPrisma.fileFolder.findMany({ where: { orgId: actor.orgId, ...visibleWhere(actor, scope, dept) }, include: folderInclude, orderBy: [{ order: "asc" }, { name: "asc" }] })
  const canManage = scope === "MY" || isFileHr(actor.role) || (scope === "TEAM" && isFileManager(actor.role))

  const cards: FolderCard[] = folders.map((f) => ({
    id: f.id, name: f.name, description: f.description, section: sectionOf(f.section), scope: f.scope as FileScope,
    tone: f.tone, badge: f.badge, pinned: f.pinned, fileCount: f.files.length, readRequired: f.files.some((x) => x.readRequired),
    visibility: f.visibility as FileVisibility, canManage: canManage && (scope !== "MY" || f.ownerId === actor.userId),
  }))

  const quickAccess = scope === "ORG" ? cards.filter((c) => c.pinned).slice(0, 3) : []
  const sections = scope === "ORG"
    ? SECTIONS.map((s) => ({ section: s, folders: cards.filter((c) => c.section === s) })).filter((g) => g.folders.length)
    : [{ section: SCOPE_SECTION[scope], folders: cards }]

  const uploadTargets = folders
    .filter((f) => canUploadTo(actor.role, f.uploader as FileUploader, f.scope as FileScope, f.ownerId === actor.userId))
    .map((f) => ({ id: f.id, name: f.name }))

  return { quickAccess, sections, canManage, uploadTargets }
}
const SCOPE_SECTION: Record<FileScope, string> = { MY: "My folders", TEAM: "Team folders", ORG: "All folders" }

/* ---------------- One folder ---------------- */

export async function folderView(actor: Actor, folderId: string) {
  const dept = await myDepartment(actor)
  const folder = await unscopedPrisma.fileFolder.findFirst({ where: { id: folderId, orgId: actor.orgId } })
  if (!folder) throw new UserError("This folder was not found")
  // Access check: owner, HR, or the folder is visible to this person
  const mayManage = folder.scope === "MY" ? folder.ownerId === actor.userId : isFileHr(actor.role) || (folder.scope === "TEAM" && isFileManager(actor.role))
  if (!mayManage) {
    const visible = await unscopedPrisma.fileFolder.findFirst({ where: { id: folderId, orgId: actor.orgId, ...visibleWhere(actor, folder.scope as FileScope, dept) }, select: { id: true } })
    if (!visible) throw new UserError("You do not have access to this folder")
  }

  const show = await getDisplay()
  const files = await unscopedPrisma.orgFile.findMany({ where: { folderId, orgId: actor.orgId }, include: { acks: { select: { userId: true } } }, orderBy: [{ name: "asc" }] })
  const eligible = files.some((f) => f.readRequired) ? await eligibleUserIds(actor.orgId, folder) : []
  const eligibleCount = eligible.length

  const rows = files.map((f) => {
    const acks = f.acks.length
    const mineAcked = f.acks.some((a) => a.userId === actor.userId)
    return {
      id: f.id, name: f.name, description: f.description, kind: fileKind(f.contentType, f.name), size: f.fileSize,
      uploadedBy: f.uploadedByLabel ?? "—", updatedOn: show.on(f.updatedAt), readRequired: f.readRequired,
      acks, percent: f.readRequired ? ackPercent(acks, eligibleCount) : null, mineAcked,
    }
  })

  const iAmEligible = eligible.includes(actor.userId) || (eligible.length === 0 && folder.visibility === "EVERYONE")
  const myPending = rows.filter((r) => r.readRequired && !r.mineAcked && (iAmEligible || isFileManager(actor.role)))

  return {
    id: folder.id, name: folder.name, description: folder.description, scope: folder.scope as FileScope, section: sectionOf(folder.section),
    visibility: folder.visibility as FileVisibility, uploader: folder.uploader as FileUploader, team: folder.team, badge: folder.badge, pinned: folder.pinned,
    canManage: mayManage, canUpload: canUploadTo(actor.role, folder.uploader as FileUploader, folder.scope as FileScope, folder.ownerId === actor.userId),
    files: rows, fileCount: rows.length, eligibleCount, myPending: myPending.map((r) => ({ id: r.id, name: r.name })),
  }
}

/* ---------------- Mutations ---------------- */

export async function createFolder(actor: Actor, v: NewFolderInput): Promise<{ id: string }> {
  const scope = (v.scope ?? "ORG") as FileScope
  mustManage(actor, scope)
  const checked = validateFolder(v)
  if ("problem" in checked) throw new UserError(checked.problem)
  const f = await unscopedPrisma.fileFolder.create({
    data: {
      orgId: actor.orgId, name: v.name.trim(), description: v.description?.trim() || null, scope,
      section: scope === "ORG" ? sectionOf(v.section) : null, team: scope === "TEAM" ? v.team?.trim() || null : null,
      ownerId: scope === "MY" ? actor.userId : null, visibility: (v.visibility ?? "EVERYONE") as FileVisibility,
      uploader: (v.uploader ?? "HR_ADMINS") as FileUploader, tone: v.tone || null, badge: v.badge?.trim() || null, createdById: actor.userId,
    },
  })
  return { id: f.id }
}

export async function updateFolder(actor: Actor, folderId: string, patch: { name?: string; description?: string | null; section?: string | null; visibility?: FileVisibility; uploader?: FileUploader; badge?: string | null; pinned?: boolean }): Promise<string> {
  const folder = await unscopedPrisma.fileFolder.findFirst({ where: { id: folderId, orgId: actor.orgId } })
  if (!folder) throw new UserError("This folder was not found")
  mustManage(actor, folder.scope as FileScope)
  if (folder.scope === "MY" && folder.ownerId !== actor.userId) throw new UserError("You can only change your own folders")
  await unscopedPrisma.fileFolder.update({
    where: { id: folderId },
    data: {
      name: patch.name?.trim() || undefined, description: patch.description === undefined ? undefined : patch.description?.trim() || null,
      section: patch.section === undefined ? undefined : sectionOf(patch.section), visibility: patch.visibility, uploader: patch.uploader,
      badge: patch.badge === undefined ? undefined : patch.badge?.trim() || null, pinned: patch.pinned,
    },
  })
  return "Folder updated"
}

export async function deleteFolder(actor: Actor, folderId: string): Promise<string> {
  const folder = await unscopedPrisma.fileFolder.findFirst({ where: { id: folderId, orgId: actor.orgId } })
  if (!folder) throw new UserError("This folder was already removed")
  mustManage(actor, folder.scope as FileScope)
  if (folder.scope === "MY" && folder.ownerId !== actor.userId) throw new UserError("You can only delete your own folders")
  await unscopedPrisma.fileFolder.delete({ where: { id: folderId } })
  return "Folder removed"
}

export async function addFile(actor: Actor, folderId: string, file: { name: string; data: Uint8Array; contentType: string }, readRequired: boolean): Promise<void> {
  const folder = await unscopedPrisma.fileFolder.findFirst({ where: { id: folderId, orgId: actor.orgId } })
  if (!folder) throw new UserError("This folder was not found")
  if (!canUploadTo(actor.role, folder.uploader as FileUploader, folder.scope as FileScope, folder.ownerId === actor.userId)) throw new UserError("You cannot upload to this folder")
  if (!file.data.length) throw new UserError("Choose a file")
  const { saveFile } = await import("@/lib/storage")
  const key = `files/${actor.orgId}/${folderId}/${Date.now()}-${file.name.replace(/[^\w.-]/g, "_").slice(0, 80)}`
  const ref = await saveFile(key, file.data, file.contentType || "application/octet-stream")
  await unscopedPrisma.orgFile.create({
    data: { orgId: actor.orgId, folderId, name: file.name.slice(0, 200), fileUrl: ref, contentType: file.contentType, fileSize: file.data.length, readRequired, uploadedById: actor.userId, uploadedByLabel: await actorLabel(actor) },
  })
}

export async function deleteFile(actor: Actor, fileId: string): Promise<string> {
  const f = await unscopedPrisma.orgFile.findFirst({ where: { id: fileId, orgId: actor.orgId }, include: { folder: true } })
  if (!f) throw new UserError("This file was already removed")
  const owns = f.folder.scope === "MY" && f.folder.ownerId === actor.userId
  if (!owns && !isFileHr(actor.role) && f.uploadedById !== actor.userId) throw new UserError("You cannot delete this file")
  await unscopedPrisma.orgFile.delete({ where: { id: fileId } })
  return "File removed"
}

export async function acknowledgeFile(actor: Actor, fileId: string): Promise<string> {
  const f = await unscopedPrisma.orgFile.findFirst({ where: { id: fileId, orgId: actor.orgId } })
  if (!f) throw new UserError("This file was not found")
  await unscopedPrisma.fileAck.upsert({ where: { fileId_userId: { fileId, userId: actor.userId } }, create: { orgId: actor.orgId, fileId, userId: actor.userId }, update: {} })
  return "Thanks — marked as read"
}

export async function remindToRead(actor: Actor, folderId: string): Promise<string> {
  const folder = await unscopedPrisma.fileFolder.findFirst({ where: { id: folderId, orgId: actor.orgId } })
  if (!folder) throw new UserError("This folder was not found")
  mustManage(actor, folder.scope as FileScope)
  const files = await unscopedPrisma.orgFile.findMany({ where: { folderId, readRequired: true }, include: { acks: { select: { userId: true } } } })
  if (!files.length) throw new UserError("No files in this folder need acknowledgement")
  const eligible = await eligibleUserIds(actor.orgId, folder)
  const acked = new Set(files.flatMap((f) => f.acks.map((a) => a.userId)))
  const pending = eligible.filter((u) => !allAcked(files, u))
  void acked
  await Promise.all(pending.map((userId) => notifyUser({ orgId: actor.orgId, userId, title: "Please read a document", body: `You have documents to read and acknowledge in “${folder.name}”.`, type: "files", link: `/${actor.orgSlug}/documents/${folderId}` }).catch(() => {})))
  return `Reminder sent to ${pending.length} ${pending.length === 1 ? "person" : "people"}`
}
const allAcked = (files: { acks: { userId: string }[] }[], userId: string) => files.every((f) => f.acks.some((a) => a.userId === userId))

export async function openOrgFile(actor: Actor, fileId: string) {
  const dept = await myDepartment(actor)
  const f = await unscopedPrisma.orgFile.findFirst({ where: { id: fileId, orgId: actor.orgId }, include: { folder: true } })
  if (!f) return null
  const folder = f.folder
  const mayManage = folder.scope === "MY" ? folder.ownerId === actor.userId : isFileHr(actor.role)
  if (!mayManage) {
    const ok = await unscopedPrisma.fileFolder.findFirst({ where: { id: folder.id, orgId: actor.orgId, ...visibleWhere(actor, folder.scope as FileScope, dept) }, select: { id: true } })
    if (!ok) return null
  }
  const { openFile } = await import("@/lib/storage")
  const body = await openFile(f.fileUrl)
  if (!body) return null
  return { name: f.name, contentType: f.contentType, size: f.fileSize, body }
}

/* ---------------- Acknowledgement report ---------------- */

export async function ackReport(actor: Actor, folderId: string) {
  const folder = await unscopedPrisma.fileFolder.findFirst({ where: { id: folderId, orgId: actor.orgId } })
  if (!folder) throw new UserError("This folder was not found")
  mustManage(actor, folder.scope as FileScope)
  const show = await getDisplay()
  const files = await unscopedPrisma.orgFile.findMany({ where: { folderId, readRequired: true }, include: { acks: true }, orderBy: { name: "asc" } })
  const eligible = await eligibleUserIds(actor.orgId, folder)
  const emps = await unscopedPrisma.employee.findMany({ where: { orgId: actor.orgId, userId: { in: eligible } }, select: { userId: true, firstName: true, lastName: true, employeeCode: true } })
  const byUser = new Map(emps.map((e) => [e.userId, e]))
  const head = ["File", "Employee", "Employee code", "Status", "Acknowledged on"]
  const rows: string[][] = []
  for (const f of files) {
    const ackedAt = new Map(f.acks.map((a) => [a.userId, a.acknowledgedAt]))
    for (const userId of eligible) {
      const e = byUser.get(userId)
      const at = ackedAt.get(userId)
      rows.push([f.name, e ? `${e.firstName} ${e.lastName}`.trim() : "—", e?.employeeCode ?? "", at ? "Acknowledged" : "Pending", at ? show.on(at) : ""])
    }
  }
  return { head, rows, folderName: folder.name }
}
