import type { Role } from "@prisma/client"

/**
 * Who may do what in payroll: one row for each operation. Nothing here reads the database.
 * server/payroll/guard.ts applies these rows, so a page, action or route never decides by itself.
 */
export type Rule = {
  kind: "read" | "action" | "http"
  /** May do it for everybody in the company */
  all: readonly Role[]
  /** May do it for the people who report to them */
  team?: readonly Role[]
  /** Everybody with an employee record may do it for themselves */
  own?: true
  /** Nobody may do it for themselves, also not a Super Admin */
  notOwn?: true
  /** Must be another person than the one who made it, unless the company allows one person */
  secondPerson?: true
  /** These roles see the rows, but no amounts */
  noAmounts?: readonly Role[]
  /** Needs a sign-in of the last 30 minutes */
  recent?: true
  /** Asked every few seconds by an open page, so it has a higher limit */
  polled?: true
  /** Not possible inside a sandbox */
  realOnly?: true
  /** A read that is written to the audit log: always, or only for the data of somebody else */
  audited?: "always" | "others"
}

const SA = ["SUPER_ADMIN"] as const
const ADMIN = ["SUPER_ADMIN", "HR_ADMIN"] as const
const HR = ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"] as const
const HM = ["HR_MANAGER"] as const
const M = ["MANAGER"] as const

export const OPERATIONS = {
  // Settings
  getSettings: { kind: "read", all: ADMIN },
  saveSettings: { kind: "action", all: SA, recent: true },
  setWindow: { kind: "action", all: ADMIN },
  // Overview
  getDashboard: { kind: "read", all: ADMIN },
  // Components and structures
  listStructures: { kind: "read", all: ADMIN },
  saveComponent: { kind: "action", all: ADMIN },
  saveStructureVersion: { kind: "action", all: ADMIN },
  previewStructure: { kind: "read", all: ADMIN },
  retireStructure: { kind: "action", all: ADMIN },
  // Salaries of people
  listSalaries: { kind: "read", all: ADMIN },
  getSalaryHistory: { kind: "read", all: ADMIN, own: true, audited: "others" },
  assignSalary: { kind: "action", all: ADMIN, notOwn: true },
  importRevisions: { kind: "action", all: ADMIN, notOwn: true },
  decideSalary: { kind: "action", all: SA, notOwn: true, secondPerson: true },
  savePayrollProfile: { kind: "action", all: ADMIN, notOwn: true },
  // Inputs of a month
  listInputs: { kind: "read", all: HR, noAmounts: HM },
  saveInput: { kind: "action", all: ADMIN, notOwn: true },
  importInputs: { kind: "action", all: ADMIN, notOwn: true },
  syncInputs: { kind: "action", all: ADMIN },
  removeInput: { kind: "action", all: ADMIN, notOwn: true },
  // Months
  listPeriods: { kind: "read", all: HR },
  openPeriod: { kind: "action", all: ADMIN },
  closeInputs: { kind: "action", all: ADMIN },
  // Runs
  createRun: { kind: "action", all: ADMIN },
  calculateRun: { kind: "action", all: ADMIN },
  getRunProgress: { kind: "http", all: ADMIN, polled: true },
  getRun: { kind: "read", all: ADMIN },
  getRunPerson: { kind: "read", all: ADMIN, audited: "always" },
  /** With the sheet of the payroll that the company uses today */
  compareRun: { kind: "read", all: ADMIN, audited: "always" },
  listIssues: { kind: "read", all: HR, noAmounts: HM },
  acceptWarning: { kind: "action", all: ADMIN, notOwn: true },
  // Decisions about a run. Every admin prepares, only a Super Admin approves, locks and releases
  submitRun: { kind: "action", all: ADMIN },
  decideRun: { kind: "action", all: SA, secondPerson: true },
  lockRun: { kind: "action", all: SA, secondPerson: true },
  unlockRun: { kind: "action", all: SA, recent: true },
  // Legal rules, registrations and returns
  listRules: { kind: "read", all: ADMIN },
  checkRule: { kind: "action", all: SA },
  saveRegistration: { kind: "action", all: ADMIN },
  listFilings: { kind: "read", all: ADMIN },
  downloadFiling: { kind: "http", all: ADMIN, realOnly: true, audited: "always" },
  markFiled: { kind: "action", all: ADMIN },
  // Tax declarations
  getMyDeclaration: { kind: "read", all: [], own: true },
  saveMyDeclaration: { kind: "action", all: [], own: true },
  uploadProof: { kind: "http", all: [], own: true, audited: "always" },
  openProof: { kind: "http", all: ADMIN, own: true, audited: "others" },
  listDeclarations: { kind: "read", all: ADMIN },
  decideItem: { kind: "action", all: ADMIN, notOwn: true },
  savePreviousIncome: { kind: "action", all: ADMIN, notOwn: true },
  // Payslips
  publishPayslips: { kind: "action", all: ADMIN },
  listMyPayslips: { kind: "read", all: [], own: true },
  downloadPayslip: { kind: "http", all: ADMIN, own: true, audited: "others" },
  // Claims
  listClaims: { kind: "read", all: ADMIN, team: M, own: true },
  submitClaim: { kind: "action", all: [], own: true },
  withdrawClaim: { kind: "action", all: [], own: true },
  openBill: { kind: "http", all: ADMIN, team: M, own: true, audited: "others" },
  decideClaim: { kind: "action", all: ADMIN, team: M, notOwn: true },
  sendToPayroll: { kind: "action", all: ADMIN, notOwn: true },
  // Loans and advances
  listLoans: { kind: "read", all: ADMIN, own: true },
  requestLoan: { kind: "action", all: [], own: true },
  decideLoan: { kind: "action", all: ADMIN, notOwn: true },
  changeLoan: { kind: "action", all: ADMIN, notOwn: true },
  withdrawLoan: { kind: "action", all: [], own: true },
  requestAdvance: { kind: "action", all: [], own: true },
  decideAdvance: { kind: "action", all: ADMIN, notOwn: true },
  // Arrears
  previewArrears: { kind: "read", all: ADMIN },
  createArrears: { kind: "action", all: ADMIN, notOwn: true },
  cancelArrears: { kind: "action", all: ADMIN, notOwn: true },
  // Leavers
  listSettlements: { kind: "read", all: ADMIN },
  prepareSettlement: { kind: "action", all: ADMIN, notOwn: true },
  // It is sent, approved and made final like a month: submitRun, decideRun, lockRun, unlockRun
  cancelSettlement: { kind: "action", all: ADMIN, notOwn: true },
  // Bank payment
  listPayments: { kind: "read", all: ADMIN },
  saveBankAccount: { kind: "action", all: SA, recent: true, realOnly: true },
  createBatch: { kind: "action", all: ADMIN, realOnly: true },
  releaseBatch: { kind: "action", all: SA, secondPerson: true, recent: true, realOnly: true },
  removeBatch: { kind: "action", all: ADMIN, realOnly: true },
  downloadBankFile: { kind: "http", all: ADMIN, recent: true, realOnly: true, audited: "always" },
  recordResult: { kind: "action", all: ADMIN, notOwn: true, realOnly: true },
  holdSalary: { kind: "action", all: ADMIN, notOwn: true },
  // Reports and accounting
  getReport: { kind: "read", all: ADMIN },
  exportReport: { kind: "http", all: ADMIN, audited: "always" },
  listJournals: { kind: "read", all: ADMIN },
  saveMapping: { kind: "action", all: ADMIN },
  createJournal: { kind: "action", all: ADMIN },
  downloadJournal: { kind: "http", all: ADMIN, audited: "always" },
} as const satisfies Record<string, Rule>

export type Operation = keyof typeof OPERATIONS
/** The name in the audit log, for example payroll.lockRun */
export type PayrollEvent = `payroll.${Operation}`
export const rule = (op: Operation): Rule => OPERATIONS[op]

export type Scope = "ALL" | "TEAM" | "OWN"
type Person = { role: Role; employeeId: string | null }

/** For whom this person may do it, or null when not at all. The widest answer wins. */
export function scopeOf(op: Operation, who: Person): Scope | null {
  const r = rule(op)
  if (r.all.includes(who.role)) return "ALL"
  if (!who.employeeId) return null
  if (r.team?.includes(who.role)) return "TEAM"
  return r.own ? "OWN" : null
}

/** For the buttons of a page. The server checks the record again. */
export const mayApprove = (op: Operation, role: Role, mine: boolean, onePersonApproval: boolean) => rule(op).all.includes(role) && (!mine || onePersonApproval)

export const seesAmounts = (op: Operation, role: Role) => !rule(op).noAmounts?.includes(role)

/** The record it is about. madeById is the user who prepared it. */
export type Subject = { employeeId?: string | null; managerId?: string | null; madeById?: string | null }
export type Refusal = "NOT_FOUND" | "OWN" | "SAME_PERSON"

/**
 * Checks one record. A record outside the person's reach is "not found", so its existence stays unknown.
 * A missing name of the maker is refused: without it nobody can say that this is a second person.
 */
export function refusalFor(op: Operation, who: Person & { userId: string }, s: Subject, onePersonApproval = false): Refusal | null {
  const r = rule(op), scope = scopeOf(op, who)
  const mine = !!who.employeeId && s.employeeId === who.employeeId
  if (!scope) return "NOT_FOUND"
  if (scope === "OWN" && !mine) return "NOT_FOUND"
  // A manager also sees their own record, when the operation allows that for everybody
  if (scope === "TEAM" && !(s.managerId === who.employeeId || mine)) return "NOT_FOUND"
  if (r.notOwn && mine) return "OWN"
  if (r.secondPerson && !onePersonApproval && (!s.madeById || s.madeById === who.userId)) return "SAME_PERSON"
  return null
}

export const RECENT_MS = 30 * 60 * 1000
export const isRecent = (signedInAt: number | undefined, now: number) =>
  signedInAt !== undefined && signedInAt <= now && now - signedInAt <= RECENT_MS
