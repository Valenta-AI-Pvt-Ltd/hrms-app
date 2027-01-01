import "server-only"
import type { EmployeeLoan, LoanInstalment, LoanKind, Prisma } from "@prisma/client"
import type { z } from "zod"
import { isoDay } from "@/lib/dates"
import { addMonths, firstDay, monthOf } from "@/lib/payroll/dates"
import type { advanceInput, changeLoanInput, decideLoanInput, loanInput } from "@/lib/payroll/inputs"
import { MAX_INSTALMENTS, openPart, owedNow, replan, schedule, type Instalment, type Saved } from "@/lib/payroll/loans"
import { D, sum, text, ZERO } from "@/lib/payroll/money"
import { notFound, PayrollError, type PayrollContext } from "@/server/payroll/guard"
import type { PayrollTx } from "@/server/payroll/db"
import { FIXED, monthName } from "@/server/payroll/months"
import { nameOf, PAID_HERE, today } from "@/server/payroll/salaries"
import { lock, toDay } from "@/server/payroll/structures"

/**
 * Loans and salary advances. The calculation of a month reads the open instalments (person-input.ts), a lock writes
 * what was taken, and an unlock takes that back. The money of the loan itself is paid outside payroll.
 */
const OPEN = { in: ["ACTIVE" as const, "PAUSED" as const] }
const MONTHS_AHEAD = 12
const word = (k: LoanKind) => (k === "LOAN" ? "loan" : "salary advance")
type Row = Saved & { id: string }
const rowsOf = (list: LoanInstalment[]): Row[] => list.map((i) => ({ id: i.id, month: monthOf(isoDay(i.dueMonth)), principal: i.principal, interest: i.interest, recovered: i.recovered })).sort((a, b) => (a.month < b.month ? -1 : 1))

/** The first month whose payroll is not sent, approved or locked yet */
async function nextMonth(tx: PayrollTx, orgId: string) {
  const last = await tx.payrollPeriod.findFirst({ where: { orgId, runs: { some: { type: "REGULAR", status: FIXED } } }, orderBy: { month: "desc" } })
  return last ? addMonths(monthOf(isoDay(last.month)), 1) : monthOf(await today(orgId))
}
/** The first month from which money can be taken back, and the last one that can be chosen for the start */
async function starts(tx: PayrollTx, orgId: string) {
  const first = await nextMonth(tx, orgId), now = monthOf(await today(orgId))
  return { first, last: addMonths(first > now ? first : now, MONTHS_AHEAD) }
}
function checkStart(start: string, s: { first: string; last: string }, field = "start") {
  if (start < s.first) throw new PayrollError(`The payroll of the earlier months is done. Choose ${monthName(s.first)} or later`, 422, { [field]: "Choose a later month" })
  if (start > s.last) throw new PayrollError(`Choose ${monthName(s.last)} or earlier`, 422, { [field]: "Choose an earlier month" })
}

const PERSON = { employee: { select: { firstName: true, lastName: true, employeeCode: true, exitDate: true } }, instalments: true } as const
const view = (l: Prisma.EmployeeLoanGetPayload<{ include: typeof PERSON }>, first: string) => {
  const rows = rowsOf(l.instalments).filter((i) => i.principal.plus(i.interest).gt(0)), open = rows.filter((i) => openPart(i).gt(0))
  return {
    id: l.id, kind: l.kind, employeeId: l.employeeId, person: nameOf(l.employee), code: l.employee.employeeCode, status: l.status, principal: text(l.principal), rate: l.interestRate.times(100).toString(), count: l.instalmentNo,
    start: l.startMonth && monthOf(isoDay(l.startMonth)), balance: text(l.balance), owed: text(owedNow(rows, first)), left: open.length, reason: l.reason, note: l.decisionNote, asked: isoDay(l.createdAt),
    next: l.status === "ACTIVE" && open[0] ? { month: open.find((i) => i.month >= first)?.month ?? first, amount: text(sum(open.filter((i) => i.month <= (open.find((x) => x.month >= first)?.month ?? first)).map(openPart))) } : null,
    rows: rows.map((i) => ({ month: i.month, principal: text(i.principal), interest: text(i.interest), total: text(i.principal.plus(i.interest)), recovered: text(i.recovered), late: i.month < first && openPart(i).gt(0) })),
  }
}
export type LoanView = ReturnType<typeof view>

export async function myLoans({ tx, actor, people }: PayrollContext) {
  const orgId = actor.orgId, me = actor.employeeId!
  people() // only the own rows are read below
  const [s, rows, paidHere] = [await starts(tx, orgId), await tx.employeeLoan.findMany({ where: { orgId, employeeId: me }, orderBy: [{ createdAt: "desc" }, { id: "asc" }], take: 50, include: PERSON }), await tx.employee.count({ where: { id: me, orgId, ...PAID_HERE } })]
  return { months: s, paidHere: !!paidHere, loans: rows.map((l) => view(l, s.first)) }
}
export type MyLoans = Awaited<ReturnType<typeof myLoans>>

export type LoanFilter = { search?: string; show: "WAITING" | "OPEN" | "DONE" }
export const MOST = 500
export async function listLoans({ tx, actor, people }: PayrollContext, f: LoanFilter) {
  const orgId = actor.orgId, s = await starts(tx, orgId)
  const found = (f.search ?? "").trim().split(/\s+/).filter(Boolean).map((w): Prisma.EmployeeWhereInput => ({ OR: [{ firstName: { contains: w, mode: "insensitive" } }, { lastName: { contains: w, mode: "insensitive" } }, { employeeCode: { contains: w, mode: "insensitive" } }] }))
  const status = { WAITING: { in: ["REQUESTED" as const] }, OPEN, DONE: { in: ["CLOSED" as const, "REJECTED" as const] } }[f.show]
  const [rows, waiting, open] = await Promise.all([
    tx.employeeLoan.findMany({ where: { orgId, status, employee: { AND: [people(), ...found] } }, orderBy: [{ createdAt: "desc" }, { id: "asc" }], take: MOST, include: PERSON }),
    tx.employeeLoan.count({ where: { orgId, status: "REQUESTED" } }), tx.employeeLoan.aggregate({ where: { orgId, status: OPEN }, _count: true, _sum: { balance: true } }),
  ])
  return { months: s, rows: rows.map((l) => ({ ...view(l, s.first), mine: l.employeeId === actor.employeeId })), cut: rows.length === MOST, counts: { waiting, open: open._count }, balance: text(open._sum.balance ?? D(0)) }
}
export type Loans = Awaited<ReturnType<typeof listLoans>>

// ---- Requests

async function request({ tx, actor, allow, log }: PayrollContext, kind: LoanKind, d: { amount: string; instalments: number; reason: string; start?: string }) {
  const orgId = actor.orgId, employeeId = actor.employeeId!
  await allow({ employeeId })
  await lock(tx, `loans:${employeeId}`)
  if (!(await tx.employee.count({ where: { id: employeeId, orgId, ...PAID_HERE } }))) throw new PayrollError("Your salary is not paid here, so it cannot be taken back from it")
  const old = await tx.employeeLoan.findFirst({ where: { orgId, employeeId, kind, status: { in: ["REQUESTED", "ACTIVE", "PAUSED"] } } })
  if (old) throw new PayrollError(old.status === "REQUESTED" ? "Your last request still waits for a decision" : `First pay back your ${word(kind)}. HR can change its terms`, 409)
  if (d.start) checkStart(d.start, await starts(tx, orgId), "month")
  const l = await tx.employeeLoan.create({ data: { orgId, employeeId, kind, principal: d.amount, instalmentNo: d.instalments, startMonth: d.start ? toDay(firstDay(d.start)) : null, reason: d.reason, requestedBy: actor.userId } })
  await log({ entity: "loan", entityId: l.id, after: { kind, amount: text(l.principal), instalments: l.instalmentNo } })
  return { message: `Your request for a ${word(kind)} is sent` }
}
export const requestLoan = (c: PayrollContext, d: z.infer<typeof loanInput>) => request(c, "LOAN", d)
export const requestAdvance = (c: PayrollContext, d: z.infer<typeof advanceInput>) => request(c, "ADVANCE", { ...d, instalments: 1, start: d.month })

/** The loan, after every other change of loans of this person */
async function open(tx: PayrollTx, orgId: string, id: string, allow: PayrollContext["allow"]) {
  const found = await tx.employeeLoan.findFirst({ where: { id, orgId }, select: { employeeId: true } })
  if (!found) throw notFound()
  await allow({ employeeId: found.employeeId })
  await lock(tx, `loans:${found.employeeId}`)
  return tx.employeeLoan.findFirstOrThrow({ where: { id, orgId }, include: { instalments: true, employee: true } })
}

export async function withdrawLoan({ tx, actor, allow, log }: PayrollContext, d: { loanId: string }) {
  const l = await open(tx, actor.orgId, d.loanId, allow)
  if (l.status !== "REQUESTED") throw new PayrollError("Somebody has decided this request already", 409)
  await tx.employeeLoan.delete({ where: { id: l.id } }) // it was never a loan
  await log({ entity: "loan", entityId: l.id, before: { kind: l.kind, amount: text(l.principal) }, after: { removed: true } })
  return { message: "Request taken back" }
}

function lastDayFits(e: { firstName: string; lastName: string; exitDate: Date | null }, plan: Instalment[]) {
  const last = plan.at(-1)
  if (e.exitDate && last && last.month > monthOf(isoDay(e.exitDate))) throw new PayrollError(`${nameOf(e)} leaves in ${monthName(monthOf(isoDay(e.exitDate)))}. The last instalment must be before that`, 422, { instalments: "Too long" })
}

export async function decideLoan({ tx, actor, allow, log }: PayrollContext, kind: LoanKind, d: z.infer<typeof decideLoanInput>) {
  const orgId = actor.orgId, l = await open(tx, orgId, d.loanId, allow)
  if (l.kind !== kind) throw notFound()
  if (l.status !== "REQUESTED") throw new PayrollError("Somebody has decided this request already", 409)
  const decided = { decidedById: actor.userId, decidedAt: new Date(), decisionNote: d.note || null }, data = { employeeId: l.employeeId, kind }
  if (!d.approve) {
    await tx.employeeLoan.update({ where: { id: l.id }, data: { ...decided, status: "REJECTED" } })
    await log({ entity: "loan", entityId: l.id, before: { status: l.status }, after: { employeeId: l.employeeId, status: "REJECTED", reason: d.note } })
    return { message: `Request of ${nameOf(l.employee)} rejected`, data }
  }
  if (D(d.amount).gt(l.principal)) throw new PayrollError("This is more than the person asked for", 422, { amount: "More than the request" })
  if (kind === "ADVANCE" && !D(d.rate).isZero()) throw new PayrollError("A salary advance has no interest. Approve a loan for that", 422, { rate: "Must be 0" })
  if (!(await tx.employee.count({ where: { id: l.employeeId, orgId, ...PAID_HERE } }))) throw new PayrollError("The salary of this person is not paid here")
  checkStart(d.start, await starts(tx, orgId))
  const rate = D(d.rate).div(100), plan = schedule(D(d.amount), rate, d.instalments, d.start)
  lastDayFits(l.employee, plan)
  await tx.loanInstalment.createMany({ data: plan.map((i) => ({ orgId, loanId: l.id, dueMonth: toDay(firstDay(i.month)), principal: text(i.principal), interest: text(i.interest) })) })
  await tx.employeeLoan.update({ where: { id: l.id }, data: { ...decided, status: "ACTIVE", principal: d.amount, balance: d.amount, interestRate: rate.toString(), instalmentNo: d.instalments, startMonth: toDay(firstDay(d.start)) } })
  await log({ entity: "loan", entityId: l.id, before: { status: l.status, amount: text(l.principal) }, after: { employeeId: l.employeeId, status: "ACTIVE", amount: d.amount, rate: d.rate, instalments: d.instalments, start: d.start } })
  return { message: `The ${word(kind)} of ${nameOf(l.employee)} is approved. Pay the money to this person now: payroll only takes it back`, data }
}

// ---- Changes

async function savePlan(tx: PayrollTx, loan: EmployeeLoan & { instalments: LoanInstalment[] }, plan: { past: Saved[]; next: Instalment[] }) {
  const old = rowsOf(loan.instalments), next = new Map(plan.next.map((i) => [i.month, i]))
  for (const row of old) {
    const to = plan.past.find((i) => i.month === row.month) ?? next.get(row.month) ?? { principal: ZERO, interest: ZERO }
    next.delete(row.month)
    if (!to.principal.eq(row.principal) || !to.interest.eq(row.interest)) await tx.loanInstalment.update({ where: { id: row.id }, data: { principal: text(to.principal), interest: text(to.interest) } })
  }
  await tx.loanInstalment.createMany({ data: [...next.values()].map((i) => ({ orgId: loan.orgId, loanId: loan.id, dueMonth: toDay(firstDay(i.month)), principal: text(i.principal), interest: text(i.interest) })) })
  // Empty rows go, except those that a calculated salary still names
  await tx.loanInstalment.deleteMany({ where: { orgId: loan.orgId, loanId: loan.id, principal: 0, interest: 0, lines: { none: {} } } })
}

export async function changeLoan({ tx, actor, allow, log }: PayrollContext, d: z.infer<typeof changeLoanInput>) {
  const orgId = actor.orgId, l = await open(tx, orgId, d.loanId, allow), name = nameOf(l.employee), rows = rowsOf(l.instalments)
  if (l.status !== "ACTIVE" && l.status !== "PAUSED") throw new PayrollError("Only an open loan can be changed", 409)
  const waits = await tx.payrollRun.findFirst({ where: { orgId, status: { in: ["SUBMITTED", "APPROVED"] }, people: { some: { lines: { some: { loanInstalment: { loanId: l.id } } } } } }, include: { period: true } })
  if (waits) throw new PayrollError(`The payroll of ${monthName(monthOf(isoDay(waits.period.month)))} takes money for it and waits for approval or lock. Change the loan after that`, 409)
  const before = { status: l.status, balance: text(l.balance), rate: l.interestRate.times(100).toString() }, done = async (after: object, message: string) => {
    await log({ entity: "loan", entityId: l.id, before, after: { employeeId: l.employeeId, change: d.change, ...after, reason: d.reason } })
    return { message, data: { employeeId: l.employeeId, kind: l.kind } }
  }
  if (d.change === "PAUSE") {
    if (l.status === "PAUSED") throw new PayrollError("It is paused already", 409)
    await tx.employeeLoan.update({ where: { id: l.id }, data: { status: "PAUSED" } })
    return done({ status: "PAUSED" }, `The ${word(l.kind)} of ${name} is paused`)
  }
  if (d.change === "RESUME" && l.status !== "PAUSED") throw new PayrollError("It is not paused", 409)
  const s = await starts(tx, orgId), left = Math.min(MAX_INSTALMENTS, Math.max(1, rows.filter((i) => openPart(i).gt(0)).length))
  let terms = { rateYear: l.interestRate, count: left, start: s.first }, repaid = ZERO
  if (d.change === "REPAY") {
    if (rows[0].month > terms.start) terms.start = rows[0].month // it has not started yet
    // Only the months after the finished ones: their rest is part of the balance
    terms.count = Math.max(1, rows.filter((i) => i.month >= terms.start && openPart(i).gt(0)).length)
    repaid = D(d.amount)
    const owed = owedNow(rows, terms.start)
    if (repaid.gt(owed)) throw new PayrollError(`Only ₹${text(owed)} is left to pay back`, 422, { amount: "More than what is left" })
  } else {
    checkStart(d.start, s)
    terms = { ...terms, start: d.start }
    if (d.change === "NEW_TERMS") {
      if (l.kind === "ADVANCE" && !D(d.rate).isZero()) throw new PayrollError("A salary advance has no interest", 422, { rate: "Must be 0" })
      terms = { rateYear: D(d.rate).div(100), count: d.instalments, start: d.start }
    }
  }
  if (rows.some((i) => i.month >= terms.start && i.recovered.gt(0))) throw new PayrollError("A later month is paid already. Reload the page.", 409)
  const plan = replan(rows, terms, repaid), status = !plan.next.length ? "CLOSED" as const : d.change === "REPAY" ? l.status : "ACTIVE" as const
  lastDayFits(l.employee, plan.next)
  await savePlan(tx, l, plan)
  await tx.employeeLoan.update({ where: { id: l.id }, data: { status, balance: text(plan.left), interestRate: terms.rateYear.toString(), ...(plan.next.length && d.change === "NEW_TERMS" ? { instalmentNo: terms.count } : {}) } })
  return done({ status, balance: text(plan.left), rate: terms.rateYear.times(100).toString(), instalments: plan.next.length, start: terms.start, ...(d.change === "REPAY" ? { repaid: d.amount } : {}) },
    status === "CLOSED" ? `The ${word(l.kind)} of ${name} is paid back` : `The new plan of ${name} is saved`)
}

/**
 * After a lock: writes what the salary took, the balance, and closes what is paid back. After an unlock: the other way round.
 * In SQL, because it must not count as a change of the loan (updatedAt).
 */
export async function settleLoans(tx: PayrollTx, orgId: string, runId: string, paid: boolean) {
  const lines = await tx.payrollRunLine.findMany({ where: { orgId, runEmployee: { runId }, loanInstalmentId: { not: null } }, select: { loanInstalment: { select: { loanId: true } } } })
  const loans = [...new Set(lines.map((l) => l.loanInstalment!.loanId))]
  if (!loans.length) return
  await tx.$executeRaw`
    UPDATE loan_instalments i SET recovered = i.recovered + CASE WHEN ${paid} THEN l.amount ELSE -l.amount END,
      -- a person who leaves does not pay the interest of coming months
      interest = i.interest + CASE WHEN ${paid} THEN -1 ELSE 1 END * COALESCE((l.trace->>'interestLeft')::numeric, 0)
    FROM payroll_run_lines l JOIN payroll_run_employees e ON e.id = l."runEmployeeId"
    WHERE i."orgId" = ${orgId} AND i.id = l."loanInstalmentId" AND e."orgId" = ${orgId} AND e."runId" = ${runId}`
  await tx.$executeRaw`
    UPDATE employee_loans o SET balance = x.balance,
      status = CASE WHEN x.open = 0 THEN 'CLOSED' WHEN o.status = 'CLOSED' THEN 'ACTIVE' ELSE o.status::text END::"LoanStatus"
    FROM (SELECT "loanId", SUM(principal - GREATEST(0, recovered - interest)) AS balance, SUM(principal + interest - recovered) AS open FROM loan_instalments WHERE "orgId" = ${orgId} AND "loanId" = ANY(${loans}) GROUP BY "loanId") x
    WHERE o."orgId" = ${orgId} AND o.id = x."loanId"`
}
