// Pre-onboarding ("joiners") rules: the pipeline stages, the candidate form's steps and fields, the
// documents to verify, progress, and the static tables the Field map and Access tabs show. Pure, no
// database, so the HR pages, the public form and the server all agree and it can be tested.

export const ONBOARDING_STAGES = ["INVITE_NOT_SENT", "INVITED", "FILLING_IN", "SUBMITTED", "CHANGES_REQUESTED", "READY", "CONVERTED"] as const
export type OnboardingStage = (typeof ONBOARDING_STAGES)[number]

type StageInfo = { label: string; waiting: string; tone: "grey" | "blue" | "amber" | "violet" | "green" }
export const STAGE: Record<OnboardingStage, StageInfo> = {
  INVITE_NOT_SENT: { label: "Invite not sent", waiting: "Waiting on HR", tone: "grey" },
  INVITED: { label: "Invited", waiting: "Waiting on candidate", tone: "blue" },
  FILLING_IN: { label: "Filling in", waiting: "Waiting on candidate", tone: "blue" },
  SUBMITTED: { label: "Submitted", waiting: "Waiting for HR review", tone: "amber" },
  CHANGES_REQUESTED: { label: "Changes requested", waiting: "Waiting on candidate", tone: "violet" },
  READY: { label: "Ready", waiting: "All verified", tone: "green" },
  CONVERTED: { label: "Converted to employee", waiting: "Profile active", tone: "green" },
}

/** The button shown in the candidate row's "Next step" column, by stage. */
export type NextAction = "send_link" | "resend_link" | "remind" | "review" | "convert" | "view_profile"
export const NEXT_ACTION: Record<OnboardingStage, { label: string; action: NextAction }> = {
  INVITE_NOT_SENT: { label: "Send link", action: "send_link" },
  INVITED: { label: "Resend link", action: "resend_link" },
  FILLING_IN: { label: "Remind", action: "remind" },
  SUBMITTED: { label: "Review", action: "review" },
  CHANGES_REQUESTED: { label: "Remind", action: "remind" },
  READY: { label: "Convert", action: "convert" },
  CONVERTED: { label: "View profile", action: "view_profile" },
}

/* ---------------- The candidate form: 9 steps ---------------- */

export const STEPS = [
  { key: "about", label: "About you" },
  { key: "address", label: "Address" },
  { key: "joining", label: "Joining documents" },
  { key: "education", label: "Education" },
  { key: "experience", label: "Experience" },
  { key: "id", label: "ID documents" },
  { key: "payslips", label: "Last 3 payslips" },
  { key: "dependents", label: "Family / dependents" },
  { key: "review", label: "Review & submit" },
] as const
export type StepKey = (typeof STEPS)[number]["key"]
export const STEP_KEYS = STEPS.map((s) => s.key) as StepKey[]
export const stepIndex = (key: StepKey) => STEP_KEYS.indexOf(key)

/* ---------------- Documents to verify (11) ---------------- */

export type DocSlot = {
  slot: string
  label: string
  category: "Joining documents" | "Education" | "ID documents" | "Last 3 payslips"
  optional?: boolean // not required to convert
  hrManagerOnly?: boolean // only the HR manager and super admin may see it
  skipIfFresher?: boolean // not needed for a first-time joiner
}
export const DOC_SLOTS: DocSlot[] = [
  { slot: "resume", label: "Resume", category: "Joining documents" },
  { slot: "offer", label: "Signed offer letter", category: "Joining documents" },
  { slot: "relieving", label: "Relieving / experience letter", category: "Joining documents", skipIfFresher: true },
  { slot: "degree", label: "Degree certificate", category: "Education" },
  { slot: "aadhaar", label: "National ID (Aadhaar)", category: "ID documents" },
  { slot: "pan", label: "Tax ID (PAN)", category: "ID documents" },
  { slot: "photo", label: "Photo", category: "ID documents" },
  { slot: "passport", label: "Passport", category: "ID documents", optional: true },
  { slot: "payslip_1", label: "Payslip — month 1", category: "Last 3 payslips", hrManagerOnly: true, skipIfFresher: true },
  { slot: "payslip_2", label: "Payslip — month 2", category: "Last 3 payslips", hrManagerOnly: true, skipIfFresher: true },
  { slot: "payslip_3", label: "Payslip — month 3", category: "Last 3 payslips", hrManagerOnly: true, skipIfFresher: true },
]

/** The documents this joiner must have verified before converting (passport is always optional). */
export const requiredSlots = (j: { isFresher: boolean }) =>
  DOC_SLOTS.filter((d) => !d.optional && !(j.isFresher && d.skipIfFresher))

/* ---------------- Progress and step completion ---------------- */

export type JoinerShape = {
  firstName: string
  lastName: string
  dateOfBirth: unknown
  fatherName: string | null
  gender: string | null
  maritalStatus: string | null
  emergencyName: string | null
  emergencyNumber: string | null
  aboutMe: string | null
  curStreet: string | null
  curCity: string | null
  curState: string | null
  curPin: string | null
  curCountry: string | null
  permSame: boolean
  permStreet: string | null
  skills: string[]
  isFresher: boolean
  noDependents: boolean
}
type Counts = { docs: Set<string>; education: number; experience: number; dependents: number }

const has = (v: unknown) => v !== null && v !== undefined && String(v).trim() !== ""

/** Is one step filled in enough to count as done? Used for the stepper ticks and the progress bar. */
export function stepComplete(j: JoinerShape, step: StepKey, c: Counts): boolean {
  switch (step) {
    case "about":
      return [j.firstName, j.lastName, j.dateOfBirth, j.fatherName, j.gender, j.maritalStatus, j.emergencyName, j.emergencyNumber, j.aboutMe].every(has)
    case "address":
      return [j.curStreet, j.curCity, j.curState, j.curPin, j.curCountry].every(has) && (j.permSame || has(j.permStreet))
    case "joining":
      return c.docs.has("resume") && c.docs.has("offer") && j.skills.length > 0 && (j.isFresher || c.docs.has("relieving"))
    case "education":
      return c.education > 0 && c.docs.has("degree")
    case "experience":
      return j.isFresher || c.experience > 0
    case "id":
      return c.docs.has("aadhaar") && c.docs.has("pan") && c.docs.has("photo")
    case "payslips":
      return j.isFresher || (c.docs.has("payslip_1") && c.docs.has("payslip_2") && c.docs.has("payslip_3"))
    case "dependents":
      return j.noDependents || c.dependents > 0
    case "review":
      return false // the review step is done only when the form is submitted
  }
}

/** Which steps are complete, and the percentage for the progress bar (the review step is not counted). */
export function progressOf(j: JoinerShape, c: Counts): { done: StepKey[]; percent: number } {
  const counted = STEP_KEYS.filter((k) => k !== "review")
  const done = counted.filter((k) => stepComplete(j, k, c))
  return { done, percent: Math.round((done.length / counted.length) * 100) }
}

/** Every counted step is complete: the form may be submitted. */
export const canSubmit = (j: JoinerShape, c: Counts) => STEP_KEYS.filter((k) => k !== "review").every((k) => stepComplete(j, k, c))

/* ---------------- HR "Add candidate" validation ---------------- */

export type AddJoinerInput = {
  firstName: string
  lastName: string
  personalEmail: string
  mobile?: string | null
  designation?: string | null
  joiningDate?: string | null
  location?: string | null
  reportingManagerId?: string | null
  level?: string | null
  employeeType?: string | null
}
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function validateAdd(v: AddJoinerInput): { ok: true } | { problem: string } {
  if (!v.firstName?.trim()) return { problem: "Enter the first name" }
  if (!v.lastName?.trim()) return { problem: "Enter the last name" }
  if (!EMAIL.test(v.personalEmail?.trim() ?? "")) return { problem: "Enter a valid personal email" }
  if (!v.designation?.trim()) return { problem: "Choose the Valenta designation" }
  if (!v.joiningDate || !/^\d{4}-\d{2}-\d{2}$/.test(v.joiningDate)) return { problem: "Enter the joining date" }
  if (!v.location?.trim()) return { problem: "Choose the location" }
  if (!v.reportingManagerId?.trim()) return { problem: "Choose the reporting manager" }
  return { ok: true }
}

export const LEVELS = ["L1", "L2", "L3", "L4", "L5"] as const
export const EMPLOYEE_TYPES = ["Permanent", "Contract", "Intern", "Probation"] as const
export const WFH_CATEGORIES = ["On-site", "Hybrid – 2 office days", "Hybrid – 3 office days", "Remote"] as const
export const SERVICE_LINES = ["Staff Augmentation", "Digital Transformation", "Intelligent Automation", "Operations", "Management", "DM and BA"] as const
export const SERVICE_REGIONS = ["AU", "NZ", "UK", "US", "India"] as const
export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const
export const MARITAL_STATUSES = ["Single", "Married", "Divorced", "Widowed"] as const
export const GENDERS = ["Male", "Female", "Other", "Prefer not to say"] as const

/* ---------------- Access & visibility (default matrix) ---------------- */

export const ACCESS_ROLES = ["super_admin", "hr_manager", "hr_executive", "reporting_manager", "it_team", "candidate"] as const
export type AccessRole = (typeof ACCESS_ROLES)[number]
export const ACCESS_ROLE_LABEL: Record<AccessRole, { label: string; note: string }> = {
  super_admin: { label: "Super admin", note: "IT / system owner" },
  hr_manager: { label: "HR manager", note: "all candidates" },
  hr_executive: { label: "HR executive", note: "all candidates" },
  reporting_manager: { label: "Reporting manager", note: "own new joiners" },
  it_team: { label: "IT team", note: "all new joiners" },
  candidate: { label: "Candidate", note: "own form only" },
}

/** A cell is a full right, a limited right (with a word), or none. */
export type AccessCell = { on: boolean; note?: string }
export type AccessRow = { action: string; note: string; cells: Record<AccessRole, AccessCell> }
const Y: AccessCell = { on: true }
const N: AccessCell = { on: false }
const L = (note: string): AccessCell => ({ on: true, note })

export const ACCESS_MATRIX: AccessRow[] = [
  { action: "Add a candidate", note: "Manually now, from Zoho Recruit later", cells: { super_admin: Y, hr_manager: Y, hr_executive: Y, reporting_manager: N, it_team: N, candidate: N } },
  { action: "Send or resend the pre-onboarding link", note: "To the personal email", cells: { super_admin: Y, hr_manager: Y, hr_executive: Y, reporting_manager: N, it_team: N, candidate: N } },
  { action: "Fill in personal details and upload documents", note: "Through the email link", cells: { super_admin: N, hr_manager: L("on behalf"), hr_executive: L("on behalf"), reporting_manager: N, it_team: N, candidate: L("own") } },
  { action: "Set job details", note: "Designation, level, service line, WFH", cells: { super_admin: Y, hr_manager: Y, hr_executive: Y, reporting_manager: N, it_team: N, candidate: N } },
  { action: "See ID documents", note: "Aadhaar, PAN, passport, photo", cells: { super_admin: Y, hr_manager: Y, hr_executive: Y, reporting_manager: N, it_team: N, candidate: L("own") } },
  { action: "See previous payslips", note: "Salary information", cells: { super_admin: Y, hr_manager: Y, hr_executive: N, reporting_manager: N, it_team: N, candidate: L("own") } },
  { action: "Verify documents and request changes", note: "", cells: { super_admin: Y, hr_manager: Y, hr_executive: Y, reporting_manager: N, it_team: N, candidate: N } },
  { action: "Convert to employee", note: "Activates profile and sends sign-in", cells: { super_admin: Y, hr_manager: Y, hr_executive: Y, reporting_manager: N, it_team: N, candidate: N } },
  { action: "Undo a conversion or delete a candidate", note: "", cells: { super_admin: Y, hr_manager: Y, hr_executive: N, reporting_manager: N, it_team: N, candidate: N } },
  { action: "See joiner summary", note: "Name, role, joining date, progress", cells: { super_admin: Y, hr_manager: Y, hr_executive: Y, reporting_manager: L("own team"), it_team: Y, candidate: N } },
  { action: "Get notified on conversion", note: "To prepare laptop, email, first day", cells: { super_admin: N, hr_manager: Y, hr_executive: N, reporting_manager: Y, it_team: Y, candidate: N } },
  { action: "Change form fields, emails and roles", note: "Settings", cells: { super_admin: Y, hr_manager: N, hr_executive: N, reporting_manager: N, it_team: N, candidate: N } },
]

/** Map an app role to the access-table role, or null when it is not one of the table's roles. */
export const ROLE_TO_ACCESS: Record<string, AccessRole | null> = {
  SUPER_ADMIN: "super_admin",
  HR_ADMIN: "hr_manager",
  HR_MANAGER: "hr_executive",
  MANAGER: "reporting_manager",
  EMPLOYEE: null,
}

/** Is an action allowed for this access role, taking the saved overrides over the default matrix? */
export function actionAllowed(action: string, role: AccessRole | null, overrides: Record<string, Record<string, boolean>>): boolean {
  if (!role) return false
  const row = ACCESS_MATRIX.find((r) => r.action === action)
  if (!row) return true
  return overrides[action]?.[role] ?? row.cells[role].on
}

/* ---------------- Field map (Zoho → new design), for the reference tab ---------------- */

export type FieldMapRow = { section: string; field: string; required?: boolean; where: string; filledBy: string; change: "Same" | "Improved" | "Moved" | "New"; note?: string }
export const FIELD_MAP: FieldMapRow[] = [
  { section: "Candidate details", field: "First name", required: true, where: "Add candidate (HR) · candidate can correct in About you", filledBy: "HR, candidate", change: "Same" },
  { section: "Candidate details", field: "Last name", required: true, where: "Add candidate (HR) · About you", filledBy: "HR, candidate", change: "Same" },
  { section: "Candidate details", field: "Personal email ID", required: true, where: "Add candidate (HR) · locked for candidate", filledBy: "HR", change: "Same", note: "Used for the link and first sign-in" },
  { section: "Candidate details", field: "Mobile", required: true, where: "Add candidate (HR) · About you", filledBy: "HR, candidate", change: "Same" },
  { section: "Candidate details", field: "Date of birth", required: true, where: "Form › About you", filledBy: "Candidate", change: "Same" },
  { section: "Candidate details", field: "Father name", required: true, where: "Form › About you", filledBy: "Candidate", change: "Same" },
  { section: "Candidate details", field: "Gender", required: true, where: "Form › About you", filledBy: "Candidate", change: "Same" },
  { section: "Candidate details", field: "Marital status", required: true, where: "Form › About you", filledBy: "Candidate", change: "Same" },
  { section: "Candidate details", field: "Wedding anniversary date", where: "Form › About you", filledBy: "Candidate", change: "Improved", note: "Shown only when married" },
  { section: "Candidate details", field: "Emergency contact person", required: true, where: "Form › About you", filledBy: "Candidate", change: "Same" },
  { section: "Candidate details", field: "Emergency contact number", required: true, where: "Form › About you", filledBy: "Candidate", change: "Same" },
  { section: "Candidate details", field: "About me", required: true, where: "Form › About you", filledBy: "Candidate", change: "Same", note: "Shown on profile" },
  { section: "Candidate details", field: "Passport number", where: "Form › ID documents", filledBy: "Candidate", change: "Moved", note: "Next to passport upload" },
  { section: "Candidate details", field: "Passport expiry date", where: "Form › ID documents", filledBy: "Candidate", change: "Moved", note: "Next to passport upload" },
  { section: "Candidate details", field: "Official email", where: "Add candidate (left blank) · IT adds after conversion", filledBy: "HR / IT", change: "Improved", note: "Not known before joining" },
  { section: "Candidate details", field: "Valenta designation", where: "Add candidate › Job details", filledBy: "HR", change: "Same", note: "Hidden from candidate" },
  { section: "Candidate details", field: "Joining date", where: "Add candidate › Job details", filledBy: "HR", change: "Same", note: "Hidden from candidate" },
  { section: "Candidate details", field: "Location", where: "Add candidate › Job details", filledBy: "HR", change: "Same", note: "Hidden from candidate" },
  { section: "Candidate details", field: "Level", where: "Add candidate › Job details", filledBy: "HR", change: "Same", note: "Hidden from candidate" },
  { section: "Candidate details", field: "Service line", where: "Add candidate › Job details", filledBy: "HR", change: "Same", note: "Hidden from candidate" },
  { section: "Candidate details", field: "Service region", where: "Add candidate › Job details", filledBy: "HR", change: "Same", note: "Hidden from candidate" },
  { section: "Candidate details", field: "Work from home", where: "Add candidate › Job details", filledBy: "HR", change: "Same", note: "Hidden from candidate" },
  { section: "Candidate details", field: "Employee type", where: "Add candidate › Job details", filledBy: "HR", change: "Same", note: "Hidden from candidate" },
  { section: "Address details", field: "Current address", required: true, where: "Form › Address", filledBy: "Candidate", change: "Improved", note: "Split into street, city, state, PIN, country" },
  { section: "Address details", field: "Permanent address", required: true, where: "Form › Address", filledBy: "Candidate", change: "Improved", note: '"Same as current" tick box' },
  { section: "Onboarding documents", field: "Resume", required: true, where: "Form › Joining documents", filledBy: "Candidate", change: "Same" },
  { section: "Onboarding documents", field: "Signed offer letter", required: true, where: "Form › Joining documents", filledBy: "Candidate", change: "Same" },
  { section: "Onboarding documents", field: "Latest company relieving / experience letter", where: "Form › Joining documents", filledBy: "Candidate", change: "Improved", note: "Not needed for freshers" },
  { section: "Onboarding documents", field: "Skill set", required: true, where: "Form › Joining documents", filledBy: "Candidate", change: "Improved", note: "Typed as skill tags" },
  { section: "Education", field: "School · Degree · Field · Date · Notes · Interests · Certificate", where: "Form › Education (one card per degree, + Add education)", filledBy: "Candidate", change: "Same", note: "All 7 columns kept" },
  { section: "Experience", field: "Company · Job title · Description · From · To · Currently work here", where: "Form › Experience (one card per job, + Add experience)", filledBy: "Candidate", change: "Same", note: "All 6 columns kept" },
  { section: "Documents", field: "Aadhaar card", required: true, where: "Form › ID documents", filledBy: "Candidate", change: "Improved", note: "Other countries: national ID" },
  { section: "Documents", field: "PAN card", required: true, where: "Form › ID documents", filledBy: "Candidate", change: "Improved", note: "Other countries: tax ID" },
  { section: "Documents", field: "Photo", required: true, where: "Form › ID documents", filledBy: "Candidate", change: "Same", note: "JPG, PNG, GIF, JPEG" },
  { section: "Documents", field: "Passport", where: "Form › ID documents", filledBy: "Candidate", change: "Same" },
  { section: "Latest company payslip", field: "Upload payslip (rows)", where: "Form › Last 3 payslips (one slot per month)", filledBy: "Candidate", change: "Improved", note: "HR manager only can view" },
  { section: "Dependent", field: "Name · Relationship · Date of birth", where: "Form › Family / dependents (+ Add dependent)", filledBy: "Candidate", change: "Same", note: "All 3 columns kept" },
  { section: "New fields", field: "Blood group", where: "Form › About you", filledBy: "Candidate", change: "New", note: "Asked for in the meeting" },
  { section: "New fields", field: "Reporting manager", required: true, where: "Add candidate › Job details", filledBy: "HR", change: "New", note: "Needed for approvals and alerts" },
  { section: "New fields", field: '"I\'m a fresher" and "No dependents" options', where: "Form › Experience, Payslips, Dependents", filledBy: "Candidate", change: "New", note: "Skips steps that don't apply" },
  { section: "New fields", field: "Declaration before submit", required: true, where: "Form › Review & submit", filledBy: "Candidate", change: "New", note: "Candidate confirms details are correct" },
]
