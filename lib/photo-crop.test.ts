import { describe, expect, it } from "vitest"
import { centredCrop, clampCrop, cropToPixels, moveCrop, resizeCrop, MIN_CROP_SIZE } from "./photo-crop"

describe("centredCrop", () => {
  it("takes the largest square from the middle", () => {
    expect(cropToPixels(centredCrop(400, 200), 400, 200)).toEqual({ left: 100, top: 0, side: 200 })
    expect(cropToPixels(centredCrop(200, 400), 200, 400)).toEqual({ left: 0, top: 100, side: 200 })
  })
})

describe("moveCrop", () => {
  it("moves by picture pixels and stops at the edges", () => {
    const c = centredCrop(400, 200)
    expect(cropToPixels(moveCrop(c, 30, 0, 400, 200), 400, 200).left).toBe(130)
    expect(cropToPixels(moveCrop(c, 900, 900, 400, 200), 400, 200)).toEqual({ left: 200, top: 0, side: 200 })
    expect(cropToPixels(moveCrop(c, -900, -900, 400, 200), 400, 200)).toEqual({ left: 0, top: 0, side: 200 })
  })
})

describe("resizeCrop", () => {
  it("keeps the middle where it is", () => {
    expect(cropToPixels(resizeCrop(centredCrop(400, 200), 0.5, 400, 200), 400, 200)).toEqual({ left: 150, top: 50, side: 100 })
  })

  it("stays between the largest square and the closest zoom", () => {
    expect(resizeCrop(centredCrop(400, 200), 5, 400, 200).size).toBe(1)
    expect(resizeCrop(centredCrop(400, 200), 0, 400, 200).size).toBe(MIN_CROP_SIZE)
  })
})

describe("cropToPixels", () => {
  it("never leaves the picture, whatever it is given", () => {
    for (const [w, h] of [[333, 777], [1600, 901], [128, 128]])
      for (const c of [{ x: 1, y: 1, size: 1 }, { x: 1, y: 1, size: 0.2 }, { x: -3, y: 9, size: 4 }, { x: 0.333, y: 0.777, size: 0.61 }]) {
        const p = cropToPixels(c, w, h)
        expect(p.left).toBeGreaterThanOrEqual(0)
        expect(p.top).toBeGreaterThanOrEqual(0)
        expect(p.left + p.side).toBeLessThanOrEqual(w)
        expect(p.top + p.side).toBeLessThanOrEqual(h)
      }
    expect(clampCrop({ x: 1, y: 1, size: 1 }, 100, 100)).toEqual({ x: 0, y: 0, size: 1 })
  })
})
