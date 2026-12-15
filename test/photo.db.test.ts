// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database,
// because the photo code uses the app's own database client.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"
import { PrismaClient } from "@prisma/client"
import sharp from "sharp"
import type { Actor } from "@/lib/access"

const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = enabled ? new PrismaClient({ datasourceUrl: url }) : null

// Who is signed in. The real module loads next-auth, which needs Next.js.
const session = vi.hoisted(() => ({ actor: null as unknown }))
vi.mock("@/lib/access", () => {
  const err = (m: string) => Object.assign(new Error(m), { name: "AuthError" })
  return {
    isAuthError: (e: unknown) => e instanceof Error && e.name === "AuthError",
    requireActor: async (slug?: string) => {
      const a = session.actor as Actor | null
      if (!a) throw err("Not signed in")
      if (slug && slug !== a.orgSlug) throw err("Not found")
      return a
    },
  }
})
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))

const stamp = Date.now()
const people: Record<string, Actor & { employeeId: string }> = {}

async function addPerson(k: string, orgId: string, orgSlug: string) {
  const u = await db!.user.create({ data: { orgId, email: `${k}-${stamp}@example.test`, name: k, role: "EMPLOYEE" } })
  const e = await db!.employee.create({ data: { orgId, userId: u.id, employeeCode: `${k}-${stamp}`, firstName: k, lastName: "Test" } })
  people[k] = { userId: u.id, orgId, orgSlug, role: "EMPLOYEE", employeeId: e.id }
}

async function form(crop: unknown = { x: 0, y: 0, size: 1 }, file?: Blob) {
  const jpg = await sharp({ create: { width: 400, height: 300, channels: 3, background: "#3a5a8c" } }).jpeg().toBuffer()
  const f = new FormData()
  f.set("photo", file ?? new Blob([new Uint8Array(jpg)], { type: "image/jpeg" }), "me.jpg")
  f.set("crop", JSON.stringify(crop))
  return f
}
const imageOf = async (k: string) => (await db!.user.findUniqueOrThrow({ where: { id: people[k].userId } })).image
const get = async (path: string, employeeId: string) => {
  const { GET } = await import("@/app/api/photos/[employeeId]/route")
  return GET(new NextRequest(`http://localhost${path}`), { params: Promise.resolve({ employeeId }) })
}
const signIn = (k: string | null) => {
  session.actor = k ? people[k] : null
}

describe.skipIf(!enabled)("profile photo", () => {
  const actions = () => import("@/server/actions/photo")

  beforeAll(async () => {
    for (const o of ["one", "two"]) await db!.organization.create({ data: { name: o, slug: `vitest-photo-${o}-${stamp}` } })
    const [one, two] = await Promise.all(["one", "two"].map((o) => db!.organization.findUniqueOrThrow({ where: { slug: `vitest-photo-${o}-${stamp}` } })))
    await addPerson("asha", one.id, one.slug)
    await addPerson("ravi", one.id, one.slug)
    await addPerson("outsider", two.id, two.slug)
  })

  afterAll(async () => {
    const orgs = await db!.organization.findMany({ where: { slug: { startsWith: "vitest-photo-", endsWith: String(stamp) } } })
    const where = { orgId: { in: orgs.map((o) => o.id) } }
    await db!.auditLog.deleteMany({ where })
    await db!.employee.deleteMany({ where }) // also deletes the photos
    expect(await db!.employeePhoto.count({ where })).toBe(0)
    await db!.user.deleteMany({ where })
    await db!.organization.deleteMany({ where: { id: { in: orgs.map((o) => o.id) } } })
    await db!.$disconnect()
  })

  it("refuses an upload when signed out, in another workspace, or with bad input", async () => {
    const { uploadMyPhoto } = await actions()
    signIn(null)
    expect((await uploadMyPhoto(people.asha.orgSlug, await form())).ok).toBe(false)
    signIn("outsider")
    expect((await uploadMyPhoto(people.asha.orgSlug, await form())).ok).toBe(false)
    signIn("asha")
    expect((await uploadMyPhoto(people.asha.orgSlug, await form({ x: 5, y: 0, size: 1 }))).ok).toBe(false)
    expect((await uploadMyPhoto(people.asha.orgSlug, await form(undefined, new Blob(["not a picture"], { type: "image/jpeg" })))).ok).toBe(false)
    expect(await db!.employeePhoto.count({ where: { orgId: people.asha.orgId } })).toBe(0)
    expect(await imageOf("asha")).toBeNull()
  })

  it("saves the photo, links it for that person only, and writes the audit log", async () => {
    const { uploadMyPhoto } = await actions()
    signIn("asha")
    expect(await uploadMyPhoto(people.asha.orgSlug, await form())).toEqual({ ok: true })
    expect(await imageOf("asha")).toMatch(new RegExp(`^/api/photos/${people.asha.employeeId}\\?v=[0-9a-f]{16}$`))
    expect(await imageOf("ravi")).toBeNull()
    const log = await db!.auditLog.findFirstOrThrow({ where: { orgId: people.asha.orgId, action: "photo.updated" } })
    expect(log.entityId).toBe(people.asha.employeeId)
  })

  it("serves the photo to colleagues only, and the uncropped picture to its owner only", async () => {
    const link = (await imageOf("asha"))!
    const id = people.asha.employeeId
    signIn("ravi")
    const res = await get(link, id)
    expect(res.status).toBe(200)
    expect(res.headers.get("cache-control")).toContain("immutable")
    expect((await sharp(Buffer.from(await res.arrayBuffer())).metadata()).width).toBe(300)
    expect((await get(`/api/photos/${id}?v=old`, id)).headers.get("cache-control")).toBe("private, no-store")
    expect((await get(`/api/photos/${id}?size=original`, id)).status).toBe(404)
    signIn("outsider")
    expect((await get(link, id)).status).toBe(404)
    signIn(null)
    expect((await get(link, id)).status).toBe(401)
    signIn("asha")
    const full = await get(`/api/photos/${id}?size=original`, id)
    expect((await sharp(Buffer.from(await full.arrayBuffer())).metadata()).width).toBe(400)
  })

  it("crops the saved picture again, and refuses a crop of a picture that was replaced", async () => {
    const { getMyCrop, cropMyPhoto, uploadMyPhoto } = await actions()
    signIn("asha")
    const before = await getMyCrop(people.asha.orgSlug)
    const link = await imageOf("asha")
    expect(await cropMyPhoto(people.asha.orgSlug, before.version!, { x: 0.2, y: 0.1, size: 0.5 })).toEqual({ ok: true })
    expect(await imageOf("asha")).not.toBe(link)
    expect((await getMyCrop(people.asha.orgSlug)).crop).toEqual({ x: 0.2, y: 0.1, size: 0.5 })
    await uploadMyPhoto(people.asha.orgSlug, await form())
    const stale = await cropMyPhoto(people.asha.orgSlug, before.version!, { x: 0, y: 0, size: 1 })
    expect(stale.ok).toBe(false)
    expect((await getMyCrop(people.asha.orgSlug)).crop).toEqual({ x: 0, y: 0, size: 1 })
  })

  it("removes the photo and its stored pictures", async () => {
    const { removeMyPhoto, getMyCrop } = await actions()
    signIn("asha")
    expect(await removeMyPhoto(people.asha.orgSlug)).toEqual({ ok: true })
    expect(await imageOf("asha")).toBeNull()
    expect(await db!.employeePhoto.count({ where: { orgId: people.asha.orgId } })).toBe(0)
    expect((await getMyCrop(people.asha.orgSlug)).ok).toBe(false)
    expect((await get(`/api/photos/${people.asha.employeeId}`, people.asha.employeeId)).status).toBe(404)
  })
})
