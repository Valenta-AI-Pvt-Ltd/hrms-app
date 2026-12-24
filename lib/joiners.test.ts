import { describe, expect, it } from "vitest"
import {
  canSubmit, DOC_SLOTS, NEXT_ACTION, progressOf, requiredSlots, stepComplete, STEP_KEYS, validateAdd,
  type JoinerShape,
} from "./joiners"

// A saved candidate carries more fields than the rule reads, such as the optional About you text
const full: JoinerShape & { aboutMe: string | null } = {
  firstName: "Priya", lastName: "Nair", dateOfBirth: new Date("1996-03-14"), fatherName: "Ramesh Nair",
  gender: "Female", maritalStatus: "Married", emergencyName: "Ramesh", emergencyNumber: "+91 98450 22345",
  aboutMe: "Data scientist", curStreet: "Flat 304", curCity: "Bengaluru", curState: "Karnataka", curPin: "560103",
  curCountry: "India", permSame: true, permStreet: null, skills: ["Python", "SQL"], isFresher: false, noDependents: false,
}
const counts = (over: Partial<{ docs: string[]; education: number; experience: number; dependents: number }> = {}) => ({
  docs: new Set(over.docs ?? ["resume", "offer", "relieving", "degree", "aadhaar", "pan", "photo", "payslip_1", "payslip_2", "payslip_3"]),
  education: over.education ?? 2, experience: over.experience ?? 1, dependents: over.dependents ?? 2,
})

describe("stepComplete", () => {
  it("About you needs every personal field, but not the optional About you text", () => {
    expect(stepComplete(full, "about", counts())).toBe(true)
    const blankAbout = { ...full, aboutMe: "" }
    const noAbout = { ...full, aboutMe: null }
    expect(stepComplete(blankAbout, "about", counts())).toBe(true)
    expect(stepComplete(noAbout, "about", counts())).toBe(true)
    expect(stepComplete({ ...full, fatherName: "" }, "about", counts())).toBe(false)
    expect(stepComplete({ ...full, dateOfBirth: null }, "about", counts())).toBe(false)
  })
  it("Address needs the country too", () => {
    expect(stepComplete({ ...full, curCountry: "" }, "address", counts())).toBe(false)
  })
  it("Address is done when permanent is the same as current", () => {
    expect(stepComplete(full, "address", counts())).toBe(true)
    expect(stepComplete({ ...full, permSame: false, permStreet: null }, "address", counts())).toBe(false)
    expect(stepComplete({ ...full, permSame: false, permStreet: "12/4 Temple Rd" }, "address", counts())).toBe(true)
  })
  it("Joining needs resume, offer and (unless fresher) relieving, not skills", () => {
    expect(stepComplete(full, "joining", counts())).toBe(true)
    expect(stepComplete(full, "joining", counts({ docs: ["resume", "offer"] }))).toBe(false) // no relieving
    expect(stepComplete({ ...full, isFresher: true }, "joining", counts({ docs: ["resume", "offer"] }))).toBe(true)
    expect(stepComplete({ ...full, skills: [] }, "joining", counts())).toBe(true) // skills count on Experience
  })
  it("Experience needs at least one skill, as skills are typed on that step", () => {
    expect(stepComplete(full, "experience", counts())).toBe(true)
    expect(stepComplete({ ...full, skills: [] }, "experience", counts())).toBe(false)
    expect(stepComplete({ ...full, isFresher: true, skills: [] }, "experience", counts({ experience: 0 }))).toBe(false)
    expect(stepComplete(full, "experience", counts({ experience: 0 }))).toBe(false) // not a fresher, no company
  })
  it("Education needs both a degree row and the degree certificate", () => {
    expect(stepComplete(full, "education", counts())).toBe(true)
    expect(stepComplete(full, "education", counts({ education: 0 }))).toBe(false) // no row
    expect(stepComplete(full, "education", counts({ docs: ["resume", "offer"] }))).toBe(false) // no degree doc
  })
  it("Experience and Payslips are skipped for a fresher", () => {
    const fresher = { ...full, isFresher: true }
    expect(stepComplete(fresher, "experience", counts({ experience: 0 }))).toBe(true)
    expect(stepComplete(fresher, "payslips", counts({ docs: ["resume"] }))).toBe(true)
    expect(stepComplete(full, "payslips", counts({ docs: ["payslip_1", "payslip_2"] }))).toBe(false)
  })
  it("Dependents is done when there are none", () => {
    expect(stepComplete({ ...full, noDependents: true }, "dependents", counts({ dependents: 0 }))).toBe(true)
    expect(stepComplete(full, "dependents", counts({ dependents: 0 }))).toBe(false)
  })
  it("the review step never counts as complete on its own", () => {
    expect(stepComplete(full, "review", counts())).toBe(false)
  })
})

describe("progressOf / canSubmit", () => {
  it("a fully filled joiner is 100% and may submit", () => {
    const p = progressOf(full, counts())
    expect(p.percent).toBe(100)
    expect(p.done).toHaveLength(STEP_KEYS.length - 1) // all but review
    expect(canSubmit(full, counts())).toBe(true)
  })
  it("a missing document drops the percentage and blocks submit", () => {
    const c = counts({ docs: ["resume", "offer", "relieving", "aadhaar", "pan"] }) // no photo, no payslips
    expect(progressOf(full, c).percent).toBeLessThan(100)
    expect(canSubmit(full, c)).toBe(false)
  })
})

describe("requiredSlots", () => {
  it("drops the relieving letter and payslips for a fresher, and passport is never required", () => {
    const exp = requiredSlots({ isFresher: false }).map((d) => d.slot)
    expect(exp).toContain("relieving")
    expect(exp).toContain("payslip_1")
    expect(exp).not.toContain("passport")
    expect(exp).toHaveLength(10) // 11 slots minus optional passport

    const fresher = requiredSlots({ isFresher: true }).map((d) => d.slot)
    expect(fresher).not.toContain("relieving")
    expect(fresher).not.toContain("payslip_1")
    expect(fresher).toHaveLength(6) // resume, offer, degree, aadhaar, pan, photo
  })
  it("has 11 slots in total with payslips HR-manager-only", () => {
    expect(DOC_SLOTS).toHaveLength(11)
    expect(DOC_SLOTS.filter((d) => d.hrManagerOnly).map((d) => d.slot)).toEqual(["payslip_1", "payslip_2", "payslip_3"])
  })
})

describe("validateAdd", () => {
  const ok = { firstName: "Karan", lastName: "Bedi", personalEmail: "karanbedi@gmail.com", designation: "Full Stack Developer", joiningDate: "2027-01-25", location: "Delhi", reportingManagerId: "emp1" }
  it("accepts a complete add form", () => {
    expect(validateAdd(ok)).toEqual({ ok: true })
  })
  it("checks the email and the required job fields", () => {
    expect(validateAdd({ ...ok, personalEmail: "nope" })).toMatchObject({ problem: expect.stringContaining("valid personal email") })
    expect(validateAdd({ ...ok, reportingManagerId: "" })).toMatchObject({ problem: expect.stringContaining("reporting manager") })
    expect(validateAdd({ ...ok, joiningDate: "" })).toMatchObject({ problem: expect.stringContaining("joining date") })
  })
})

describe("NEXT_ACTION", () => {
  it("maps every stage to a next step", () => {
    expect(NEXT_ACTION.INVITE_NOT_SENT.action).toBe("send_link")
    expect(NEXT_ACTION.SUBMITTED.action).toBe("review")
    expect(NEXT_ACTION.READY.action).toBe("convert")
    expect(NEXT_ACTION.CONVERTED.action).toBe("view_profile")
  })
})
