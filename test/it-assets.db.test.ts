// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
import { mkdtemp, rm } from "fs/promises"
import { tmpdir } from "os"
import path from "path"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { PrismaClient, type Role } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { readFilters, type Search } from "@/lib/it-assets"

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
    requireActor: async (slug?: string, roles?: string[]) => {
      const a = session.actor as Actor | null
      if (!a || (slug && slug !== a.orgSlug) || (roles && !roles.includes(a.role))) throw new AuthError("Not allowed")
      return a
    },
  }
})
vi.mock("@/lib/rate-limit", () => ({ allowCall: () => true, clientIp: async () => "unknown" }))
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))

const stamp = Date.now()
let folder = ""
const people: Record<string, Actor & { employeeId: string }> = {}
async function add(k: string, orgId: string, orgSlug: string, role: Role, boss?: string, more: object = {}) {
  const u = await db!.user.create({ data: { orgId, email: `${k}-${stamp}@example.test`, name: k, role } })
  const e = await db!.employee.create({
    data: { orgId, userId: u.id, employeeCode: `${k}-${stamp}`, firstName: k, lastName: "Test", managerId: boss ? people[boss].employeeId : null, ...more },
  })
  people[k] = { userId: u.id, orgId, orgSlug, role, employeeId: e.id }
}
const as = (k: string) => (session.actor = people[k]) as Actor
const id = (k: string) => people[k].employeeId

const agreement = (who: string, about: string, more: Record<string, string> = {}) => {
  as(who)
  return import("@/server/actions/it-assets").then((a) =>
    a.addAgreement(people[who].orgSlug, id(about), { assetName: "Laptop", agreementStartDate: "2026-01-01", returnDate: "2099-01-01", ...more })
  )
}
const takeHome = async (who: string, about: string, values: Record<string, string> = {}) => {
  as(who)
  const { saveRelatedForm } = await import("@/server/actions/related-forms")
  return saveRelatedForm(people[who].orgSlug, { employeeId: id(about), form: "assetTakeHome" }, { assetName: "Laptop", issueDate: "2026-12-01", purpose: "Work from home", ...values })
}
const result = (k: string, more: object = {}) => ({ employeeId: id(k), itemsChecked: 10, issuesFound: 2, score: 40, daysSinceLogin: 0 as number | null, actionDone: true, ...more })
const review = async (who: string, date: string, checks: ReturnType<typeof result>[]) => {
  as(who)
  return (await import("@/server/actions/it-assets")).addReview(people[who].orgSlug, date, checks)
}
const pages = () => import("@/server/it-assets")
const agreements = async (who: string, sp: Search = {}) => (await pages()).agreementsPage(as(who), readFilters("agreements", sp))
const passes = async (who: string, sp: Search = {}) => (await pages()).takeHomePage(as(who), readFilters("takeHome", sp))
const security = async (who: string, sp: Search = {}) => (await pages()).securityPage(as(who), readFilters("security", sp))
const names = (r: { rows: { person: { name: string } }[] }) => r.rows.map((x) => x.person.name.split(" ")[0]).sort()

describe.skipIf(!enabled)("IT and assets", () => {
  beforeAll(async () => {
    folder = await mkdtemp(path.join(tmpdir(), "hrms-assets-"))
    process.env.DOCUMENT_STORAGE = "local"
    process.env.DOCUMENT_LOCAL_DIR = folder
    const org = async (n: string) => db!.organization.create({ data: { name: n, slug: `${n}-${stamp}` } })
    const [a, b] = [await org("assets-a"), await org("assets-b")]
    const dept = await db!.department.create({ data: { orgId: a.id, name: "Design", code: "DES" } })
    await add("hr", a.id, a.slug, "HR_ADMIN")
    await add("boss", a.id, a.slug, "MANAGER")
    await add("lead", a.id, a.slug, "EMPLOYEE", "boss")
    await add("asha", a.id, a.slug, "EMPLOYEE", "lead", { companyName: "Valenta", departmentId: dept.id })
    await add("ravi", a.id, a.slug, "EMPLOYEE")
    await add("gone", a.id, a.slug, "EMPLOYEE", "boss", { status: "SEPARATED" })
    await add("stranger", b.id, b.slug, "HR_ADMIN")
  }, 60000)
  beforeEach(async () => {
    const orgId = { in: [people.hr.orgId, people.stranger.orgId] }
    await db!.employeeDocument.deleteMany({ where: { orgId } })
    await db!.employeeForm.deleteMany({ where: { orgId } })
    await db!.securityReview.deleteMany({ where: { orgId } })
  })
  afterAll(async () => {
    const orgId = { in: [people.hr.orgId, people.stranger.orgId] }
    for (const t of ["auditLog", "notification", "employeeDocument", "employeeForm", "securityReview", "employee", "department", "user"] as const)
      await (db![t] as unknown as { deleteMany: (a: object) => Promise<unknown> }).deleteMany({ where: { orgId } })
    await db!.organization.deleteMany({ where: { id: orgId } })
    await db!.$disconnect()
    await rm(folder, { recursive: true, force: true })
  })

  it("shows agreements only down the reporting line, also to HR", async () => {
    for (const k of ["boss", "lead", "asha", "ravi"]) expect((await agreement("hr", k)).ok).toBe(true)
    expect(names(await agreements("boss"))).toEqual(["asha", "boss", "lead"])
    expect(names(await agreements("boss", { showing: "team" }))).toEqual(["asha", "lead"])
    expect(names(await agreements("boss", { showing: "direct" }))).toEqual(["lead"])
    expect(names(await agreements("boss", { showing: "me" }))).toEqual(["boss"])
    expect(names(await agreements("asha"))).toEqual(["asha"])
    for (const showing of ["all", "everything"]) {
      expect(names(await agreements("asha", { showing }))).toEqual(["asha"])
      expect(names(await agreements("hr", { showing }))).toEqual([])
    }
    // The second lock, when somebody calls the server code with "all" directly
    const f = { ...readFilters("agreements", {}), showing: "all" as const }
    expect(names(await (await pages()).agreementsPage(as("asha"), f))).toEqual(["asha"])
    expect(names(await (await pages()).securityPage(as("asha"), f))).toEqual([])
  })

  it("only HR adds agreements, and HR hears when the row is not in their list", async () => {
    for (const who of ["asha", "boss", "stranger"]) expect((await agreement(who, "asha")).ok).toBe(false)
    expect(await db!.employeeForm.count({ where: { orgId: people.hr.orgId } })).toBe(0)
    expect((await agreement("hr", "asha")).message).toMatch(/not in your list/)
    expect((await agreement("hr", "hr")).message).toBe("Agreement added.")
    expect((await agreement("hr", "asha", { returnDate: "2025-01-01" })).ok).toBe(false)
  })

  it("counts active, ending, signed and missing agreements", async () => {
    const soon = new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10)
    await agreement("hr", "boss", { returnDate: soon })
    const { id: entry } = await agreement("hr", "lead")
    await agreement("hr", "asha", { agreementStartDate: "2020-01-01", returnDate: "2021-01-01" })
    const { addDocument } = await import("@/server/documents")
    await addDocument(as("hr"), id("lead"), "asset_agreement", { name: "signed.pdf", data: new TextEncoder().encode("%PDF-1.7 x") }, entry)
    const r = await agreements("boss")
    expect(r.figures).toEqual({ active: 2, ending: 1, signed: 1, missing: 1 }) // asha: only an old one
    expect(r.rows.find((x) => x.person.name.startsWith("asha"))?.state).toBe("Ended")
    expect((await agreements("boss", { showing: "me" })).figures).toEqual({ active: 1, ending: 1, signed: 0, missing: 0 })
    // Searching and dates change the list, but a person with an agreement outside the dates is not "missing"
    expect((await agreements("boss", { from: "2026-06-01" })).figures).toEqual({ active: 0, ending: 0, signed: 0, missing: 1 })
    expect(names(await agreements("boss", { q: "signed.pdf" }))).toEqual(["lead"])
  })

  it("lets the managers above open the signed agreement, and nothing else", async () => {
    const { id: entry } = await agreement("hr", "asha")
    const { addDocument, openDocument } = await import("@/server/documents")
    const data = new TextEncoder().encode("%PDF-1.7 x")
    await addDocument(as("hr"), id("asha"), "asset_agreement", { name: "a.pdf", data }, entry)
    await addDocument(as("hr"), id("asha"), "pan_card", { name: "b.pdf", data })
    const docs = await db!.employeeDocument.findMany({ where: { orgId: people.hr.orgId } })
    const doc = (type: string) => docs.find((d) => d.type === type)!.id
    const opens = async (who: string, type: string) => {
      const d = await openDocument(as(who), doc(type))
      await d?.body.cancel()
      return !!d
    }
    for (const who of ["hr", "asha", "lead", "boss"]) expect(await opens(who, "asset_agreement")).toBe(true)
    for (const who of ["ravi", "stranger"]) expect(await opens(who, "asset_agreement")).toBe(false)
    for (const who of ["lead", "boss", "ravi"]) expect(await opens(who, "pan_card")).toBe(false)
  })

  it("shows take-home passes to everyone of the same company", async () => {
    expect((await takeHome("asha", "asha")).message).toMatch(/Sent to HR/)
    expect((await takeHome("hr", "ravi", { assetName: "Headphones" })).message).toBe("Saved")
    expect((await takeHome("ravi", "asha")).ok).toBe(false)
    const r = await passes("ravi")
    expect(names(r)).toEqual(["asha", "ravi"])
    expect(r.rows.map((x) => [x.kind, x.raisedBy, x.waiting])).toEqual([["Headphones", "hr", false], ["Laptop", "Self", true]])
    expect(r.figures).toEqual({ total: 2, laptops: 1, headphones: 1, noDate: 0 })
    expect(names(await passes("ravi", { showing: "me" }))).toEqual(["ravi"])
    expect(names(await passes("boss", { showing: "team" }))).toEqual(["asha"])
    expect(names(await passes("stranger"))).toEqual([])
  })

  it("marks a missing date, and leaves out refused requests", async () => {
    const one = (status: "APPROVED" | "REJECTED" | "WITHDRAWN", values: object) => db!.employeeForm.create({ data: { orgId: people.hr.orgId, employeeId: id("asha"), form: "assetTakeHome", status, values } })
    await one("APPROVED", { assetName: "Laptop", issueDate: null, purpose: "Navy Day" })
    await one("REJECTED", { assetName: "Laptop", issueDate: "2026-12-01", purpose: "x" })
    await one("WITHDRAWN", { assetName: "Laptop", issueDate: "2026-12-01", purpose: "x" })
    const r = await passes("ravi")
    expect(r.figures).toEqual({ total: 1, laptops: 1, headphones: 0, noDate: 1 })
    expect(r.rows[0]).toMatchObject({ on: null, raisedBy: "Unknown" })
    expect((await passes("ravi", { from: "2026-01-01" })).total).toBe(0)
    expect((await passes("ravi", { q: "navy missing" })).total).toBe(1)
  })

  it("applies every filter", async () => {
    for (const k of ["asha", "ravi", "gone", "lead"]) await takeHome("hr", k, { issueDate: k === "ravi" ? "2026-11-05" : "2026-12-05" })
    const n = async (sp: Search) => names(await passes("ravi", sp))
    expect(await n({})).toEqual(["asha", "lead", "ravi"])
    expect(await n({ status: "exited" })).toEqual(["gone"])
    expect(await n({ status: "all" })).toEqual(["asha", "gone", "lead", "ravi"])
    expect(await n({ manager: id("boss") })).toEqual(["asha", "lead"])
    expect(await n({ company: "Valenta" })).toEqual(["asha"])
    expect(await n({ department: "Design" })).toEqual(["asha"])
    expect(await n({ location: "Nowhere" })).toEqual([])
    expect(await n({ employee: "RAV" })).toEqual(["ravi"])
    expect(await n({ from: "2026-12-01", to: "2026-12-31" })).toEqual(["asha", "lead"])
    expect(await n({ q: `lead-${stamp}` })).toEqual(["lead"])
    // "All reportees of" never opens what "Showing" keeps closed
    await agreement("hr", "asha")
    expect(names(await agreements("ravi", { manager: id("boss") }))).toEqual([])
    const { lists } = await passes("ravi", { manager: id("boss") })
    expect(lists).toMatchObject({ companies: ["Valenta"], departments: ["Design"], manager: { name: "boss Test" } })
  })

  it("keeps security reviews by date", async () => {
    expect((await review("hr", "2026-07-13", [result("asha", { score: 20 }), result("ravi")])).message).toMatch(/2 added.*2 of them are not in your list/)
    expect((await review("hr", "2026-08-14", [result("asha", { issuesFound: 9, daysSinceLogin: 231 }), result("lead", { score: 61, daysSinceLogin: null })])).ok).toBe(true)
    const r = await security("boss")
    // Every result, newest review first, each with its own date and who ran it
    expect(r.rows.map((x) => [x.person.name.split(" ")[0], x.reviewDate, x.reviewBy])).toEqual([
      ["asha", "2026-08-14", "hr"], ["lead", "2026-08-14", "hr"], ["asha", "2026-07-13", "hr"],
    ])
    // The figures count each person once, with the newest result
    expect(r.figures).toEqual({ people: 2, issues: 11, average: 51, inactive: 1 })
    const old = await security("boss", { to: "2026-07-31" })
    expect(names(old)).toEqual(["asha"]) // ravi does not report to boss
    expect(old.figures.average).toBe(20)
    expect((await security("ravi")).rows.map((x) => x.reviewDate)).toEqual(["2026-07-13"])
    expect((await security("stranger")).rows).toEqual([])
    // The same person and date again: the new results
    expect((await review("hr", "2026-08-14", [result("asha", { score: 90 })])).message).toMatch(/1 updated/)
    expect((await security("asha")).rows).toMatchObject([{ score: 90 }, { score: 20 }])
    expect(await db!.securityCheck.count({ where: { orgId: people.hr.orgId } })).toBe(4)
  })

  it("keeps everything when two HR users save the same new date at the same moment", async () => {
    const orgId = people.hr.orgId
    for (let i = 1; i <= 9; i++) {
      const date = `2026-05-0${i}`
      const both = await Promise.all([
        review("hr", date, [result("asha", { score: 10 }), result("lead", { score: 10 }), result("ravi")]),
        review("hr", date, [result("lead", { score: 20 }), result("asha", { score: 20 }), result("boss")]), // two of the same people, in another order
      ])
      expect(both.map((r) => r.ok), both.map((r) => r.message).join(" | ")).toEqual([true, true])
      const [saved, ...more] = await db!.securityReview.findMany({ where: { orgId, date: new Date(date) }, include: { checks: true } })
      expect(more).toEqual([])
      expect(saved.checks.map((c) => c.employeeId).sort()).toEqual([id("asha"), id("boss"), id("lead"), id("ravi")].sort())
      const score = (k: string) => saved.checks.find((c) => c.employeeId === id(k))!.score
      expect(score("asha")).toBe(score("lead")) // both from the save that came last
      expect(both.map((r) => /2 updated/.test(r.message!)).sort()).toEqual([false, true]) // each one is told what it really did
    }
  })

  it("refuses wrong reviews", async () => {
    for (const who of ["boss", "asha"]) expect((await review(who, "2026-08-14", [result("asha")])).ok).toBe(false)
    expect((await review("stranger", "2026-08-14", [result("asha")])).ok).toBe(false)
    expect((await review("hr", "2999-01-01", [result("asha")])).message).toMatch(/future/)
    expect((await review("hr", "2026-08-14", [result("asha"), result("asha")])).message).toMatch(/twice/)
    for (const bad of [{ score: 101 }, { score: -1 }, { issuesFound: 1.5 }, { itemsChecked: NaN }]) expect((await review("hr", "2026-08-14", [result("asha", bad)])).ok).toBe(false)
    expect((await review("hr", "2026-08-14", [])).ok).toBe(false)
    expect(await db!.securityReview.count({ where: { orgId: { in: [people.hr.orgId, people.stranger.orgId] } } })).toBe(0)
  })
})
