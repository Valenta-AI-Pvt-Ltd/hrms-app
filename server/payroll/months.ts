import "server-only"
import type { Prisma } from "@prisma/client"
import { isoDay } from "@/lib/dates"
import { UserError } from "@/lib/employee-edit"
import type { LopLine } from "@/lib/loss-of-pay"
import { addMonths, firstDay, lastDay, monthOf } from "@/lib/payroll/dates"
import { D, sum, text } from "@/lib/payroll/money"
import { FIRST_MONTH, MONTHS_AHEAD, stateOf, usualDates, wrongDates } from "@/lib/payroll/months"
import { TRAVEL_CODE } from "@/lib/payroll/claims"
import { SETTLEMENT_PARTS } from "@/lib/payroll/settlement"
import { releaseClaims } from "@/server/payroll/claims"
import { notFound, PayrollError, type PayrollContext } from "@/server/payroll/guard"
import { withPayroll, type PayrollTx } from "@/server/payroll/db"
import { nameOf, PAID_HERE, payGroup, today } from "@/server/payroll/salaries"
import { lock, toDay } from "@/server/payroll/structures"

export const OVERTIME = "OVERTIME" // the only component that takes hours
export const monthName = (month: string) => new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(toDay(firstDay(month)))
/** From here on the results of a run are fixed, so its inputs are too */
export const FIXED = { in: ["SUBMITTED", "APPROVED", "LOCKED", "PAID"] } satisfies Prisma.EnumPayrollRunStatusFilter

// ---- Months

export async function listPeriods({ tx, actor }: PayrollContext) {
  const orgId = actor.orgId, now = await today(orgId)
  const [group, months, inputs] = await Promise.all([
    tx.payGroup.findFirst({ where: { orgId, active: true }, orderBy: { createdAt: "asc" } }),
    tx.payrollPeriod.findMany({ where: { orgId }, orderBy: { month: "desc" }, take: 36, include: { runs: { where: { type: "REGULAR", status: { not: "CANCELLED" } }, select: { status: true } } } }),
    tx.payrollInput.groupBy({ by: ["periodId"], where: { orgId, status: { not: "CANCELLED" } }, _count: true }),
  ])
  const latest = months[0] && monthOf(isoDay(months[0].month)), next = latest ? addMonths(latest, 1) : monthOf(now)
  return {
    today: now, first: !latest, cutoffDay: group?.cutoffDay ?? 25, payDay: group?.payDay ?? 1, lastMonth: addMonths(monthOf(now), MONTHS_AHEAD),
    next: { month: next, ...usualDates(next, group?.cutoffDay ?? 25, group?.payDay ?? 1) },
    months: months.map((p) => {
      const cutoffDate = isoDay(p.cutoffDate), month = monthOf(isoDay(p.month))
      return { id: p.id, month, name: monthName(month), cutoffDate, payDate: isoDay(p.payDate), state: stateOf(p.status, cutoffDate, now), inputs: inputs.find((i) => i.periodId === p.id)?._count ?? 0, run: p.runs[0]?.status ?? null }
    }),
  }
}
export type Months = Awaited<ReturnType<typeof listPeriods>>

/** Opens a month, or with `change` moves the dates of an open one. */
export async function openPeriod({ tx, actor, log }: PayrollContext, d: { month: string; cutoffDate: string; payDate: string; change: boolean }) {
  const orgId = actor.orgId
  await lock(tx, `payroll-months:${orgId}`)
  const group = await payGroup(tx, orgId), wrong = wrongDates(d.month, d.cutoffDate, d.payDate)
  if (wrong) throw new PayrollError(wrong.message, 422, { [wrong.field]: wrong.message })
  const dates = { cutoffDate: toDay(d.cutoffDate), payDate: toDay(d.payDate) }, old = await tx.payrollPeriod.findFirst({ where: { orgId, payGroupId: group.id, month: toDay(firstDay(d.month)) } })
  if (d.change) {
    if (!old) throw notFound()
    const p = await period(tx, orgId, old.id)
    if (p.status !== "OPEN") throw new PayrollError(`${monthName(d.month)} is closed. Open it again first`, 409)
    await notFixed(tx, orgId, p.id)
    await tx.payrollPeriod.update({ where: { id: p.id }, data: dates })
    await log({ entity: "payroll_month", entityId: p.id, before: { cutoffDate: isoDay(p.cutoffDate), payDate: isoDay(p.payDate) }, after: { cutoffDate: d.cutoffDate, payDate: d.payDate } })
    return { message: `Dates of ${monthName(d.month)} saved` }
  }
  if (old) throw new PayrollError(`${monthName(d.month)} is already open`, 409, { month: "Already there" })
  const latest = await tx.payrollPeriod.findFirst({ where: { orgId, payGroupId: group.id }, orderBy: { month: "desc" } })
  const expected = latest && addMonths(monthOf(isoDay(latest.month)), 1)
  // Income tax and ESI need every month of the year
  if (expected && d.month !== expected) throw new PayrollError(`The next month is ${monthName(expected)}. Months cannot be left out`, 422, { month: "Months cannot be left out" })
  if (d.month < FIRST_MONTH) throw new PayrollError(`The first possible month is ${monthName(FIRST_MONTH)}`, 422, { month: "Choose a later month" })
  if (d.month > addMonths(monthOf(await today(orgId)), MONTHS_AHEAD)) throw new PayrollError(`Open a month at most ${MONTHS_AHEAD} months before it starts`, 422, { month: "Choose an earlier month" })
  const p = await tx.payrollPeriod.create({ data: { orgId, payGroupId: group.id, month: toDay(firstDay(d.month)), ...dates } })
  await log({ entity: "payroll_month", entityId: p.id, after: { month: d.month, cutoffDate: d.cutoffDate, payDate: d.payDate } })
  return { message: `${monthName(d.month)} is open` }
}

/** Waits for other changes of this month, then reads it. */
export async function period(tx: PayrollTx, orgId: string, id: string) {
  await lock(tx, `payroll-month:${id}`)
  const p = await tx.payrollPeriod.findFirst({ where: { id, orgId } })
  if (!p) throw notFound()
  return p
}
async function notFixed(tx: PayrollTx, orgId: string, periodId: string) {
  if (await tx.payrollRun.count({ where: { orgId, periodId, type: "REGULAR", status: FIXED } })) throw new PayrollError("The payroll of this month was already sent for approval", 409)
}

/** No more inputs, or inputs again. After the cut-off date, opening it again needs a later date. */
export async function closeInputs({ tx, actor, log }: PayrollContext, d: { periodId: string; closed: boolean; cutoffDate?: string }) {
  const p = await period(tx, actor.orgId, d.periodId), month = monthOf(isoDay(p.month)), name = monthName(month)
  if (p.status !== (d.closed ? "OPEN" : "INPUTS_CLOSED")) throw new PayrollError(`Somebody has just changed ${name}. Reload the page.`, 409)
  const old = isoDay(p.cutoffDate), cutoffDate = (!d.closed && d.cutoffDate) || old
  if (!d.closed) {
    await notFixed(tx, actor.orgId, p.id)
    if (cutoffDate < (await today(actor.orgId))) throw new PayrollError("The cut-off date is over. Choose a new one", 422, { cutoffDate: "Choose today or a later day" })
    const wrong = wrongDates(month, cutoffDate, isoDay(p.payDate))
    if (wrong) throw new PayrollError("The new cut-off date must be in this month or later, and not after the pay day", 422, { cutoffDate: "Choose another day" })
  }
  const status = d.closed ? "INPUTS_CLOSED" : "OPEN"
  await tx.payrollPeriod.update({ where: { id: p.id }, data: { status, cutoffDate: toDay(cutoffDate) } })
  await log({ entity: "payroll_month", entityId: p.id, before: { status: p.status, cutoffDate: old }, after: { status, cutoffDate } })
  return { message: d.closed ? `Inputs of ${name} are closed` : `Inputs of ${name} are open again` }
}

/** For the leave module: HR cannot change unpaid days of a month after payroll closed it. */
export async function checkLossOfPayOpen(orgId: string, month: string) {
  const closed = await withPayroll(orgId, (tx) => tx.payrollPeriod.count({ where: { orgId, month: toDay(firstDay(month)), status: { not: "OPEN" } } }))
  if (closed) throw new UserError(`Payroll has closed ${monthName(month)}. An HR admin can open it again under Payroll`)
}

// ---- One-time pay and deductions

const TYPED = { in: ["MANUAL" as const, "IMPORT" as const] }
export const FROM_CLAIM = { in: ["CLAIM" as const, "TRAVEL_EXPENSE" as const] }
/** Components of a salary structure are paid each month already, so they are not in this list. */
export const ONE_TIME = { active: true, kind: { not: "EMPLOYER_CONTRIBUTION" }, code: { notIn: [TRAVEL_CODE, ...SETTLEMENT_PARTS.map((p) => p.code)] }, lines: { none: {} } } satisfies Prisma.SalaryComponentWhereInput
const USUAL = [
  { code: "BONUS", name: "Bonus", kind: "EARNING", wageClass: "EXCLUDED" }, { code: "INCENTIVE", name: "Incentive", kind: "EARNING", wageClass: "WAGE" },
  { code: OVERTIME, name: "Overtime", kind: "EARNING", wageClass: "EXCLUDED" }, { code: "OTHER_DEDUCTION", name: "Other deduction", kind: "DEDUCTION", wageClass: "OUTSIDE", taxable: false },
] satisfies Omit<Prisma.SalaryComponentCreateManyInput, "orgId">[]

export async function addUsualComponents({ tx, actor, log }: PayrollContext) {
  const orgId = actor.orgId
  const { count } = await tx.salaryComponent.createMany({ data: USUAL.map((c) => ({ orgId, reducedByLop: false, ...c })), skipDuplicates: true })
  await log({ entity: "salary_component", entityId: null, after: { codes: USUAL.map((c) => c.code).join(", "), added: count } })
  return { message: count ? `${count} components added` : "These components are already there" }
}

export const worksIn = (month: string): Prisma.EmployeeWhereInput => ({
  employmentType: PAID_HERE.employmentType, joinDate: { lte: toDay(lastDay(month)) },
  OR: [{ exitDate: { gte: toDay(firstDay(month)) } }, { exitDate: null, status: { not: "SEPARATED" } }],
})
const settledIn = (month: string, status: Prisma.EnumSettlementStatusFilter): Prisma.EmployeeWhereInput => ({ finalSettlement: { none: { lastDay: { gte: toDay(firstDay(month)), lte: toDay(lastDay(month)) }, status } } })
/** The people of the monthly payroll: not those who get this month with their final settlement */
export const paidMonthly = (month: string): Prisma.EmployeeWhereInput => ({ AND: [worksIn(month), settledIn(month, { not: "CANCELLED" })] })
/** Whose month can still take one-time pay */
export const takesInputs = (month: string): Prisma.EmployeeWhereInput => ({ AND: [worksIn(month), settledIn(month, { in: ["IN_PAYROLL", "PAID"] })] })
export const settledPeople = async (tx: PayrollTx, orgId: string, month: string) =>
  (await tx.finalSettlement.findMany({ where: { orgId, status: { not: "CANCELLED" }, lastDay: { gte: toDay(firstDay(month)), lte: toDay(lastDay(month)) } }, select: { employeeId: true } })).map((s) => s.employeeId)
type Value = { amount?: string; hours?: string }

export async function openMonth(tx: PayrollTx, orgId: string, id: string) {
  const p = await period(tx, orgId, id), month = monthOf(isoDay(p.month)), cutoff = isoDay(p.cutoffDate), state = stateOf(p.status, cutoff, await today(orgId))
  if (state === "PAST_CUTOFF") throw new PayrollError(`The cut-off date of ${monthName(month)} is over. Enter it in the next month, or move the cut-off date`, 409)
  if (state !== "OPEN") throw new PayrollError(`Inputs of ${monthName(month)} are closed. Enter it in the next month, or open the month again`, 409)
  await notFixed(tx, orgId, p.id)
  return { id: p.id, month }
}
const overtimeReady = async (tx: PayrollTx, orgId: string) => !!(await tx.payrollSetting.findUnique({ where: { orgId } }))?.overtimeHours

function checkValue(c: { code: string; name: string }, v: Value, ready: boolean) {
  if (!v.hours) return
  if (c.code !== OVERTIME) throw new PayrollError(`${c.name} takes an amount. Only Overtime takes hours`, 422, { hours: "Enter an amount" })
  if (!ready) throw new PayrollError("First set the overtime values under Payroll settings", 422, { hours: "Overtime is not set up" })
}
const shown = (i: { amount: Prisma.Decimal | null; units: Prisma.Decimal | null; note: string | null }) => ({ amount: i.amount && text(i.amount), hours: i.units && i.units.toString(), note: i.note })
const twice = (name: string, component: string) => new PayrollError(`${name} already has ${component} in this month. Change that one`, 409)

export async function saveInput({ tx, actor, allow, log }: PayrollContext, d: Value & { periodId: string; inputId?: string; employeeId: string; componentId: string; note: string }) {
  const orgId = actor.orgId
  await allow({ employeeId: d.employeeId })
  const p = await openMonth(tx, orgId, d.periodId)
  const [e, c, ready] = [
    await tx.employee.findFirst({ where: { id: d.employeeId, orgId, ...takesInputs(p.month) } }),
    await tx.salaryComponent.findFirst({ where: { id: d.componentId, orgId, ...ONE_TIME } }), await overtimeReady(tx, orgId),
  ]
  if (!e) throw new PayrollError("This person is not paid here in this month", 422, { employeeId: "Choose another person" })
  if (!c) throw new PayrollError("Choose a component for one-time pay. The parts of a salary structure are paid already", 422, { componentId: "Choose another component" })
  checkValue(c, d, ready)
  const same = await tx.payrollInput.findFirst({ where: { orgId, periodId: p.id, employeeId: e.id, componentId: c.id, status: "ACTIVE", source: { in: ["MANUAL", "IMPORT"] }, id: { not: d.inputId } } })
  if (same) throw twice(nameOf(e), c.name)
  const values = { componentId: c.id, amount: d.amount ?? null, units: d.hours ?? null, note: d.note }
  if (d.inputId) {
    const old = await tx.payrollInput.findFirst({ where: { id: d.inputId, orgId, periodId: p.id, employeeId: e.id, status: "ACTIVE", source: { in: ["MANUAL", "IMPORT"] } }, include: { component: true } })
    if (!old) throw notFound()
    const now = await tx.payrollInput.update({ where: { id: old.id }, data: values })
    await log({ entity: "payroll_input", entityId: old.id, before: { component: old.component.code, ...shown(old) }, after: { employeeId: e.id, month: p.month, component: c.code, ...shown(now) } })
  } else {
    const now = await tx.payrollInput.create({ data: { orgId, periodId: p.id, employeeId: e.id, createdById: actor.userId, ...values } })
    await log({ entity: "payroll_input", entityId: now.id, after: { employeeId: e.id, month: p.month, component: c.code, ...shown(now) } })
  }
  return { message: `${c.name} of ${nameOf(e)} saved` }
}

export async function removeInput({ tx, actor, allow, log }: PayrollContext, d: { inputId: string; reason: string }) {
  const orgId = actor.orgId, i = await tx.payrollInput.findFirst({ where: { id: d.inputId, orgId }, include: { component: true, employee: true } })
  if (!i) throw notFound()
  await allow({ employeeId: i.employeeId })
  const p = await openMonth(tx, orgId, i.periodId)
  // An approved final settlement can be in a month that is still open
  if (!(await tx.employee.count({ where: { AND: [{ id: i.employeeId, orgId }, settledIn(p.month, { in: ["IN_PAYROLL", "PAID"] })] } }))) throw new PayrollError("This is in a final settlement that waits for approval or is paid", 409)
  const claim = FROM_CLAIM.in.some((s) => s === i.source) // it can then be paid in another month, or by Finance
  const count = claim ? await releaseClaims(tx, orgId, { id: i.id }, d.reason) : (await tx.payrollInput.updateMany({ where: { id: i.id, orgId, status: "ACTIVE", source: TYPED }, data: { status: "CANCELLED", cancelReason: d.reason } })).count
  if (!count) throw new PayrollError("This was already removed or paid. Reload the page.", 409)
  await log({ entity: "payroll_input", entityId: i.id, before: { employeeId: i.employeeId, component: i.component.code, ...shown(i) }, after: { status: "CANCELLED", reason: d.reason } })
  return { message: `${i.component.name} of ${nameOf(i.employee)} removed` }
}

export type MonthImportRow = Value & { employeecode: string; component: string; reason: string }
export type MonthImportLine = { row: number; name: string; component: string; deduction: boolean; amount: string | null; hours: string | null }

/** First with dryRun, to see every row. It is saved only when no row has a mistake. */
export async function importInputs({ tx, actor, allow, log }: PayrollContext, d: { periodId: string; rows: MonthImportRow[]; dryRun: boolean }) {
  const orgId = actor.orgId, errors: { row: number; message: string }[] = [], lines: MonthImportLine[] = [], made: Prisma.PayrollInputCreateManyInput[] = []
  await allow({}) // each row is checked below, but a file can have only wrong rows
  const p = await openMonth(tx, orgId, d.periodId)
  const people = await tx.employee.findMany({ where: { orgId, employeeCode: { in: d.rows.map((r) => r.employeecode) }, ...takesInputs(p.month) } })
  const components = await tx.salaryComponent.findMany({ where: { orgId, ...ONE_TIME } }), ready = await overtimeReady(tx, orgId)
  const there = await tx.payrollInput.findMany({ where: { orgId, periodId: p.id, status: "ACTIVE", source: { in: ["MANUAL", "IMPORT"] } }, select: { employeeId: true, componentId: true } })
  const seen = new Set(there.map((i) => `${i.employeeId}|${i.componentId}`))
  for (const [i, r] of d.rows.entries()) {
    const row = i + 2 // the first line of the file has the names
    try {
      const e = people.find((x) => x.employeeCode === r.employeecode), wanted = r.component.toLowerCase()
      if (!e) throw new PayrollError(`No employee with the code ${r.employeecode}, or not paid here in this month`)
      await allow({ employeeId: e.id })
      const c = components.find((x) => x.code.toLowerCase() === wanted) ?? components.find((x) => x.name.toLowerCase() === wanted)
      if (!c) throw new PayrollError(`${r.component} is not a component for one-time pay`)
      checkValue(c, r, ready)
      const key = `${e.id}|${c.id}`
      if (seen.has(key)) throw twice(nameOf(e), c.name)
      seen.add(key)
      lines.push({ row, name: nameOf(e), component: c.name, deduction: c.kind === "DEDUCTION", amount: r.amount ?? null, hours: r.hours ?? null })
      made.push({ orgId, periodId: p.id, employeeId: e.id, componentId: c.id, amount: r.amount ?? null, units: r.hours ?? null, note: r.reason, source: "IMPORT", createdById: actor.userId })
    } catch (x) {
      if (!(x instanceof PayrollError)) throw x
      errors.push({ row, message: x.message })
    }
  }
  const save = !d.dryRun && !errors.length
  if (save) await tx.payrollInput.createMany({ data: made })
  await log({ entity: "payroll_input", entityId: null, after: { month: p.month, rows: d.rows.length, errors: errors.length, saved: save ? made.length : 0, dryRun: d.dryRun } })
  const n = `${made.length} ${made.length === 1 ? "row" : "rows"}`
  return {
    message: errors.length ? `${errors.length} ${errors.length === 1 ? "row has a mistake" : "rows have mistakes"}. Nothing was saved` : save ? `${n} saved` : `${n} without mistakes. Nothing is saved yet`,
    data: { errors, lines, saved: save ? made.length : 0 },
  }
}

// ---- Everything of one month

export const PAGE = 50
export type MonthFilter = { search?: string; show?: "INPUTS" | "UNPAID" | "PROBLEMS"; page: number }
export type Note = { problem: boolean; text: string; day?: string }

/** `lop` comes from the leave module, which has its own access rules and reads outside this transaction. */
export async function listInputs({ tx, actor, amounts, people }: PayrollContext, d: { month: string; lop: LopLine[] }, f: MonthFilter) {
  const orgId = actor.orgId, first = firstDay(d.month), last = lastDay(d.month)
  const p = await tx.payrollPeriod.findFirst({ where: { orgId, month: toDay(first) }, orderBy: { createdAt: "asc" } })
  if (!p) throw notFound()
  const [staff, inputs, components, setting] = await Promise.all([
    tx.employee.findMany({
      where: { AND: [people(), worksIn(d.month)] }, orderBy: [{ firstName: "asc" }, { lastName: "asc" }, { id: "asc" }],
      select: {
        id: true, firstName: true, lastName: true, employeeCode: true, joinDate: true, exitDate: true, department: { select: { name: true } }, location: { select: { state: true } },
        employeePayrollProfile: { select: { payrollStopped: true, stopReason: true, workState: true } },
        finalSettlement: { where: { status: { not: "CANCELLED" }, lastDay: { gte: toDay(first), lte: toDay(last) } }, select: { id: true } },
        salaryAssignment: { where: { status: { in: ["APPROVED", "PENDING"] }, effectiveFrom: { lte: toDay(last) } }, orderBy: { effectiveFrom: "asc" }, select: { status: true, effectiveFrom: true } },
      },
    }),
    tx.payrollInput.findMany({ where: { orgId, periodId: p.id, status: { not: "CANCELLED" } }, orderBy: { createdAt: "asc" }, include: { component: { select: { name: true, kind: true } } } }),
    tx.salaryComponent.findMany({ where: { orgId, ...ONE_TIME }, orderBy: [{ kind: "asc" }, { name: "asc" }], select: { id: true, code: true, name: true, kind: true } }),
    tx.payrollSetting.findUnique({ where: { orgId } }),
  ])
  const unpaid = new Map(d.lop.map((l) => [l.employeeId, l.lop]))
  const rows = staff.map((e) => {
    const joined = isoDay(e.joinDate!), left = e.exitDate && isoDay(e.exitDate), start = joined > first ? joined : first
    const approved = e.salaryAssignment.filter((a) => a.status === "APPROVED").map((a) => isoDay(a.effectiveFrom)), profile = e.employeePayrollProfile
    const notes: Note[] = []
    if (!approved.length) notes.push({ problem: true, text: "No approved salary" })
    else if (approved[0] > start) notes.push({ problem: true, text: "No salary before", day: approved[0] })
    if (!profile?.workState && !e.location?.state) notes.push({ problem: true, text: "The state of work is missing" })
    if (profile?.payrollStopped) notes.push({ problem: true, text: "Payroll is stopped" })
    if (e.salaryAssignment.some((a) => a.status === "PENDING")) notes.push({ problem: false, text: "A salary waits for approval" })
    if (joined > first) notes.push({ problem: false, text: "Joined on", day: joined })
    if (left && left <= last) notes.push({ problem: false, text: "Leaves on", day: left })
    if (e.finalSettlement.length) notes.push({ problem: false, text: "Paid with the final settlement" })
    for (const day of approved.slice(1)) if (day > start) notes.push({ problem: false, text: "New salary from", day })
    return {
      id: e.id, name: nameOf(e), code: e.employeeCode, department: e.department?.name ?? null, self: e.id === actor.employeeId, unpaid: unpaid.get(e.id) ?? 0, notes,
      inputs: inputs.filter((i) => i.employeeId === e.id).map((i) => ({
        id: i.id, componentId: i.componentId, name: i.component.name, kind: i.component.kind, hours: i.units?.toString() ?? null, amount: amounts && i.amount ? text(i.amount) : null,
        note: amounts ? i.note : null, // people write amounts in it
        editable: i.status === "ACTIVE" && (i.source === "MANUAL" || i.source === "IMPORT"),
        fromClaim: i.status === "ACTIVE" && FROM_CLAIM.in.some((s) => s === i.source),
      })),
    }
  })
  const words = (f.search ?? "").toLowerCase().trim().split(/\s+/).filter(Boolean)
  const wanted = rows.filter((r) => words.every((w) => `${r.name} ${r.code}`.toLowerCase().includes(w))
    && (f.show === "INPUTS" ? r.inputs.length : f.show === "UNPAID" ? r.unpaid : f.show === "PROBLEMS" ? r.notes.some((n) => n.problem) : true))
  const pages = Math.max(1, Math.ceil(wanted.length / PAGE)), page = Math.min(Math.max(1, f.page), pages)
  const here = new Set(staff.map((e) => e.id)), total = (kind: string) => amounts ? text(sum(inputs.filter((i) => here.has(i.employeeId) && i.component.kind === kind).map((i) => i.amount ?? D(0)))) : null
  const cutoffDate = isoDay(p.cutoffDate), now = await today(orgId)
  return {
    period: { id: p.id, month: d.month, name: monthName(d.month), cutoffDate, payDate: isoDay(p.payDate), state: stateOf(p.status, cutoffDate, now) }, today: now,
    totals: {
      people: rows.length, problems: rows.filter((r) => r.notes.some((n) => n.problem)).length, unpaidPeople: rows.filter((r) => r.unpaid).length, unpaidDays: rows.reduce((a, r) => a + r.unpaid, 0),
      earnings: total("EARNING"), deductions: total("DEDUCTION"), reimbursements: total("REIMBURSEMENT"), hours: sum(inputs.filter((i) => here.has(i.employeeId)).map((i) => i.units ?? D(0))).toString(), inputs: inputs.length,
      // Somebody whose dates changed after the input was entered
      outside: inputs.filter((i) => !here.has(i.employeeId)).length,
    },
    components: components.map((c) => ({ ...c, takesHours: c.code === OVERTIME && !!setting?.overtimeHours })), noComponents: !components.length,
    choices: rows.filter((r) => !r.self).map((r) => ({ id: r.id, name: r.name, code: r.code })),
    found: wanted.length, page, pages, rows: wanted.slice((page - 1) * PAGE, page * PAGE),
  }
}
export type MonthInputs = Awaited<ReturnType<typeof listInputs>>
export type MonthRow = MonthInputs["rows"][number]
