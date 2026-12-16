import "server-only"
import { revalidatePath } from "next/cache"
import type { z } from "zod"
import { isAuthError, requireActor, type Actor } from "@/lib/access"
import { UserError } from "@/lib/employee-edit"
import { allowCall } from "@/lib/rate-limit"

export type RunResult = { ok: boolean; message?: string }

/** Reads what the browser sent, or throws the first problem as a message for the person. */
export function valid<T>(schema: z.ZodType<T>, input: unknown, message?: string): T {
  const r = schema.safeParse(input)
  if (!r.success) throw new UserError(message ?? r.error.issues[0].message)
  return r.data
}

/** Runs one change, refreshes the pages and turns every error into a clear message. */
export async function run(orgSlug: string, kind: string, change: (actor: Actor) => Promise<string>): Promise<RunResult> {
  try {
    const actor = await requireActor(orgSlug)
    if (!allowCall(`${kind}:${actor.userId}`, 200, 60 * 60 * 1000)) throw new UserError("Too many changes. Try again later.")
    const message = await change(actor)
    revalidatePath(`/${actor.orgSlug}`, "layout")
    return { ok: true, message }
  } catch (e) {
    if (e instanceof UserError) return { ok: false, message: e.message }
    if (isAuthError(e)) return { ok: false, message: "You do not have permission to do this" }
    console.error(`[${kind}]`, e) // the real error stays in the server log
    return { ok: false, message: "Something went wrong. Please try again." }
  }
}

/** The signed-in person's employee id. Accounts without an employee record cannot do personal things. */
export function me(actor: Actor): string {
  if (!actor.employeeId) throw new UserError("Your account has no employee record")
  return actor.employeeId
}
