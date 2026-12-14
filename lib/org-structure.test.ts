import { describe, expect, it } from "vitest"
import { makeCode, parseDepartment, parseLocation } from "./org-structure"

describe("makeCode", () => {
  it("uses initials for several words", () => {
    expect(makeCode("Human Resources")).toBe("HR")
    expect(makeCode("R&D Lab")).toBe("RDL")
  })

  it("uses the first letters of a single word", () => {
    expect(makeCode("Engineering")).toBe("ENGI")
  })

  it("has a fallback for a name with no letters", () => {
    expect(makeCode("  !! ")).toBe("DEPT")
  })
})

describe("parseDepartment", () => {
  it("accepts a name and treats an empty code as none", () => {
    const r = parseDepartment({ name: " Finance ", code: "" })
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.value).toEqual({ name: "Finance", code: null })
  })

  it("upper-cases a code", () => {
    const r = parseDepartment({ name: "Finance", code: "fin" })
    expect(r.ok && r.value.code).toBe("FIN")
  })

  it("refuses a short name and a bad code", () => {
    expect(parseDepartment({ name: "F", code: "" }).ok).toBe(false)
    expect(parseDepartment({ name: "Finance", code: "a b" }).ok).toBe(false)
  })
})

describe("parseLocation", () => {
  const good = { name: "Bangalore office", city: "Bangalore", country: "India", timezone: "Asia/Kolkata" }

  it("accepts a valid location", () => {
    expect(parseLocation(good).ok).toBe(true)
  })

  it("refuses a bad time zone or a missing city", () => {
    expect(parseLocation({ ...good, timezone: "Mars/Base" }).ok).toBe(false)
    expect(parseLocation({ ...good, city: "" }).ok).toBe(false)
  })
})