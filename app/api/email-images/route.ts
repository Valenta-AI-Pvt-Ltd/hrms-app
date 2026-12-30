import type { NextRequest } from "next/server"
import { isAuthError, requireActor } from "@/lib/access"
import { UserError } from "@/lib/employee-edit"
import { allowCall } from "@/lib/rate-limit"
import { addEmailImage, IMAGE_TOO_LARGE, MAX_IMAGE_BYTES } from "@/server/email-images"

const reply = (status: number, body: { message?: string; src?: string; width?: number }) => Response.json({ ok: status === 200, ...body }, { status, headers: { "Cache-Control": "no-store" } })

/** Uploads one picture for an email: a form with a file. */
export async function POST(req: NextRequest) {
  try {
    const from = req.headers.get("sec-fetch-site")
    if (from && from !== "same-origin") return reply(403, { message: "Not allowed" })
    const actor = await requireActor()
    if (!allowCall(`email-image:${actor.userId}`, 100, 60 * 60 * 1000)) return reply(429, { message: "Too many uploads. Try again later." })
    if (Number(req.headers.get("content-length") ?? 0) > MAX_IMAGE_BYTES + 100_000) return reply(413, { message: IMAGE_TOO_LARGE })
    const file = (await req.formData().catch(() => null))?.get("file")
    if (!(file instanceof File)) return reply(400, { message: "Choose a picture" })
    if (file.size > MAX_IMAGE_BYTES) return reply(413, { message: IMAGE_TOO_LARGE })
    return reply(200, await addEmailImage(actor, new Uint8Array(await file.arrayBuffer())))
  } catch (e) {
    if (e instanceof UserError) return reply(400, { message: e.message })
    if (isAuthError(e)) return reply(403, { message: "You do not have permission to do this" })
    console.error("[email images]", e)
    return reply(500, { message: "The picture could not be saved. Please try again." })
  }
}
