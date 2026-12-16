import { MAX_PHOTO_EDGE, MAX_UPLOAD_BYTES, MIN_PHOTO_EDGE, PHOTO_TYPES } from "@/lib/photo-crop"

// A server action accepts 1 MB in total, so the picture is sent a little smaller than that
const SEND_BYTES = 900 * 1024

export type ReadyPhoto = { blob: Blob; width: number; height: number }

const encode = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality))

/** Checks a chosen file and makes it small enough to send. Throws an Error with a message to show. */
export async function shrinkPhoto(file: File): Promise<ReadyPhoto> {
  if (!PHOTO_TYPES.includes(file.type)) throw new Error("Choose a JPG, PNG or WebP picture")
  if (file.size > MAX_UPLOAD_BYTES) throw new Error("The picture is larger than 5 MB. Choose a smaller one.")

  const unreadable = "This picture could not be read. Try another one."
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" })
  } catch {
    throw new Error(unreadable)
  }
  try {
    if (Math.min(bitmap.width, bitmap.height) < MIN_PHOTO_EDGE)
      throw new Error(`The picture is too small. Use one that is at least ${MIN_PHOTO_EDGE} by ${MIN_PHOTO_EDGE} pixels.`)

    const canvas = document.createElement("canvas")
    const ctx = canvas.getContext("2d")
    if (!ctx) throw new Error(unreadable)
    for (const edge of [MAX_PHOTO_EDGE, 1200, 900]) {
      const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height))
      canvas.width = Math.round(bitmap.width * scale)
      canvas.height = Math.round(bitmap.height * scale)
      ctx.fillStyle = "#ffffff" // behind see-through pictures
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      if (Math.min(canvas.width, canvas.height) < MIN_PHOTO_EDGE)
        throw new Error("The picture is too long and narrow. Choose another one.")
      for (const quality of [0.9, 0.8, 0.7]) {
        const blob = await encode(canvas, quality)
        if (!blob) throw new Error(unreadable)
        if (blob.size <= SEND_BYTES) return { blob, width: canvas.width, height: canvas.height }
      }
    }
    throw new Error("This picture could not be made small enough. Choose another one.")
  } finally {
    bitmap.close()
  }
}
