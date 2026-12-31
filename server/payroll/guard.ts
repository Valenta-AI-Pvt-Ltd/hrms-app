import "server-only"
import { revalidatePath } from "next/cache"
import { NextResponse } from "next/server"
import type { Prisma } from "@prisma/client"
import type { z } from "zod"
import { isAuthError, isServiceError, requireActor, type Actor } from "@/lib/access"
import { audit, type AuditEntry } from "@/lib/audit"
import { UserError } from "@/lib/employee-edit"
import { isRecent, refusalFor, rule, scopeOf, seesAmounts, type Operation, type Scope, type Subject } from "@/lib/payroll/operations"
import { allowCall } from "@/lib/rate-limit"
import { withPayroll, type PayrollTx } from "@/server/payroll/db"

/** A problem the person can understand, with the HTTP status for a route. */
export class PayrollError extends UserError {
  constructor(message: string, readonly status: 403 | 404 | 409 | 422 | 429 = 422, readonly fieldErrors?: Record<string, string>) { super(message) }
}
export const notFound = () => new PayrollError("Not found", 404)

/** Two people at once: refuses a change that was started on an older state. */
export function sameRevision(current: number, sent: number) {
  if (current !== sent) throw new PayrollError("This run was just changed. Reload the page.", 409)
}

export type PayrollContext = {
  actor: Actor
  tx: PayrollTx
  scope: Scope
  /** False: leave every amount out of the answer */
  amounts: boolean
  /** Call this for every record that is read or changed. Refuses what this person may not touch. */
  allow: (subject: Subject) => Promise<{ onePerson: boolean }>
  /** The filter on Employee for a list. Everybody, the team, or only the person. */
  people: () => Prisma.EmployeeWhereInput
  /** Writes the audit log in the same transaction. The event name comes from the operation. */
  log: (entry: Omit<AuditEntry, "action">) => Promise<void>
}

/** Runs one operation: person, permission, then the work in one transaction of this company. */
async function perform<T>(orgSlug: string, op: Operation, work: (c: PayrollContext) => Promise<T>, timeout?: number): Promise<T> {
  const actor = await requireActor(orgSlug)
  const r = rule(op), scope = scopeOf(op, actor)
  if (!scope) throw new PayrollError("You do not have permission to do this", 403)
  if (r.realOnly && actor.sandbox) throw new PayrollError("This is not possible in a sandbox", 403)
  // A sandbox has no real payments and no password of its own
  if (r.recent && !actor.sandbox && !isRecent(actor.signedInAt, Date.now())) throw new PayrollError("Sign out and sign in again to do this. This protects the payments.", 403)
  // In memory and for each server, as in the rest of the app
  if (r.kind !== "read" && !allowCall(`payroll:${op}:${actor.userId}`, r.polled ? 3000 : 200, 60 * 60 * 1000)) throw new PayrollError("Too many requests. Try again later.", 429)

  return withPayroll(actor.orgId, async (tx) => {
    let checked = false, logged = false, others = false
    const result = await work({
      actor, tx, scope, amounts: seesAmounts(op, actor.role),
      allow: async (subject) => {
        const s = { ...subject }
        if (scope === "TEAM" && s.employeeId) // never trust a manager given by the caller
          s.managerId = (await tx.employee.findFirst({ where: { id: s.employeeId, orgId: actor.orgId }, select: { managerId: true } }))?.managerId ?? null
        const alone = r.secondPerson && s.madeById === actor.userId
        const allowed = alone ? !!(await tx.payrollSetting.findUnique({ where: { orgId: actor.orgId } }))?.onePersonApproval : false
        const no = refusalFor(op, actor, s, allowed)
        if (no === "NOT_FOUND") throw notFound()
        if (no === "OWN") throw new PayrollError("You cannot do this for yourself. Ask another admin.", 403)
        if (no === "SAME_PERSON") throw new PayrollError("Another person must do this, because you prepared it.", 403)
        checked = true
        if (s.employeeId !== actor.employeeId) others = true
        return { onePerson: !!alone }
      },
      people: () => {
        checked = true
        if (scope === "ALL") return { orgId: actor.orgId }
        const me = actor.employeeId! // scopeOf gives TEAM and OWN only to people with an employee record
        return scope === "OWN" ? { orgId: actor.orgId, id: me } : { orgId: actor.orgId, OR: [{ managerId: me }, ...(r.own ? [{ id: me }] : [])] }
      },
      log: async (entry) => {
        await audit(tx, actor, { ...entry, action: `payroll.${op}` })
        logged = true
      },
    })
    // Mistakes in our own code. Throwing here undoes the change.
    if (!checked && (scope !== "ALL" || r.notOwn || r.secondPerson)) throw new Error(`${op} did not check whose record it is`)
    if (!logged && (r.kind === "action" || r.audited === "always" || (r.audited === "others" && (others || !checked)))) throw new Error(`${op} did not write the audit log`)
    return result
  }, timeout ? { timeout } : undefined)
}

export function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const r = schema.safeParse(input)
  if (r.success) return r.data
  const fieldErrors: Record<string, string> = {}
  for (const i of r.error.issues) fieldErrors[i.path.join(".")] ??= i.message
  throw new PayrollError(r.error.issues[0].message, 422, fieldErrors)
}

export type PayrollResult<T = undefined> = { ok: true; message: string; data?: T } | { ok: false; message: string; fieldErrors?: Record<string, string> }

/** For server actions, also for a read that a panel or a preview asks for. Permission is checked before the input, so an error text tells a stranger nothing. */
export async function payrollAction<I, T = undefined>(
  orgSlug: string, op: Operation, schema: z.ZodType<I>, input: unknown,
  work: (c: PayrollContext, data: I) => Promise<{ message: string; data?: T }>,
  /** For work on many people, in milliseconds. The default is 5 seconds */
  timeout?: number,
): Promise<PayrollResult<T>> {
  try {
    let slug = ""
    const done = await perform(orgSlug, op, (c) => { slug = c.actor.orgSlug; return work(c, parse(schema, input)) }, timeout)
    if (rule(op).kind === "action") revalidatePath(`/${slug}`, "layout") // a read changes nothing
    return { ok: true, ...done }
  } catch (e) {
    if (e instanceof PayrollError) return { ok: false, message: e.message, ...(e.fieldErrors ? { fieldErrors: e.fieldErrors } : {}) }
    if (e instanceof UserError) return { ok: false, message: e.message }
    if (isAuthError(e)) return { ok: false, message: "You do not have permission to do this" }
    report(op, e)
    return { ok: false, message: "Something went wrong. Please try again." }
  }
}

/** For pages. Errors go to the page: call notFound() there for a PayrollError. */
export const payrollRead = perform

/** For HTTP routes: files, progress. The company is in ?orgSlug= and is checked against the signed-in person. */
export async function payrollRoute(req: Request, op: Operation, work: (c: PayrollContext, url: URL) => Promise<Response>, timeout?: number): Promise<Response> {
  const url = new URL(req.url), say = (message: string, status: number) => NextResponse.json({ message }, { status, headers: { "Cache-Control": "no-store" } })
  const orgSlug = url.searchParams.get("orgSlug")
  if (!orgSlug) return say("Not found", 404)
  try {
    const res = await perform(orgSlug, op, (c) => work(c, url), timeout)
    res.headers.set("Cache-Control", "private, no-store")
    return res
  } catch (e) {
    if (e instanceof PayrollError) return say(e.message, e.status)
    if (e instanceof UserError) return say(e.message, 422)
    if (isAuthError(e)) {
      const why = (e as Error).message
      return why === "Not signed in" ? say(why, 401) : why === "Not found" ? say(why, 404) : say("You do not have permission to do this", 403)
    }
    if (isServiceError(e)) return say("Service unavailable", 503)
    report(op, e)
    return say("Something went wrong. Please try again.", 500)
  }
}

/** Only the kind of error: a database message can contain names and amounts. */
function report(op: Operation, e: unknown) {
  const code = (e as { code?: unknown })?.code
  const own = e instanceof Error && e.message.startsWith(`${op} did not`) ? e.message : ""
  console.error(`[payroll] ${op}`, e instanceof Error ? e.name : "error", typeof code === "string" ? code : "", own)
}
