import { describe, expect, it } from "vitest"
import { buildChanges, changedKeys, describeChanges, withChanges, type Changes, type Details } from "./profile-request"

const now: Details = {
  fields: { firstName: "Esha", lastName: "Mehta", dateOfBirth: "1996-12-15", maritalStatus: "", passportNumber: "" },
  lists: { workExperience: [], education: [{ id: "a", school: "A", degree: "BSc" }, { id: "b", school: "B" }], dependents: [] },
}
const build = (sent: Parameters<typeof buildChanges>[2], waiting: Changes | null = null) => {
  const r = buildChanges(now, waiting, sent)
  if (!r.ok) throw new Error(r.message)
  return r.value
}

describe("buildChanges", () => {
  it("keeps only real differences and ignores what cannot be asked for", () => {
    expect(build({ fields: { firstName: " Esha ", lastName: "Shah", pipStartDate: "2026-01-01", designation: "CEO" } })).toEqual({ fields: { lastName: "Shah" }, lists: {} })
    expect(build({ fields: { lastName: "Mehta" } })).toBeNull()
  })
  it("adds to a waiting request, and drops a part that is put back", () => {
    const waiting: Changes = { fields: { lastName: "Shah" }, lists: {} }
    expect(build({ fields: { passportNumber: "Z1" } }, waiting)?.fields).toEqual({ lastName: "Shah", passportNumber: "Z1" })
    expect(build({ fields: { lastName: "Mehta" } }, waiting)).toBeNull()
  })
  it("keeps new, changed and removed rows only", () => {
    const c = build({ lists: { education: { rows: [{ id: "a", school: "A", degree: "MSc" }, { school: "C" }, { id: "gone", school: "X" }], removed: ["b", "gone"] } } })!
    expect(c.lists.education?.rows.map((r) => [r.id, r.school, r.degree])).toEqual([["a", "A", "MSc"], [undefined, "C", ""]])
    expect(c.lists.education?.removed).toEqual(["b"])
    expect(changedKeys(c)).toEqual(["education"])
  })
  it("refuses an empty name and bad dates", () => {
    expect(buildChanges(now, null, { fields: { firstName: " " } })).toEqual({ ok: false, message: "First name is required" })
    expect(buildChanges(now, null, { fields: { dateOfBirth: "2026-02-30" } }).ok).toBe(false)
  })
})

it("the form starts with the waiting request, and sending it again changes nothing", () => {
  const c = build({ fields: { lastName: "Shah" }, lists: { education: { rows: [{ id: "a", school: "A", degree: "MSc" }, { school: "C" }], removed: ["b"] } } })!
  const form = withChanges(now, c)
  expect(form.fields.lastName).toBe("Shah")
  expect(form.lists.education.rows.map((r) => r.school)).toEqual(["A", "C"])
  expect(build({ fields: form.fields, lists: form.lists }, c)).toEqual(c)
})

it("describeChanges shows old and new", () => {
  const c = build({ fields: { dateOfBirth: "1996-12-16" }, lists: { education: { rows: [{ id: "a", school: "A", degree: "MSc" }], removed: ["b"] } } })!
  expect(describeChanges(now, c)).toEqual([
    { label: "Date of birth", from: "15 Dec 1996", to: "16 Dec 1996" },
    { label: "Education: A", from: "Degree / diploma: BSc", to: "Degree / diploma: MSc" },
    { label: "Education: remove", from: "School name: B", to: "" },
  ])
})

describe("describeChanges: roles", () => {
  const roles = (list: { jobTitle: string; fromDate: string; toDate: string | null }[]) => JSON.stringify(list.map((r) => ({ ...r, description: null })))
  const job = { id: "w", companyName: "Valenta", relevance: "", jobTitle: "Developer", fromDate: "2020-01-01", toDate: "", description: "", roles: roles([{ jobTitle: "Developer", fromDate: "2020-01-01", toDate: null }]) }
  const current: Details = { ...now, lists: { ...now.lists, workExperience: [job] } }

  it("shows the roles in words, and not the fields that follow from them", () => {
    const sent = { lists: { workExperience: { removed: [], rows: [{ ...job, roles: roles([{ jobTitle: "Developer", fromDate: "2020-01-01", toDate: "2021-12-31" }, { jobTitle: "Manager", fromDate: "2022-01-01", toDate: null }]) }] } } }
    const built = buildChanges(current, null, sent)
    if (!built.ok || !built.value) throw new Error("expected a change")
    const lines = describeChanges(current, built.value, (d) => d)
    expect(lines).toEqual([
      {
        label: "Work experience: Valenta",
        from: "Roles: Developer (2020-01-01 – Present)",
        to: "Roles: Developer (2020-01-01 – 2021-12-31)\nManager (2022-01-01 – Present)",
      },
    ])
  })
})
