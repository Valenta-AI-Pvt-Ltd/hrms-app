import type { NextRequest } from "next/server"
import { MAX_DOCUMENT_BYTES, TOO_LARGE } from "@/lib/document-types"
import { UserError } from "@/lib/employee-edit"
import { joinerFromCookie } from "@/lib/joiner-auth"
import { allowCall, clientIp } from "@/lib/rate-limit"
import { uploadJoinerDoc } from "@/server/joiner-form"

const reply = (status: number, message?: string) => Response.json({ ok: status === 200, message }, { status, headers: { "Cache-Control": "no-store" } })

/** A candidate uploads one document from the pre-onboarding form. Works off the joiner cookie. */
export async function POST(req: NextRequest) {
  try {
    const from = req.headers.get("sec-fetch-site")
    if (from && from !== "same-origin") return reply(403, "Not allowed")
    if (!(await joinerFromCookie())) return reply(401, "Please enter the code sent to your email")
    if (!allowCall(`onboard-upload:${await clientIp()}`, 200, 60 * 60 * 1000)) return reply(429, "Too many uploads. Try again later.")
    if (Number(req.headers.get("content-length") ?? 0) > MAX_DOCUMENT_BYTES + 100_000) return reply(413, TOO_LARGE)

    const form = await req.formData().catch(() => null)
    const file = form?.get("file")
    const slot = form?.get("slot")
    if (!(file instanceof File) || typeof slot !== "string") return reply(400, "Choose a file")
    if (file.size > MAX_DOCUMENT_BYTES) return reply(413, TOO_LARGE)
    await uploadJoinerDoc(slot, { name: file.name, data: new Uint8Array(await file.arrayBuffer()), contentType: file.type })
    return reply(200)
  } catch (e) {
    if (e instanceof UserError) return reply(400, e.message)
    console.error("[onboard upload]", e)
    return reply(500, "The file could not be saved. Please try again.")
  }
}
