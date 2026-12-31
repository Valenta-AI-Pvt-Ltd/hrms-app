// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
// The legal rules in the database: the same as in the code, and used only after a check.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { PrismaClient } from "@prisma/client"
import { READ_ON, RULE_DATA } from "@/lib/payroll/rule-data"

const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = (enabled ? (new PrismaClient({ datasourceUrl: url }) as unknown) : null) as PrismaClient

const state = vi.hoisted(() => ({ actor: null as unknown }))
vi.mock("@/lib/access", () => ({ requireActor: async () => state.actor, isAuthError: () => false, isServiceError: () => false }))
vi.mock("@/lib/rate-limit", () => ({ allowCall: () => true, clientIp: async () => "unknown" }))
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))

const stamp = Date.now()
const slugs = [`vitest-rules-${stamp}`, `vitest-rules-b-${stamp}`]
const orgs: string[] = []
const as = async (n: number, role: "SUPER_ADMIN" | "HR_ADMIN") => {
  const user = await db.user.findFirstOrThrow({ where: { orgId: orgs[n], role } })
  state.actor = { userId: user.id, orgId: orgs[n], orgSlug: slugs[n], role, employeeId: null }
}
const confirm = async (input: unknown) => (await import("@/server/actions/payroll/rules")).confirmPayrollRule(slugs[0], input)
const rows = async (n: number) => {
  const { withPayroll } = await import("@/server/payroll/db"), { ruleRows } = await import("@/server/payroll/rules")
  return withPayroll(orgs[n], (tx) => ruleRows(tx, orgs[n]))
}

describe.skipIf(!enabled)("Legal rules", () => {
  beforeAll(async () => {
    for (const slug of slugs) {
      const org = await db.organization.create({ data: { name: "rules", slug } })
      orgs.push(org.id)
      for (const role of ["SUPER_ADMIN", "HR_ADMIN"] as const) await db.user.create({ data: { orgId: org.id, email: `${role}-${slug}@example.test`, name: role, role } })
    }
  })
  afterAll(() => db.$disconnect())

  it("are the same in the migration and in the code", async () => {
    const saved = (await rows(0)).filter((r) => !r.code.startsWith("T-")) // made by payroll-schema.db.test.ts
      .map((r) => ({ id: r.id, code: r.code, state: r.state, from: r.from, to: r.to, value: r.value })).sort((a, b) => a.id.localeCompare(b.id))
    const code = RULE_DATA.map((r) => ({ id: r.id, code: r.code, state: r.state, from: r.from, to: r.to, value: r.value })).sort((a, b) => a.id.localeCompare(b.id))
    expect(saved).toEqual(code)
    for (const r of RULE_DATA) {
      expect(await db.statutoryRule.findUniqueOrThrow({ where: { id: r.id } })).toMatchObject({ sourceName: r.sourceName, sourceUrl: r.sourceUrl, official: r.official, readOn: new Date(`${READ_ON}T00:00:00Z`) })
    }
  })

  it("are confirmed by a Super Admin, once, and only for the own company", async () => {
    const input = { ruleId: "PT:MH:2023-04-01", checkedBy: "Test Adviser", note: "Checked" }
    expect((await rows(0)).every((r) => !r.checked)).toBe(true)
    await as(0, "HR_ADMIN")
    expect((await confirm(input)).ok).toBe(false)
    await as(0, "SUPER_ADMIN")
    expect(await confirm({ ...input, checkedBy: " " })).toMatchObject({ ok: false, fieldErrors: { checkedBy: "Enter the name of the payroll adviser" } })
    expect(await confirm({ ...input, ruleId: "none" })).toMatchObject({ ok: false, message: "Not found" })
    const both = await Promise.all([confirm(input), confirm(input)])
    expect(both.map((r) => r.message).sort()).toEqual(["Rule confirmed", "This rule is already confirmed"])
    expect((await rows(0)).filter((r) => r.checked).map((r) => r.id)).toEqual([input.ruleId])
    expect((await rows(1)).some((r) => r.checked)).toBe(false)
    expect(await db.auditLog.findMany({ where: { orgId: orgs[0], action: "payroll.checkRule" } })).toMatchObject([{ entityId: input.ruleId, after: { checkedBy: "Test Adviser", official: true } }])
  })

  it("can be listed with their check, by date", async () => {
    await as(0, "HR_ADMIN")
    const { payrollRead } = await import("@/server/payroll/guard"), { listRules } = await import("@/server/payroll/rules")
    const list = (f: Parameters<typeof listRules>[1]) => payrollRead(slugs[0], "listRules", (c) => listRules(c, f))
    expect((await list({ code: "EPF" })).map((r) => r.id)).toEqual(["EPF:2026-09-17", "EPF:2026-04-01"])
    expect((await list({ code: "EPF", onDate: "2026-09-16" })).map((r) => r.id)).toEqual(["EPF:2026-04-01"])
    expect((await list({ state: "MH" }))[0]).toMatchObject({ id: "PT:MH:2023-04-01", check: { checkedBy: "Test Adviser", note: "Checked" } })
  })
})
