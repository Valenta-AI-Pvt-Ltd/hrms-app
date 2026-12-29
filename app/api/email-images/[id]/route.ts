import { openEmailImage } from "@/server/email-images"

/** A picture in an email. No sign-in: the reader's email app loads it, and the id cannot be guessed. */
export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const image = await openEmailImage((await ctx.params).id)
    if (!image) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } })
    return new Response(image.body, { headers: { "Content-Type": image.contentType, "Cache-Control": "public, max-age=31536000, immutable", "Cross-Origin-Resource-Policy": "cross-origin" } })
  } catch (e) {
    console.error("[email images]", e)
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } })
  }
}
