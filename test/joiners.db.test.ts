// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { PrismaClient, type Role } from "@prisma/client"
import type { Actor } from "@/lib/access"

const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = (enabled ? (new PrismaClient({ datasourceUrl: url }) as unknown) : null) as PrismaClient

const session = vi.hoisted(() => ({ actor: null as unknown }))
vi.mock("@/lib/access", () => {
  class AuthError extends Error { name = "AuthError" }
  return {
    AuthError, isAuthError: (e: unknown) => e instanceof AuthError, isServiceError: () => false,
    requireActor: async (slug?: string, roles?: string[]) => {
      const a = session.actor as Actor | null
      if (!a || (slug && slug !== a.orgSlug) || (roles && !roles.includes(a.role))) throw new AuthError("Not allowed")
      return a
    },
  }
})
vi.mock("@/lib/rate-limit", () => ({ allowCall: () => true, clientIp: async () => "unknown" }))
vi.mock("@/lib/mail", () => ({ mailIsOn: () => false, devLogOn: () => false, sendMail: async () => ({ ok: true }), esc: (s: string) => s }))
vi.mock("@/lib/preferences", () => ({ getDisplay: async () => ({ day: (d: unknown) => String(d), on: (d: unknown) => String(d) }) }))
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))

const stamp = Date.now()
const people: Record<string, Actor> = {}
async function add(k: string, orgId: string, orgSlug: string, role: Role) {
  const u = await db.user.create({ data: { orgId, email: `${k}-jn-${stamp}@example.test`, name: `${k} Test`, role, isActive: true } })
  const e = await db.employee.create({ data: { orgId, userId: u.id, employeeCode: `${k}-${stamp}`, firstName: k, lastName: "Test" } })
  people[k] = { userId: u.id, orgId, orgSlug, role, employeeId: e.id }
}
const as = (k: string) => (session.actor = people[k]) as Actor
const srv = () => import("@/server/joiners")

let managerId = ""

describe.skipIf(!enabled)("Onboarding: candidates, verify and convert", () => {
  beforeAll(async () => {
    const org = (n: string) => db.organization.create({ data: { name: n, slug: `${n}-${stamp}` } })
    const [a, b] = [await org("jn-a"), await org("jn-b")]
    await add("hr", a.id, a.slug, "HR_ADMIN")
    await add("exec", a.id, a.slug, "HR_MANAGER")
    await add("mgr", a.id, a.slug, "MANAGER")
    await add("emp", a.id, a.slug, "EMPLOYEE")
    await add("stranger", b.id, b.slug, "HR_ADMIN")
    managerId = people.mgr.employeeId!
  }, 60000)

  beforeEach(async () => {
    const orgId = { in: [people.hr.orgId, people.stranger.orgId] }
    await db.joinerDocument.deleteMany({ where: { orgId } })
    await db.joiner.deleteMany({ where: { orgId } })
  })

  afterAll(async () => { if (enabled) await db.$disconnect() })

  const sampleAdd = { firstName: "Asha", lastName: "Rao", personalEmail: `asha-${stamp}@gmail.test`, reportingManagerId: managerId, designation: "Analyst", joiningDate: "2027-02-01", location: "Bengaluru" }

  it("adds a candidate and starts at INVITE_NOT_SENT", async () => {
    const m = await srv()
    const r = await m.addJoiner(as("hr"), { ...sampleAdd, reportingManagerId: managerId }, false)
    const j = await db.joiner.findUnique({ where: { id: r.id } })
    expect(j?.stage).toBe("INVITE_NOT_SENT")
    expect(j?.reportingManagerName).toContain("mgr")
  })

  it("refuses an unknown reporting manager", async () => {
    const m = await srv()
    await expect(m.addJoiner(as("hr"), { ...sampleAdd, reportingManagerId: "nope" }, false)).rejects.toThrow()
  })

  it("sending the link moves INVITE_NOT_SENT to INVITED and sets a 7-day token", async () => {
    const m = await srv()
    const { id } = await m.addJoiner(as("hr"), { ...sampleAdd, reportingManagerId: managerId }, false)
    await m.issueLink(as("hr"), id, false)
    const j = await db.joiner.findUnique({ where: { id } })
    expect(j?.stage).toBe("INVITED")
    expect(j?.token).toBeTruthy()
    expect(j!.tokenExpiry!.getTime()).toBeGreaterThan(Date.now())
  })

  it("an employee cannot see the pipeline", async () => {
    const m = await srv()
    await expect(m.joinerPipeline(as("emp"), { q: "", stage: [], from: "", to: "", page: 1, size: 50 })).rejects.toThrow()
  })

  it("each company sees only its own candidates", async () => {
    const m = await srv()
    await m.addJoiner(as("hr"), { ...sampleAdd, reportingManagerId: managerId }, false)
    const mine = await m.joinerPipeline(as("hr"), { q: "", stage: [], from: "", to: "", page: 1, size: 50 })
    const theirs = await m.joinerPipeline(as("stranger"), { q: "", stage: [], from: "", to: "", page: 1, size: 50 })
    expect(mine.total).toBe(1)
    expect(theirs.total).toBe(0)
  })

  async function submitted(slots: string[], personalEmail = sampleAdd.personalEmail) {
    const m = await srv()
    const { id } = await m.addJoiner(as("hr"), { ...sampleAdd, personalEmail, reportingManagerId: managerId }, false)
    await db.joiner.update({ where: { id }, data: { stage: "SUBMITTED", submittedAt: new Date() } })
    for (const slot of slots) await db.joinerDocument.create({ data: { orgId: people.hr.orgId, joinerId: id, slot, name: `${slot}.pdf`, fileUrl: `local:${slot}`, status: "PENDING" } })
    return id
  }

  const REQUIRED = ["resume", "offer", "relieving", "degree", "aadhaar", "pan", "photo", "payslip_1", "payslip_2", "payslip_3"]

  it("cannot convert until every required document is verified", async () => {
    const m = await srv()
    const id = await submitted(REQUIRED)
    await expect(m.convertJoiner(as("hr"), id, null)).rejects.toThrow()
    for (const slot of REQUIRED) await m.decideDoc(as("hr"), id, slot, "verify", "")
    const review = await m.reviewData(as("hr"), id)
    expect(review.canConvert).toBe(true)
    const msg = await m.convertJoiner(as("hr"), id, null)
    expect(msg).toContain("employee #")
    const j = await db.joiner.findUnique({ where: { id } })
    expect(j?.stage).toBe("CONVERTED")
    expect(j?.convertedEmployeeId).toBeTruthy()
    const emp = await db.employee.findUnique({ where: { id: j!.convertedEmployeeId! } })
    expect(emp?.personalEmail).toBe(sampleAdd.personalEmail)
  })

  it("a candidate's roles at one company carry over to the new employee's profile", async () => {
    const m = await srv()
    const id = await submitted(REQUIRED, `roles-${Date.now()}@example.test`) // another candidate was already converted with the sample email
    await db.joinerExperience.create({
      data: {
        joinerId: id, company: "Valenta", jobTitle: "Manager", current: "current", fromDate: "2020-01", toDate: null, order: 0,
        roles: [
          { jobTitle: "Developer", fromDate: "2020-01", toDate: "2021-12", description: "Web apps" },
          { jobTitle: "Manager", fromDate: "2022-01", toDate: null, description: null },
        ],
      },
    })
    const review = await m.reviewData(as("hr"), id)
    expect(review.entered.experience[0].roles.map((r) => r.jobTitle)).toEqual(["Developer", "Manager"])

    for (const slot of REQUIRED) await m.decideDoc(as("hr"), id, slot, "verify", "")
    await m.convertJoiner(as("hr"), id, null)
    const j = await db.joiner.findUniqueOrThrow({ where: { id } })
    const job = await db.employeeWorkExperience.findFirstOrThrow({ where: { employeeId: j.convertedEmployeeId! } })
    expect(job.companyName).toBe("Valenta")
    // Months become days: a role starts on the first and ends on the last day of its month
    expect(job.roles).toEqual([
      { jobTitle: "Developer", fromDate: "2020-01-01", toDate: "2021-12-31", description: "Web apps" },
      { jobTitle: "Manager", fromDate: "2022-01-01", toDate: null, description: null },
    ])
    expect([job.jobTitle, job.fromDate, job.toDate]).toEqual(["Manager", new Date("2020-01-01"), null])
  })

  it("verifying the last required document moves a submitted candidate to READY", async () => {
    const m = await srv()
    const id = await submitted(REQUIRED)
    for (const slot of REQUIRED) await m.decideDoc(as("hr"), id, slot, "verify", "")
    const j = await db.joiner.findUnique({ where: { id } })
    expect(j?.stage).toBe("READY")
  })

  it("rejecting a document reopens the form (CHANGES_REQUESTED) and records the note", async () => {
    const m = await srv()
    const id = await submitted(REQUIRED)
    for (const slot of REQUIRED) await m.decideDoc(as("hr"), id, slot, "verify", "")
    await m.decideDoc(as("hr"), id, "pan", "reject", "Blurred")
    const j = await db.joiner.findUnique({ where: { id } })
    expect(j?.stage).toBe("CHANGES_REQUESTED") // so the candidate can re-upload
    const doc = await db.joinerDocument.findFirst({ where: { joinerId: id, slot: "pan" } })
    expect(doc?.status).toBe("REJECTED")
    expect(doc?.rejectionNote).toBe("Blurred")
  })

  it("will not convert a candidate while changes are requested", async () => {
    const m = await srv()
    const id = await submitted(REQUIRED)
    for (const slot of REQUIRED) await m.decideDoc(as("hr"), id, slot, "verify", "") // now READY
    await m.decideDoc(as("hr"), id, "pan", "reject", "Blurred") // back to CHANGES_REQUESTED
    await expect(m.convertJoiner(as("hr"), id, null)).rejects.toThrow()
  })

  it("an HR executive does not see payslip documents in the review", async () => {
    const m = await srv()
    const id = await submitted(REQUIRED)
    const review = await m.reviewData(as("exec"), id)
    expect(review.docs.find((d) => d.slot === "payslip_1")).toBeUndefined()
    expect(review.seesPayslips).toBe(false)
  })

  it("requesting changes reopens the form for the candidate", async () => {
    const m = await srv()
    const id = await submitted(REQUIRED)
    await m.requestChanges(as("hr"), id, "Fix the address")
    const j = await db.joiner.findUnique({ where: { id } })
    expect(j?.stage).toBe("CHANGES_REQUESTED")
    expect(j?.changesNote).toBe("Fix the address")
  })

  it("only the super admin can save the access table", async () => {
    const m = await srv()
    await expect(m.saveAccess(as("hr"), { "Add a candidate": { hr_manager: true } })).rejects.toThrow()
  })
})
