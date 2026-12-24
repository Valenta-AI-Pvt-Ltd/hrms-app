import type { NextRequest } from "next/server"
import { isAuthError, requireActor } from "@/lib/access"
import { fileResponse } from "@/lib/file-response"
import { openFile } from "@/lib/storage"
import { docRef, isHr, responseFileRef } from "@/server/joiners"

const none = (status: number) => new Response(status === 404 ? "Not found" : null, { status, headers: { "Cache-Control": "no-store" } })

/** Opens one candidate document for HR to view while reviewing. */
export async function GET(req: NextRequest) {
  try {
    const actor = await requireActor()
    if (!isHr(actor)) return none(403)
    const id = req.nextUrl.searchParams.get("id")
    const slot = req.nextUrl.searchParams.get("slot")
    const field = req.nextUrl.searchParams.get("field")
    if (!id || (!slot && !field)) return none(404)
    const ref = field ? await responseFileRef(actor, id, field) : await docRef(actor, id, slot!)
    const body = await openFile(ref.fileUrl)
    if (!body) return none(404)
    return fileResponse({ name: ref.name, contentType: ref.contentType, size: null, body }, req.nextUrl.searchParams.has("download"))
  } catch (e) {
    if (isAuthError(e)) return none(401)
    console.error("[onboarding doc]", e)
    return none(503)
  }
}
