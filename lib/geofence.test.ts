import { describe, expect, it } from "vitest"
import { decideCheckIn, distanceM, distanceText, fenceOf, officesFor, readPoint, type Office } from "./geofence"

// Two offices about 25 km apart (Gurugram and Noida), and one not on the map
const gurugram: Office = { id: "g", name: "Gurugram HQ", latitude: 28.4595, longitude: 77.0266, radiusM: 200 }
const noida: Office = { id: "n", name: "Noida", latitude: 28.5355, longitude: 77.391, radiusM: 300 }
const unplaced: Office = { id: "u", name: "Pune", latitude: null, longitude: null, radiusM: 200 }
const atGurugram = { lat: 28.4596, lng: 77.0267, accuracy: 10 } // about 15 m from the office
const kmAway = { lat: 28.4685, lng: 77.0266, accuracy: 10 } // about 1 km north

describe("distanceM", () => {
  it("is zero for the same point and about 1 km for 0.009 degrees of latitude", () => {
    expect(distanceM(atGurugram, atGurugram)).toBe(0)
    expect(distanceM({ lat: 28.4595, lng: 77.0266 }, kmAway)).toBeGreaterThan(990)
    expect(distanceM({ lat: 28.4595, lng: 77.0266 }, kmAway)).toBeLessThan(1010)
  })
})

describe("readPoint", () => {
  it("accepts a valid position and drops a bad accuracy", () => {
    expect(readPoint({ lat: 1, lng: 2, accuracy: 5 })).toEqual({ lat: 1, lng: 2, accuracy: 5 })
    expect(readPoint({ lat: 1, lng: 2, accuracy: -1 })).toEqual({ lat: 1, lng: 2, accuracy: null })
  })
  it("rejects missing, non-number and out-of-range positions", () => {
    expect(readPoint(null)).toBeNull()
    expect(readPoint({ lat: "1", lng: 2 })).toBeNull()
    expect(readPoint({ lat: 91, lng: 2 })).toBeNull()
    expect(readPoint({ lat: 1, lng: NaN })).toBeNull()
  })
})

describe("officesFor", () => {
  it("uses the person's own office when it is on the map", () => {
    expect(officesFor([gurugram, noida], "n").map((o) => o.id)).toEqual(["n"])
  })
  it("uses every office on the map only for someone with no office", () => {
    expect(officesFor([gurugram, noida, unplaced], null).map((o) => o.id)).toEqual(["g", "n"])
  })
  it("has no fence for someone whose own office is not on the map", () => {
    expect(officesFor([gurugram, noida, unplaced], "u")).toEqual([])
  })
  it("is empty when no office is on the map", () => {
    expect(officesFor([unplaced], "u")).toEqual([])
  })
})

describe("fenceOf", () => {
  it("finds the nearest office and whether the point is inside it", () => {
    expect(fenceOf(atGurugram, [gurugram, noida])).toMatchObject({ office: "Gurugram HQ", inside: true })
    expect(fenceOf(kmAway, [gurugram, noida])).toMatchObject({ office: "Gurugram HQ", inside: false })
  })
  it("gives the person the device's accuracy, up to 100 m", () => {
    const edge = { lat: 28.4595 + 0.0025, lng: 77.0266 } // about 280 m away, radius 200
    expect(fenceOf({ ...edge, accuracy: 0 }, [gurugram])!.inside).toBe(false)
    expect(fenceOf({ ...edge, accuracy: 90 }, [gurugram])!.inside).toBe(true)
    const far = { lat: 28.4595 + 0.003, lng: 77.0266 } // about 335 m away
    expect(fenceOf({ ...far, accuracy: 5000 }, [gurugram])!.inside).toBe(false) // only 100 m counts: still 35 m out
  })
  it("is null with no office on the map", () => {
    expect(fenceOf(atGurugram, [unplaced])).toBeNull()
  })
})

describe("distanceText", () => {
  it("shows metres under 1 km and kilometres above", () => {
    expect(distanceText(45)).toBe("45 m")
    expect(distanceText(3240)).toBe("3.2 km")
    expect(distanceText(25400)).toBe("25 km")
  })
})

describe("decideCheckIn", () => {
  const base = { offices: [gurugram], reason: "" }
  it("lets everyone in when the rule is off, or for work from home", () => {
    expect(decideCheckIn({ ...base, mode: "off", workMode: "office", point: kmAway }).ok).toBe(true)
    expect(decideCheckIn({ ...base, mode: "restrict", workMode: "wfh", point: null }).ok).toBe(true)
  })
  it("lets everyone in when no office is on the map", () => {
    expect(decideCheckIn({ ...base, offices: [unplaced], mode: "restrict", workMode: "office", point: null }).ok).toBe(true)
  })
  it("lets people in inside the office area, with no reason", () => {
    const d = decideCheckIn({ ...base, mode: "restrict", workMode: "office", point: atGurugram })
    expect(d).toMatchObject({ ok: true, reason: null, fence: { inside: true } })
  })
  it("blocks outside the area when the rule is restrict, and names the distance", () => {
    const d = decideCheckIn({ ...base, mode: "restrict", workMode: "office", point: kmAway })
    expect(d.ok).toBe(false)
    if (!d.ok) expect(d.message).toContain("1.0 km from Gurugram HQ")
    if (!d.ok) expect(d.needReason).toBeUndefined()
  })
  it("blocks without a location when the rule is restrict", () => {
    expect(decideCheckIn({ ...base, mode: "restrict", workMode: "office", point: null }).ok).toBe(false)
  })
  it("asks for a reason outside the area when the rule is flag, then lets them in", () => {
    const first = decideCheckIn({ ...base, mode: "flag", workMode: "office", point: kmAway })
    expect(first).toMatchObject({ ok: false, needReason: true })
    const second = decideCheckIn({ ...base, mode: "flag", workMode: "office", point: kmAway, reason: " Client visit " })
    expect(second).toMatchObject({ ok: true, reason: "Client visit", fence: { inside: false } })
  })
  it("asks for a reason without a location when the rule is flag", () => {
    expect(decideCheckIn({ ...base, mode: "flag", workMode: "office", point: null })).toMatchObject({ ok: false, needReason: true })
    expect(decideCheckIn({ ...base, mode: "flag", workMode: "office", point: null, reason: "GPS off" })).toMatchObject({ ok: true, fence: null, reason: "GPS off" })
  })
  it("rejects a reason that is too long", () => {
    expect(decideCheckIn({ ...base, mode: "flag", workMode: "office", point: kmAway, reason: "x".repeat(201) }).ok).toBe(false)
  })
})
