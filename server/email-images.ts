import "server-only"
import { randomBytes } from "crypto"
import sharp from "sharp"
import type { Actor } from "@/lib/access"
import { IMAGE_PATH } from "@/lib/email-builder/design"
import { UserError } from "@/lib/employee-edit"
import { unscopedPrisma } from "@/lib/prisma"
import { openFile, saveFile } from "@/lib/storage"
import { mustManage } from "@/server/email-templates"

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024
export const IMAGE_TOO_LARGE = "The picture is larger than 5 MB"
const MAX_EDGE = 1600 // px; emails are about 600 wide, so this is also sharp on phones
const WRONG = "Choose a JPG, PNG, GIF or WebP picture"

/**
 * Checks a picture by its content and saves it again as JPG, PNG or GIF, the formats every email app
 * shows. Saving it again also drops the location and anything else hidden in the file.
 */
export async function addEmailImage(actor: Actor, data: Uint8Array): Promise<{ src: string; width: number }> {
  mustManage(actor)
  if (data.length > MAX_IMAGE_BYTES) throw new UserError(IMAGE_TOO_LARGE)
  let out, type
  try {
    const limit = { limitInputPixels: 40_000_000 } // stops a small file that unpacks into a huge picture
    const meta = await sharp(data, limit).metadata()
    if (!["jpeg", "png", "gif", "webp"].includes(meta.format ?? "")) throw new UserError(WRONG)
    type = meta.format === "gif" ? "gif" : meta.hasAlpha || meta.format === "png" ? "png" : "jpeg"
    const image = sharp(data, { ...limit, animated: type === "gif" }).rotate().resize(MAX_EDGE, type === "gif" ? undefined : MAX_EDGE, { fit: "inside", withoutEnlargement: true })
    out = await (type === "gif" ? image.gif() : type === "png" ? image.png({ compressionLevel: 9 }) : image.jpeg({ quality: 84 })).toBuffer({ resolveWithObject: true })
  } catch (e) {
    if (e instanceof UserError) throw e
    throw new UserError(`This picture could not be read. ${WRONG}.`)
  }
  if (out.data.length > MAX_IMAGE_BYTES) throw new UserError("The picture is too large. Try a smaller one.")
  const id = randomBytes(16).toString("hex")
  const contentType = `image/${type}`
  const fileUrl = await saveFile(`email/${actor.orgId}/${id}.${type === "jpeg" ? "jpg" : type}`, new Uint8Array(out.data), contentType)
  await unscopedPrisma.emailImage.create({ data: { id, orgId: actor.orgId, fileUrl, contentType, fileSize: out.data.length, createdById: actor.userId } })
  return { src: IMAGE_PATH + id, width: out.info.width }
}

export async function openEmailImage(id: string) {
  if (!/^[a-f0-9]{32}$/.test(id)) return null
  const image = await unscopedPrisma.emailImage.findUnique({ where: { id }, select: { fileUrl: true, contentType: true } })
  const body = image && (await openFile(image.fileUrl))
  return body ? { body, contentType: image.contentType } : null
}
