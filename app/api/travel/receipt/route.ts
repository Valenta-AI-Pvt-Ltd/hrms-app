import type { NextRequest } from "next/server"
import { isAuthError, requireActor } from "@/lib/access"
import { MAX_DOCUMENT_BYTES, TOO_LARGE } from "@/lib/document-types"
import { UserError } from "@/lib/employee-edit"
import { fileResponse } from "@/lib/file-response"
import { allowCall } from "@/lib/rate-limit"
import { openFile } from "@/lib/storage"
import { addTravelReceipt, travelReceiptRef } from "@/server/travel"

const reply = (status: number, message?: string) => Response.json({ ok: status === 200, message }, { status, headers: { "Cache-Control": "no-store" } })
const none = (status: number) => new Response(status === 404 ? "Not found" : null, { status, headers: { "Cache-Control": "no-store" } })

/** Attach one receipt to a travel expense: a form with expenseId and file. */
export async function POST(req: NextRequest) {
  try {
    const from = req.headers.get("sec-fetch-site")
    if (from && from !== "same-origin") return reply(403, "Not allowed")
    const actor = await requireActor()
    if (!allowCall(`travel-receipt:${actor.userId}`, 200, 60 * 60 * 1000)) return reply(429, "Too many uploads. Try again later.")
    if (Number(req.headers.get("content-length") ?? 0) > MAX_DOCUMENT_BYTES + 100_000) return reply(413, TOO_LARGE)

    const form = await req.formData().catch(() => null)
    const file = form?.get("file")
    const expenseId = form?.get("expenseId")
    if (!(file instanceof File) || typeof expenseId !== "string") return reply(400, "Choose a file")
    if (file.size > MAX_DOCUMENT_BYTES) return reply(413, TOO_LARGE)
    const saved = await addTravelReceipt(actor, expenseId, { name: file.name, data: new Uint8Array(await file.arrayBuffer()), contentType: file.type })
    return Response.json({ ok: true, id: saved.id }, { headers: { "Cache-Control": "no-store" } })
  } catch (e) {
    if (e instanceof UserError) return reply(400, e.message)
    // Signed out: 401, the same as opening a receipt. Signed in but not allowed: 403.
    if (isAuthError(e)) return e instanceof Error && e.message === "Not signed in" ? reply(401, "Sign in again") : reply(403, "You do not have permission to do this")
    console.error("[travel receipt upload]", e)
    return reply(500, "The receipt could not be saved. Please try again.")
  }
}

/** Open one receipt for anyone who can see the expense. */
export async function GET(req: NextRequest) {
  try {
    const actor = await requireActor()
    const id = req.nextUrl.searchParams.get("id")
    if (!id) return none(404)
    const ref = await travelReceiptRef(actor, id)
    const body = await openFile(ref.fileUrl)
    if (!body) return none(404)
    return fileResponse({ name: ref.name, contentType: ref.contentType, size: null, body }, req.nextUrl.searchParams.has("download"))
  } catch (e) {
    if (isAuthError(e)) return none(401)
    if (e instanceof UserError) return none(403)
    console.error("[travel receipt]", e)
    return none(503)
  }
}
