import { describe, expect, it } from "vitest"
import { PROFILE_FIELDS } from "./profile-fields"
import { profileScore, type ProfileDetails } from "./profile-score"

const full: ProfileDetails = {
  photo: "/api/photos/1", phone: "9876543210", personalEmail: "a@example.com", aboutMe: "Hello",
  dateOfBirth: new Date("1990-01-01"), gender: "Female", maritalStatus: "Single", designation: "Engineer",
  departmentId: "d1", locationId: "l1", joinDate: new Date("2024-01-01"), employeeRole: "Team member",
  companyName: "Demo", workMode: "Hybrid", workLocation: "Bangalore", shiftTimings: "9-6", serviceLine: "IT",
}
const extra = Object.fromEntries(PROFILE_FIELDS.filter((f) => f.score).map((f) => [f.key, "x"]))

describe("profileScore", () => {
  it("is 100 only when everything that counts is filled in", () => {
    expect(profileScore(full, extra, 1)).toEqual({ percent: 100, missingOwn: [], missingHr: [] })
    expect(profileScore({ ...full, phone: null }, extra, 1).percent).toBeLessThan(100)
    expect(profileScore(full, extra, 0).missingOwn).toEqual(["Education"])
  })

  it("is 0 when nothing is filled in", () => {
    const empty = Object.fromEntries(Object.keys(full).map((k) => [k, null])) as ProfileDetails
    expect(profileScore(empty, {}, 0).percent).toBe(0)
  })

  it("counts blank text as missing and separates what the employee can add", () => {
    const s = profileScore({ ...full, phone: "  ", gender: null }, { ...extra, currentAddress: " ", fathersName: "", noticePeriod: "" }, 1)
    expect(s.missingOwn).toEqual(["Phone", "Current address", "Father's name"])
    expect(s.missingHr).toEqual(["Gender", "Notice period"])
  })
})
