import { PROFILE_FIELDS } from "@/lib/profile-fields"

// Profile Completion %: how many of the details we ask for are filled in. No database access here.

const ITEMS = [
  { key: "photo", label: "Profile photo", own: true },
  { key: "phone", label: "Phone", own: true },
  { key: "personalEmail", label: "Personal email", own: true },
  { key: "aboutMe", label: "About me", own: true },
  { key: "dateOfBirth", label: "Date of birth", own: true },
  { key: "gender", label: "Gender", own: false },
  { key: "maritalStatus", label: "Marital status", own: true },
  { key: "designation", label: "Designation", own: false },
  { key: "departmentId", label: "Department", own: false },
  { key: "locationId", label: "Location", own: false },
  { key: "joinDate", label: "Date of joining", own: false },
  { key: "employeeRole", label: "Role", own: false },
  { key: "companyName", label: "Company", own: false },
  { key: "workMode", label: "Work mode", own: false },
  { key: "workLocation", label: "Work location", own: false },
  { key: "shiftTimings", label: "Shift timings", own: false },
  { key: "serviceLine", label: "Service line", own: false },
] as const

// The manager is left out on purpose: the person at the top has none and could never reach 100%.
export type ProfileDetails = Record<(typeof ITEMS)[number]["key"], string | Date | null>

export type ProfileScore = {
  percent: number
  missingOwn: string[] // the employee can fill these in, some after approval by HR
  missingHr: string[] // only HR can
}

const filled = (v: string | Date | null) => (typeof v === "string" ? v.trim() !== "" : v !== null)

/** extra: the details from lib/profile-fields.ts, of which only those marked "score" count. */
export function profileScore(details: ProfileDetails, extra: Record<string, string>, educationRows: number): ProfileScore {
  const items = [
    ...ITEMS.map((i) => ({ label: i.label, own: i.own as boolean, done: filled(details[i.key]) })),
    ...PROFILE_FIELDS.filter((f) => f.score).map((f) => ({ label: f.label, own: !!(f.own || f.request), done: filled(extra[f.key] ?? null) })),
    { label: "Education", own: true, done: educationRows > 0 },
  ]
  const missing = items.filter((i) => !i.done)
  return {
    // Rounded down, so 100% always means nothing is missing
    percent: Math.floor(((items.length - missing.length) / items.length) * 100),
    missingOwn: missing.filter((i) => i.own).map((i) => i.label),
    missingHr: missing.filter((i) => !i.own).map((i) => i.label),
  }
}
