import { describe, expect, it } from "vitest"
import { approvedAtOnce, canActOn, daysWaiting, routeApprover, type RouteNode } from "./approval-routing"

// ceo <- head <- lead <- dev ; ceo <- hrperson
const graph = (overrides: Record<string, Partial<RouteNode>> = {}) => {
  const base: Record<string, RouteNode> = {
    ceo: { managerId: null, available: true },
    head: { managerId: "ceo", available: true },
    lead: { managerId: "head", available: true },
    dev: { managerId: "lead", available: true },
  }
  for (const [k, v] of Object.entries(overrides)) base[k] = { ...base[k], ...v }
  return new Map(Object.entries(base))
}

describe("routeApprover", () => {
  it("goes to the direct manager", () => {
    expect(routeApprover(graph(), "dev", "manager")).toBe("lead")
  })
  it("skips a manager who cannot act today, up the line", () => {
    expect(routeApprover(graph({ lead: { available: false } }), "dev", "manager")).toBe("head")
    expect(routeApprover(graph({ lead: { available: false }, head: { available: false } }), "dev", "manager")).toBe("ceo")
  })
  it("goes to HR when nobody up the line can act, or there is no manager", () => {
    expect(routeApprover(graph({ lead: { available: false }, head: { available: false }, ceo: { available: false } }), "dev", "manager")).toBeNull()
    expect(routeApprover(graph(), "ceo", "manager")).toBeNull()
  })
  it("always goes to HR in hr mode", () => {
    expect(routeApprover(graph(), "dev", "hr")).toBeNull()
  })
  it("survives a loop in the reporting lines", () => {
    const g = graph({ ceo: { managerId: "lead" }, lead: { available: false }, head: { available: false } })
    g.set("ceo", { managerId: "lead", available: false })
    expect(routeApprover(g, "dev", "manager")).toBeNull()
  })
  it("goes to HR when the manager is missing from the workspace", () => {
    expect(routeApprover(graph({ dev: { managerId: "gone" } }), "dev", "manager")).toBeNull()
  })
})

describe("canActOn", () => {
  it("lets the routed person act, whatever their role", () => {
    expect(canActOn({ role: "EMPLOYEE", employeeId: "lead" }, "dev", "lead")).toBe(true)
    expect(canActOn({ role: "MANAGER", employeeId: "head" }, "dev", "lead")).toBe(false)
  })
  it("lets HR roles act on anything except their own request", () => {
    expect(canActOn({ role: "HR_MANAGER", employeeId: "x" }, "dev", "lead")).toBe(true)
    expect(canActOn({ role: "HR_ADMIN", employeeId: "dev" }, "dev", null)).toBe(false)
  })
  it("never lets someone act on their own request", () => {
    expect(canActOn({ role: "MANAGER", employeeId: "dev" }, "dev", "dev")).toBe(false)
  })
  it("leaves requests routed to HR to HR", () => {
    expect(canActOn({ role: "MANAGER", employeeId: "lead" }, "dev", null)).toBe(false)
  })
})

describe("daysWaiting", () => {
  it("counts whole days", () => {
    const now = new Date("2026-12-10T10:00:00Z")
    expect(daysWaiting(new Date("2026-12-07T11:00:00Z"), now)).toBe(2)
    expect(daysWaiting(new Date("2026-12-07T09:00:00Z"), now)).toBe(3)
    expect(daysWaiting(new Date("2026-12-11T09:00:00Z"), now)).toBe(0)
  })
})

describe("a Super Admin's requests", () => {
  // head is a Super Admin reporting to ceo; ceo is a Super Admin with nobody above
  const supers = (o: Record<string, Partial<RouteNode>> = {}) =>
    graph({ ceo: { role: "SUPER_ADMIN", employed: true }, head: { role: "SUPER_ADMIN", employed: true }, ...o })
  it("go only to their own reporting manager, in either mode", () => {
    expect(routeApprover(supers(), "head", "manager")).toBe("ceo")
    expect(routeApprover(supers(), "head", "hr")).toBe("ceo")
    expect(approvedAtOnce(supers(), "head")).toBe(false)
  })
  it("stay with that manager on a day they are on leave, never moving up or to HR", () => {
    expect(routeApprover(supers({ ceo: { role: "SUPER_ADMIN", employed: true, available: false } }), "head", "manager")).toBe("ceo")
  })
  it("need no approval without a reporting manager, or when that manager has left", () => {
    expect(routeApprover(supers(), "ceo", "manager")).toBeNull()
    expect(approvedAtOnce(supers(), "ceo")).toBe(true)
    expect(approvedAtOnce(supers({ ceo: { role: "SUPER_ADMIN", employed: false } }), "head")).toBe(true)
  })
  it("can be decided by that manager only, not by HR, while there is one", () => {
    expect(canActOn({ role: "HR_ADMIN", employeeId: "hr1" }, "head", "ceo", true)).toBe(false)
    expect(canActOn({ role: "SUPER_ADMIN", employeeId: "ceo" }, "head", "ceo", true)).toBe(true)
  })
  it("go to HR when nobody else can act, so a waiting request is never stuck", () => {
    // The manager left after the request was sent, or it was sent before this rule
    expect(canActOn({ role: "HR_ADMIN", employeeId: "hr1" }, "ceo", null, true)).toBe(true)
    expect(canActOn({ role: "MANAGER", employeeId: "lead" }, "ceo", null, true)).toBe(false)
    expect(canActOn({ role: "SUPER_ADMIN", employeeId: "ceo" }, "ceo", null, true)).toBe(false)
  })
  it("change nothing for everyone else", () => {
    expect(routeApprover(supers(), "dev", "manager")).toBe("lead")
    expect(approvedAtOnce(supers(), "dev")).toBe(false)
    expect(canActOn({ role: "HR_ADMIN", employeeId: "hr1" }, "dev", "lead")).toBe(true)
  })
})
