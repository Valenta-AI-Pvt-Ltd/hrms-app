// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
// Local storage is always tested. S3 and Azure too when a test server is named, for example:
//   TEST_S3_ENDPOINT=http://127.0.0.1:54330   (adobe/s3mock with a bucket "hrms-test")
//   TEST_AZURE=UseDevelopmentStorage-style connection string (Azurite)
import { mkdtemp, readdir, rm } from "fs/promises"
import { tmpdir } from "os"
import path from "path"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"
import { PrismaClient, type Role } from "@prisma/client"
import type { Actor } from "@/lib/access"

const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = enabled ? new PrismaClient({ datasourceUrl: url }) : null

const session = vi.hoisted(() => ({ actor: null as unknown }))
vi.mock("@/lib/access", () => {
  class AuthError extends Error {
    name = "AuthError"
  }
  return {
    AuthError,
    isAuthError: (e: unknown) => e instanceof AuthError,
    requireActor: async (slug?: string) => {
      const a = session.actor as Actor | null
      if (!a) throw new AuthError("Not signed in")
      if (slug && slug !== a.orgSlug) throw new AuthError("Not found")
      return a
    },
  }
})
vi.mock("@/lib/rate-limit", () => ({ allowCall: () => true, clientIp: async () => "unknown" }))
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))

const places = ["local", ...(process.env.TEST_S3_ENDPOINT ? ["s3"] : []), ...(process.env.TEST_AZURE ? ["azure"] : [])]
let folder = ""
const stamp = Date.now()
const people: Record<string, Actor & { employeeId: string }> = {}
async function add(k: string, orgId: string, orgSlug: string, role: Role) {
  const u = await db!.user.create({ data: { orgId, email: `${k}-${stamp}@example.test`, name: k, role } })
  const e = await db!.employee.create({ data: { orgId, userId: u.id, employeeCode: `${k}-${stamp}`, firstName: k, lastName: "Test" } })
  people[k] = { userId: u.id, orgId, orgSlug, role, employeeId: e.id }
}
const as = (k: string | null) => {
  session.actor = k ? people[k] : null
}
const PDF = "%PDF-1.7 hello"
async function upload(who: string | null, about: string, o: { data?: BlobPart; name?: string; type?: string; site?: string } = {}) {
  as(who)
  const { POST } = await import("@/app/api/documents/route")
  const form = new FormData()
  form.set("employeeId", people[about].employeeId)
  form.set("type", o.type ?? "id_proof")
  form.set("file", new File([o.data ?? PDF], o.name ?? "मेरा id.pdf"))
  const r = await POST(new NextRequest("http://localhost/api/documents", { method: "POST", body: form, headers: o.site ? { "sec-fetch-site": o.site } : {} }))
  return { status: r.status, ...((await r.json()) as { message?: string }) }
}
async function open(who: string | null, id: string, query = "") {
  as(who)
  const { GET } = await import("@/app/api/documents/[id]/route")
  return GET(new NextRequest(`http://localhost/api/documents/${id}${query}`), { params: Promise.resolve({ id }) })
}
const remove = async (who: string, id: string) => {
  as(who)
  return (await import("@/server/actions/documents")).removeDocument(people[who].orgSlug, id)
}
const rows = () => db!.employeeDocument.findMany({ where: { orgId: people.hr.orgId } })
const logs = () => db!.auditLog.findMany({ where: { orgId: people.hr.orgId }, orderBy: { createdAt: "asc" } })
const filesOnDisk = async () => (await readdir(folder, { recursive: true, withFileTypes: true })).filter((f) => f.isFile()).length

describe.skipIf(!enabled)("employee documents", () => {
  beforeAll(async () => {
    folder = await mkdtemp(path.join(tmpdir(), "hrms-docs-"))
    vi.stubEnv("DOCUMENT_LOCAL_DIR", folder)
    vi.stubEnv("S3_ENDPOINT", process.env.TEST_S3_ENDPOINT ?? "")
    vi.stubEnv("S3_BUCKET", "hrms-test")
    vi.stubEnv("S3_REGION", "us-east-1")
    vi.stubEnv("AWS_ACCESS_KEY_ID", "test")
    vi.stubEnv("AWS_SECRET_ACCESS_KEY", "test")
    vi.stubEnv("AZURE_STORAGE_CONNECTION_STRING", process.env.TEST_AZURE ?? "")
    vi.stubEnv("AZURE_STORAGE_CONTAINER", "hrms-test")
    if (process.env.TEST_AZURE) {
      const { BlobServiceClient } = await import("@azure/storage-blob")
      await BlobServiceClient.fromConnectionString(process.env.TEST_AZURE).getContainerClient("hrms-test").createIfNotExists()
    }
    for (const o of ["one", "two"]) {
      const org = await db!.organization.create({ data: { name: o, slug: `vitest-docs-${o}-${stamp}` } })
      if (o === "one") {
        await add("hr", org.id, org.slug, "HR_ADMIN")
        await add("asha", org.id, org.slug, "EMPLOYEE")
        await add("ravi", org.id, org.slug, "EMPLOYEE")
        await add("boss", org.id, org.slug, "MANAGER")
      } else await add("otherhr", org.id, org.slug, "HR_ADMIN")
    }
  })
  beforeEach(async () => {
    vi.stubEnv("DOCUMENT_STORAGE", "local")
    await db!.employeeDocument.deleteMany({ where: { orgId: people.hr.orgId } })
    await db!.auditLog.deleteMany({ where: { orgId: people.hr.orgId } })
    await rm(folder, { recursive: true, force: true })
  })
  afterAll(async () => {
    vi.unstubAllEnvs()
    await rm(folder, { recursive: true, force: true })
    const orgs = await db!.organization.findMany({ where: { slug: { startsWith: "vitest-docs-", endsWith: String(stamp) } } })
    const where = { orgId: { in: orgs.map((o) => o.id) } }
    await db!.employeeDocument.deleteMany({ where })
    await db!.auditLog.deleteMany({ where })
    await db!.employee.deleteMany({ where })
    await db!.user.deleteMany({ where })
    await db!.organization.deleteMany({ where: { id: { in: orgs.map((o) => o.id) } } })
    await db!.$disconnect()
  })

  it.each(places)("%s: save, open and delete", async (place) => {
    vi.stubEnv("DOCUMENT_STORAGE", place)
    const big = new Uint8Array(3_000_000).fill(65)
    big.set(Buffer.from("%PDF-"))
    expect(await upload("asha", "asha", { data: big })).toEqual({ status: 200, ok: true })
    const [row] = await rows()
    expect(row.fileUrl.startsWith(`${place}:${people.hr.orgId}/${people.asha.employeeId}/`)).toBe(true)

    vi.stubEnv("DOCUMENT_STORAGE", "local") // a later change of place does not matter
    const r = await open("hr", row.id)
    expect(r.status).toBe(200)
    expect(Buffer.from(await r.arrayBuffer()).equals(Buffer.from(big))).toBe(true)

    expect(await remove("hr", row.id)).toEqual({ ok: true })
    const { openFile, removeFile } = await import("@/lib/storage")
    expect(await openFile(row.fileUrl)).toBeNull()
    await removeFile(row.fileUrl) // twice is no problem
    expect((await logs()).map((l) => l.action)).toEqual(["document.uploaded", "document.opened", "document.deleted"])
  })

  it("only HR and the person upload and open; only HR deletes", async () => {
    for (const who of ["ravi", "boss", "otherhr", null]) expect((await upload(who, "asha")).status, String(who)).toBe(403)
    expect(await rows()).toEqual([])
    await upload("hr", "asha")
    const [{ id }] = await rows()
    for (const who of ["asha", "hr"]) expect((await open(who, id)).status).toBe(200)
    for (const who of ["ravi", "boss", "otherhr"]) expect((await open(who, id)).status, who).toBe(404)
    expect((await open(null, id)).status).toBe(401)
    for (const who of ["asha", "ravi", "boss", "otherhr"]) expect((await remove(who, id)).ok, who).toBe(false)
    expect((await rows()).length).toBe(1)
  })

  it("refuses wrong files and uploads from another website, and keeps nothing", async () => {
    const tooBig = new Uint8Array(10 * 1024 * 1024 + 1).fill(65)
    tooBig.set(Buffer.from("%PDF-"))
    expect((await upload("asha", "asha", { name: "a.exe" })).message).toBe("Choose a PDF, JPG, PNG or Word file")
    expect((await upload("asha", "asha", { data: "MZ program" })).status).toBe(400)
    expect((await upload("asha", "asha", { data: tooBig })).message).toBe("The file is larger than 10 MB")
    expect((await upload("asha", "asha", { type: "something" })).status).toBe(400)
    expect((await upload("asha", "asha", { site: "cross-site" })).status).toBe(403)
    expect(await rows()).toEqual([])
    expect(await filesOnDisk().catch(() => 0)).toBe(0)
  })

  it("shows PDFs, downloads Word files, and names them safely", async () => {
    await upload("asha", "asha", { name: 'my "id"\r\n.pdf' })
    await upload("asha", "asha", { name: "cv.docx", type: "cv", data: "PK\u0003\u0004 word/document.xml" })
    const all = await rows()
    const pdf = await open("asha", all.find((r) => r.type === "id_proof")!.id)
    expect(pdf.headers.get("content-type")).toBe("application/pdf")
    expect(pdf.headers.get("content-disposition")).toBe("inline; filename*=UTF-8''my%20id.pdf")
    expect(pdf.headers.get("cache-control")).toBe("private, no-store")
    expect((await open("asha", all.find((r) => r.type === "cv")!.id)).headers.get("content-disposition")).toMatch(/^attachment/)
  })

  it("at most 10 files of one type; file names stay out of the log", async () => {
    for (let i = 0; i < 10; i++) expect((await upload("asha", "asha", { name: `secret${i}.pdf` })).status).toBe(200)
    expect((await upload("asha", "asha")).message).toMatch(/at most 10 files/)
    expect(await filesOnDisk()).toBe(10)
    expect(JSON.stringify(await logs())).not.toContain("secret")
  })

  it("two uploads at the same moment cannot both take the last place", async () => {
    for (let i = 0; i < 9; i++) await upload("asha", "asha")
    const sent = await Promise.all([1, 2, 3, 4].map(() => upload("asha", "asha")))
    expect(sent.filter((r) => r.status === 200).length).toBe(1)
    expect((await rows()).length).toBe(10)
    expect(await filesOnDisk()).toBe(10) // the refused files are removed again
  })

  it("when the storage is not set up, nothing is saved and the rest still works", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {})
    vi.stubEnv("DOCUMENT_STORAGE", "dropbox")
    const { storageReady } = await import("@/lib/storage")
    expect(await storageReady()).toBe(false)
    expect((await upload("asha", "asha")).status).toBe(500)
    expect(await rows()).toEqual([])
    vi.stubEnv("DOCUMENT_STORAGE", "")
    vi.stubEnv("NODE_ENV", "production") // local must be chosen on purpose on a server
    expect(await storageReady()).toBe(false)
    vi.stubEnv("NODE_ENV", "test")
    quiet.mockRestore()
  })
})
