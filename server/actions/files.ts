"use server"

import { z } from "zod"
import { FILE_SCOPES, SECTIONS, TONES, UPLOADERS, VISIBILITY } from "@/lib/files"
import {
  acknowledgeFile, createFolder, deleteFile, deleteFolder, moveFile, remindToRead, updateFolder,
} from "@/server/files"
import { run, valid, type RunResult } from "@/server/run"

const id = z.string().min(1).max(100)

const folder = z.object({
  name: z.string().trim().min(1, "Enter a folder name").max(120),
  description: z.string().trim().max(500).optional().default(""),
  scope: z.enum(FILE_SCOPES).default("ORG"),
  section: z.enum(SECTIONS).optional().default("Other"),
  visibility: z.enum(VISIBILITY).default("EVERYONE"),
  uploader: z.enum(UPLOADERS).default("HR_ADMINS"),
  tone: z.enum(TONES).optional(),
  badge: z.string().trim().max(30).optional().default(""),
  team: z.string().trim().max(120).optional().default(""),
})

export async function createFolderAction(orgSlug: string, input: z.input<typeof folder>): Promise<RunResult & { id?: string }> {
  let newId: string | undefined
  const res = await run(orgSlug, "file-folder", async (actor) => {
    const v = valid(folder, input)
    const r = await createFolder(actor, v)
    newId = r.id
    return "Folder created"
  })
  return { ...res, id: res.ok ? newId : undefined }
}

const patch = z.object({
  name: z.string().trim().max(120).optional(),
  description: z.string().trim().max(500).nullable().optional(),
  section: z.enum(SECTIONS).optional(),
  visibility: z.enum(VISIBILITY).optional(),
  uploader: z.enum(UPLOADERS).optional(),
  badge: z.string().trim().max(30).nullable().optional(),
  pinned: z.boolean().optional(),
  team: z.string().trim().max(120).nullable().optional(),
})
export async function updateFolderAction(orgSlug: string, folderId: string, input: z.input<typeof patch>): Promise<RunResult> {
  return run(orgSlug, "file-folder", (actor) => updateFolder(actor, valid(id, folderId), valid(patch, input)))
}
export async function deleteFolderAction(orgSlug: string, folderId: string): Promise<RunResult> {
  return run(orgSlug, "file-folder", (actor) => deleteFolder(actor, valid(id, folderId)))
}

export async function deleteFileAction(orgSlug: string, fileId: string): Promise<RunResult> {
  return run(orgSlug, "file", (actor) => deleteFile(actor, valid(id, fileId)))
}
export async function moveFileAction(orgSlug: string, fileId: string, toFolderId: string): Promise<RunResult> {
  return run(orgSlug, "file", (actor) => moveFile(actor, valid(id, fileId), valid(id, toFolderId)))
}
export async function acknowledgeFileAction(orgSlug: string, fileId: string): Promise<RunResult> {
  return run(orgSlug, "file-ack", (actor) => acknowledgeFile(actor, valid(id, fileId)))
}
export async function remindToReadAction(orgSlug: string, folderId: string): Promise<RunResult> {
  return run(orgSlug, "file-folder", (actor) => remindToRead(actor, valid(id, folderId)))
}
