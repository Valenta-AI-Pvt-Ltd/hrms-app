/*
 * Every email the app sends: the event that triggers it, who gets it, its original wording and the
 * placeholders it may use. Admins design their own versions and add people under Settings > Email
 * templates (lib/email-builder). Only real data is a placeholder: sendEmail() fills every one of them.
 *
 * A new email needs one entry here and one sendEmail() or queueEmail() call (server/emails.ts).
 */

type VarKind = "text" | "link" | "code" | "html" // html: made by the app itself, never by a person
export type EmailVar = {
  key: string
  label: string
  sample: string
  kind?: VarKind
  required?: boolean // the body does not work without it
  button?: string // the words on the button of a link
}

export type EmailEvent = {
  key: string
  group: "Signing in" | "Candidates and new joiners" | "Leave" | "Timesheets" | "Attendance"
  title: string
  when: string // the event that triggers it
  to: string // who always gets it
  /** Why nobody else may get it: a code, a password or a personal link is inside. */
  private?: string
  /** Something stops working without it, so it cannot be switched off. */
  always?: boolean
  /** Sent unless an admin switched it off. The others start switched off: the app shows a notice already. */
  startsOn?: boolean
  /** The person it is about has a reporting manager who can be added. */
  manager?: boolean
  vars: EmailVar[]
  subject: string
  body: string
}

const NAME: EmailVar = { key: "first_name", label: "First name", sample: "Riya" }
const COMPANY: EmailVar = { key: "company_name", label: "Company name", sample: "Your company" }
/** Filled for every email that is about an employee. */
const EMPLOYEE: EmailVar[] = [
  { key: "employee_name", label: "Employee’s name", sample: "Arjun Mehta" },
  { key: "employee_email", label: "Employee’s email", sample: "arjun.mehta@example.com" },
  { key: "employee_id", label: "Employee ID", sample: "1042" },
  { key: "employee_department", label: "Department", sample: "Finance" },
  { key: "employee_designation", label: "Job title", sample: "Analyst" },
  { key: "manager_name", label: "Reporting manager", sample: "Meera Shah" },
  { key: "joining_date", label: "Joining date", sample: "12 Jan 2026" },
]
const LEAVE: EmailVar[] = [
  { key: "leave_type", label: "Leave type", sample: "Casual leave" },
  { key: "leave_days", label: "Length of leave", sample: "2 days" },
  { key: "leave_start_date", label: "First day of leave", sample: "14 Jan 2027" },
  { key: "leave_end_date", label: "Last day of leave", sample: "15 Jan 2027" },
]
const status = (sample: string): EmailVar => ({ key: "approval_status", label: "Decision", sample })
const open = (button: string, path: string): EmailVar => ({ key: "link", label: "Link", kind: "link", button, sample: `https://hrms.example.com${path}` })

export const EMAIL_EVENTS: EmailEvent[] = [
  {
    key: "invite-link", group: "Signing in", title: "Invite to sign in", always: true,
    private: "It is a personal link to someone’s account, so only that person gets it.",
    when: "HR clicks “Invite to sign in” on an employee’s profile, or “Send a new link”",
    to: "The invited employee",
    vars: [NAME, COMPANY, { ...open("Set your password", "/invite/…"), required: true }, { key: "days", label: "Days the link works", sample: "7" }, ...EMPLOYEE],
    subject: "You are invited to {{company_name}} HRMS",
    body: "Hi {{first_name}},\n\n**{{company_name}}** has set up your HRMS account. Open the link to choose your password.\n\n{{link}}\n\nWe will email you a one-time code to confirm it is you. The link works once, for {{days}} days.",
  },
  {
    key: "reset-link", group: "Signing in", title: "Reset password", always: true,
    private: "It is a personal link to someone’s account, so only that person gets it.",
    when: "Someone uses “Forgot password?”, or HR sends them a reset link from their profile",
    to: "The account’s owner",
    vars: [NAME, COMPANY, { ...open("Set a new password", "/reset-password?token=…"), required: true }, { key: "minutes", label: "Minutes the link works", sample: "30" }],
    subject: "Reset your password",
    body: "Hi {{first_name}},\n\nWe got a request to reset the password for your **{{company_name}}** account.\n\n{{link}}\n\nWe will email you a one-time code to confirm it is you. The link works once, for {{minutes}} minutes. If you did not expect this, ignore this email: your password stays the same.",
  },
  {
    key: "password-code", group: "Signing in", title: "One-time code to set a password", always: true,
    private: "Anyone with this code could take over the account, so only its owner gets it.",
    when: "Someone opens an invite or reset link and clicks “Send code”",
    to: "The account’s owner",
    vars: [NAME, COMPANY, { key: "code", label: "One-time code", sample: "482913", kind: "code", required: true }, { key: "minutes", label: "Minutes the code works", sample: "15" }],
    subject: "Your one-time code",
    body: "Hi {{first_name}},\n\nYour one-time code is {{code}}\n\nIt works for {{minutes}} minutes. Never share it: nobody from {{company_name}} will ask for it.",
  },
  {
    key: "candidate-link", group: "Candidates and new joiners", title: "Pre-onboarding link", always: true,
    private: "It is a personal link to the candidate’s form, so only the candidate gets it.",
    when: "HR sends, resends or reminds a candidate about the pre-onboarding form, or sends it back for changes",
    to: "The candidate",
    vars: [NAME, COMPANY, { ...open("Open the form", "/onboard/…"), required: true }, { key: "days", label: "Days the link works", sample: "7" }],
    subject: "Your {{company_name}} pre-onboarding",
    body: "Hi {{first_name}},\n\nWelcome aboard! Please complete your pre-onboarding here:\n\n{{link}}\n\nOpening it asks for a one-time code sent to this email. The link is valid for {{days}} days.",
  },
  {
    key: "candidate-code", group: "Candidates and new joiners", title: "Pre-onboarding code", always: true,
    private: "The code opens the candidate’s personal form, so only the candidate gets it.",
    when: "The candidate opens the pre-onboarding link and asks for a code",
    to: "The candidate",
    vars: [NAME, COMPANY, { key: "code", label: "One-time code", sample: "482913", kind: "code", required: true }, { key: "minutes", label: "Minutes the code works", sample: "15" }],
    subject: "Your pre-onboarding code",
    body: "Hi {{first_name}},\n\nYour one-time code is {{code}}\n\nIt is valid for {{minutes}} minutes.",
  },
  {
    key: "form-submitted", group: "Candidates and new joiners", title: "Pre-onboarding form submitted", manager: true,
    when: "A candidate submits the pre-onboarding form",
    to: "The HR person who added the candidate",
    vars: [NAME, COMPANY, { key: "candidate_name", label: "Candidate’s name", sample: "Arjun Mehta" }, open("Review the form", "/company/onboarding")],
    subject: "{{candidate_name}} submitted the pre-onboarding form",
    body: "Hi {{first_name}},\n\n**{{candidate_name}}** has submitted the pre-onboarding form. Please review and verify the documents.\n\n{{link}}",
  },
  {
    key: "welcome", group: "Candidates and new joiners", title: "Account is ready", always: true,
    private: "It holds a temporary password, so only the new employee gets it. To tell others, use “New joiner is starting”.",
    when: "A candidate is converted to an employee",
    to: "The new employee",
    vars: [NAME, COMPANY, { ...open("Sign in", "/login"), required: true }, { key: "user_id", label: "User ID", sample: "riya@example.com", required: true }, { key: "password", label: "Temporary password", sample: "Xy7-example", kind: "code", required: true }, ...EMPLOYEE],
    subject: "Your {{company_name}} account is ready",
    body: "Hi {{first_name}}, welcome aboard!\n\nUser ID: **{{user_id}}**\nTemporary password: {{password}}\n\n{{link}}\n\nPlease set your own password after you sign in.",
  },
  {
    key: "joiner-starting", group: "Candidates and new joiners", title: "New joiner is starting",
    when: "A candidate with a reporting manager is converted to an employee",
    to: "The reporting manager",
    vars: [NAME, COMPANY, ...EMPLOYEE, open("Open onboarding", "/company/onboarding")],
    subject: "{{employee_name}} is joining your team",
    body: "Hi {{first_name}},\n\n**{{employee_name}}** joins as {{employee_designation}}. Please plan their first week.\n\n{{link}}",
  },
  {
    key: "leave-request", group: "Leave", title: "Leave request to approve", manager: true,
    when: "Someone asks for leave, comp off or work from home, or adds a certificate, and it needs approval",
    to: "The approver, or HR when nobody is set",
    vars: [NAME, COMPANY, ...EMPLOYEE, { key: "request", label: "What they asked for", sample: "asked for 2 days of casual leave from 14 Jan." }, open("Open the request", "/company/leave/team")],
    subject: "Leave request from {{employee_name}}",
    body: "Hi {{first_name}},\n\n**{{employee_name}}** {{request}}\n\n{{link}}",
  },
  {
    key: "leave-approved", group: "Leave", title: "Leave approved", manager: true,
    when: "An approver approves a leave request",
    to: "The employee",
    vars: [NAME, COMPANY, ...EMPLOYEE, ...LEAVE, status("Approved"), open("Open leave", "/company/leave")],
    subject: "Leave approved: {{employee_name}}, {{leave_days}} from {{leave_start_date}}",
    body: "Hi {{first_name}},\n\nYour leave of {{leave_days}} from {{leave_start_date}} was approved.\n\n{{link}}",
  },
  {
    key: "leave-rejected", group: "Leave", title: "Leave rejected", manager: true,
    when: "An approver rejects a leave request",
    to: "The employee",
    vars: [NAME, COMPANY, ...EMPLOYEE, ...LEAVE, status("Rejected"), { key: "reason", label: "Reason", sample: "The team is short that week" }, open("Open leave", "/company/leave")],
    subject: "Leave rejected: {{employee_name}}, {{leave_days}} from {{leave_start_date}}",
    body: "Hi {{first_name}},\n\nYour leave of {{leave_days}} from {{leave_start_date}} was rejected.\n\nReason: {{reason}}\n\n{{link}}",
  },
  {
    key: "timesheet-submitted", group: "Timesheets", title: "Timesheet to approve", manager: true,
    when: "Someone submits a timesheet that needs approval",
    to: "The approver, or HR when nobody is set",
    vars: [NAME, COMPANY, ...EMPLOYEE, { key: "hours", label: "Hours", sample: "8:00" }, { key: "day", label: "Day", sample: "14 Jan" }, open("Open the timesheet", "/company/timesheets")],
    subject: "Timesheet from {{employee_name}} for {{day}}",
    body: "Hi {{first_name}},\n\n**{{employee_name}}** sent {{hours}} hours for {{day}}.\n\n{{link}}",
  },
  {
    key: "timesheet-approved", group: "Timesheets", title: "Timesheet approved", manager: true,
    when: "An approver approves a timesheet",
    to: "The employee",
    vars: [NAME, COMPANY, ...EMPLOYEE, status("Approved"), { key: "period", label: "Day or week", sample: "14 Jan" }, { key: "comment", label: "Comment", sample: "Thank you" }, open("Open timesheets", "/company/timesheets")],
    subject: "Timesheet approved: {{employee_name}}, {{period}}",
    body: "Hi {{first_name}},\n\nYour timesheet for {{period}} was approved.\n\n{{link}}",
  },
  {
    key: "timesheet-sent-back", group: "Timesheets", title: "Timesheet sent back", manager: true,
    when: "An approver sends a timesheet back for changes",
    to: "The employee",
    vars: [NAME, COMPANY, ...EMPLOYEE, status("Sent back"), { key: "period", label: "Day or week", sample: "14 Jan" }, { key: "comment", label: "Reason", sample: "Please add the project" }, open("Open timesheets", "/company/timesheets")],
    subject: "Timesheet sent back: {{employee_name}}, {{period}}",
    body: "Hi {{first_name}},\n\nYour timesheet for {{period}} needs changes.\n\nReason: {{comment}}\n\n{{link}}",
  },
  {
    key: "attendance-missed", group: "Attendance", title: "Missed check-in or check-out", startsOn: true,
    when: "Someone has not checked in one hour after their shift starts, or not checked out two hours after it ends",
    to: "Their reporting manager",
    vars: [
      NAME, COMPANY,
      { key: "summary", label: "Summary", sample: "Arjun Mehta did not check in" },
      { key: "list", label: "List of people", kind: "html", required: true, sample: "<ul style=\"padding-left:20px\"><li><b>Arjun Mehta</b> (#1042) has not checked in. Today.</li></ul>" },
      open("Open HRMS", "/company"),
    ],
    subject: "Attendance: {{summary}}",
    body: "Hello {{first_name}},\n\nThis needs a look:\n\n{{list}}\n\n{{link}}\n\nYou get this email once for each person and day.",
  },
]

export const eventOf = (key: string) => EMAIL_EVENTS.find((e) => e.key === key)

/* ---------------- Who gets it ---------------- */

// Stored as "user:<id>", "email:<address>", "manager" or "hr"
export const MAX_PEOPLE = 10
export const GROUPS = { manager: "Reporting manager", hr: "Everyone in HR" } as const
const ADDRESS = /^[^\s@<>,;:"'()[\]\\]+@[^\s@<>,;:"'()[\]\\]+\.[a-z0-9-]{2,}$/i
export const isAddress = (s: string) => s.length <= 254 && ADDRESS.test(s)

/** The problem with a list of extra people, or null. Whether each user belongs to the company is checked on the server. */
export function peopleProblem(e: EmailEvent, list: string[], what: "To" | "CC"): string | null {
  if (!list.length) return null
  if (e.private) return `Nobody can be added to this email. ${e.private}`
  if (list.length > MAX_PEOPLE) return `Add ${MAX_PEOPLE} people at most to ${what}`
  if (new Set(list).size !== list.length) return `Someone is in ${what} twice`
  for (const p of list) {
    if (p === "hr" || (p === "manager" && e.manager)) continue
    if (/^user:[\w-]{1,100}$/.test(p)) continue
    if (p.startsWith("email:") && isAddress(p.slice(6))) continue
    return p.startsWith("email:") ? `“${p.slice(6, 80)}” is not a valid email address` : `Someone in ${what} cannot be used for this email`
  }
  return null
}

/* ---------------- Wording ---------------- */

export const MAX_SUBJECT = 150
const SLOT = /\{\{\s*([^{}]*?)\s*\}\}/g

/** The problem with a subject, or null. */
export function subjectProblem(e: EmailEvent, subject: string): string | null {
  if (!subject.trim()) return "Write a subject"
  if (subject.length > MAX_SUBJECT) return `The subject is too long (${MAX_SUBJECT} characters at most)`
  if (/[\r\n]/.test(subject)) return "The subject must be one line"
  for (const [, k] of subject.matchAll(SLOT)) {
    const v = e.vars.find((x) => x.key === k)
    if (!v) return `The subject uses {{${k.slice(0, 40)}}}, which has no data in this email`
    // Subjects show in notifications on a locked phone, so no codes, passwords or links there
    if (v.kind) return `{{${k}}} can only be used in the message, not in the subject`
  }
  return /\{\{|\}\}/.test(subject.replace(SLOT, "")) ? "A placeholder in the subject is not complete. It looks like {{first_name}}." : null
}

export const fillSubject = (subject: string, vars: Record<string, string>) =>
  subject.replace(SLOT, (_, k: string) => vars[k] ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, 300)

/** The example values for the preview and the test email. */
export const sampleVars = (e: EmailEvent, company: string): Record<string, string> => ({ ...Object.fromEntries(e.vars.map((v) => [v.key, v.sample])), company_name: company })
