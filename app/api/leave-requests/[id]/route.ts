import type { NextRequest } from "next/server"
import { isAuthError, requireActor } from "@/lib/access"
import { UserError } from "@/lib/employee-edit"
import { fileResponse } from "@/lib/file-response"
import { MAX_CERTIFICATE_BYTES } from "@/lib/leave-fields"
import { allowCall } from "@/lib/rate-limit"
import { addCertificate, openCertificate } from "@/server/leave-apply"

const none = (status: number) => new Response(status === 404 ? "File not found" : null, { status, headers: { "Cache-Control": "no-store" } })
const reply = (status: number, message?: string) => Response.json({ ok: status === 200, message }, { status, headers: { "Cache-Control": "no-store" } })

/** The certificate of one leave request. */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const file = await openCertificate(await requireActor(), (await ctx.params).id)
    return file ? fileResponse(file) : none(404)
  } catch (e) {
    if (isAuthError(e)) return none(401)
    console.error("[leave]", e) // the real error stays in the server log
    return none(503)
  }
}

/** The person adds the certificate of their own request: one file, field "file". */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    // Server actions check this by themselves; a route must do it: nothing sent by another website
    const from = req.headers.get("sec-fetch-site")
    if (from && from !== "same-origin") return reply(403, "Not allowed")
    if (Number(req.headers.get("content-length") ?? 0) > MAX_CERTIFICATE_BYTES + 100_000) return reply(413, "The file is larger than 5 MB")
    const form = await req.formData().catch(() => null)
    const orgSlug = form?.get("orgSlug")
    const actor = await requireActor(typeof orgSlug === "string" ? orgSlug : undefined)
    if (!allowCall(`leave-file:${actor.userId}`, 30, 60 * 60 * 1000)) return reply(429, "Too many files in the last hour. Try again later.")
    const file = form?.get("file")
    if (!(file instanceof File) || file.size === 0) return reply(400, "Choose a file first")
    await addCertificate(actor, (await ctx.params).id, { name: file.name, data: new Uint8Array(await file.arrayBuffer()) })
    return reply(200, "Certificate added")
  } catch (e) {
    if (e instanceof UserError) return reply(400, e.message)
    if (isAuthError(e)) return reply(403, "You do not have permission to do this")
    console.error("[leave]", e)
    return reply(500, "The file could not be saved. Please try again.")
  }
}
