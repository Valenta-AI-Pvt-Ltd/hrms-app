// The crop of a profile photo. Pure functions, used by the crop window in the browser and by
// the server that cuts the picture, so both always agree.

/**
 * A square inside the picture. x and y are the top-left corner as a share of the width and
 * height; size is the side as a share of the shorter edge, so 1 is the largest square that fits.
 */
export type Crop = { x: number; y: number; size: number }

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"]
export const MIN_PHOTO_EDGE = 128 // px; anything smaller looks blurred on the profile
export const MAX_PHOTO_EDGE = 1600 // px; longer edge of the picture that is kept
export const MIN_CROP_SIZE = 0.2 // 5x zoom

const clamp = (n: number, min: number, max: number) => Math.min(Math.max(n, min), Math.max(min, max))

/** How much of the width and height the square covers. */
function shares(size: number, width: number, height: number) {
  const side = size * Math.min(width, height)
  return { w: side / width, h: side / height }
}

/** Keeps the square inside the picture. */
export function clampCrop(c: Crop, width: number, height: number): Crop {
  const size = clamp(c.size, MIN_CROP_SIZE, 1)
  const s = shares(size, width, height)
  return { x: clamp(c.x, 0, 1 - s.w), y: clamp(c.y, 0, 1 - s.h), size }
}

/** The largest square, in the middle. */
export function centredCrop(width: number, height: number): Crop {
  const s = shares(1, width, height)
  return { x: (1 - s.w) / 2, y: (1 - s.h) / 2, size: 1 }
}

/** Moves the square by a number of picture pixels. */
export function moveCrop(c: Crop, dx: number, dy: number, width: number, height: number): Crop {
  return clampCrop({ ...c, x: c.x + dx / width, y: c.y + dy / height }, width, height)
}

/** Changes the zoom and keeps the middle of the square where it is. */
export function resizeCrop(c: Crop, size: number, width: number, height: number): Crop {
  const next = clamp(size, MIN_CROP_SIZE, 1)
  const a = shares(c.size, width, height)
  const b = shares(next, width, height)
  return clampCrop({ x: c.x + (a.w - b.w) / 2, y: c.y + (a.h - b.h) / 2, size: next }, width, height)
}

/** The square in whole pixels, always inside the picture. */
export function cropToPixels(c: Crop, width: number, height: number) {
  const k = clampCrop(c, width, height)
  const side = clamp(Math.round(k.size * Math.min(width, height)), 1, Math.min(width, height))
  return {
    left: clamp(Math.round(k.x * width), 0, width - side),
    top: clamp(Math.round(k.y * height), 0, height - side),
    side,
  }
}
