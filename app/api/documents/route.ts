import type { NextRequest } from "next/server"
import { isAuthError, requireActor } from "@/lib/access"
import { MAX_DOCUMENT_BYTES, TOO_LARGE } from "@/lib/document-types"
import { UserError } from "@/lib/employee-edit"
import { allowCall } from "@/lib/rate-limit"
import { addDocument } from "@/server/documents"

const reply = (status: number, message?: string) => Response.json({ ok: status === 200, message }, { status, headers: { "Cache-Control": "no-store" } })

/** Uploads one document: a form with employeeId, type and file, and formId when it belongs to a related form. */
export async function POST(req: NextRequest) {
  try {
    // Server actions check this by themselves; a route must do it: no uploads started by another website
    const from = req.headers.get("sec-fetch-site")
    if (from && from !== "same-origin") return reply(403, "Not allowed")

    const actor = await requireActor()
    if (!allowCall(`document:${actor.userId}`, 100, 60 * 60 * 1000)) return reply(429, "Too many uploads. Try again later.")
    if (Number(req.headers.get("content-length") ?? 0) > MAX_DOCUMENT_BYTES + 100_000) return reply(413, TOO_LARGE)

    const form = await req.formData().catch(() => null)
    const file = form?.get("file")
    const [employeeId, type, formId] = [form?.get("employeeId"), form?.get("type"), form?.get("formId")]
    if (!(file instanceof File) || typeof employeeId !== "string" || typeof type !== "string") return reply(400, "Choose a file")
    await addDocument(actor, employeeId, type, { name: file.name, data: new Uint8Array(await file.arrayBuffer()) }, typeof formId === "string" && formId ? formId : null)
    return reply(200)
  } catch (e) {
    if (e instanceof UserError) return reply(400, e.message)
    if (isAuthError(e)) return reply(403, "You do not have permission to do this")
    console.error("[documents]", e) // the real error stays in the server log
    return reply(500, "The document could not be saved. Please try again.")
  }
}
