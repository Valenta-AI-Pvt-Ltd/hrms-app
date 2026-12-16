"use server"

import { z } from "zod"
import { revalidatePath } from "next/cache"
import { unscopedPrisma } from "@/lib/prisma"
import { requireActor, isAuthError, type Actor } from "@/lib/access"
import { allowCall } from "@/lib/rate-limit"
import { audit, AUDIT_ACTIONS } from "@/lib/audit"
import { MAX_UPLOAD_BYTES, MIN_CROP_SIZE, type Crop } from "@/lib/photo-crop"
import { cleanPhoto, cropPhoto, PhotoError } from "@/lib/photo-image"
import { deletePhoto, readCrop, readPhoto, storeCrop, storePhoto } from "@/lib/photo-store"

// People change their own photo only, so no action here takes an employee id: it always comes
// from the signed-in person.

export type PhotoResult = { ok: boolean; message?: string }

const cropSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  size: z.number().min(MIN_CROP_SIZE).max(1),
})

function failure(e: unknown): PhotoResult {
  if (e instanceof PhotoError) return { ok: false, message: e.message }
  if (isAuthError(e)) return { ok: false, message: "You do not have permission to do this" }
  console.error("[photo]", e) // the real error stays in the server log
  return { ok: false, message: "Something went wrong. Please try again." }
}

async function owner(orgSlug: string) {
  const actor = await requireActor(orgSlug)
  if (!actor.employeeId) throw new PhotoError("Your account is not linked to an employee record")
  return { ...actor, employeeId: actor.employeeId }
}

function limit(actor: Actor) {
  if (!allowCall(`photo:${actor.userId}`, 20, 10 * 60 * 1000))
    throw new PhotoError("Too many changes. Please try again in a few minutes.")
}

function parseCrop(input: unknown): Crop {
  const r = cropSchema.safeParse(input)
  if (!r.success) throw new PhotoError("The crop is not valid. Please try again.")
  return r.data
}

const STALE = "Your photo was changed somewhere else. Reload the page and try again."

// The photo shows in the menu and on many pages, so every page of the workspace is refreshed
const refresh = (orgSlug: string) => revalidatePath(`/${orgSlug}`, "layout")

/** Change Image: form fields "photo" (the file) and "crop" (JSON). */
export async function uploadMyPhoto(orgSlug: string, form: FormData): Promise<PhotoResult> {
  try {
    const me = await owner(orgSlug)
    limit(me)
    const file = form.get("photo")
    if (!(file instanceof File) || file.size === 0) throw new PhotoError("Choose a picture first")
    if (file.size > MAX_UPLOAD_BYTES) throw new PhotoError("The picture is larger than 5 MB")
    let raw: unknown = null
    try {
      raw = JSON.parse(String(form.get("crop")))
    } catch {
      // left as null, which parseCrop refuses
    }
    const crop = parseCrop(raw)

    const { data: original } = await cleanPhoto(new Uint8Array(await file.arrayBuffer()))
    const cropped = await cropPhoto(original, crop)
    await unscopedPrisma.$transaction(async (tx) => {
      await storePhoto(tx, me, { original, cropped, crop })
      await audit(tx, me, { action: AUDIT_ACTIONS.photoUpdated, entity: "employee", entityId: me.employeeId, after: { change: "new picture" } })
    })
    refresh(orgSlug)
    return { ok: true }
  } catch (e) {
    return failure(e)
  }
}

/** Where the crop window starts for the photo I already have. */
export async function getMyCrop(orgSlug: string): Promise<PhotoResult & { crop?: Crop; version?: string; src?: string }> {
  try {
    const me = await owner(orgSlug)
    const photo = await readCrop(me.orgId, me.employeeId)
    if (!photo) throw new PhotoError("You do not have a photo yet")
    return { ok: true, ...photo, src: `/api/photos/${me.employeeId}?size=original&v=${photo.version}` }
  } catch (e) {
    return failure(e)
  }
}

/** Crop Profile Photo: a new crop of the picture I already have. */
export async function cropMyPhoto(orgSlug: string, version: string, input: unknown): Promise<PhotoResult> {
  try {
    const me = await owner(orgSlug)
    limit(me)
    const crop = parseCrop(input)
    const photo = await readPhoto(me.orgId, me.employeeId, "original")
    if (!photo || photo.version !== version) throw new PhotoError(STALE)

    const cropped = await cropPhoto(photo.data, crop)
    await unscopedPrisma.$transaction(async (tx) => {
      if (!(await storeCrop(tx, me, photo.version, { cropped, crop }))) throw new PhotoError(STALE)
      await audit(tx, me, { action: AUDIT_ACTIONS.photoUpdated, entity: "employee", entityId: me.employeeId, after: { change: "new crop" } })
    })
    refresh(orgSlug)
    return { ok: true }
  } catch (e) {
    return failure(e)
  }
}

/** Remove photo: back to initials. The stored pictures are deleted. */
export async function removeMyPhoto(orgSlug: string): Promise<PhotoResult> {
  try {
    const me = await owner(orgSlug)
    limit(me)
    await unscopedPrisma.$transaction(async (tx) => {
      if (await deletePhoto(tx, me))
        await audit(tx, me, { action: AUDIT_ACTIONS.photoRemoved, entity: "employee", entityId: me.employeeId })
    })
    refresh(orgSlug)
    return { ok: true }
  } catch (e) {
    return failure(e)
  }
}
