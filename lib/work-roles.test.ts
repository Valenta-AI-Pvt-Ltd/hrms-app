import { describe, expect, it } from "vitest"
import { MAX_ROLES, parseRoles, readRoles, roleLine, rolesOf, rolesSummary, rolesText, sortRoles, type WorkRole } from "./work-roles"

const role = (jobTitle: string, fromDate: string | null, toDate: string | null, description: string | null = null): WorkRole => ({ jobTitle, fromDate, toDate, description })

describe("parseRoles", () => {
  it("reads roles, trims them and puts them in career order", () => {
    const r = parseRoles(
      [
        { jobTitle: " Manager ", fromDate: "2022-01-01", toDate: "", description: " Leads the team " },
        { jobTitle: "Developer", fromDate: "2020-01-01", toDate: "2021-12-31" },
      ],
      "day"
    )
    expect(r).toEqual({
      ok: true,
      value: [role("Developer", "2020-01-01", "2021-12-31"), role("Manager", "2022-01-01", null, "Leads the team")],
    })
  })
  it("drops roles left completely empty", () => {
    expect(parseRoles([{ jobTitle: "", fromDate: "", toDate: "", description: "" }, { jobTitle: "Developer" }], "day")).toEqual({ ok: true, value: [role("Developer", null, null)] })
  })
  it("treats nothing as no roles", () => {
    expect(parseRoles(undefined, "day")).toEqual({ ok: true, value: [] })
    expect(parseRoles("", "day")).toEqual({ ok: true, value: [] })
  })
  it("needs a job title once anything else is filled in", () => {
    const r = parseRoles([{ jobTitle: "Developer" }, { fromDate: "2022-01-01" }], "day")
    expect(r).toEqual({ ok: false, message: "Role 2: enter the job title" })
  })
  it("refuses an end before the start, and dates that are not dates", () => {
    expect(parseRoles([{ jobTitle: "Dev", fromDate: "2022-05-01", toDate: "2022-01-01" }], "day").ok).toBe(false)
    expect(parseRoles([{ jobTitle: "Dev", fromDate: "2022-02-30" }], "day").ok).toBe(false)
    expect(parseRoles([{ jobTitle: "Dev", fromDate: "2022-13" }], "month").ok).toBe(false)
  })
  it("reads months for the candidate form", () => {
    expect(parseRoles([{ jobTitle: "Dev", fromDate: "2020-01", toDate: "2021-12" }], "month")).toEqual({ ok: true, value: [role("Dev", "2020-01", "2021-12")] })
    expect(parseRoles([{ jobTitle: "Dev", fromDate: "2020-01-01" }], "month").ok).toBe(false)
  })
  it("limits the number of roles at one company", () => {
    const many = Array.from({ length: MAX_ROLES + 1 }, (_, i) => ({ jobTitle: `Role ${i}` }))
    expect(parseRoles(many, "day").ok).toBe(false)
  })
  it("refuses something that is not a list", () => {
    expect(parseRoles({ jobTitle: "Dev" }, "day").ok).toBe(false)
  })
})

describe("sortRoles", () => {
  it("puts the earliest first and roles without a start last, keeping ties in order", () => {
    const sorted = sortRoles([role("C", null, null), role("B", "2021-01-01", null), role("A", "2020-01-01", null), role("D", "2021-01-01", null)])
    expect(sorted.map((r) => r.jobTitle)).toEqual(["A", "B", "D", "C"])
  })
})

describe("rolesSummary", () => {
  it("shows the latest title, the first start and no end while still in a role", () => {
    const s = rolesSummary([role("Developer", "2020-01-01", "2021-12-31"), role("Manager", "2022-01-01", null)])
    expect(s).toEqual({ jobTitle: "Manager", fromDate: "2020-01-01", toDate: null, current: true })
  })
  it("ends on the last end date once every role has ended", () => {
    const s = rolesSummary([role("Developer", "2018-06-01", "2020-05-31"), role("Lead", "2020-06-01", "2023-03-31")])
    expect(s).toEqual({ jobTitle: "Lead", fromDate: "2018-06-01", toDate: "2023-03-31", current: false })
  })
  it("is empty without roles", () => {
    expect(rolesSummary([])).toEqual({ jobTitle: null, fromDate: null, toDate: null, current: false })
  })
})

describe("rolesText and readRoles", () => {
  it("give the same text whatever order the keys were stored in", () => {
    const stored = [{ toDate: null, jobTitle: "Dev", description: null, fromDate: "2020-01-01" }] // as PostgreSQL may return it
    expect(rolesText(readRoles(stored))).toBe(rolesText([role("Dev", "2020-01-01", null)]))
  })
  it("read their own text back", () => {
    const roles = [role("Developer", "2020-01-01", "2021-12-31"), role("Manager", "2022-01-01", null, "Team of 6")]
    expect(readRoles(rolesText(roles))).toEqual(roles)
  })
  it("treat no roles as empty text, and broken text as no roles", () => {
    expect(rolesText([])).toBe("")
    expect(readRoles("not json")).toEqual([])
    expect(readRoles(null)).toEqual([])
  })
})

describe("roleLine", () => {
  it("shows the title and its period", () => {
    expect(roleLine(role("Developer", "2020-01-01", "2021-12-31"), (d) => d)).toBe("Developer (2020-01-01 – 2021-12-31)")
    expect(roleLine(role("Manager", "2022-01-01", null), (d) => d)).toBe("Manager (2022-01-01 – Present)")
    expect(roleLine(role("Intern", null, null), (d) => d)).toBe("Intern")
  })
})

describe("rolesOf", () => {
  const entry = { roles: null, jobTitle: "Developer", current: "current", fromDate: "2020-01", toDate: "2021-01", description: "Web apps" }
  it("shows an entry from before roles as one role", () => {
    expect(rolesOf(entry)).toEqual([role("Developer", "2020-01", null, "Web apps")])
  })
  it("uses the stored roles when there are any", () => {
    expect(rolesOf({ ...entry, roles: [{ jobTitle: "Manager", fromDate: "2022-01", toDate: null, description: null }] })).toEqual([role("Manager", "2022-01", null)])
  })
  it("has no roles for an entry without a job title", () => {
    expect(rolesOf({ ...entry, jobTitle: null })).toEqual([])
  })
})
