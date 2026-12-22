import type { NextRequest } from "next/server"
import { isAuthError, requireActor } from "@/lib/access"
import { fileResponse } from "@/lib/file-response"
import { openDocument } from "@/server/documents"

const none = (status: number) => new Response(status === 404 ? "Document not found" : null, { status, headers: { "Cache-Control": "no-store" } })

/** One document, for HR and the person. ?download=1 saves it instead of showing it. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params
    const actor = await requireActor()
    const doc = await openDocument(actor, id)
    if (!doc) return none(404)
    return fileResponse(doc, req.nextUrl.searchParams.has("download"))
  } catch (e) {
    if (isAuthError(e)) return none(401)
    console.error("[documents]", e) // the real error stays in the server log
    return none(503)
  }
}
