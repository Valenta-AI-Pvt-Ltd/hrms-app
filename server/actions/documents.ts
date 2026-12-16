"use server"

import { z } from "zod"
import { revalidatePath } from "next/cache"
import { isAuthError, requireActor } from "@/lib/access"
import { UserError } from "@/lib/employee-edit"
import { deleteDocument } from "@/server/documents"

// Uploading is in app/api/documents/route.ts, because a server action takes 1 MB at most
export async function removeDocument(orgSlug: string, documentId: string): Promise<{ ok: boolean; message?: string }> {
  try {
    const actor = await requireActor(orgSlug)
    const employeeId = await deleteDocument(actor, z.string().min(1).max(100).parse(documentId))
    revalidatePath(`/${actor.orgSlug}/people/${employeeId}`)
    return { ok: true }
  } catch (e) {
    if (e instanceof UserError) return { ok: false, message: e.message }
    if (isAuthError(e)) return { ok: false, message: "Only HR can delete documents" }
    console.error("[documents]", e) // the real error stays in the server log
    return { ok: false, message: "Something went wrong. Please try again." }
  }
}
