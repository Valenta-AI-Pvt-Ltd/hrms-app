import { describe, expect, it } from "vitest"
import sharp from "sharp"
import { cleanPhoto, cropPhoto, PhotoError } from "./photo-image"

const solid = (width: number, height: number, background = "#ff0000") => sharp({ create: { width, height, channels: 3, background } })
// Left half red, right half blue
const halves = async (width: number, height: number) =>
  solid(width, height).composite([{ input: await solid(width / 2, height, "#0000ff").png().toBuffer(), left: width / 2, top: 0 }])
const colourAt = async (img: Uint8Array, left: number, top: number) => {
  const { data } = await sharp(img).extract({ left, top, width: 1, height: 1 }).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  return data[0] > 128 && data[2] < 128 ? "red" : data[2] > 128 && data[0] < 128 ? "blue" : `${[...data]}`
}

describe("cleanPhoto", () => {
  it("drops location and camera details and turns the picture upright", async () => {
    const input = await solid(300, 200)
      .jpeg()
      .withExif({ IFD0: { Make: "SecretCam" }, IFD3: { GPSLatitude: "28/1 36/1 0/1" } })
      .withMetadata({ orientation: 6 })
      .toBuffer()
    expect((await sharp(input).metadata()).orientation).toBe(6)
    expect(input.includes("SecretCam")).toBe(true)
    const r = await cleanPhoto(input)
    const meta = await sharp(r.data).metadata()
    expect(meta.exif).toBeUndefined()
    expect(Buffer.from(r.data).includes("SecretCam")).toBe(false)
    expect([r.width, r.height]).toEqual([200, 300])
  })

  it("makes large pictures smaller", async () => {
    const r = await cleanPhoto(await solid(3000, 1500).jpeg().toBuffer())
    expect([r.width, r.height]).toEqual([1600, 800])
  })

  it("refuses files that are not a supported picture, whatever they are called", async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><script>1</script></svg>')
    const gif = await solid(200, 200).gif().toBuffer()
    for (const bad of [Buffer.from("<html>hello</html>"), svg, gif, Buffer.alloc(0)])
      await expect(cleanPhoto(bad)).rejects.toBeInstanceOf(PhotoError)
  })

  it("refuses a damaged picture and one that is too small", async () => {
    const good = await (await halves(400, 400)).jpeg().toBuffer()
    await expect(cleanPhoto(good.subarray(0, 60))).rejects.toBeInstanceOf(PhotoError)
    await expect(cleanPhoto(await solid(60, 60).png().toBuffer())).rejects.toThrow(/too small/)
  })
})

describe("cropPhoto", () => {
  it("cuts the chosen square", async () => {
    const { data } = await cleanPhoto(await (await halves(800, 400)).png().toBuffer())
    const left = await cropPhoto(data, { x: 0, y: 0, size: 1 })
    const right = await cropPhoto(data, { x: 0.5, y: 0, size: 1 })
    expect(await colourAt(left, 200, 200)).toBe("red")
    expect(await colourAt(right, 200, 200)).toBe("blue")
  })

  it("is square, at most 512 pixels, and never enlarged", async () => {
    const big = await cropPhoto((await cleanPhoto(await solid(1500, 1200).jpeg().toBuffer())).data, { x: 0, y: 0, size: 1 })
    const small = await cropPhoto((await cleanPhoto(await solid(200, 150).jpeg().toBuffer())).data, { x: 0, y: 0, size: 1 })
    const size = async (b: Uint8Array) => { const m = await sharp(b).metadata(); return [m.width, m.height] }
    expect(await size(big)).toEqual([512, 512])
    expect(await size(small)).toEqual([150, 150])
  })
})
