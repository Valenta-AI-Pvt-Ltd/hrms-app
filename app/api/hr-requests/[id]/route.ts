import type { NextRequest } from "next/server"
import { isAuthError, requireActor } from "@/lib/access"
import { fileResponse } from "@/lib/file-response"
import { openAttachment } from "@/server/hr-desk"

const none = (status: number) => new Response(status === 404 ? "File not found" : null, { status, headers: { "Cache-Control": "no-store" } })

/** The attachment of one HR request. */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const file = await openAttachment(await requireActor(), (await ctx.params).id)
    return file ? fileResponse(file) : none(404)
  } catch (e) {
    if (isAuthError(e)) return none(401)
    console.error("[hr-desk]", e) // the real error stays in the server log
    return none(503)
  }
}
