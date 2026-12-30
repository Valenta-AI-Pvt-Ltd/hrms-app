import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it, vi } from "vitest"
import { sandboxStatus, showValue, type Fields, type Item, type ItemType } from "./sandbox"
import { afterChanges, changesRev, compareConfigs, needsOf, sameValue, writeOrder, type Mapping } from "./sandbox-compare"
import { countLevel, missingNeeds, validateChanges, type Facts } from "./sandbox-validate"
import { visibleGroups } from "./settings-nav"

// The menu needs only the role names from lib/access, not sign-in
vi.mock("@/lib/access", () => ({ requireActor: async () => null }))

const dept = (id: string, name: string, code = name.slice(0, 3).toUpperCase()): Item => ({ type: "department", id, fields: { name, code } })
const item = (type: ItemType, id: string, fields: Fields): Item => ({ type, id, fields })
const map = (type: ItemType, productionId: string, sandboxItemId: string, base: Fields): Mapping => ({ type, productionId, sandboxItemId, base })
const leave = (o: Fields = {}): Fields => ({ name: "Casual Leave", code: "CL", description: null, daysAllowed: 12, isPaid: true, lopWhenShort: false, carryForward: false, maxCarry: null, accrual: "YEARLY", lapseEachPeriod: false, color: "#3a5a8c", isActive: true, ...o })
const facts = (o: Partial<Facts> = {}): Facts => ({ thisYear: 2026, peopleIn: {}, otherUses: {}, waiting: {}, overused: {}, reservedLeaveCodes: [], ticketsIn: {}, hrApprovers: 1, peopleWithoutManager: 0, ...o })

describe("sandboxStatus", () => {
  const s = (o: object) => sandboxStatus({ archived: false, pending: 0, publishedBefore: false, testing: false, validatedNow: false, errors: 0, ...o })
  it("follows what is true now", () => {
    expect(s({})).toBe("DRAFT")
    expect(s({ pending: 2 })).toBe("ACTIVE")
    expect(s({ pending: 2, testing: true })).toBe("TESTING")
    expect(s({ pending: 2, testing: true, validatedNow: true })).toBe("READY")
    expect(s({ pending: 2, validatedNow: true, errors: 1 })).toBe("ACTIVE")
    expect(s({ publishedBefore: true })).toBe("PUBLISHED")
    expect(s({ archived: true, pending: 3 })).toBe("ARCHIVED")
  })
})

describe("compareConfigs", () => {
  const base = { name: "Sales", code: "SAL" }
  const m = [map("department", "p1", "s1", base)]
  it("is empty when both sides are the same, whatever the order of the fields", () => {
    const r = compareConfigs(m, [dept("p1", "Sales")], [item("department", "s1", { code: "SAL", name: "Sales" })])
    expect(r.changes).toEqual([])
    expect(r.unchanged).toHaveLength(1)
  })
  it("tells new, changed and deleted apart", () => {
    expect(compareConfigs(m, [dept("p1", "Sales")], [dept("s1", "Selling", "SAL")]).changes).toMatchObject([{ kind: "MODIFIED", changed: ["name"], after: { name: "Selling" }, conflict: null }])
    expect(compareConfigs(m, [dept("p1", "Sales")], []).changes).toMatchObject([{ kind: "DELETED", productionId: "p1" }])
    expect(compareConfigs([], [], [dept("s2", "New")]).changes).toMatchObject([{ kind: "CREATED", productionId: null, sandboxItemId: "s2" }])
  })
  it("never offers production's own newer work for publishing", () => {
    const r = compareConfigs(m, [dept("p1", "Renamed", "SAL"), dept("p2", "Added")], [dept("s1", "Sales")])
    expect(r.changes).toEqual([])
    expect(r.productionOnly.map((c) => c.kind).sort()).toEqual(["CREATED", "MODIFIED"])
  })
  it("reports a conflict when both sides changed, but not when they agree", () => {
    expect(compareConfigs(m, [dept("p1", "One", "SAL")], [dept("s1", "Two", "SAL")]).changes[0].conflict).toBeTruthy()
    expect(compareConfigs(m, [], [dept("s1", "Two", "SAL")]).changes[0].conflict).toContain("deleted")
    expect(compareConfigs(m, [dept("p1", "Same", "SAL")], [dept("s1", "Same", "SAL")]).changes).toEqual([])
  })
  it("gives another rev as soon as either side changes", () => {
    const rev = (p: string, s: string) => compareConfigs(m, [dept("p1", p, "SAL")], [dept("s1", s, "SAL")]).changes[0].rev
    expect(new Set([rev("Sales", "A"), rev("Sales", "B"), rev("Other", "A")]).size).toBe(3)
    expect(rev("Sales", "A")).toBe(rev("Sales", "A"))
  })
  it("compares references as the records they stand for", () => {
    const maps = [map("location", "pl", "sl", { name: "Goa" }), map("holiday", "ph", "sh", { name: "Day", date: "2026-12-19", locationId: "pl" })]
    const prod = [item("location", "pl", { name: "Goa" }), item("holiday", "ph", { name: "Day", date: "2026-12-19", locationId: "pl" })]
    expect(compareConfigs(maps, prod, [item("location", "sl", { name: "Goa" }), item("holiday", "sh", { name: "Day", date: "2026-12-19", locationId: "sl" })]).changes).toEqual([])
  })
})

describe("order and dependencies", () => {
  const { changes } = compareConfigs([], [], [item("holiday", "h", { name: "Pune Day", date: "2026-05-01", locationId: "l" }), item("location", "l", { name: "Pune" })])
  const [loc, hol] = [changes.find((c) => c.type === "location")!, changes.find((c) => c.type === "holiday")!]
  it("knows a new holiday needs its new location, and writes that first", () => {
    expect(needsOf(hol, changes)).toEqual([loc.key])
    expect(missingNeeds([hol], changes)).toEqual([loc.key])
    expect(missingNeeds([hol, loc], changes)).toEqual([])
    expect(writeOrder([hol, loc]).map((c) => c.type)).toEqual(["location", "holiday"])
    expect(writeOrder([{ type: "location", kind: "DELETED" }, { type: "holiday", kind: "DELETED" }]).map((c) => c.type)).toEqual(["holiday", "location"])
  })
  it("works out production as it would be, without touching the input", () => {
    const prod = [dept("p", "Old")]
    expect(afterChanges(prod, changes)).toHaveLength(3)
    expect(prod).toEqual([dept("p", "Old")])
  })
  it("has one value for a set of changes, whatever their order", () => {
    expect(changesRev([hol, loc])).toBe(changesRev([loc, hol]))
    expect(changesRev([hol])).not.toBe(changesRev([hol, loc]))
  })
})

describe("validateChanges", () => {
  const errors = (prod: Item[], maps: Mapping[], sand: Item[], f = facts()) => validateChanges(prod, compareConfigs(maps, prod, sand).changes, f).filter((c) => c.level === "error")
  const lt = [map("leaveType", "p", "s", leave())]
  it("passes a normal change, and lists what was checked", () => {
    const prod = [item("leaveType", "p", leave())]
    const checks = validateChanges(prod, compareConfigs(lt, prod, [item("leaveType", "s", leave({ daysAllowed: 15 }))]).changes, facts())
    expect(countLevel(checks, "error")).toBe(0)
    expect(checks.filter((c) => c.level === "pass").length).toBeGreaterThan(5)
  })
  it("refuses values their own screen would refuse", () => {
    expect(errors([item("leaveType", "p", leave())], lt, [item("leaveType", "s", leave({ daysAllowed: -1 }))])).toHaveLength(1)
  })
  it("refuses a name used twice", () => expect(errors([dept("a", "Sales")], [], [dept("n", "sales", "XYZ")]).map((e) => e.title)).toEqual(["Duplicates"]))
  it("refuses to delete a department with people in it", () => {
    expect(errors([dept("p", "Sales")], [map("department", "p", "s", { name: "Sales", code: "SAL" })], [], facts({ peopleIn: { p: 3 } }))[0].message).toContain("3 people")
  })
  it("refuses to leave no leave type", () => expect(errors([item("leaveType", "p", leave())], lt, [item("leaveType", "s", leave({ isActive: false }))])[0].title).toBe("Leave policy"))
  it("refuses an approval rule with nobody to approve", () => {
    const set = (v: string) => ({ value: v })
    expect(errors([item("setting", "leaveApprover", set("manager"))], [map("setting", "leaveApprover", "leaveApprover", set("manager"))], [item("setting", "leaveApprover", set("hr"))], facts({ hrApprovers: 0 }))[0].title).toBe("Approvals")
  })
  it("only warns when people used more than a new yearly allowance", () => {
    const prod = [item("leaveType", "p", leave())]
    const c = compareConfigs(lt, prod, [item("leaveType", "s", leave({ daysAllowed: 5 }))]).changes
    const checks = validateChanges(prod, c, facts({ overused: { p: 2 } }))
    expect([countLevel(checks, "error"), countLevel(checks, "warning")]).toEqual([0, 1])
  })
})

describe("showing values", () => {
  it("uses words", () => {
    const none = () => "?"
    expect(showValue("setting", "leaveApprover", "value", "hr", none)).toBe("HR only")
    expect(showValue("setting", "weekendDays", "value", [0, 6], none)).toBe("Sunday, Saturday")
    expect(showValue("holiday", "h", "locationId", null, none)).toBe("Everyone")
    expect(showValue("leaveType", "x", "isPaid", false, none)).toBe("No")
    expect(sameValue({ a: 1, b: null }, { b: null, a: 1 })).toBe(true)
  })
})

describe("who sees the Sandbox page", () => {
  const has = (role: string, inside = false) => visibleGroups(role, inside).some((g) => g.items.some((i) => i.href === "/sandbox"))
  it("shows it to admins, and to every test person inside a sandbox", () => {
    expect(["SUPER_ADMIN", "HR_ADMIN"].map((r) => has(r))).toEqual([true, true])
    expect(["HR_MANAGER", "MANAGER", "EMPLOYEE"].map((r) => has(r))).toEqual([false, false, false])
    expect(has("EMPLOYEE", true)).toBe(true)
  })
})

/** Mail leaves the app only through lib/org-mail.ts, which holds back a sandbox's emails. */
it("sends no email around lib/org-mail.ts", () => {
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) && !e.name.includes(".test.") ? [path.join(dir, e.name)] : []))
  const users = ["app", "server", "lib", "components"].flatMap((d) => files(d)).filter((f) => /\bsendMail\b/.test(readFileSync(f, "utf8"))).map((f) => f.replace(/\\/g, "/")).sort()
  expect(users).toEqual(["lib/mail.ts", "lib/org-mail.ts"])
}, 60_000) // reads every source file, which is slow on a busy computer
