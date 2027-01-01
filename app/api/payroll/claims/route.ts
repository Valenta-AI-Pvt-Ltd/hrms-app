import { requireActor } from "@/lib/access"
import { MAX_DOCUMENT_BYTES, TOO_LARGE } from "@/lib/document-types"
import { notifyHr, notifyUser } from "@/lib/notify"
import { claimInput } from "@/lib/payroll/inputs"
import { unscopedPrisma } from "@/lib/prisma"
import { allowCall } from "@/lib/rate-limit"
import { removeFile } from "@/lib/storage"
import { submitClaim } from "@/server/payroll/claims"
import { parse, payrollRoute } from "@/server/payroll/guard"

export const runtime = "nodejs"

const say = (message: string, status = 200) => Response.json({ message }, { status, headers: { "Cache-Control": "no-store" } })

/** Sends a claim with its bill. */
export async function POST(req: Request) {
  const from = req.headers.get("sec-fetch-site")
  if (from && from !== "same-origin") return say("Not allowed", 403)
  if (Number(req.headers.get("content-length") ?? 0) > MAX_DOCUMENT_BYTES + 100_000) return say(TOO_LARGE, 413)
  // The file is read before the transaction, so a slow upload does not hold a connection. Not for strangers, and not without end.
  try {
    const { userId } = await requireActor(new URL(req.url).searchParams.get("orgSlug") ?? undefined)
    if (!allowCall(`payroll-upload:${userId}`, 60, 60 * 60 * 1000)) return say("Too many uploads. Try again later.", 429)
  } catch { return say("You do not have permission to do this", 403) }
  const form = await req.formData().catch(() => null), file = form?.get("file")
  if (!form || !(file instanceof File) || !file.size) return say("Add the bill", 400)
  if (file.size > MAX_DOCUMENT_BYTES) return say(TOO_LARGE, 413)
  const data = new Uint8Array(await file.arrayBuffer()), after: (() => Promise<void>)[] = []
  let ref = ""
  const res = await payrollRoute(req, "submitClaim", async (c) => {
    const d = parse(claimInput, { type: form.get("type"), spentOn: form.get("spentOn"), amount: form.get("amount"), note: form.get("note") })
    await submitClaim(c, d, { name: file.name, data }, (r) => { ref = r })
    const { orgId, orgSlug, userId, employeeId } = c.actor
    after.push(async () => {
      const boss = await unscopedPrisma.employee.findFirst({ where: { id: employeeId!, orgId }, select: { manager: { select: { user: { select: { id: true, role: true } } } } } })
      const notice = { orgId, type: "payroll" as const, title: "A new claim", body: "It waits for a decision." }
      if (boss?.manager?.user?.role === "MANAGER") await notifyUser({ ...notice, userId: boss.manager.user.id, link: `/${orgSlug}/my-pay/claims` })
      await notifyHr({ ...notice, exceptUserId: userId, roles: ["SUPER_ADMIN", "HR_ADMIN"], link: `/${orgSlug}/payroll/claims` })
    })
    return say("Claim sent")
  }, 30_000)
  if (res.ok) for (const f of after) await f()
  else if (ref) await removeFile(ref).catch(() => console.error("[payroll] a bill without a claim is still in the storage"))
  return res
}
