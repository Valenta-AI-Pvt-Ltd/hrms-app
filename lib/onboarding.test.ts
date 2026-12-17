import { describe, expect, it } from "vitest"
import { doneItems, fitsOnboarding, ITEMS, KEYS, mayTick, onboardingFiltersInUse, percent, progressOf, readOnboardingFilters, type Joiner } from "./onboarding"

const read = (sp: Record<string, string>) => readOnboardingFilters(sp, true)

describe("onboarding rules", () => {
  it("has 14 different items", () => {
    expect(ITEMS).toHaveLength(14)
    expect(new Set(KEYS).size).toBe(14)
  })

  it("decides who may tick", () => {
    const nobody = { isHr: false, isSelf: false, isAbove: false }
    expect(mayTick({ ...nobody, isHr: true })).toEqual(KEYS)
    expect(mayTick({ ...nobody, isSelf: true })).toEqual(KEYS)
    expect(mayTick({ ...nobody, isAbove: true })).toEqual(["manager_call", "first_week_goals"])
    expect(mayTick(nobody)).toEqual([])
  })

  it("counts the progress", () => {
    expect(doneItems(["laptop", "an old item", "profile"])).toEqual(["profile", "laptop"])
    expect(percent(0, 0)).toBe(0)
    expect(percent(7, 14)).toBe(50)
    expect(percent(999, 1000)).toBe(99)
    expect(percent(14, 14)).toBe(100)
    expect(progressOf(KEYS.slice(1))).toBe("pending")
    expect(progressOf(KEYS)).toBe("complete")
  })
})

describe("onboarding filters", () => {
  it("ignores what is not allowed in the address", () => {
    const f = read({ yes: "laptop,nothing,profile", no: "profile,buddy", progress: "half", addedFrom: "2026-02-31", page: "-4", size: "7", showing: "x" })
    expect(f).toMatchObject({ yes: ["profile", "laptop"], no: ["buddy"], progress: "", addedFrom: "", page: 1, size: 25 })
    expect(onboardingFiltersInUse(f)).toBe(3)
    expect(onboardingFiltersInUse(read({ addedFrom: "2026-12-01", addedTo: "2026-12-02", by: "hema" }))).toBe(2)
  })

  it("finds the right joiners", () => {
    const joiner: Joiner = { person: { name: "Asha Rao", code: "1978", email: "asha@example.test" }, addedDay: "2026-12-10", changedDay: "2026-12-12", changedBy: { name: "Hema", code: "7" }, done: ["laptop"] }
    const fits = (sp: Record<string, string>, more: Partial<Joiner> = {}) => fitsOnboarding({ ...joiner, ...more }, read(sp))
    expect(fits({})).toBe(true)
    expect(fits({ q: "1978" })).toBe(true)
    expect(fits({ q: "ravi" })).toBe(false)
    expect(fits({ addedFrom: "2026-12-10", addedTo: "2026-12-10" })).toBe(true)
    expect(fits({ addedFrom: "2026-12-11" })).toBe(false)
    expect(fits({ yes: "laptop", no: "buddy" })).toBe(true)
    expect(fits({ no: "laptop" })).toBe(false)
    expect(fits({ by: "hema" })).toBe(true)
    expect(fits({ changedTo: "2026-12-31" }, { changedDay: null, changedBy: null })).toBe(false)
    expect(fits({ by: "hema" }, { changedDay: null, changedBy: null })).toBe(false)
  })
})
