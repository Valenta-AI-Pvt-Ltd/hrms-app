import { NextResponse } from "next/server"
import { z } from "zod"
import type { Actor } from "@/lib/access"
import { keyFromRequest } from "@/lib/api-keys"
import { audit, AUDIT_ACTIONS } from "@/lib/audit"
import { unscopedPrisma } from "@/lib/prisma"
import { allowCall } from "@/lib/rate-limit"
import { ImportError, importRows, MAX_ROWS } from "@/server/employees/import"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 120

const MAX_BYTES = 2 * 1024 * 1024
const CALLS_PER_HOUR = 60

const body = z.object({
  employees: z.array(z.unknown()).min(1, "employees must have at least one row").max(MAX_ROWS, `employees can have at most ${MAX_ROWS} rows. Send the rest in another call`),
  dryRun: z.boolean().optional(),
})

const fail = (status: number, code: string, message: string, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ ok: false, error: { code, message }, ...extra }, { status, headers: { "Cache-Control": "no-store" } })

/**
 * Adds up to 500 employees in one call, with the same rules as the Import employees page.
 * Header: "Authorization: Bearer <API key>" made by a Super Admin in Settings, API keys.
 * Body: { "employees": [{ firstName, lastName, email, designation, department, location, joinDate, ... }], "dryRun": false }
 * Rows with problems are skipped and listed; the others are saved together. With "dryRun": true nothing is saved.
 * See docs/api/employees-bulk.md.
 */
export async function POST(req: Request) {
  const key = await keyFromRequest(req, "employees:write").catch(() => null)
  if (!key) return fail(401, "unauthorized", "Send a valid API key in the Authorization header: Bearer <key>")
  if (!allowCall(`api-employees:${key.keyId}`, CALLS_PER_HOUR, 60 * 60 * 1000)) return fail(429, "rate_limited", `At most ${CALLS_PER_HOUR} calls an hour for each key. Try again later.`)
  if (!(req.headers.get("content-type") ?? "").toLowerCase().includes("application/json")) return fail(415, "unsupported_media_type", "Send the body as JSON with Content-Type: application/json")
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES) return fail(413, "too_large", "The body can be at most 2 MB")

  let text: string
  try { text = await req.text() } catch { return fail(400, "bad_request", "The body could not be read") }
  if (Buffer.byteLength(text) > MAX_BYTES) return fail(413, "too_large", "The body can be at most 2 MB")
  let json: unknown
  try { json = JSON.parse(text) } catch { return fail(400, "invalid_json", "The body is not valid JSON") }
  const parsed = body.safeParse(json)
  if (!parsed.success) return fail(400, "invalid_body", parsed.error.issues[0].message)
  const dryRun = parsed.data.dryRun === true

  try {
    const r = await importRows(key.orgId, parsed.data.employees, dryRun)
    // The page counts rows from 2, under the header of a sheet. Callers of the API count from 0
    const errors = r.errors.map((e) => ({ index: e.row - 2, message: e.message })).sort((a, b) => a.index - b.index)
    // Some messages are about rows that were saved anyway (without their manager): only rows not saved are skipped
    const skipped = parsed.data.employees.length - r.okRows
    if (!dryRun && r.okRows > 0) {
      const org = await unscopedPrisma.organization.findUnique({ where: { id: key.orgId }, select: { slug: true } })
      const actor: Actor = { userId: key.createdById, orgId: key.orgId, orgSlug: org?.slug ?? "", role: "SUPER_ADMIN", employeeId: null }
      await unscopedPrisma.$transaction((tx) => audit(tx, actor, { action: AUDIT_ACTIONS.employeesImportedByApi, entity: "api_key", entityId: key.keyId, after: { created: r.okRows, skipped } }))
    }
    return NextResponse.json({ ok: true, dryRun, [dryRun ? "valid" : "created"]: r.okRows, skipped, errors }, { headers: { "Cache-Control": "no-store" } })
  } catch (e) {
    if (e instanceof ImportError) return fail(409, "not_saved", e.message)
    console.error("[api] employees bulk", e)
    return fail(500, "server_error", "Something went wrong. Nothing from this call was saved, so you can send it again.")
  }
}

export function GET() {
  return fail(405, "method_not_allowed", "Use POST")
}
