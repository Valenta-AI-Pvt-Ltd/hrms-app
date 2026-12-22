import "server-only"
import type { Prisma } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { contentTypeOf, WRONG_FILE } from "@/lib/document-types"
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

// A department name that no real folder can match, so "my team only" blocks everyone when unknown.
const NO_TEAM = "\u0000"

type FolderCore = { scope: string; ownerId: string | null; team: string | null }

/** Can this person manage (edit, delete, remind, report on) this folder? Team managers: own team only. */
function canManageFolder(actor: Actor, folder: FolderCore, dept: string | null): boolean {
  if (folder.scope === "MY") return folder.ownerId === actor.userId
  if (isFileHr(actor.role)) return true
  if (folder.scope === "TEAM" && isFileManager(actor.role)) return !!folder.team && folder.team === dept
  return false
}

/** Throw unless this person may manage the folder. Looks up the manager's department only when needed. */
async function ensureManage(actor: Actor, folder: FolderCore) {
  const dept = folder.scope === "TEAM" && !isFileHr(actor.role) ? await myDepartment(actor) : null
  if (!canManageFolder(actor, folder, dept)) throw new UserError("You cannot manage this folder")
}

// Only HR may create organisation folders; managers may create a folder for their own team.
const mustCreate = (actor: Actor, scope: FileScope) => {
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
    // A team folder belongs to one department: only that team (and HR) may see it.
    return { scope: "TEAM", team: dept ?? NO_TEAM }
  }
  // ORG
  if (isFileHr(actor.role)) return { scope: "ORG" }
  const allowed: FileVisibility[] = ["EVERYONE"]
  if (isFileManager(actor.role)) allowed.push("MANAGERS")
  return { scope: "ORG", OR: [{ visibility: { in: allowed } }, ...(dept ? [{ visibility: "TEAM" as const, team: dept }] : [])] }
}

/** The user ids who should see (and so may need to acknowledge) a folder's files. */
async function eligibleUserIds(orgId: string, folder: FolderCore & { visibility: FileVisibility }): Promise<string[]> {
  const active = { orgId, status: { not: "SEPARATED" as const } }
  const idsOf = (p: Promise<{ userId: string }[]>) => p.then((es) => es.map((e) => e.userId))
  const team = (name: string) => idsOf(unscopedPrisma.employee.findMany({ where: { ...active, department: { name } }, select: { userId: true } }))
  const byRoles = (roles: string[]) => idsOf(unscopedPrisma.employee.findMany({ where: { ...active, user: { role: { in: roles as never } } }, select: { userId: true } }))

  if (folder.scope === "MY") return folder.ownerId ? [folder.ownerId] : []
  if (folder.scope === "TEAM") return folder.team ? team(folder.team) : []
  // ORG: by the folder's visibility
  if (folder.visibility === "TEAM") return folder.team ? team(folder.team) : []
  if (folder.visibility === "HR") return byRoles(["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"])
  if (folder.visibility === "MANAGERS") return byRoles(["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER", "MANAGER"])
  return idsOf(unscopedPrisma.employee.findMany({ where: active, select: { userId: true } }))
}

/* ---------------- The library (grouped folders) ---------------- */

const folderInclude = { files: { select: { id: true, name: true, readRequired: true } } } satisfies Prisma.FileFolderInclude

export type FolderCard = {
  id: string; name: string; description: string | null; section: string; scope: FileScope
  tone: string | null; badge: string | null; pinned: boolean; fileCount: number; readRequired: boolean
  visibility: FileVisibility; canManage: boolean; fileNames: string[]
}

export async function library(actor: Actor, scope: FileScope) {
  const dept = await myDepartment(actor)
  const folders = await unscopedPrisma.fileFolder.findMany({ where: { orgId: actor.orgId, ...visibleWhere(actor, scope, dept) }, include: folderInclude, orderBy: [{ order: "asc" }, { name: "asc" }] })
  const canManage = scope === "MY" || isFileHr(actor.role) || (scope === "TEAM" && isFileManager(actor.role))

  const cards: FolderCard[] = folders.map((f) => ({
    id: f.id, name: f.name, description: f.description, section: sectionOf(f.section), scope: f.scope as FileScope,
    tone: f.tone, badge: f.badge, pinned: f.pinned, fileCount: f.files.length, readRequired: f.files.some((x) => x.readRequired),
    visibility: f.visibility as FileVisibility, canManage: canManage && (scope !== "MY" || f.ownerId === actor.userId),
    fileNames: f.files.map((x) => x.name),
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
  // Access check: whoever may manage it, or the folder is visible to this person
  const mayManage = canManageFolder(actor, folder, dept)
  if (!mayManage) {
    const visible = await unscopedPrisma.fileFolder.findFirst({ where: { id: folderId, orgId: actor.orgId, ...visibleWhere(actor, folder.scope as FileScope, dept) }, select: { id: true } })
    if (!visible) throw new UserError("You do not have access to this folder")
  }

  const show = await getDisplay()
  const files = await unscopedPrisma.orgFile.findMany({ where: { folderId, orgId: actor.orgId }, include: { acks: { select: { userId: true } } }, orderBy: [{ name: "asc" }] })
  const eligible = files.some((f) => f.readRequired) ? await eligibleUserIds(actor.orgId, folder) : []
  const eligibleSet = new Set(eligible)
  const eligibleCount = eligible.length

  const rows = files.map((f) => {
    // Only count acknowledgements from people who are actually meant to read the file, so HR or a
    // manager opening it does not push the percentage past the real readers.
    const acks = f.acks.filter((a) => eligibleSet.has(a.userId)).length
    const mineAcked = f.acks.some((a) => a.userId === actor.userId)
    return {
      id: f.id, name: f.name, description: f.description, kind: fileKind(f.contentType, f.name), size: f.fileSize,
      uploadedBy: f.uploadedByLabel ?? "—", updatedOn: show.on(f.updatedAt), readRequired: f.readRequired,
      acks, percent: f.readRequired ? ackPercent(acks, eligibleCount) : null, mineAcked,
      canDelete: mayManage || f.uploadedById === actor.userId,
    }
  })

  const iAmEligible = eligibleSet.has(actor.userId)
  const myPending = rows.filter((r) => r.readRequired && !r.mineAcked && iAmEligible)

  // Other folders this person can move a file into (ones they manage), so a wrong upload is fixable.
  const canDeleteAny = rows.some((r) => r.canDelete)
  const others = canDeleteAny
    ? await unscopedPrisma.fileFolder.findMany({ where: { orgId: actor.orgId, id: { not: folderId } }, select: { id: true, name: true, scope: true, ownerId: true, team: true } })
    : []
  const moveTargets = others.filter((t) => canManageFolder(actor, t, dept)).map((t) => ({ id: t.id, name: t.name }))

  return {
    id: folder.id, name: folder.name, description: folder.description, scope: folder.scope as FileScope, section: sectionOf(folder.section),
    visibility: folder.visibility as FileVisibility, uploader: folder.uploader as FileUploader, team: folder.team, badge: folder.badge, pinned: folder.pinned,
    canManage: mayManage, canUpload: canUploadTo(actor.role, folder.uploader as FileUploader, folder.scope as FileScope, folder.ownerId === actor.userId),
    files: rows, fileCount: rows.length, eligibleCount, myPending: myPending.map((r) => ({ id: r.id, name: r.name })), moveTargets,
  }
}

/* ---------------- Mutations ---------------- */

export async function createFolder(actor: Actor, v: NewFolderInput): Promise<{ id: string }> {
  const scope = (v.scope ?? "ORG") as FileScope
  mustCreate(actor, scope)
  const checked = validateFolder(v)
  if ("problem" in checked) throw new UserError(checked.problem)

  let team: string | null = null
  let visibility = (v.visibility ?? "EVERYONE") as FileVisibility
  if (scope === "TEAM") {
    // A team folder belongs to one department: HR may name it, a manager gets their own team.
    team = isFileHr(actor.role) ? v.team?.trim() || null : await myDepartment(actor)
    if (!team) throw new UserError("Choose the team this folder is for")
    visibility = "TEAM"
  } else if (scope === "ORG" && visibility === "TEAM") {
    team = v.team?.trim() || null
    if (!team) throw new UserError("Choose the team that can see this folder")
  }

  const f = await unscopedPrisma.fileFolder.create({
    data: {
      orgId: actor.orgId, name: v.name.trim(), description: v.description?.trim() || null, scope,
      section: scope === "ORG" ? sectionOf(v.section) : null, team,
      ownerId: scope === "MY" ? actor.userId : null, visibility,
      uploader: (v.uploader ?? "HR_ADMINS") as FileUploader, tone: v.tone || null, badge: v.badge?.trim() || null, createdById: actor.userId,
    },
  })
  return { id: f.id }
}

export async function updateFolder(actor: Actor, folderId: string, patch: { name?: string; description?: string | null; section?: string | null; visibility?: FileVisibility; uploader?: FileUploader; badge?: string | null; pinned?: boolean; team?: string | null }): Promise<string> {
  const folder = await unscopedPrisma.fileFolder.findFirst({ where: { id: folderId, orgId: actor.orgId } })
  if (!folder) throw new UserError("This folder was not found")
  await ensureManage(actor, folder)
  // A rename was asked for but left blank — say so rather than silently keeping the old name.
  if (patch.name !== undefined && !patch.name.trim()) throw new UserError("Enter a folder name")

  // Only ORG folders choose a visibility; "A specific team" must name the team.
  let team: string | null | undefined
  if (folder.scope === "ORG" && patch.visibility !== undefined) {
    if (patch.visibility === "TEAM") {
      team = (patch.team ?? folder.team)?.trim() || null
      if (!team) throw new UserError("Choose the team that can see this folder")
    } else {
      team = null // leaving the team-only option clears the saved team
    }
  } else if (folder.scope === "TEAM" && patch.team !== undefined) {
    // A Team folder belongs to a department; let HR fix a mistyped team name so access can be corrected.
    team = patch.team?.trim() || null
    if (!team) throw new UserError("Enter the team this folder belongs to")
  }

  await unscopedPrisma.fileFolder.update({
    where: { id: folderId },
    data: {
      name: patch.name?.trim() || undefined, description: patch.description === undefined ? undefined : patch.description?.trim() || null,
      section: patch.section === undefined ? undefined : sectionOf(patch.section), visibility: patch.visibility, uploader: patch.uploader,
      badge: patch.badge === undefined ? undefined : patch.badge?.trim() || null, pinned: patch.pinned, team,
    },
  })
  return "Folder updated"
}

export async function deleteFolder(actor: Actor, folderId: string): Promise<string> {
  const folder = await unscopedPrisma.fileFolder.findFirst({ where: { id: folderId, orgId: actor.orgId }, include: { files: { select: { fileUrl: true } } } })
  if (!folder) throw new UserError("This folder was already removed")
  await ensureManage(actor, folder)
  await unscopedPrisma.fileFolder.delete({ where: { id: folderId } }) // cascades files and acks
  await removeBlobs(folder.files.map((f) => f.fileUrl)) // then clear the stored files
  return "Folder removed"
}

/** Best-effort deletion of stored blobs; a failure here must not undo the database change. */
async function removeBlobs(refs: string[]) {
  if (!refs.length) return
  const { removeFile } = await import("@/lib/storage")
  await Promise.all(refs.map((ref) => removeFile(ref).catch((e) => console.error("[files] blob cleanup failed", e))))
}

export async function addFile(actor: Actor, folderId: string, file: { name: string; data: Uint8Array; contentType: string }, readRequired: boolean): Promise<void> {
  const dept = await myDepartment(actor)
  const folder = await unscopedPrisma.fileFolder.findFirst({ where: { id: folderId, orgId: actor.orgId } })
  if (!folder) throw new UserError("This folder was not found")
  // You can only upload to a folder you can see (by id or not), and only if its upload rule allows you.
  const mayManage = canManageFolder(actor, folder, dept)
  if (!mayManage) {
    const visible = await unscopedPrisma.fileFolder.findFirst({ where: { id: folderId, orgId: actor.orgId, ...visibleWhere(actor, folder.scope as FileScope, dept) }, select: { id: true } })
    if (!visible) throw new UserError("You cannot upload to this folder")
  }
  if (!canUploadTo(actor.role, folder.uploader as FileUploader, folder.scope as FileScope, folder.ownerId === actor.userId)) throw new UserError("You cannot upload to this folder")
  if (!file.data.length) throw new UserError("Choose a file")
  // Decide the type from the name AND the bytes, and refuse anything else, so an uploaded .svg/.html
  // or program can never be served inline and run in a reviewer's session.
  const contentType = contentTypeOf(file.name, file.data)
  if (!contentType) throw new UserError(WRONG_FILE)
  // Only a manager of the folder may push a read-and-acknowledge requirement onto other people.
  const requireRead = readRequired && mayManage
  const { saveFile } = await import("@/lib/storage")
  const key = `files/${actor.orgId}/${folderId}/${Date.now()}-${file.name.replace(/[^\w.-]/g, "_").slice(0, 80)}`
  const ref = await saveFile(key, file.data, contentType)
  await unscopedPrisma.orgFile.create({
    data: { orgId: actor.orgId, folderId, name: file.name.slice(0, 200), fileUrl: ref, contentType, fileSize: file.data.length, readRequired: requireRead, uploadedById: actor.userId, uploadedByLabel: await actorLabel(actor) },
  })
}

export async function deleteFile(actor: Actor, fileId: string): Promise<string> {
  const dept = await myDepartment(actor)
  const f = await unscopedPrisma.orgFile.findFirst({ where: { id: fileId, orgId: actor.orgId }, include: { folder: true } })
  if (!f) throw new UserError("This file was already removed")
  // The folder's manager (HR, the team's manager, or a My-folder owner) or whoever uploaded it.
  if (!canManageFolder(actor, f.folder, dept) && f.uploadedById !== actor.userId) throw new UserError("You cannot delete this file")
  await unscopedPrisma.orgFile.delete({ where: { id: fileId } })
  await removeBlobs([f.fileUrl])
  return "File removed"
}

/** Move a file to another folder the person can manage or upload to. */
export async function moveFile(actor: Actor, fileId: string, toFolderId: string): Promise<string> {
  const dept = await myDepartment(actor)
  const f = await unscopedPrisma.orgFile.findFirst({ where: { id: fileId, orgId: actor.orgId }, include: { folder: true } })
  if (!f) throw new UserError("This file was not found")
  if (!canManageFolder(actor, f.folder, dept) && f.uploadedById !== actor.userId) throw new UserError("You cannot move this file")
  const dest = await unscopedPrisma.fileFolder.findFirst({ where: { id: toFolderId, orgId: actor.orgId } })
  if (!dest) throw new UserError("Choose a folder to move it to")
  // The destination is held to the same rule as a fresh upload: you can only move a file into a folder
  // you can see (by id or not) and whose upload rule allows you, so a hidden folder id is never a way in.
  const mayManageDest = canManageFolder(actor, dest, dept)
  if (!mayManageDest) {
    const visible = await unscopedPrisma.fileFolder.findFirst({ where: { id: toFolderId, orgId: actor.orgId, ...visibleWhere(actor, dest.scope as FileScope, dept) }, select: { id: true } })
    if (!visible) throw new UserError("You cannot add files to that folder")
    if (!canUploadTo(actor.role, dest.uploader as FileUploader, dest.scope as FileScope, dest.ownerId === actor.userId)) throw new UserError("You cannot add files to that folder")
  }
  await unscopedPrisma.orgFile.update({ where: { id: fileId }, data: { folderId: toFolderId, readRequired: f.readRequired && mayManageDest } })
  return "File moved"
}

export async function acknowledgeFile(actor: Actor, fileId: string): Promise<string> {
  const f = await unscopedPrisma.orgFile.findFirst({ where: { id: fileId, orgId: actor.orgId }, include: { folder: true } })
  if (!f) throw new UserError("This file was not found")
  if (!f.readRequired) return "No acknowledgement is needed for this file"
  // Only count the read-receipt from someone the file is actually meant for.
  const eligible = await eligibleUserIds(actor.orgId, f.folder)
  if (!eligible.includes(actor.userId)) return "You are not required to acknowledge this file"
  await unscopedPrisma.fileAck.upsert({ where: { fileId_userId: { fileId, userId: actor.userId } }, create: { orgId: actor.orgId, fileId, userId: actor.userId }, update: {} })
  return "Thanks — marked as read"
}

export async function remindToRead(actor: Actor, folderId: string): Promise<string> {
  const folder = await unscopedPrisma.fileFolder.findFirst({ where: { id: folderId, orgId: actor.orgId } })
  if (!folder) throw new UserError("This folder was not found")
  await ensureManage(actor, folder)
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
  await ensureManage(actor, folder)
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
