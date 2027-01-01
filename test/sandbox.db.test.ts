// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { PrismaClient, type Role } from "@prisma/client"
import { orgToday } from "@/lib/dates"
import type { ShownChange } from "@/lib/sandbox"

const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = (enabled ? (new PrismaClient({ datasourceUrl: url }) as unknown) : null) as PrismaClient

// Everything that would really leave the app lands here. A sandbox must never add to it.
const sent = vi.hoisted(() => ({ mails: [] as { to: string }[] }))
vi.mock("@/lib/mail", () => ({ mailIsOn: () => true, devLogOn: () => false, esc: (s: string) => s, sendMail: async (m: { to: string }) => { sent.mails.push(m); return "sent" } }))
vi.mock("@/lib/rate-limit", () => ({ allowCall: () => true, isBlocked: () => false, recordFailure: () => {}, clearFailures: () => {}, ipFrom: () => "203.0.113.7", clientIp: async () => "unknown" }))
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))
vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), cache: <T,>(f: T) => f }))

// The real lib/auth.ts and lib/access.ts, with the browser's cookie kept here
type Token = Record<string, unknown>
type Provider = { id?: string; authorize: (c: Record<string, unknown>, r?: unknown) => Promise<Token | null> }
type Config = { providers: Provider[]; callbacks: { jwt: (p: { token: Token; user?: unknown }) => Promise<Token | null>; session: (p: { session: { user: Token }; token: Token }) => Promise<{ user: Token }> } }
const browser = vi.hoisted(() => ({ token: null as Record<string, unknown> | null, config: null as unknown }))
vi.mock("next-auth/providers/credentials", () => ({ default: (c: unknown) => c }))
vi.mock("next-auth", () => ({
  default: (config: Config) => {
    browser.config = config
    return {
      handlers: {}, signOut: () => {},
      auth: async () => browser.token && config.callbacks.session({ session: { user: {} }, token: browser.token }),
      signIn: async (id: string, options: Record<string, unknown>) => {
        const user = await config.providers.find((p) => p.id === id)!.authorize(options)
        if (!user) throw new Error("CredentialsSignin")
        browser.token = await config.callbacks.jwt({ token: { sub: user.id }, user })
      },
    }
  },
}))

const stamp = Date.now()
const slug = `vitest-sbx-${stamp}`
let orgId = ""
const users: Record<string, string> = {}
const ids: Record<string, string> = {}

const actions = () => import("@/server/actions/sandbox")
const access = () => import("@/lib/access")
/** A signed-in browser for one of the real people. */
async function signedInAs(k: string) {
  await import("@/lib/auth")
  const u = await db.user.findUniqueOrThrow({ where: { id: users[k] } })
  browser.token = await (browser.config as Config).callbacks.jwt({ token: { sub: u.id }, user: u })
}
const box = () => db.sandbox.findUniqueOrThrow({ where: { activeKey: orgId } })
const copy = async () => db.organization.findUniqueOrThrow({ where: { id: (await box()).copyOrgId! } })
/** Goes into the sandbox and returns its address name. */
async function enter(k = "owner") {
  await signedInAs(k)
  const r = await (await actions()).enterSandboxAction(slug)
  expect(r).toMatchObject({ ok: true })
  return r.data!.split("/")[1]
}
const inCopy = async (type: string, productionId: string) => (await db.sandboxItem.findFirstOrThrow({ where: { sandboxId: (await box()).id, type, productionId } })).sandboxItemId
async function page() {
  const actor = await (await access()).requireActor(slug)
  return (await import("@/server/sandbox/compare")).comparisonPage(actor)
}
const pick = (list: ShownChange[], ...names: string[]) => names.map((n) => {
  const c = list.find((x) => x.name.startsWith(n))
  if (!c) throw new Error(`no change called ${n}: ${list.map((x) => x.name).join(", ")}`)
  return { key: c.key, rev: c.rev }
})
const publish = async (chosen: { key: string; rev: string }[], applyAllowances = false) => (await actions()).publishAction(slug, { chosen, note: "", applyAllowances })
/** Every row of every table that belongs to the real company, except the sandbox's own records. */
async function everythingInProduction(): Promise<string> {
  const tables = await db.$queryRaw<{ t: string }[]>`select table_name as t from information_schema.columns where table_schema = 'public' and column_name = 'orgId' and table_name not like 'sandbox%' order by 1`
  const out: string[] = []
  for (const { t } of tables) out.push(t + JSON.stringify(await db.$queryRawUnsafe(`select to_jsonb(x) as r from "${t}" x where "orgId" = $1 order by to_jsonb(x)::text`, orgId)))
  out.push(JSON.stringify(await db.$queryRaw`select to_jsonb(o) as r from organizations o where id = ${orgId}`))
  return out.join("\n")
}
const leaveInput = (o: object = {}) => ({ name: "Casual Leave", code: "CL", daysAllowed: 12, isPaid: true, carryForward: false, maxCarry: null, ...o })

describe.skipIf(!enabled)("Sandbox", () => {
  beforeAll(async () => {
    orgId = (await db.organization.create({ data: { name: "Real Co", slug, domain: `real-${stamp}.example`, settings: { approvalReminderDays: 5 } } })).id
    const add = async (k: string, role: Role, manager?: string) => {
      const u = await db.user.create({ data: { orgId, email: `${k}-${stamp}@example.test`, name: `Real ${k}`, role, passwordHash: "x" } })
      const e = await db.employee.create({ data: { orgId, userId: u.id, employeeCode: `${k}-${stamp}`, firstName: "Realname", lastName: k, managerId: manager ? ids[manager] : null, joinDate: new Date("2020-01-01") } })
      users[k] = u.id
      ids[k] = e.id
    }
    await add("owner", "SUPER_ADMIN")
    await add("hr", "HR_ADMIN", "owner")
    await add("hrm", "HR_MANAGER", "hr")
    await add("emp", "EMPLOYEE", "owner")
    ids.dept = (await db.department.create({ data: { orgId, name: "Sales", code: "SAL" } })).id
    ids.spare = (await db.department.create({ data: { orgId, name: "Spare", code: "SPR" } })).id
    ids.goa = (await db.location.create({ data: { orgId, name: "Goa", city: "Goa" } })).id
    ids.cl = (await db.leaveType.create({ data: { orgId, name: "Casual Leave", code: "CL", daysAllowed: 12 } })).id
    ids.cat = (await db.helpDeskCategory.create({ data: { orgId, name: "IT Support", description: "Laptops", icon: "Laptop", createdById: users.owner } })).id
    ids.faq = (await db.helpDeskFaq.create({ data: { orgId, question: "How do I get a laptop?", answer: "Ask the IT team.", categoryId: ids.cat, createdById: users.owner } })).id
    ids.hol = (await db.holiday.create({ data: { orgId, name: "Goa Day", date: new Date(Date.UTC(orgToday("Asia/Kolkata").getUTCFullYear(), 11, 19)), locationId: ids.goa } })).id
    await db.employee.update({ where: { id: ids.emp }, data: { departmentId: ids.dept } })
    await db.leaveBalance.create({ data: { orgId, employeeId: ids.emp, leaveTypeId: ids.cl, year: orgToday("Asia/Kolkata").getUTCFullYear(), allocated: 12, used: 10 } })
  })
  afterAll(async () => {
    await db.sandbox.deleteMany({ where: { orgId } })
    const orgs = [...(await db.organization.findMany({ where: { sandboxOfId: orgId }, select: { id: true } })).map((o) => o.id), orgId]
    for (const id of orgs) {
      const w = { where: { orgId: id } }
      for (const t of [db.heldEmail, db.notification, db.auditLog, db.leaveRequest, db.leaveBalance, db.holiday, db.leaveType, db.helpDeskFaq, db.helpDeskTicket, db.helpDeskCategory, db.onboardingAccess, db.joiner, db.organizationInvite])
        await (t as typeof db.notification).deleteMany(w)
      await db.employee.updateMany({ ...w, data: { managerId: null } })
      await db.employee.deleteMany(w)
      await db.user.deleteMany(w)
      await db.department.deleteMany(w)
      await db.location.deleteMany(w)
      await db.organization.delete({ where: { id } })
    }
    await db.sandboxTicket.deleteMany({ where: { realUserId: { in: Object.values(users) } } })
    await db.$disconnect()
  })

  it("lets only a Super Admin make one, and only one at a time", async () => {
    const a = await actions()
    for (const k of ["emp", "hrm", "hr"]) {
      await signedInAs(k)
      expect((await a.createSandboxAction(slug, { name: "Try" })).ok, k).toBe(false)
    }
    await signedInAs("owner")
    const both = await Promise.all([a.createSandboxAction(slug, { name: "Policy 2027" }), a.createSandboxAction(slug, { name: "Second" })])
    expect(both.filter((r) => r.ok)).toHaveLength(1)
    expect(await db.sandbox.count({ where: { orgId } })).toBe(1)
  })

  it("copies the configuration and no real person", async () => {
    const c = await copy()
    expect(c).toMatchObject({ sandboxOfId: orgId, name: "Real Co", settings: { approvalReminderDays: 5 } })
    const w = { where: { orgId: c.id } }
    expect([await db.leaveType.count(w), await db.department.count(w), await db.location.count(w), await db.holiday.count(w), await db.helpDeskFaq.count(w)]).toEqual([1, 2, 1, 1, 1])
    expect([await db.leaveBalance.count(w), await db.leaveRequest.count(w), await db.auditLog.count(w), await db.organizationInvite.count(w)]).toEqual([0, 0, 0, 0])
    const people = await db.user.findMany({ ...w, include: { employee: true } })
    expect(people).toHaveLength(6)
    for (const p of people) {
      expect(p.passwordHash).toBeNull()
      expect(p.email).toMatch(/\.invalid$/)
      expect(p.employee!.firstName).toBe("Test")
    }
    // The copied holiday points at the copied office, never at the real one
    const h = await db.holiday.findFirstOrThrow({ ...w, include: { location: true } })
    expect(h.location).toMatchObject({ orgId: c.id, name: "Goa" })
    expect((await page()).changes).toHaveLength(0)
  })

  describe("isolation", () => {
    it("refuses the sandbox to everybody but admins, and to anyone who did not come through the switch", async () => {
      const { requireActor } = await access()
      for (const k of ["emp", "hrm"]) {
        await signedInAs(k)
        expect((await (await actions()).enterSandboxAction(slug)).ok).toBe(false)
      }
      // A session that is simply a test person, without the real admin behind it
      const persona = await db.user.findFirstOrThrow({ where: { orgId: (await copy()).id } })
      browser.token = { id: persona.id, isActive: true, sessionVersion: 0, checkedAt: Date.now() }
      await expect(requireActor()).rejects.toThrow("Not signed in")
      // An admin's name on a session that is not in a sandbox
      browser.token = { id: users.emp, isActive: true, sessionVersion: 0, checkedAt: Date.now(), sandboxRealUserId: users.owner, sandboxRealSessionVersion: 0 }
      await expect(requireActor()).rejects.toThrow("Not signed in")
      // The name of somebody who may not be there
      browser.token = { id: persona.id, isActive: true, sessionVersion: 0, checkedAt: Date.now(), sandboxRealUserId: users.emp, sandboxRealSessionVersion: 0 }
      await expect(requireActor()).rejects.toThrow("Not signed in")
    })

    it("does not open for the admin of another company", async () => {
      const other = await db.organization.create({ data: { name: "Other", slug: `${slug}-other` } })
      const spy = await db.user.create({ data: { orgId: other.id, email: `spy-${stamp}@example.test`, role: "SUPER_ADMIN" } })
      const persona = await db.user.findFirstOrThrow({ where: { orgId: (await copy()).id } })
      const t = await import("@/lib/sandbox-ticket")
      expect(await t.redeemTicket(await t.makeTicket({ targetUserId: persona.id, realUserId: spy.id, realSessionVersion: 0 }))).toBeNull()
      browser.token = { id: persona.id, isActive: true, sessionVersion: 0, checkedAt: Date.now(), sandboxRealUserId: spy.id, sandboxRealSessionVersion: 0 }
      await expect((await access()).requireActor()).rejects.toThrow("Not signed in")
      await db.user.delete({ where: { id: spy.id } })
      await db.organization.delete({ where: { id: other.id } })
    })

    it("uses a ticket once, and never for a real person of the company", async () => {
      const t = await import("@/lib/sandbox-ticket")
      const persona = await db.user.findFirstOrThrow({ where: { orgId: (await copy()).id } })
      const raw = await t.makeTicket({ targetUserId: persona.id, realUserId: users.owner, realSessionVersion: 0 })
      expect(await db.sandboxTicket.count({ where: { tokenHash: raw } })).toBe(0)
      expect(await t.redeemTicket(raw)).toMatchObject({ id: persona.id, sandboxRealUserId: users.owner })
      expect(await t.redeemTicket(raw)).toBeNull()
      expect(await t.redeemTicket(await t.makeTicket({ targetUserId: users.emp, realUserId: users.owner, realSessionVersion: 0 }))).toBeNull()
      expect(await t.redeemTicket(await t.makeTicket({ targetUserId: users.emp, realUserId: users.owner, realSessionVersion: 0, leaving: true }))).toBeNull()
      const old = await t.makeTicket({ targetUserId: persona.id, realUserId: users.owner, realSessionVersion: 0 })
      await db.sandboxTicket.updateMany({ where: { realUserId: users.owner, usedAt: null }, data: { expiresAt: new Date(0) } })
      expect(await t.redeemTicket(old)).toBeNull()
    })

    it("makes the whole session the test person, so real pages and actions are out of reach", async () => {
      const inside = await enter()
      const { requireActor } = await access()
      const c = await copy()
      expect(await requireActor()).toMatchObject({ orgId: c.id, role: "SUPER_ADMIN", sandbox: { homeOrgId: orgId, realUserId: users.owner } }) // no address given, as in API routes
      await expect(requireActor(slug)).rejects.toThrow("Not found")
      const before = await everythingInProduction()
      const lt = await import("@/server/actions/leave-types")
      const st = await import("@/server/actions/departments")
      // Real ids sent from inside the sandbox, and the real address
      expect((await lt.updateLeaveType(inside, ids.cl, leaveInput({ daysAllowed: 1 }), true)).ok).toBe(false)
      expect((await lt.updateLeaveType(slug, ids.cl, leaveInput({ daysAllowed: 1 }), true)).ok).toBe(false)
      expect((await st.deleteDepartment(inside, ids.spare)).ok).toBe(false)
      expect((await st.updateDepartment(slug, ids.spare, { name: "Hacked", code: "HAC" })).ok).toBe(false)
      for (const r of [await (await actions()).publishAction(inside, { chosen: [{ key: "x:y", rev: "z" }], note: "", applyAllowances: false }), await (await actions()).createSandboxAction(inside, { name: "Nested" })]) expect(r.ok).toBe(false)
      expect(await everythingInProduction()).toBe(before)
    })

    it("changes nothing in production while people work in it, and sends no email", async () => {
      const inside = await enter()
      const before = await everythingInProduction()
      sent.mails.length = 0
      const c = await copy()
      const cl = await inCopy("leaveType", ids.cl)
      expect(await (await import("@/server/actions/leave-types")).updateLeaveType(inside, cl, leaveInput({ daysAllowed: 15 }), false)).toMatchObject({ ok: true })
      expect(await (await import("@/server/actions/departments")).createDepartment(inside, { name: "Research", code: "RES" })).toMatchObject({ ok: true })
      expect(await (await import("@/server/actions/departments")).deleteDepartment(inside, await inCopy("department", ids.spare))).toMatchObject({ ok: true })
      expect(await (await import("@/server/actions/locations")).createLocation(inside, { name: "Pune", city: "Pune", country: "India", timezone: "Asia/Kolkata" })).toMatchObject({ ok: true })
      const pune = await db.location.findFirstOrThrow({ where: { orgId: c.id, name: "Pune" } })
      expect(await (await import("@/server/actions/holidays")).addHoliday(inside, { date: `${orgToday("Asia/Kolkata").getUTCFullYear()}-08-15`, name: "Pune Day", locationId: pune.id })).toMatchObject({ ok: true })
      expect(await (await import("@/server/actions/approval-settings")).saveApprovalSettings(inside, { leaveApprover: "hr", timesheetApprover: "manager", approvalReminderDays: 5 })).toMatchObject({ ok: true })
      const { saveCategoryAction } = await import("@/server/actions/helpdesk-cases")
      expect(await saveCategoryAction(inside, { name: "IT Support", description: "Laptops and phones", icon: "Laptop", active: true }, await inCopy("helpdeskCategory", ids.cat))).toMatchObject({ ok: true })

      // Test work: leave, a notification and emails
      const { requireActor } = await access()
      const actor = await requireActor(inside)
      const emp = await db.employee.findFirstOrThrow({ where: { orgId: c.id, lastName: "Employee One" } })
      await (await actions()).actAsAction(inside, emp.userId)
      expect((await requireActor(inside)).role).toBe("EMPLOYEE")
      const { applyLeave } = await import("@/server/actions/leave")
      const soon = new Date(Date.now() + 21 * 86400000)
      while ([0, 6].includes(soon.getUTCDay())) soon.setUTCDate(soon.getUTCDate() + 1)
      const day = soon.toISOString().slice(0, 10)
      expect(await applyLeave({ orgSlug: inside, leaveTypeId: cl, fromDate: day, toDate: day, reason: "Test" })).toMatchObject({ ok: true })
      const { sendOrgMail } = await import("@/lib/org-mail")
      expect(await sendOrgMail(actor.orgId, { to: "somebody.real@example.com", subject: "Hello", html: "<p>Hi</p>" })).toBe("saved")
      expect(await db.heldEmail.count({ where: { orgId: c.id, to: "somebody.real@example.com" } })).toBe(1)

      expect(sent.mails).toHaveLength(0)
      expect(await everythingInProduction()).toBe(before)
      // A real company's email still goes out, and an unknown company's does not
      await sendOrgMail(orgId, { to: "a@example.com", subject: "x", html: "x" })
      expect(sent.mails).toHaveLength(1)
      await expect(sendOrgMail("nobody", { to: "a@example.com", subject: "x", html: "x" })).rejects.toThrow()
    })

    it("cannot be signed in to, found by host name, or reached by a scheduled job", async () => {
      const c = await copy()
      const { hash } = await import("bcryptjs")
      const person = await db.user.create({ data: { orgId: c.id, email: `converted-${stamp}@example.test`, passwordHash: await hash("a-good-password", 4), role: "EMPLOYEE" } })
      const { findWorkspaces } = await import("@/server/actions/login")
      expect(await findWorkspaces(person.email, "a-good-password")).toEqual([])
      const login = (browser.config as Config).providers.find((p) => !p.id)!
      expect(await login.authorize({ email: person.email, password: "a-good-password", orgSlug: c.slug }, { headers: new Headers() })).toBeNull()
      expect((await (await import("@/lib/tenant")).resolveOrgFromHost(`real-${stamp}.example`))?.id).toBe(orgId)
      await db.user.delete({ where: { id: person.id } })

      const j = await db.joiner.create({ data: { orgId: c.id, firstName: "Cand", lastName: "One", personalEmail: "cand@example.test", stage: "READY", submittedAt: new Date(), scheduledConvertAt: new Date(0), createdById: person.id } as never })
      await (await import("@/server/joiners")).runDueConversions()
      expect((await db.joiner.findUniqueOrThrow({ where: { id: j.id } })).stage).toBe("READY")
      await db.joiner.delete({ where: { id: j.id } })
    })

    it("ends at once when the real admin loses the role, is switched off or resets their password", async () => {
      const inside = await enter("hr")
      const { requireActor } = await access()
      expect((await requireActor(inside)).sandbox?.realUserId).toBe(users.hr)
      for (const [bad, good] of [[{ role: "HR_MANAGER" }, { role: "HR_ADMIN" }], [{ isActive: false }, { isActive: true }], [{ sessionVersion: 1 }, { sessionVersion: 0 }]] as const) {
        await db.user.update({ where: { id: users.hr }, data: bad as never })
        await expect(requireActor(inside)).rejects.toThrow("Not signed in")
        await db.user.update({ where: { id: users.hr }, data: good as never })
      }
      expect(await requireActor(inside)).toBeTruthy()
    })

    it("goes back to the real account, and only to it", async () => {
      const inside = await enter("hr")
      expect(await (await actions()).leaveSandboxAction(inside)).toMatchObject({ ok: true, data: `/${slug}/settings/sandbox` })
      const me = await (await access()).requireActor(slug)
      expect(me).toMatchObject({ userId: users.hr, orgId, role: "HR_ADMIN" })
      expect(me.sandbox).toBeUndefined()
    })
  })

  describe("compare and validate", () => {
    it("lists new, changed and deleted records with both values and who changed them", async () => {
      await signedInAs("hr")
      const p = await page()
      expect(p.changes.map((c) => `${c.kind} ${c.name}`).sort()).toEqual([
        "CREATED Pune", `CREATED Pune Day (${orgToday("Asia/Kolkata").getUTCFullYear()}-08-15)`, "CREATED Research", "DELETED Spare",
        "MODIFIED Casual Leave", "MODIFIED IT Support", "MODIFIED Who approves leave",
      ].sort())
      const get = (n: string) => p.changes.find((c) => c.name.startsWith(n))!
      expect(get("Casual Leave")).toMatchObject({ module: "Leave policy", by: "Real owner", fields: [{ label: "Days a year", production: "12", sandbox: "15" }] })
      expect(get("Who approves leave")).toMatchObject({ by: "Real owner", fields: [{ production: "The person's manager", sandbox: "HR only" }] })
      expect(get("Pune Day").needs).toEqual([p.changes.find((c) => c.name === "Pune")!.key])
      expect(p.unchanged.some((u) => u.name === "Sales")).toBe(true)
    })

    it("validates, keeps the result, and drops it when something changes", async () => {
      await signedInAs("hr")
      const r = await (await actions()).validateSandboxAction(slug)
      expect(r.ok).toBe(true)
      expect(r.data!.filter((c) => c.level === "error")).toEqual([])
      expect(r.data!.some((c) => c.level === "pass")).toBe(true)
      const { dashboard } = await import("@/server/sandbox/pages")
      const actor = await (await access()).requireActor(slug)
      expect((await dashboard(actor)).open).toMatchObject({ status: "READY", pending: 7, errors: 0 })
      await db.department.update({ where: { id: await inCopy("department", ids.dept) }, data: { name: "Sales and Marketing" } })
      expect((await dashboard(actor)).open).toMatchObject({ status: "ACTIVE", validatedNow: false, pending: 8 })
      await db.department.update({ where: { id: await inCopy("department", ids.dept) }, data: { name: "Sales" } })
    })

    it("finds a record that would be used twice, and one that is still in use", async () => {
      await signedInAs("hr")
      const twice = await db.department.create({ data: { orgId, name: "Research", code: "RS2" } })
      await db.employee.update({ where: { id: ids.emp }, data: { departmentId: ids.spare } })
      const errors = (await (await actions()).validateSandboxAction(slug)).data!.filter((c) => c.level === "error").map((c) => c.title)
      expect(errors).toEqual(expect.arrayContaining(["Duplicates", "Records in use"]))
      await db.employee.update({ where: { id: ids.emp }, data: { departmentId: ids.dept } })
      await db.department.delete({ where: { id: twice.id } })
    })
  })

  describe("publish and undo", () => {
    it("is for Super Admins only", async () => {
      await signedInAs("hr")
      const before = await everythingInProduction()
      const { changes, sandboxId } = await page()
      const a = await actions()
      expect((await publish(pick(changes, "Research"))).ok).toBe(false)
      expect((await a.resetSandboxAction(slug, sandboxId)).ok).toBe(false)
      expect((await a.archiveSandboxAction(slug, sandboxId)).ok).toBe(false)
      expect((await a.previewUndoAction(slug, "x")).ok).toBe(false)
      expect((await a.undoPublishAction(slug, "x", "y")).ok).toBe(false)
      expect(await everythingInProduction()).toBe(before)
    })

    it("refuses a record without the one it needs, and writes nothing", async () => {
      await signedInAs("owner")
      const before = await everythingInProduction()
      const { changes } = await page()
      const r = await publish(pick(changes, "Research", "Pune Day"))
      expect(r).toMatchObject({ ok: false })
      expect(await everythingInProduction()).toBe(before)
      expect(await db.sandboxDeployment.findFirst({ where: { orgId, status: "FAILED" } })).toMatchObject({ kind: "PUBLISH", userId: users.owner })
    })

    it("refuses what changed after it was reviewed, on either side", async () => {
      await signedInAs("owner")
      const reviewed = pick((await page()).changes, "Casual Leave")
      await db.leaveType.update({ where: { id: ids.cl }, data: { daysAllowed: 13 } })
      expect(await publish(reviewed)).toMatchObject({ ok: false, message: expect.stringContaining("after you reviewed") })
      // Reviewed again, it is a conflict: nothing overwrites the newer production value by accident
      const { changes } = await page()
      expect(changes.find((c) => c.name === "Casual Leave")!.conflict).toBeTruthy()
      expect((await publish(pick(changes, "Casual Leave"))).ok).toBe(false)
      expect((await db.leaveType.findUniqueOrThrow({ where: { id: ids.cl } })).daysAllowed).toBe(13)
    })

    it("solves a conflict by keeping one side", async () => {
      await signedInAs("hr")
      await db.leaveType.update({ where: { id: ids.cl }, data: { description: "New in production" } })
      const c = (await page()).changes.find((x) => x.name === "Casual Leave")!
      expect(await (await actions()).resolveConflictAction(slug, c.key, c.rev, "sandbox")).toMatchObject({ ok: true })
      const after = (await page()).changes.find((x) => x.name === "Casual Leave")!
      expect(after).toMatchObject({ conflict: null, fields: [{ production: "13", sandbox: "15" }] })
      // What only production changed came along
      expect((await db.leaveType.findUniqueOrThrow({ where: { id: await inCopy("leaveType", ids.cl) } })).description).toBe("New in production")
    })

    it("writes nothing at all when the database refuses a change halfway", async () => {
      await signedInAs("owner")
      const { changes } = await page()
      // Holidays are written near the end, so the location, leave type and setting are already in by then
      await db.$executeRawUnsafe(`create function "sbx_stop_${stamp}"() returns trigger language plpgsql as $$ begin if new."orgId" = '${orgId}' then raise exception 'stopped by the test'; end if; return new; end $$`)
      await db.$executeRawUnsafe(`create trigger "sbx_stop_${stamp}" before insert on holidays for each row execute function "sbx_stop_${stamp}"()`)
      try {
        const before = await everythingInProduction()
        const versions = (await box()).publishCount
        const r = await publish(pick(changes, "Pune", "Pune Day", "Casual Leave", "Who approves leave"), true)
        expect(r.ok).toBe(false)
        expect(JSON.stringify(r)).not.toContain("stopped by the test")
        expect(await everythingInProduction()).toBe(before)
        expect((await box()).publishCount).toBe(versions)
        expect((await page()).changes.map((c) => c.rev)).toEqual(changes.map((c) => c.rev))
        const last = await db.sandboxDeployment.findFirstOrThrow({ where: { orgId }, orderBy: { createdAt: "desc" }, include: { changes: true } })
        expect(last).toMatchObject({ status: "FAILED", message: "Production refused one of the changes", changes: [] })
      } finally {
        await db.$executeRawUnsafe(`drop trigger "sbx_stop_${stamp}" on holidays`)
        await db.$executeRawUnsafe(`drop function "sbx_stop_${stamp}"()`)
      }
    })

    it("publishes only the chosen changes, with their audit entries", async () => {
      await signedInAs("owner")
      const { changes } = await page()
      const r = await publish(pick(changes, "Pune", "Pune Day", "Casual Leave", "Spare", "Who approves leave"), true)
      expect(r).toMatchObject({ ok: true, message: "5 changes published to production" })
      const pune = await db.location.findFirstOrThrow({ where: { orgId, name: "Pune" } })
      expect(await db.holiday.findFirstOrThrow({ where: { orgId, name: "Pune Day" } })).toMatchObject({ locationId: pune.id })
      expect((await db.leaveType.findUniqueOrThrow({ where: { id: ids.cl } })).daysAllowed).toBe(15)
      expect((await db.leaveBalance.findFirstOrThrow({ where: { orgId, employeeId: ids.emp } })).allocated).toBe(15)
      expect(await db.department.count({ where: { id: ids.spare } })).toBe(0)
      expect((await db.organization.findUniqueOrThrow({ where: { id: orgId } })).settings).toMatchObject({ leaveApprover: "hr", approvalReminderDays: 5 })
      // Not chosen, so still waiting
      expect(await db.department.count({ where: { orgId, name: "Research" } })).toBe(0)
      expect((await page()).changes.map((c) => c.name).sort()).toEqual(["IT Support", "Research"])
      expect(await db.auditLog.count({ where: { orgId, userId: users.owner, action: { in: ["location.created", "holiday.created", "leave_type.updated", "department.deleted", "settings.updated", "sandbox.published"] } } })).toBeGreaterThanOrEqual(6)
      const d = await db.sandboxDeployment.findFirstOrThrow({ where: { orgId, status: "SUCCEEDED" }, include: { changes: true } })
      expect(d.changes.find((c) => c.type === "leaveType")).toMatchObject({ before: { daysAllowed: 13 }, after: { daysAllowed: 15 } })
    })

    it("lets only one of two publishes at the same moment through", async () => {
      await signedInAs("owner")
      const { changes } = await page()
      // Two publishes of the same reviewed changes at the same moment: one wins, the other writes nothing
      const both = await Promise.all([publish(pick(changes, "Research", "IT Support")), publish(pick(changes, "Research", "IT Support"))])
      expect(both.filter((r) => r.ok)).toHaveLength(1)
      expect(await db.department.count({ where: { orgId, name: "Research" } })).toBe(1)
      expect((await page()).changes).toEqual([])
      const actor = await (await access()).requireActor(slug)
      expect((await (await import("@/server/sandbox/pages")).dashboard(actor)).open?.status).toBe("PUBLISHED")
    })

    it("undoes a publish, leaving alone what was changed again since", async () => {
      await signedInAs("owner")
      const a = await actions()
      const d = await db.sandboxDeployment.findFirstOrThrow({ where: { orgId, kind: "PUBLISH", status: "SUCCEEDED", changeCount: 5 } })
      const stale = (await a.previewUndoAction(slug, d.id)).data!
      expect(stale.steps.every((s) => s.can)).toBe(true)
      await db.organization.update({ where: { id: orgId }, data: { settings: { approvalReminderDays: 5, leaveApprover: "manager" } } })
      expect((await a.undoPublishAction(slug, d.id, stale.rev)).ok).toBe(false)

      const p = (await a.previewUndoAction(slug, d.id)).data!
      expect(p.steps.filter((s) => !s.can).map((s) => s.name)).toEqual(["Who approves leave"])
      expect(await a.undoPublishAction(slug, d.id, p.rev)).toMatchObject({ ok: true, message: "Publish undone: 4 undone, 1 left as they are" })
      expect((await db.leaveType.findUniqueOrThrow({ where: { id: ids.cl } })).daysAllowed).toBe(13)
      expect((await db.leaveBalance.findFirstOrThrow({ where: { orgId, employeeId: ids.emp } })).allocated).toBe(13)
      expect(await db.location.count({ where: { orgId, name: "Pune" } })).toBe(0)
      expect(await db.holiday.count({ where: { orgId, name: "Pune Day" } })).toBe(0)
      expect(await db.department.count({ where: { orgId, name: "Spare", code: "SPR" } })).toBe(1)
      // Undone changes wait in the sandbox again, and the publish cannot be undone twice
      expect((await page()).changes.map((c) => `${c.kind} ${c.name}`)).toEqual(expect.arrayContaining(["DELETED Spare", "CREATED Pune", "MODIFIED Casual Leave"]))
      expect((await a.previewUndoAction(slug, d.id)).ok).toBe(false)
    })

    it("archives a published leave type on undo when people already use it", async () => {
      const inside = await enter()
      await (await import("@/server/actions/leave-types")).createLeaveType(inside, leaveInput({ name: "Study Leave", code: "STU", daysAllowed: 3 }))
      await signedInAs("owner")
      expect(await publish(pick((await page()).changes, "Study Leave"))).toMatchObject({ ok: true })
      const stu = await db.leaveType.findFirstOrThrow({ where: { orgId, code: "STU" } })
      await db.leaveBalance.create({ data: { orgId, employeeId: ids.emp, leaveTypeId: stu.id, year: orgToday("Asia/Kolkata").getUTCFullYear(), allocated: 3 } })
      const d = await db.sandboxDeployment.findFirstOrThrow({ where: { orgId, kind: "PUBLISH", status: "SUCCEEDED" }, orderBy: { createdAt: "desc" } })
      const a = await actions()
      const p = (await a.previewUndoAction(slug, d.id)).data!
      expect(p.steps[0]).toMatchObject({ can: true, note: expect.stringContaining("archived") })
      expect((await a.undoPublishAction(slug, d.id, p.rev)).ok).toBe(true)
      expect((await db.leaveType.findUniqueOrThrow({ where: { id: stu.id } })).isActive).toBe(false)
    })

    it("brings newer production work into the sandbox", async () => {
      await signedInAs("hr")
      const kochi = await db.location.create({ data: { orgId, name: "Kochi", city: "Kochi" } })
      await db.holiday.create({ data: { orgId, name: "Onam", date: new Date(Date.UTC(orgToday("Asia/Kolkata").getUTCFullYear(), 8, 5)), locationId: kochi.id } })
      const before = await everythingInProduction()
      expect((await page()).productionOnly.map((c) => c.name)).toEqual(expect.arrayContaining(["Kochi"]))
      expect(await (await actions()).updateFromProductionAction(slug)).toMatchObject({ ok: true })
      const p = await page()
      expect(p.productionOnly).toEqual([])
      const c = await copy()
      expect(await db.holiday.findFirstOrThrow({ where: { orgId: c.id, name: "Onam" }, include: { location: true } })).toMatchObject({ location: { orgId: c.id, name: "Kochi" } })
      expect(await everythingInProduction()).toBe(before)
    })
  })

  describe("undoing a leave allowance people already used", () => {
    const year = orgToday("Asia/Kolkata").getUTCFullYear()
    /** A type in both companies, published with a higher allowance, of which the employee then used `used` days. */
    async function published(name: string, code: string, accrual: "YEARLY" | "MONTHLY", from: number, to: number, used: number) {
      const t = await db.leaveType.create({ data: { orgId, name, code, daysAllowed: from, accrual } })
      const b = await db.leaveBalance.create({ data: { orgId, employeeId: ids.emp, leaveTypeId: t.id, year, allocated: from } })
      await signedInAs("owner")
      expect(await (await actions()).updateFromProductionAction(slug)).toMatchObject({ ok: true })
      await db.leaveType.update({ where: { id: await inCopy("leaveType", t.id) }, data: { daysAllowed: to } })
      expect(await publish(pick((await page()).changes, name), true)).toMatchObject({ ok: true, message: "1 change published to production" })
      await db.leaveBalance.update({ where: { id: b.id }, data: { used } })
      const d = await db.sandboxDeployment.findFirstOrThrow({ where: { orgId, kind: "PUBLISH", status: "SUCCEEDED" }, orderBy: { createdAt: "desc" } })
      return { t, b, d }
    }

    it("says who keeps the published days, before and after, and keeps no name in the history", async () => {
      const { t, b, d } = await published("Annual Leave", "ANN", "YEARLY", 12, 18, 15)
      const a = await actions()
      const p = (await a.previewUndoAction(slug, d.id)).data!
      expect(p.steps).toEqual([expect.objectContaining({ can: true, people: ["Realname emp"], note: expect.stringContaining("1 balance will keep") })])
      const r = await a.undoPublishAction(slug, d.id, p.rev)
      expect(r).toMatchObject({ ok: true, message: expect.stringMatching(/1 undone.*Annual Leave: 1 balance kept.*Realname emp/) })
      expect((await db.leaveType.findUniqueOrThrow({ where: { id: t.id } })).daysAllowed).toBe(12)
      expect((await db.leaveBalance.findUniqueOrThrow({ where: { id: b.id } })).allocated).toBe(18)
      const undo = await db.sandboxDeployment.findFirstOrThrow({ where: { rollbackOfId: d.id, status: "SUCCEEDED" }, include: { changes: true } })
      expect(undo.changes[0].note).toContain("1 balance kept the earlier allowance")
      expect(JSON.stringify([undo, await db.sandboxEvent.findMany({ where: { orgId } })])).not.toContain("Realname")
    })

    it("asks again when somebody used the days after the review", async () => {
      const { b, d } = await published("Sports Leave", "SPO", "YEARLY", 2, 6, 0)
      const a = await actions()
      const p = (await a.previewUndoAction(slug, d.id)).data!
      expect(p.steps[0].people).toEqual([])
      await db.leaveBalance.update({ where: { id: b.id }, data: { used: 5 } })
      expect(await a.undoPublishAction(slug, d.id, p.rev)).toMatchObject({ ok: false, message: expect.stringContaining("after you reviewed") })
    })

    it("does not offer the undo when days are given in parts", async () => {
      const { t, d } = await published("Monthly Leave", "MON", "MONTHLY", 12, 24, 2 * (orgToday("Asia/Kolkata").getUTCMonth() + 1))
      const p = (await (await actions()).previewUndoAction(slug, d.id)).data!
      expect(p.steps).toEqual([expect.objectContaining({ can: false, people: ["Realname emp"], note: expect.stringContaining("already used or asked for more") })])
      expect((await db.leaveType.findUniqueOrThrow({ where: { id: t.id } })).daysAllowed).toBe(24)
    })
  })

  it("counts AI calls of every copy for the real company", async () => {
    const { checkAIQuota, incrementAIUsage } = await import("@/lib/tenant")
    await db.organization.update({ where: { id: orgId }, data: { aiCallsQuota: 2, aiCallsUsed: 0 } })
    const c = await copy()
    expect(await checkAIQuota(c.id)).toEqual({ allowed: true, used: 0, quota: 2 })
    await incrementAIUsage(c.id)
    await incrementAIUsage(orgId)
    expect(await checkAIQuota(c.id)).toEqual({ allowed: false, used: 2, quota: 2 })
    expect((await copy()).aiCallsUsed).toBe(0)
    await db.usageRecord.deleteMany({ where: { orgId } })
    await db.organization.update({ where: { id: orgId }, data: { aiCallsQuota: 10000, aiCallsUsed: 0 } })
  })

  describe("history, reset and archive", () => {
    it("records the real person for every step", async () => {
      await signedInAs("hr")
      const actor = await (await access()).requireActor(slug)
      const { deploymentHistory, eventHistory } = await import("@/server/sandbox/pages")
      const all = await db.sandboxEvent.findMany({ where: { orgId } })
      expect(new Set(all.map((e) => e.userId))).toEqual(new Set([users.owner, users.hr]))
      for (const a of ["created", "opened", "config_changed", "synced", "validated", "published", "publish_failed", "rolled_back"]) expect(all.some((e) => e.action === `sandbox.${a}`), a).toBe(true)
      // Test work in the sandbox is not configuration, and no personal detail is in the history
      expect(JSON.stringify(all)).not.toMatch(/Realname|example\.(test|com)|passwordHash/)
      const events = await eventHistory(actor, 1)
      expect(events.rows).toHaveLength(20)
      expect((await eventHistory(actor, 999)).page).toBe(events.pages)
      expect((await deploymentHistory(actor, 1)).rows.some((r) => r.kind === "ROLLBACK" && r.ok)).toBe(true)
    })

    it("resets to a fresh copy, and lets the people inside go back without signing in", async () => {
      const inside = await enter("hr")
      const token = browser.token
      const old = await box()
      const { closedSandbox } = await access()
      expect(await closedSandbox()).toBeNull() // still open
      const planned = await db.joiner.create({ data: { orgId: old.copyOrgId!, firstName: "Cand", lastName: "Two", personalEmail: "cand2@example.test", stage: "READY", scheduledConvertAt: new Date(0), createdById: users.hr } as never })
      await signedInAs("owner")
      const before = (await everythingInProduction()).length
      expect(await (await actions()).resetSandboxAction(slug, old.id)).toMatchObject({ ok: true })
      const now = await box()
      expect(now).toMatchObject({ id: old.id, copyNumber: 2 })
      expect(now.copyOrgId).not.toBe(old.copyOrgId)
      expect((await page()).changes).toEqual([])
      expect((await everythingInProduction()).length).toBeGreaterThanOrEqual(before) // only the audit entry was added
      expect((await db.joiner.findUniqueOrThrow({ where: { id: planned.id } })).scheduledConvertAt).toBeNull()

      browser.token = token
      await expect((await access()).requireActor(inside)).rejects.toThrow("Not signed in")
      // Not for somebody who lost the role in the meantime
      await db.user.update({ where: { id: users.hr }, data: { role: "HR_MANAGER" } })
      expect(await closedSandbox()).toBeNull()
      expect((await (await actions()).leaveSandboxAction(inside)).ok).toBe(false)
      await db.user.update({ where: { id: users.hr }, data: { role: "HR_ADMIN" } })
      expect(await (await actions()).leaveSandboxAction(inside)).toMatchObject({ ok: true, data: `/${slug}/settings/sandbox?closed=1` })
      const me = await (await access()).requireActor(slug)
      expect(me).toMatchObject({ userId: users.hr, orgId })
      expect(me.sandbox).toBeUndefined()
      expect(await closedSandbox()).toBeNull()
    })

    it("archives, keeps the history, and allows a new one", async () => {
      await signedInAs("owner")
      const a = await actions()
      const old = await box()
      expect(await a.archiveSandboxAction(slug, old.id)).toMatchObject({ ok: true })
      expect((await a.enterSandboxAction(slug)).ok).toBe(false)
      expect(await db.sandboxDeployment.count({ where: { sandboxId: old.id } })).toBeGreaterThan(0)
      // A copy left behind is still a sandbox: its emails stay in
      const { sendOrgMail } = await import("@/lib/org-mail")
      sent.mails.length = 0
      await sendOrgMail(old.copyOrgId, { to: "x@example.com", subject: "x", html: "x" })
      expect(sent.mails).toHaveLength(0)
      expect(await a.createSandboxAction(slug, { name: "Next one" })).toMatchObject({ ok: true })
    })
  })

  it("cannot lose the mark that makes a copy a sandbox", async () => {
    await expect(db.organization.delete({ where: { id: orgId } })).rejects.toThrow()
    expect((await copy()).sandboxOfId).toBe(orgId)
  })
})

