import { describe, expect, it } from "vitest"
import { filterPlaces, findPlace } from "@/lib/places"
import { cityList, countryList, isPlaceCode, stateList } from "@/server/places"

const list = [
  { code: "AN", name: "Andaman and Nicobar Islands" },
  { code: "KA", name: "Karnataka" },
  { code: "KL", name: "Kerala" },
  { code: "MH", name: "Maharashtra" },
]

describe("findPlace", () => {
  it("matches a saved name ignoring case and spaces", () => {
    expect(findPlace(list, " karnataka ")?.code).toBe("KA")
  })
  it("finds nothing for a blank, unknown or not-yet-loaded name", () => {
    expect(findPlace(list, "")).toBeNull()
    expect(findPlace(list, "asdfsaf")).toBeNull()
    expect(findPlace(null, "Kerala")).toBeNull()
  })
})

describe("filterPlaces", () => {
  it("shows names that start with the text first, then names that contain it", () => {
    // "ma": Maharashtra starts with it; Andaman only contains it
    expect(filterPlaces(list, "ma").shown.map((p) => p.code)).toEqual(["MH", "AN"])
  })
  it("shows everything when nothing is typed, and says how many more are hidden", () => {
    expect(filterPlaces(list, "").shown).toHaveLength(4)
    const r = filterPlaces(list, "", 2)
    expect(r.shown).toHaveLength(2)
    expect(r.more).toBe(2)
  })
  it("returns nothing when no name matches", () => {
    expect(filterPlaces(list, "zzz")).toEqual({ shown: [], more: 0 })
  })
})

describe("place data", () => {
  it("lists countries, then only the states of the chosen country, then only the cities of the chosen state", async () => {
    const countries = await countryList()
    expect(countries.length).toBeGreaterThan(200)
    expect(countries.find((c) => c.code === "IN")?.name).toBe("India")

    const states = await stateList("IN")
    expect(states.some((s) => s.name === "Maharashtra")).toBe(true)
    expect(states.some((s) => s.name === "California")).toBe(false)

    const cities = await cityList("IN", "MH")
    expect(cities.some((c) => c.name === "Mumbai")).toBe(true)
    expect(cities.some((c) => c.name === "Bengaluru")).toBe(false)
    expect(new Set(cities.map((c) => c.name)).size).toBe(cities.length) // each name once
  })
  it("refuses codes that are not short letters and digits", async () => {
    expect(isPlaceCode("IN")).toBe(true)
    expect(isPlaceCode("../x")).toBe(false)
    expect(await stateList("../../etc")).toEqual([])
    expect(await cityList("IN", "a/b")).toEqual([])
  })
})
