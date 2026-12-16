import { describe, expect, it } from "vitest"
import { canActOn, daysWaiting, routeApprover, type RouteNode } from "./approval-routing"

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
