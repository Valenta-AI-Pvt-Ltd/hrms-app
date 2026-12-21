import type { NextRequest } from "next/server"
import { isAuthError, requireActor } from "@/lib/access"
import { MAX_DOCUMENT_BYTES, TOO_LARGE } from "@/lib/document-types"
import { UserError } from "@/lib/employee-edit"
import { allowCall } from "@/lib/rate-limit"
import { addFile } from "@/server/files"

const reply = (status: number, message?: string) => Response.json({ ok: status === 200, message }, { status, headers: { "Cache-Control": "no-store" } })

/** Uploads one file into a library folder: a form with folderId, file and optional readRequired. */
export async function POST(req: NextRequest) {
  try {
    const from = req.headers.get("sec-fetch-site")
    if (from && from !== "same-origin") return reply(403, "Not allowed")
    const actor = await requireActor()
    if (!allowCall(`file-upload:${actor.userId}`, 100, 60 * 60 * 1000)) return reply(429, "Too many uploads. Try again later.")
    if (Number(req.headers.get("content-length") ?? 0) > MAX_DOCUMENT_BYTES + 100_000) return reply(413, TOO_LARGE)

    const form = await req.formData().catch(() => null)
    const file = form?.get("file")
    const folderId = form?.get("folderId")
    const readRequired = form?.get("readRequired") === "1"
    if (!(file instanceof File) || typeof folderId !== "string") return reply(400, "Choose a file")
    if (file.size > MAX_DOCUMENT_BYTES) return reply(413, TOO_LARGE)
    await addFile(actor, folderId, { name: file.name, data: new Uint8Array(await file.arrayBuffer()), contentType: file.type }, readRequired)
    return reply(200)
  } catch (e) {
    if (e instanceof UserError) return reply(400, e.message)
    if (isAuthError(e)) return reply(403, "You do not have permission to do this")
    console.error("[files upload]", e)
    return reply(500, "The file could not be saved. Please try again.")
  }
}
