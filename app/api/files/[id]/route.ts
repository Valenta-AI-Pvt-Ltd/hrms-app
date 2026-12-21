import type { NextRequest } from "next/server"
import { isAuthError, requireActor } from "@/lib/access"
import { fileResponse } from "@/lib/file-response"
import { openOrgFile } from "@/server/files"

const none = (status: number) => new Response(status === 404 ? "Not found" : null, { status, headers: { "Cache-Control": "no-store" } })

/** One library file, for anyone who can see its folder. ?download=1 saves it instead of showing it. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params
    const actor = await requireActor()
    const f = await openOrgFile(actor, id)
    if (!f) return none(404)
    return fileResponse(f, req.nextUrl.searchParams.has("download"))
  } catch (e) {
    if (isAuthError(e)) return none(401)
    console.error("[files]", e)
    return none(503)
  }
}
