import type { NextRequest } from "next/server"
import { requireActor, isAuthError } from "@/lib/access"
import { readPhoto } from "@/lib/photo-store"

const none = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } })

/**
 * A colleague's profile photo, for signed-in people of the same organisation.
 * ?size=original is the full picture, with the parts that were cropped away, so only its owner gets it.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ employeeId: string }> }) {
  const { employeeId } = await ctx.params
  const original = req.nextUrl.searchParams.get("size") === "original"
  try {
    const actor = await requireActor()
    if (original && actor.employeeId !== employeeId) return none(404)
    const photo = await readPhoto(actor.orgId, employeeId, original ? "original" : "cropped")
    if (!photo) return none(404)

    // The link changes with every save, so a browser may keep the picture it names. Any other
    // version in the link gets the current picture, not kept.
    const current = req.nextUrl.searchParams.get("v") === photo.version
    return new Response(photo.data, {
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": current && !original ? "private, max-age=604800, immutable" : "private, no-store",
      },
    })
  } catch (e) {
    if (isAuthError(e)) return none(401)
    console.error("[photo]", e) // the real error stays in the server log
    return none(503)
  }
}
