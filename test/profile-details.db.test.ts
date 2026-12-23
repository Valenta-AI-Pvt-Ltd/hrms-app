// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { PrismaClient, type Role } from "@prisma/client"
import type { Actor } from "@/lib/access"
import type { EditValues } from "@/components/people/edit-employee-form"

const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = enabled ? new PrismaClient({ datasourceUrl: url }) : null

const session = vi.hoisted(() => ({ actor: null as unknown }))
vi.mock("@/lib/access", () => ({
  requireActor: async (slug: string, roles?: string[]) => {
    const a = session.actor as Actor
    if (slug !== a.orgSlug) throw new Error("Not found")
    if (roles && !roles.includes(a.role)) throw new Error("Not allowed")
    return a
  },
}))
vi.mock("@/lib/rate-limit", () => ({ allowCall: () => true, clientIp: async () => "unknown" }))
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))

const stamp = Date.now()
const people: Record<string, Actor & { employeeId: string }> = {}
async function add(k: string, orgId: string, orgSlug: string, role: Role) {
  const u = await db!.user.create({ data: { orgId, email: `${k}-${stamp}@example.test`, name: k, role } })
  const e = await db!.employee.create({ data: { orgId, userId: u.id, employeeCode: `${k}-${stamp}`, firstName: k, lastName: "Test" } })
  people[k] = { userId: u.id, orgId, orgSlug, role, employeeId: e.id }
}
const base = (k: string): EditValues => ({
  firstName: k, lastName: "Test", employeeCode: `${k}-${stamp}`, employmentType: "FULL_TIME",
  designation: "", grade: "", gender: "", departmentId: "", locationId: "", managerId: "", joinDate: "", dateOfBirth: "",
  phone: "", personalEmail: "", maritalStatus: "", employeeRole: "", companyName: "", workMode: "", workLocation: "",
  shiftTimings: "", serviceLine: "", serviceRegion: "", aboutMe: "",
})
const save = async (as: string, about: string, more: object) => {
  session.actor = people[as]
  const { updateEmployee } = await import("@/server/actions/employee-edit")
  return updateEmployee(people[as].orgSlug, people[about].employeeId, { ...base(about), ...more })
}
const mine = async (as: string, profile: object) => {
  session.actor = people[as]
  const { updateMyDetails } = await import("@/server/actions/employee-edit")
  return updateMyDetails(people[as].orgSlug, { phone: "", personalEmail: "", aboutMe: "", profile })
}
const stored = (k: string) => db!.employeeProfile.findUnique({ where: { employeeId: people[k].employeeId } })
const lastLog = () => db!.auditLog.findFirst({ where: { orgId: people.hr.orgId }, orderBy: { createdAt: "desc" } })

describe.skipIf(!enabled)("profile details", () => {
  beforeAll(async () => {
    for (const o of ["one", "two"]) {
      const org = await db!.organization.create({ data: { name: o, slug: `vitest-details-${o}-${stamp}` } })
      if (o === "one") {
        await add("hr", org.id, org.slug, "HR_ADMIN")
        await add("asha", org.id, org.slug, "EMPLOYEE")
        await add("boss", org.id, org.slug, "MANAGER")
      } else await add("otherhr", org.id, org.slug, "HR_ADMIN")
    }
  })
  beforeEach(async () => {
    const where = { orgId: people.hr.orgId }
    await db!.auditLog.deleteMany({ where })
    await db!.employeeProfile.deleteMany({ where })
    await db!.employeeEducation.deleteMany({ where })
    await db!.employeeWorkExperience.deleteMany({ where })
  })
  afterAll(async () => {
    const orgs = await db!.organization.findMany({ where: { slug: { startsWith: "vitest-details-", endsWith: String(stamp) } } })
    const where = { orgId: { in: orgs.map((o) => o.id) } }
    await db!.auditLog.deleteMany({ where })
    await db!.employee.deleteMany({ where })
    await db!.user.deleteMany({ where })
    await db!.organization.deleteMany({ where: { id: { in: orgs.map((o) => o.id) } } })
    await db!.$disconnect()
  })

  it("HR saves details; the log has no personal values", async () => {
    const r = await save("hr", "asha", { profile: { passportNumber: "Z1234567", noticePeriod: "60 days", pipStartDate: "2026-01-05", buddyId: people.boss.employeeId } })
    expect(r).toEqual({ ok: true, message: "Saved" })
    expect(await stored("asha")).toMatchObject({ passportNumber: "Z1234567", noticePeriod: "60 days", pipStartDate: new Date("2026-01-05"), buddyId: people.boss.employeeId })
    const log = await lastLog()
    expect(log?.after).toMatchObject({ noticePeriod: "60 days" })
    expect((log?.after as { details: string[] }).details).toContain("passportNumber")
    expect(JSON.stringify(log)).not.toContain("Z1234567")
    // saving the same again writes nothing
    expect((await save("hr", "asha", { profile: { noticePeriod: "60 days" } })).message).toBe("Nothing was changed")
  })

  it("an employee changes only their own allowed details", async () => {
    const r = await mine("asha", { currentAddress: "12 Park Road", technicalSkills: "SQL", passportNumber: "HACK", pipStartDate: "2026-01-01" })
    expect(r.ok).toBe(true)
    expect(await stored("asha")).toMatchObject({ currentAddress: "12 Park Road", technicalSkills: "SQL", passportNumber: null, pipStartDate: null })
    expect(JSON.stringify(await lastLog())).not.toContain("Park Road")
  })

  it("managers, employees and other companies cannot use the HR save", async () => {
    for (const who of ["boss", "asha"]) expect((await save(who, "asha", { profile: { noticePeriod: "1" } })).ok).toBe(false)
    expect((await save("otherhr", "asha", { profile: { noticePeriod: "1" } })).ok).toBe(false)
    expect((await save("hr", "asha", { profile: { buddyId: people.otherhr.employeeId } })).message).toBe("Choose a buddy from the list")
    expect(await stored("asha")).toBeNull()
  })

  it("adds, changes and removes rows, and leaves unsent rows alone", async () => {
    const rows = () => db!.employeeEducation.findMany({ where: { employeeId: people.asha.employeeId }, orderBy: { school: "asc" } })
    const edit = (rowsIn: object[], removed: string[] = []) => save("hr", "asha", { lists: { education: { rows: rowsIn, removed } } })
    await edit([{ school: "A", completionDate: "2015-05-01" }, { school: "B" }, { school: "C" }])
    const [a, b] = await rows()
    expect(a.completionDate).toEqual(new Date("2015-05-01"))
    await edit([{ id: a.id, school: "A2" }], [b.id]) // C was added by somebody else after this form was opened
    expect((await rows()).map((r) => r.school)).toEqual(["A2", "C"])
    expect((await edit([{ id: b.id, school: "B2" }])).message).toMatch(/somebody removed/)
  })

  it("saves several roles at one company, with the company's title and dates from them", async () => {
    const roles = JSON.stringify([
      { jobTitle: "Manager", fromDate: "2022-01-01", toDate: "", description: "Leads a team of six" },
      { jobTitle: "Developer", fromDate: "2020-01-01", toDate: "2021-12-31", description: "" },
    ])
    expect((await save("hr", "asha", { lists: { workExperience: { rows: [{ companyName: "Valenta", roles }], removed: [] } } })).ok).toBe(true)
    const row = await db!.employeeWorkExperience.findFirstOrThrow({ where: { employeeId: people.asha.employeeId } })
    expect((row.roles as { jobTitle: string }[]).map((r) => r.jobTitle)).toEqual(["Developer", "Manager"]) // career order
    expect([row.jobTitle, row.fromDate, row.toDate]).toEqual(["Manager", new Date("2020-01-01"), null])

    // Opening the form and saving it again without touching anything changes nothing
    const { listRows } = await import("@/server/profile-details")
    const asShown = await listRows(db!, people.hr.orgId, people.asha.employeeId, "workExperience")
    await db!.auditLog.deleteMany({ where: { orgId: people.hr.orgId } })
    await save("hr", "asha", { lists: { workExperience: { rows: asShown, removed: [] } } })
    expect(await db!.auditLog.count({ where: { orgId: people.hr.orgId } })).toBe(0)

    // A wrong role is refused with its place named, and nothing is saved
    const bad = JSON.stringify([{ jobTitle: "Dev", fromDate: "2022-05-01", toDate: "2022-01-01" }])
    const r = await save("hr", "asha", { lists: { workExperience: { rows: [{ id: row.id, companyName: "Valenta", roles: bad }], removed: [] } } })
    expect(r.ok).toBe(false)
    expect(r.message).toMatch(/row 1: Role 1/)
  })

  it("a problem in one part saves nothing at all", async () => {
    const r = await save("hr", "asha", { designation: "Changed", profile: { noticePeriod: "30 days" }, lists: { education: { rows: [{ degree: "BSc" }], removed: [] } } })
    expect(r.message).toBe("Education, row 1: School name is required")
    expect(await stored("asha")).toBeNull()
    expect((await db!.employee.findUnique({ where: { id: people.asha.employeeId } }))?.designation).toBeNull()
  })

  it("cannot touch another person's row", async () => {
    await save("hr", "boss", { lists: { education: { rows: [{ school: "Boss school" }], removed: [] } } })
    const row = await db!.employeeEducation.findFirstOrThrow({ where: { employeeId: people.boss.employeeId } })
    expect((await save("hr", "asha", { lists: { education: { rows: [{ id: row.id, school: "X" }], removed: [] } } })).ok).toBe(false)
    await save("hr", "asha", { lists: { education: { rows: [], removed: [row.id] } } })
    expect(await db!.employeeEducation.count({ where: { id: row.id } })).toBe(1)
  })
})
