// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database,
// because the chat tools use the app's own database client.
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { PrismaClient } from "@prisma/client"

const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = enabled ? new PrismaClient({ datasourceUrl: url }) : null
const slug = "vitest-holidays-" + Date.now()
let orgId = ""
let userId = ""

describe.skipIf(!enabled)("get_holidays chat tool", () => {
  beforeAll(async () => {
    const org = await db!.organization.create({ data: { name: "Vitest holidays", slug } })
    orgId = org.id
    const [pune, delhi] = await Promise.all([
      db!.location.create({ data: { orgId, name: "Pune", city: "Pune" } }),
      db!.location.create({ data: { orgId, name: "Delhi", city: "Delhi" } }),
    ])
    const u = await db!.user.create({ data: { orgId, email: "e-" + slug + "@example.test", role: "EMPLOYEE" } })
    userId = u.id
    await db!.employee.create({
      data: { orgId, userId, employeeCode: "H1", firstName: "Ho", lastName: "Li", joinDate: new Date("2025-01-01"), locationId: pune.id },
    })
    await db!.holiday.createMany({
      data: [
        { orgId, date: new Date("2027-01-26"), name: "Republic Day" },
        { orgId, date: new Date("2027-02-10"), name: "Pune Day", locationId: pune.id },
        { orgId, date: new Date("2027-02-11"), name: "Delhi Day", locationId: delhi.id },
        { orgId, date: new Date("2027-03-01"), name: "Year End" },
      ],
    })
  })

  afterAll(async () => {
    if (orgId) {
      await db!.holiday.deleteMany({ where: { orgId } })
      await db!.employee.deleteMany({ where: { orgId } })
      await db!.user.deleteMany({ where: { orgId } })
      await db!.location.deleteMany({ where: { orgId } })
      await db!.organization.delete({ where: { id: orgId } })
    }
    await db!.$disconnect()
  })

  it("lists holidays in a range with who they apply to", async () => {
    const { executeTool } = await import("@/lib/agent/tools")
    const r = (await executeTool("get_holidays", { from: "2027-01-01", to: "2027-12-31" }, orgId, userId, "EMPLOYEE")) as {
      weekendDays: string[]
      holidays: { name: string; weekday: string; appliesTo: string; appliesToYou: boolean }[]
    }
    expect(r.weekendDays).toEqual(["Saturday", "Sunday"])
    const by = Object.fromEntries(r.holidays.map((h) => [h.name, h]))
    expect(by["Republic Day"]).toMatchObject({ weekday: "Tuesday", appliesTo: "everyone", appliesToYou: true })
    expect(by["Pune Day"]).toMatchObject({ appliesTo: "Pune only", appliesToYou: true })
    expect(by["Delhi Day"]).toMatchObject({ appliesTo: "Delhi only", appliesToYou: false })
    expect(by["Year End"]).toMatchObject({ appliesTo: "everyone", appliesToYou: true })
  })

  it("ignores a holiday from another workspace and bad dates", async () => {
    const { executeTool } = await import("@/lib/agent/tools")
    const r = (await executeTool("get_holidays", { from: "nonsense", to: "2027-01-01" }, "no-such-org", userId, "EMPLOYEE")) as {
      holidays: unknown[]
    }
    expect(r.holidays).toEqual([])
  })
})
