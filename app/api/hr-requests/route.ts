import type { NextRequest } from "next/server"
import { z } from "zod"
import { isAuthError, requireActor } from "@/lib/access"
import { UserError } from "@/lib/employee-edit"
import { CATEGORIES, FILE_TOO_LARGE, MAX_FILE_BYTES, MAX_SOLUTION, MAX_TEXT, PRIORITIES } from "@/lib/hr-desk"
import { allowCall } from "@/lib/rate-limit"
import { addRequest } from "@/server/hr-desk"
import { valid } from "@/server/run"

const reply = (status: number, message?: string) => Response.json({ ok: status === 200, message }, { status, headers: { "Cache-Control": "no-store" } })

const input = z.object({
  orgSlug: z.string().min(1).max(100),
  employeeId: z.string({ error: "Choose the employee from the list" }).min(1, "Choose the employee from the list").max(100),
  raisedAt: z.string().max(20),
  category: z.enum(CATEGORIES, { error: "Choose the HR category" }),
  description: z.string().trim().min(5, "Describe your request in at least 5 characters").max(MAX_TEXT, `The description can be up to ${MAX_TEXT} characters`),
  proposedSolution: z.string().trim().max(MAX_SOLUTION, `The proposed solution can be up to ${MAX_SOLUTION} characters`),
  priority: z.enum([...PRIORITIES, ""], { error: "Choose the priority from the list" }),
  isPrivate: z.enum(["yes", "no"]),
})
type Input = z.output<typeof input>

/** Raises a request with HR: the fields of the form, and one file when there is one. */
export async function POST(req: NextRequest) {
  try {
    // Server actions check this by themselves; a route must do it: nothing sent by another website
    const from = req.headers.get("sec-fetch-site")
    if (from && from !== "same-origin") return reply(403, "Not allowed")
    const signedIn = await requireActor()
    if (Number(req.headers.get("content-length") ?? 0) > MAX_FILE_BYTES + 100_000) return reply(413, FILE_TOO_LARGE)
    const form = await req.formData().catch(() => null)
    if (!form) return reply(400, "The form could not be read. Reload the page.")

    const { orgSlug, isPrivate, ...values } = valid(input as z.ZodType<Input>, Object.fromEntries([...form].filter(([, v]) => typeof v === "string")))
    const actor = await requireActor(orgSlug)
    if (!allowCall(`hr-request:${signedIn.userId}`, 30, 60 * 60 * 1000)) return reply(429, "Too many requests in the last hour. Try again later.")
    const file = form.get("file")
    const data = file instanceof File && file.size > 0 ? { name: file.name, data: new Uint8Array(await file.arrayBuffer()) } : null
    await addRequest(actor, { ...values, isPrivate: isPrivate === "yes" }, data)
    return reply(200, "Your request was sent to HR.")
  } catch (e) {
    if (e instanceof UserError) return reply(400, e.message)
    if (isAuthError(e)) return reply(403, "You do not have permission to do this")
    console.error("[hr-desk]", e) // the real error stays in the server log
    return reply(500, "The request could not be saved. Please try again.")
  }
}
