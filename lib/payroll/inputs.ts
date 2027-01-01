import { z } from "zod"

// What the browser may send. Amounts travel as text, so no paisa is lost.
export const id = z.string().min(1).max(100)
export const date = z.iso.date("Choose a date")
export const money = z.string().trim().regex(/^\d{1,10}(\.\d{1,2})?$/, "Enter an amount, such as 50000 or 50000.50")
export const ctc = money.refine((v) => /[1-9]/.test(v), "Enter an amount above 0")
const percent = z.string().trim().regex(/^-?\d{1,3}(\.\d{1,2})?$/, "Enter a percentage, such as 8 or 7.5")
export const month = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/, "Choose a month")
const reason = z.string().trim().min(3, "Write the reason").max(300)

export const componentInput = z.object({
  id: id.optional(),
  code: z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9_]{1,29}$/, "Use capital letters, numbers and _, such as MEAL"),
  name: z.string().trim().min(2, "Enter a name").max(60),
  kind: z.enum(["EARNING", "DEDUCTION", "EMPLOYER_CONTRIBUTION", "REIMBURSEMENT"]),
  taxable: z.boolean(), wageClass: z.enum(["WAGE", "EXCLUDED", "OUTSIDE"]), reducedByLop: z.boolean(), onPayslip: z.boolean(), active: z.boolean(),
  claimLimit: ctc.nullable().optional(),
})
const line = z.object({
  componentId: id, method: z.enum(["FIXED", "PERCENT_OF_COMPONENT", "PERCENT_OF_CTC", "REMAINDER"]),
  value: z.string().trim().regex(/^\d{1,10}(\.\d{1,4})?$/, "Enter a number").nullable(), basedOnCode: z.string().max(30).nullable(),
})
const lines = z.array(line).min(1, "Add a component").max(40)
export const structureInput = z.object({ structureId: id.optional(), name: z.string().trim().min(2, "Enter a name").max(60), effectiveFrom: date, lines })
export const standardInput = z.object({ effectiveFrom: date, employerShareInCtc: z.boolean() })
export const retireInput = z.object({ structureId: id, retired: z.boolean() })
export const previewLinesInput = z.object({ lines, ctcYear: ctc, on: date })

const salary = z.object({
  employeeId: id, structureId: id, ctcYear: ctc.optional(), raisePercent: percent.optional(), effectiveFrom: date,
  overrides: z.array(z.object({ code: z.string().max(30), amount: money })).max(40).optional(),
})
const oneWay = (d: { ctcYear?: string; raisePercent?: string }) => (d.ctcYear === undefined) !== (d.raisePercent === undefined)
export const previewSalaryInput = salary.refine(oneWay, "Enter the yearly CTC or a raise")
export const salaryInput = salary.extend({ reason }).refine(oneWay, "Enter the yearly CTC or a raise")
export const withdrawInput = z.object({ assignmentId: id })
export const decideInput = z.object({ assignmentIds: z.array(id).min(1).max(200, "Choose up to 200 people"), approve: z.boolean(), note: z.string().trim().max(300).optional() })
  .refine((d) => d.approve || (d.note ?? "").length >= 3, { message: "Write why you reject it", path: ["note"] })
export const historyInput = z.object({ employeeId: id })
export const importInput = z.object({
  dryRun: z.boolean(),
  rows: z.array(z.object({
    employeecode: z.string().trim().min(1, "The employee code is missing").max(40),
    ctcyear: z.string().transform((v) => v.replace(/[₹,\s]/g, "")).pipe(ctc),
    effectivefrom: z.iso.date("Write the date as 2027-04-01"), reason, structure: z.string().trim().max(60).optional(),
  })).min(1, "The file has no rows").max(1000, "Import up to 1000 rows at a time"),
})
export const profileInput = z.object({
  employeeId: id, pfOption: z.enum(["UP_TO_CEILING", "FULL_WAGES", "NOT_COVERED"]), pensionMember: z.boolean(), esiCovered: z.boolean(), hasDisability: z.boolean(),
  workState: z.string().max(3).nullable(), ptTable: z.enum(["male", "female"]).nullable(), payrollStopped: z.boolean(), stopReason: z.string().trim().max(300).nullable(),
}).refine((d) => !d.payrollStopped || (d.stopReason ?? "").length >= 3, { message: "Write why payroll is stopped", path: ["stopReason"] })

/** The sheet of another payroll: the names of its columns are not known before */
export const compareInput = z.object({
  runId: id,
  rows: z.array(z.record(z.string().max(100), z.string().max(2000)).refine((r) => Object.keys(r).length <= 100, "The file has more than 100 columns")).min(1, "The file has no rows").max(1000, "Compare up to 1000 rows at a time"),
})

// ---- Months and their inputs

export const periodInput = z.object({ month, cutoffDate: date, payDate: date, change: z.boolean() })
export const closeInput = z.object({ periodId: id, closed: z.boolean(), cutoffDate: date.optional() })
const above0 = (v: string) => /[1-9]/.test(v)
const amount = money.refine(above0, "Enter an amount above 0")
const hours = z.string().trim().regex(/^\d{1,3}(\.\d{1,2})?$/, "Enter hours, such as 10 or 7.5").refine(above0, "Enter hours above 0")
const either = (d: { amount?: string; hours?: string }) => !d.amount !== !d.hours
export const monthInput = z.object({ periodId: id, inputId: id.optional(), employeeId: id, componentId: id, amount: amount.optional(), hours: hours.optional(), note: reason })
  .refine(either, "Enter an amount or hours")
export const removeInput = z.object({ inputId: id, reason })
const empty = (v: unknown) => (typeof v === "string" ? v.replace(/[₹,\s]/g, "") || undefined : v)
export const importMonthInput = z.object({
  periodId: id, dryRun: z.boolean(),
  rows: z.array(z.object({
    employeecode: z.string().trim().min(1, "The employee code is missing").max(40), component: z.string().trim().min(1, "The component is missing").max(60),
    amount: z.preprocess(empty, amount.optional()), hours: z.preprocess(empty, hours.optional()), reason,
  }).refine(either, "Enter an amount or hours, not both")).min(1, "The file has no rows").max(1000, "Import up to 1000 rows at a time"),
})

// ---- Runs

export const calculateInput = z.object({ periodId: id, employeeIds: z.array(id).min(1).max(200).optional() })
export const runPersonInput = z.object({ runId: id, employeeId: id })
export const acceptInput = z.object({ issueId: id, reason })
const step = { runId: id, revision: z.number().int().positive() }
export const submitInput = z.object({ ...step, submit: z.boolean() })
export const decideRunInput = z.object({ ...step, approve: z.boolean(), reason: z.string().trim().max(300).optional() })
  .refine((d) => d.approve || (d.reason ?? "").length >= 3, { message: "Write why you send it back", path: ["reason"] })
export const lockInput = z.object(step)
export const unlockInput = z.object({ ...step, reason })

// ---- Payslips and tax declarations

export const publishInput = z.object({ runId: id, employeeIds: z.array(id).min(1).max(200).optional() })
const taxYear = z.string().regex(/^20\d{2}-\d{2}$/)
const entry = z.object({ id: id.optional(), section: z.enum(["INVESTMENT", "NPS", "HEALTH_SELF", "HEALTH_PARENTS", "HOME_LOAN"]), amount, senior: z.boolean().optional() })
const rentEntry = z.object({ id: id.optional(), section: z.literal("RENT"), monthlyRent: amount, from: month, to: month, city: z.string().trim().min(2, "Enter the city").max(80) })
  .refine((r) => r.to >= r.from, { message: "The last month cannot be before the first month", path: ["to"] })
export const declarationInput = z.object({ taxYear, regime: z.enum(["NEW", "OLD"]), submit: z.boolean(), items: z.array(z.union([entry, rentEntry])).max(20, "Enter up to 20 entries") })
  .refine((d) => { const once = d.items.filter((i) => i.section !== "RENT").map((i) => i.section); return new Set(once).size === once.length }, "Enter each kind of saving once")
export const decideItemInput = z.object({ itemId: id, accepted: money, updatedAt: z.string().max(40), reason: z.string().trim().max(300).optional() })
export const previousIncomeInput = z.object({
  id: id.optional(), remove: z.boolean().optional(), employeeId: id, taxYear, employerName: z.string().trim().min(2, "Enter the name of the employer").max(120),
  taxableIncome: money, taxDeducted: money, providentFund: money, professionalTax: money,
})

// ---- Claims, loans and advances

const ids = z.array(id).max(200, "Choose up to 200 claims")
const note = z.string().trim().max(300).optional()
export const claimInput = z.object({ type: z.string().min(1, "Choose the kind of claim").max(30), spentOn: date, amount, note: z.string().trim().min(3, "Write what it was for").max(300) })
export const claimIdInput = z.object({ claimId: id })
export const decideClaimInput = z.object({ claimId: id, approve: z.boolean(), amount: amount.optional(), note })
  .refine((d) => d.approve || (d.note ?? "").length >= 3, { message: "Write why you reject it", path: ["note"] })
export const sendClaimsInput = z.object({ periodId: id, claimIds: ids, travelIds: ids }).refine((d) => d.claimIds.length + d.travelIds.length > 0, "Choose a claim")
const count = z.number().int().min(1, "At least 1 month").max(60, "Up to 60 months")
const rate = z.string().trim().regex(/^\d{1,2}(\.\d{1,2})?$/, "Enter a percentage, such as 9 or 7.5")
export const loanInput = z.object({ amount, instalments: count, reason })
export const advanceInput = z.object({ amount, month, reason })
export const loanIdInput = z.object({ loanId: id })
export const decideLoanInput = z.discriminatedUnion("approve", [
  z.object({ approve: z.literal(true), loanId: id, amount, instalments: count, rate, start: month, note }),
  z.object({ approve: z.literal(false), loanId: id, note: reason }),
])
export const changeLoanInput = z.discriminatedUnion("change", [
  z.object({ change: z.literal("PAUSE"), loanId: id, reason }),
  z.object({ change: z.literal("RESUME"), loanId: id, start: month, reason }),
  z.object({ change: z.literal("REPAY"), loanId: id, amount, reason }),
  z.object({ change: z.literal("NEW_TERMS"), loanId: id, instalments: count, rate, start: month, reason }),
])

// ---- Arrears and leavers

export const previewArrearsInput = z.object({ periodId: id, fromMonth: month, employeeId: id.optional() })
export const arrearsInput = z.object({ periodId: id, fromMonth: month, employeeIds: z.array(id).min(1, "Choose a person").max(200, "Choose up to 200 people"), total: z.string().regex(/^-?\d{1,12}\.\d{2}$/), reason })
export const cancelArrearsInput = z.object({ batchId: id, reason })
const days = (sign: string) => z.string().trim().regex(new RegExp(`^${sign}\\d{1,3}(\\.\\d{1,2})?$`), "Enter days, such as 10 or 7.5")
const dayRate = z.preprocess(empty, money.optional())
export const settlementInput = z.object({
  employeeId: id, noticeDays: days("-?"), leaveDays: days(""), noticeRate: dayRate, leaveRate: dayRate, gratuity: z.enum(["USUAL", "FIXED_TERM", "DEATH_OR_DISABILITY"]),
  extras: z.array(z.object({ componentId: id, amount, note: reason })).max(20, "Up to 20 other amounts"),
})
export const cancelSettlementInput = z.object({ settlementId: id, reason })

// ---- Bank payment, returns and the journal

const code = (what: RegExp, say: string) => z.string().transform((s) => s.replace(/\s/g, "").toUpperCase()).pipe(z.string().regex(what, say))
export const bankAccountInput = z.discriminatedUnion("change", [
  z.object({
    change: z.literal("ADD"), name: z.string().trim().min(2, "Enter a name").max(60), holder: z.string().trim().min(2, "Enter the name of the company at the bank").max(120),
    accountNumber: code(/^[A-Z0-9]{6,34}$/, "Enter the account number, 6 to 34 letters and digits"), ifsc: code(/^[A-Z]{4}0[A-Z0-9]{6}$/, "Enter the IFSC code, like HDFC0001234"),
  }),
  z.object({ change: z.literal("USE"), id, active: z.boolean() }),
])
export const batchInput = z.object({ runId: id, bankAccountId: id, employeeIds: z.array(id).min(1, "Choose a person").max(5000).optional() })
export const batchIdInput = z.object({ batchId: id })
const reference = z.string().trim().min(3, "Enter the reference of the bank").max(60)
export const resultInput = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("ALL"), batchId: id, reference, failed: z.array(z.object({ itemId: id, reason })).max(5000) }),
  z.object({ kind: z.literal("PAID"), batchId: id, itemId: id, reference }),
  z.object({ kind: z.literal("FAILED"), batchId: id, itemId: id, reason }),
])
export const holdInput = z.discriminatedUnion("hold", [z.object({ hold: z.literal(true), runEmployeeId: id, reason }), z.object({ hold: z.literal(false), runEmployeeId: id })])

const returnKind = z.string().regex(/^(PF|ESI|TAX|TAX_QUARTER|(PT|LWF)-[A-Z]{2})$/, "Choose a return")
export const returnInput = z.object({ kind: returnKind, month })
export const filedInput = z.object({ kind: returnKind, month, receiptNumber: z.string().trim().min(3, "Enter the number of the receipt or challan").max(60), filedOn: date, amount: money })
export const registrationInput = z.object({ kind: z.enum(["PF", "ESI", "PT", "LWF", "TAN"]), state: z.string().regex(/^[A-Z]{2}$/).or(z.literal("")), number: code(/^[A-Z0-9/-]{5,40}$/, "Enter the number, 5 to 40 letters and digits") })
  .refine((d) => (d.kind === "PT" || d.kind === "LWF") === !!d.state, { message: "Choose the state", path: ["state"] })

export const REPORTS = ["REGISTER", "COMPARE", "STATUTORY", "TAX", "BANK"] as const
export const reportInput = z.object({ kind: z.enum(REPORTS), month })
const account = z.string().trim().max(100)
export const mappingInput = z.object({
  control: account.min(2, "Enter the account for salaries to pay"),
  rows: z.array(z.object({ code: z.string().regex(/^[A-Z][A-Z0-9_]{1,29}$/), debit: account, credit: account, perDepartment: z.boolean() })).max(200),
})
export const journalInput = z.object({ runId: id })
