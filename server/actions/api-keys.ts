"use server"

import { Prisma } from "@prisma/client"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { isAuthError, requireActor, type Actor } from "@/lib/access"
import { MAX_KEYS, newKey } from "@/lib/api-keys"
import { audit, AUDIT_ACTIONS } from "@/lib/audit"
import { unscopedPrisma } from "@/lib/prisma"
import { allowCall } from "@/lib/rate-limit"

export type KeyResult = { ok: true; message: string; key?: string } | { ok: false; message: string }

class Refused extends Error {}

/** Only a Super Admin of the real company: a key made in a sandbox would act on made-up people. */
async function superAdmin(orgSlug: string): Promise<Actor> {
  const actor = await requireActor(orgSlug, ["SUPER_ADMIN"])
  if (actor.sandbox) throw new Refused("API keys cannot be made inside a sandbox. Leave the sandbox first.")
  if (!allowCall(`api-keys:${actor.userId}`, 30, 60 * 60 * 1000)) throw new Refused("Too many changes. Try again later.")
  return actor
}

async function guarded(orgSlug: string, fn: (actor: Actor) => Promise<KeyResult>): Promise<KeyResult> {
  try {
    const r = await fn(await superAdmin(orgSlug))
    revalidatePath(`/${orgSlug}/settings/api-keys`)
    return r
  } catch (e) {
    if (e instanceof Refused) return { ok: false, message: e.message }
    if (isAuthError(e)) return { ok: false, message: "Only a Super Admin can manage API keys" }
    console.error("[api-keys]", e)
    return { ok: false, message: "Something went wrong. Please try again." }
  }
}

const nameSchema = z.string().trim().min(1, "Give the key a name, for example the system that will use it").max(60, "Use a name of at most 60 characters")

/** Makes a key that can add employees. The whole key is returned once, here, and never again. */
export async function createApiKey(orgSlug: string, name: string): Promise<KeyResult> {
  return guarded(orgSlug, async (actor) => {
    const n = nameSchema.safeParse(name)
    if (!n.success) return { ok: false, message: n.error.issues[0].message }
    if ((await unscopedPrisma.apiKey.count({ where: { orgId: actor.orgId, revokedAt: null } })) >= MAX_KEYS) return { ok: false, message: `There are ${MAX_KEYS} keys already. Revoke one first.` }
    for (let attempt = 0; attempt < 3; attempt++) {
      const { key, prefix, hash } = newKey()
      try {
        await unscopedPrisma.$transaction(async (tx) => {
          const made = await tx.apiKey.create({ data: { orgId: actor.orgId, name: n.data, prefix, hash, scopes: ["employees:write"], createdById: actor.userId } })
          await audit(tx, actor, { action: AUDIT_ACTIONS.apiKeyCreated, entity: "api_key", entityId: made.id, after: { name: n.data, prefix, scopes: ["employees:write"] } })
        })
        return { ok: true, message: "Key created. Copy it now: it is not shown again.", key }
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue // the same prefix by chance
        throw e
      }
    }
    return { ok: false, message: "Something went wrong. Please try again." }
  })
}

/** Stops a key at once. It cannot be turned on again. */
export async function revokeApiKey(orgSlug: string, id: string): Promise<KeyResult> {
  return guarded(orgSlug, async (actor) => {
    const done = await unscopedPrisma.$transaction(async (tx) => {
      const r = await tx.apiKey.updateMany({ where: { id: String(id), orgId: actor.orgId, revokedAt: null }, data: { revokedAt: new Date(), revokedById: actor.userId } })
      if (r.count) await audit(tx, actor, { action: AUDIT_ACTIONS.apiKeyRevoked, entity: "api_key", entityId: String(id) })
      return r.count
    })
    return done ? { ok: true, message: "Key revoked. Calls with it are refused from now on." } : { ok: false, message: "This key was not found or is revoked already" }
  })
}
