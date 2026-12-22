import { describe, expect, it } from "vitest"
import {
  checkItems, clearanceFiltersInUse, fitsClearance, fromToday, inOrder, isOverdue, mayWork, newItems, nextStep, progressOf, readClearanceFilters, STEP_KEYS,
  type Item, type Leaver,
} from "./clearance"
import type { Search } from "./it-assets"

const TODAY = "2026-12-18"

describe("who works on a step", () => {
  const nobody = { isHr: false, isSelf: false, isManager: false, signs: [] }
  it("is the manager, the chosen people or HR", () => {
    expect(STEP_KEYS.filter((s) => mayWork(s, { ...nobody, isManager: true }))).toEqual(["manager"])
    expect(STEP_KEYS.filter((s) => mayWork(s, { ...nobody, signs: ["it", "finance"] }))).toEqual(["it", "finance"])
    expect(STEP_KEYS.filter((s) => mayWork(s, { ...nobody, isHr: true }))).toEqual(STEP_KEYS)
    expect(STEP_KEYS.some((s) => mayWork(s, nobody))).toBe(false)
  })
  it("is never the person who leaves", () => {
    expect(STEP_KEYS.some((s) => mayWork(s, { isHr: true, isSelf: true, isManager: true, signs: ["it"] }))).toBe(false)
  })
})

it("finds the next sign-off, also when an earlier one was opened again", () => {
  expect(nextStep([])).toBe("manager")
  expect(nextStep(["manager", "admin"])).toBe("it")
  expect(nextStep(STEP_KEYS)).toBeNull()
  expect([0, 1, 4, 5].map(progressOf)).toEqual(["not_started", "in_progress", "in_progress", "cleared"])
})

describe("the items of a step", () => {
  const saved = newItems("admin")
  const extra = (name: string): Item => ({ name, status: "PENDING", date: "", remarks: "", extra: true })
  const change = (n: number, c: Partial<Item>) => saved.map((i, k) => (k === n ? { ...i, ...c } : i))

  it("puts today on a finished item and takes the date from the others", () => {
    const r = checkItems(saved, saved.map((i, n) => ({ ...i, status: n ? "NA" : "DONE", date: n ? "2026-12-01" : "" })), TODAY) as Item[]
    expect(r.map((i) => i.date)).toEqual([TODAY, "", ""])
  })
  it("keeps the items of the form", () => {
    expect(checkItems(saved, saved.slice(1), TODAY)).toMatch(/Reload/)
    expect(checkItems(saved, [], TODAY)).toMatch(/Reload/)
    expect(checkItems(saved, change(0, { name: "Chair" }), TODAY)).toMatch(/Reload/)
  })
  it("lets the signer add and remove own items, and decides itself which they are", () => {
    const r = checkItems(saved, [...saved, { ...extra("Parking card"), extra: false }], TODAY) as Item[]
    expect(r.map((i) => i.extra)).toEqual([false, false, false, true])
    expect(checkItems(r, saved, TODAY)).toHaveLength(3)
    expect(checkItems(saved, [...saved, extra("")], TODAY)).toMatch(/Write the name/)
    expect(checkItems(saved, [...saved, extra("desk")], TODAY)).toMatch(/twice/)
  })
  it("refuses a wrong date and one in the future", () => {
    expect(checkItems(saved, change(0, { status: "DONE", date: "2026-12-19" }), TODAY)).toMatch(/future/)
    expect(checkItems(saved, change(0, { status: "DONE", date: "2026-02-30" }), TODAY)).toMatch(/Enter the date/)
  })
})

it("says how far away the relieving date is", () => {
  expect(["2026-12-18", "2026-12-19", "2026-12-30", "2026-12-15"].map((d) => fromToday(d, TODAY))).toEqual(["Today", "In 1 day", "In 12 days", "3 days ago"])
  expect(isOverdue({ relieving: TODAY, cleared: false }, TODAY)).toBe(false)
  expect(isOverdue({ relieving: "2026-12-17", cleared: false }, TODAY)).toBe(true)
  expect(isOverdue({ relieving: "2026-12-17", cleared: true }, TODAY)).toBe(false)
})

describe("the filters", () => {
  const read = (sp: Search, all = true) => readClearanceFilters(sp, all)
  const c: Leaver = { person: { name: "Esha Nair", code: "EMP7", email: "esha@example.test" }, designation: "Analyst", manager: { id: "m1" }, relieving: "2026-12-31", signed: ["manager"] }
  const fits = (sp: Search, who: Partial<Leaver> = {}) => fitsClearance({ ...c, ...who }, read(sp))

  it("offers all data only to HR and the signers", () => {
    expect(read({}).showing).toBe("all")
    expect(read({ showing: "all" }, false).showing).toBe("team_me")
  })
  it("leaves out what is not allowed and counts the rest", () => {
    const f = read({ progress: "cleared,later", pending: "it,boss", relievingFrom: "2026-12-01", relievingTo: "2026-12-31", reportingTo: "m1", size: "7", page: "-3" })
    expect(f).toMatchObject({ progress: ["cleared"], pending: ["it"], size: 25, page: 1 })
    expect(clearanceFiltersInUse(f)).toBe(4)
    expect(clearanceFiltersInUse(read({}))).toBe(0)
  })
  it("finds the right people", () => {
    for (const sp of [{}, { q: "nair emp7" }, { designation: "Analyst" }, { relievingTo: "2026-12-31" }, { reportingTo: "m1" }, { progress: "in_progress" }, { pending: "hr,it" }]) expect(fits(sp), JSON.stringify(sp)).toBe(true)
    for (const sp of [{ q: "ravi" }, { designation: "Anal" }, { relievingTo: "2026-12-30" }, { reportingTo: "m2" }, { progress: "cleared,not_started" }, { pending: "manager" }]) expect(fits(sp), JSON.stringify(sp)).toBe(false)
    expect(fits({ pending: "hr" }, { signed: STEP_KEYS })).toBe(false)
  })
  it("puts the next to leave on top and the cleared ones below", () => {
    const list = [["2026-11-01", true], ["2027-01-10", false], ["2026-12-01", true], ["2026-12-20", false]] as const
    expect(list.map(([relieving, cleared]) => ({ relieving, cleared })).sort(inOrder).map((x) => x.relieving)).toEqual(["2026-12-20", "2027-01-10", "2026-12-01", "2026-11-01"])
  })
})
