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

describe("the state of a location", () => {
  const pune = { name: "Pune HQ", city: "Pune", country: "India", timezone: "Asia/Kolkata" }
  const state = (v: object) => { const p = parseLocation({ ...pune, ...v }); return p.ok ? p.value.state : p.message }
  it("is a code from the list, or empty", () => {
    expect(state({ state: "MH" })).toBe("MH")
    expect([state({}), state({ state: "" }), state({ state: null })]).toEqual([null, null, null])
    expect([state({ state: "Maharashtra" }), state({ state: "toString" })]).toEqual(["Choose a state from the list", "Choose a state from the list"])
  })
  it("is not kept outside India", () => expect(state({ country: "United Kingdom", timezone: "Europe/London", state: "MH" })).toBeNull())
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

  it("leaves the office off the map when latitude and longitude are blank, with the default area", () => {
    const p = parseLocation({ ...good, latitude: "", longitude: "" })
    expect(p).toMatchObject({ ok: true, value: { latitude: null, longitude: null, radiusM: 200 } })
  })

  it("reads the office position and area from the form's text", () => {
    const p = parseLocation({ ...good, latitude: " 12.9716 ", longitude: "77.5946", radiusM: "350" })
    expect(p).toMatchObject({ ok: true, value: { latitude: 12.9716, longitude: 77.5946, radiusM: 350 } })
  })

  it("refuses half a position, out-of-range numbers and a bad area", () => {
    expect(parseLocation({ ...good, latitude: "12.9", longitude: "" }).ok).toBe(false)
    expect(parseLocation({ ...good, latitude: "abc", longitude: "77" }).ok).toBe(false)
    expect(parseLocation({ ...good, latitude: "91", longitude: "77" }).ok).toBe(false)
    expect(parseLocation({ ...good, latitude: "12", longitude: "181" }).ok).toBe(false)
    expect(parseLocation({ ...good, radiusM: "10" }).ok).toBe(false)
    expect(parseLocation({ ...good, radiusM: "250.5" }).ok).toBe(false)
  })
})