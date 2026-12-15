"use server"

import { z } from "zod"
import { revalidatePath } from "next/cache"
import { isAuthError, requireActor } from "@/lib/access"
import { DATE_FORMATS } from "@/lib/display"
import { LANGUAGES } from "@/lib/languages"
import { mutable } from "@/lib/notice-types"
import { unscopedPrisma } from "@/lib/prisma"
import { allowCall } from "@/lib/rate-limit"
import { isValidTimeZone } from "@/lib/settings-schema"

const schema = z.object({
  timeZone: z.string().refine(isValidTimeZone, "Choose a time zone from the list").nullable(),
  dateFormat: z.enum(DATE_FORMATS, "Choose a date format from the list"),
  language: z.string().refine((v) => LANGUAGES.some((l) => l.code === v), "Choose a language from the list"),
  muted: z.array(z.string().refine(mutable, "This notification cannot be switched off")).max(20),
})

/** Saves the signed-in person's own preferences. */
export async function savePreferences(orgSlug: string, input: z.input<typeof schema>): Promise<{ ok: boolean; message: string }> {
  try {
    const actor = await requireActor(orgSlug)
    if (!allowCall(`preferences:${actor.userId}`, 60, 60 * 60 * 1000)) return { ok: false, message: "Too many changes. Try again later." }
    const r = schema.safeParse(input)
    if (!r.success) return { ok: false, message: r.error.issues[0].message }
    const data = { ...r.data, muted: [...new Set(r.data.muted)] }
    await unscopedPrisma.userPreference.upsert({
      where: { userId: actor.userId },
      create: { userId: actor.userId, orgId: actor.orgId, ...data },
      update: data,
    })
    revalidatePath(`/${actor.orgSlug}`, "layout")
    return { ok: true, message: "Saved" }
  } catch (e) {
    if (isAuthError(e)) return { ok: false, message: "You do not have permission to do this" }
    console.error("[preferences]", e) // the real error stays in the server log
    return { ok: false, message: "Something went wrong. Please try again." }
  }
}
