import "server-only"
import { randomBytes } from "node:crypto"
import type { Prisma } from "@prisma/client"
import { unscopedPrisma } from "@/lib/prisma"
import type { Crop } from "@/lib/photo-crop"

// The only file that knows where photos are kept (today: the employee_photos table). To move them
// to file storage, change this file; everything else uses the link in User.image.

type Owner = { orgId: string; userId: string; employeeId: string }
type Tx = Prisma.TransactionClient

const newVersion = () => randomBytes(8).toString("hex")
const linkFor = (employeeId: string, version: string) => `/api/photos/${employeeId}?v=${version}`

/** Saves a new picture, replacing the one before it. */
export async function storePhoto(tx: Tx, o: Owner, photo: { original: Uint8Array<ArrayBuffer>; cropped: Uint8Array<ArrayBuffer>; crop: Crop }) {
  const version = newVersion()
  await tx.employeePhoto.upsert({
    where: { employeeId: o.employeeId, orgId: o.orgId },
    create: { orgId: o.orgId, employeeId: o.employeeId, version, ...photo },
    update: { version, ...photo },
  })
  await tx.user.update({ where: { id: o.userId }, data: { image: linkFor(o.employeeId, version) } })
}

/** Saves a new crop of the same picture. False when the picture has changed since it was read. */
export async function storeCrop(tx: Tx, o: Owner, from: string, photo: { cropped: Uint8Array<ArrayBuffer>; crop: Crop }) {
  const version = newVersion()
  const { count } = await tx.employeePhoto.updateMany({
    where: { employeeId: o.employeeId, orgId: o.orgId, version: from },
    data: { version, ...photo },
  })
  if (count === 0) return false
  await tx.user.update({ where: { id: o.userId }, data: { image: linkFor(o.employeeId, version) } })
  return true
}

/** Deletes the picture and its crop. False when there was none. */
export async function deletePhoto(tx: Tx, o: Owner) {
  const { count } = await tx.employeePhoto.deleteMany({ where: { employeeId: o.employeeId, orgId: o.orgId } })
  await tx.user.update({ where: { id: o.userId }, data: { image: null } })
  return count > 0
}

/** One picture of a person in this organisation: the square everyone sees, or the full original. */
export async function readPhoto(orgId: string, employeeId: string, kind: "cropped" | "original") {
  const row = await unscopedPrisma.employeePhoto.findFirst({
    where: { orgId, employeeId },
    select: { version: true, crop: true, cropped: kind === "cropped", original: kind === "original" },
  })
  if (!row) return null
  return { version: row.version, crop: row.crop as Crop, data: (kind === "cropped" ? row.cropped : row.original) as Uint8Array<ArrayBuffer> }
}

/** The saved crop and version, without loading the picture. */
export async function readCrop(orgId: string, employeeId: string) {
  const row = await unscopedPrisma.employeePhoto.findFirst({ where: { orgId, employeeId }, select: { version: true, crop: true } })
  return row ? { version: row.version, crop: row.crop as Crop } : null
}
