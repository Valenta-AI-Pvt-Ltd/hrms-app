import "server-only"
import sharp from "sharp"
import { cropToPixels, MAX_PHOTO_EDGE, MIN_PHOTO_EDGE, type Crop } from "@/lib/photo-crop"

const FORMATS = ["jpeg", "png", "webp"]
const MAX_PIXELS = 40_000_000 // stops a small file that unpacks into a huge picture
const SHOWN_EDGE = 512 // px; sharp on the largest avatar, also on high-density screens

/** A picture we cannot use. The message is safe to show to the person. */
export class PhotoError extends Error {}

const bytes = (b: Buffer) => new Uint8Array(b)

/**
 * Checks an uploaded picture by its content, not its name, and re-encodes it. Re-encoding drops
 * everything that is not the picture: location, camera details, and anything hidden in the file.
 */
export async function cleanPhoto(input: Uint8Array) {
  let out
  try {
    const meta = await sharp(input, { limitInputPixels: MAX_PIXELS }).metadata()
    if (!meta.format || !FORMATS.includes(meta.format)) throw new PhotoError("Choose a JPG, PNG or WebP picture")
    out = await sharp(input, { limitInputPixels: MAX_PIXELS })
      .rotate() // turns phone pictures the right way up before the camera details are dropped
      .flatten({ background: "#ffffff" })
      .resize(MAX_PHOTO_EDGE, MAX_PHOTO_EDGE, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 88 })
      .toBuffer({ resolveWithObject: true })
  } catch (e) {
    if (e instanceof PhotoError) throw e
    throw new PhotoError("This picture could not be read. Try another one.")
  }
  const { width, height } = out.info
  if (Math.min(width, height) < MIN_PHOTO_EDGE)
    throw new PhotoError(`The picture is too small. Use one that is at least ${MIN_PHOTO_EDGE} by ${MIN_PHOTO_EDGE} pixels.`)
  return { data: bytes(out.data), width, height }
}

/** Cuts the chosen square out of a cleaned picture. */
export async function cropPhoto(original: Uint8Array, crop: Crop) {
  const { width, height } = await sharp(original).metadata()
  const { left, top, side } = cropToPixels(crop, width, height)
  const edge = Math.min(side, SHOWN_EDGE)
  return bytes(
    await sharp(original).extract({ left, top, width: side, height: side }).resize(edge, edge).webp({ quality: 86 }).toBuffer()
  )
}
