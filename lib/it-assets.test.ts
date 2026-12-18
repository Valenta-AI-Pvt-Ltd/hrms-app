import { describe, expect, it } from "vitest"
import {
  agreementState, assetKind, endsSoon, everyoneUnder, filtersInUse, inRange, inView, issueLevel, longInactive, matches, readFilters, showingOptions, termPassed, timeLeft,
} from "@/lib/it-assets"

const p = (id: string, managerId: string | null) => ({ id, managerId })
// boss > lead > (a, b); other stands alone
const people = [p("boss", null), p("lead", "boss"), p("a", "lead"), p("b", "lead"), p("other", null)]
const list = (s: Set<string> | null) => s && [...s].sort()

describe("who is in view", () => {
  it("follows the choice of Showing", () => {
    expect(inView("all", "boss", people)).toBeNull()
    expect(list(inView("team_me", "boss", people))).toEqual(["a", "b", "boss", "lead"])
    expect(list(inView("team", "boss", people))).toEqual(["a", "b", "lead"])
    expect(list(inView("direct", "boss", people))).toEqual(["lead"])
    expect(list(inView("me", "boss", people))).toEqual(["boss"])
    expect(list(inView("team_me", "a", people))).toEqual(["a"])
    expect(list(inView("team_me", null, people))).toEqual([])
  })
  it("does not run forever in a circle", () => {
    expect(list(everyoneUnder([p("x", "y"), p("y", "x"), p("z", "z")], "x"))).toEqual(["y"])
    expect(list(everyoneUnder([p("z", "z")], "z"))).toEqual([])
  })
  it("offers all data only for take-home passes", () => {
    expect(showingOptions("takeHome")[0]).toBe("all")
    expect(showingOptions("agreements")).toEqual(["team_me", "team", "direct", "me"])
    expect(readFilters("agreements", { showing: "all" }).showing).toBe("team_me")
    expect(readFilters("security", { showing: "all" }).showing).toBe("team_me")
    expect(readFilters("takeHome", {}).showing).toBe("all")
  })
})

describe("filters", () => {
  it("ignores what is not allowed", () => {
    const f = readFilters("takeHome", { status: "toString", from: "2026-02-31", to: "x", q: ["a", "b"], show: "-5", showing: "nobody" })
    expect(f).toMatchObject({ status: "active", from: "", to: "", q: "", show: 100, showing: "all" })
    expect(filtersInUse(f)).toBe(0)
    expect(readFilters("takeHome", { show: "150" }).show).toBe(200)
    expect(filtersInUse(readFilters("takeHome", { status: "exited", company: "Valenta", q: "x" }))).toBe(2)
  })
  it("searches words in any order, also an ID with #", () => {
    expect(matches("mehta esha", "Esha Mehta", "7110")).toBe(true)
    expect(matches("#7110", "Esha Mehta", "7110")).toBe(true)
    expect(matches("ravi", "Esha Mehta", null)).toBe(false)
    expect(matches("", "anything")).toBe(true)
  })
  it("leaves out rows without a date when a date is chosen", () => {
    expect(inRange(null, { from: "", to: "" })).toBe(true)
    expect(inRange(null, { from: "2026-01-01", to: "" })).toBe(false)
    expect(inRange("2026-01-31", { from: "2026-01-01", to: "2026-01-31" })).toBe(true)
    expect(inRange("2026-02-01", { from: "2026-01-01", to: "2026-01-31" })).toBe(false)
  })
})

describe("agreements", () => {
  it("knows the state", () => {
    expect(agreementState("In use", "2026-12-16", "2026-12-16")).toBe("Active")
    expect(agreementState("In use", "2026-12-15", "2026-12-16")).toBe("Ended")
    expect(agreementState("In use", null, "2026-12-16")).toBe("Active")
    expect(agreementState("Returned", "2028-01-01", "2026-12-16")).toBe("Returned")
  })
  it("says how long is left", () => {
    expect(timeLeft("2028-03-16", "2026-12-16")).toBe("1 yr 3 mo left")
    expect(timeLeft("2028-12-17", "2026-12-16")).toBe("2 yr left")
    expect(timeLeft("2027-01-15", "2026-12-16")).toBe("30 days left")
    expect(timeLeft("2026-12-17", "2026-12-16")).toBe("1 day left")
    expect(timeLeft("2026-12-16", "2026-12-16")).toBe("Ends today")
  })
  it("counts the next 90 days", () => {
    expect(endsSoon("2027-03-16", "2026-12-16")).toBe(true)
    expect(endsSoon("2027-03-17", "2026-12-16")).toBe(false)
    expect(endsSoon("2026-12-15", "2026-12-16")).toBe(false)
  })
  it("fills the bar", () => {
    expect(termPassed("2026-01-01", "2026-01-11", "2026-01-06")).toBe(50)
    expect(termPassed("2027-01-01", "2028-01-01", "2026-12-16")).toBe(0)
    expect(termPassed("2024-01-01", "2025-01-01", "2026-12-16")).toBe(100)
    expect(termPassed("2026-01-01", "2026-01-01", "2026-12-16")).toBe(100)
  })
})

it("recognises the asset", () => {
  expect(["Dell laptop", "MacBook Pro", "Head set", "Headphones", "Monitor", "Logitech mouse", "Keyboard", "UPS", "Chair"].map(assetKind)).toEqual(
    ["Laptop", "Laptop", "Headset", "Headphones", "Monitor", "Mouse", "Keyboard", "UPS", "Other"]
  )
})

it("colours issues and long inactive logins as in the design", () => {
  expect([1, 3, 5, 6, 7, 8, 15].map(issueLevel)).toEqual(["low", "low", "low", "medium", "medium", "high", "high"])
  expect([null, 0, 30, 31].map(longInactive)).toEqual([false, false, false, true])
})
