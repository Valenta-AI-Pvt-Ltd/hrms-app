import "server-only"
import type { PayrollRun, Prisma } from "@prisma/client"
import { isoDay } from "@/lib/dates"
import { taxableOf } from "@/lib/payroll/calculate"
import { addMonths, firstDay, monthOf, taxYearOf } from "@/lib/payroll/dates"
import { D, sum, text } from "@/lib/payroll/money"
import type { unpaidDaysFor } from "@/server/loss-of-pay"
import { releaseClaims, settleClaims } from "@/server/payroll/claims"
import { settleLoans } from "@/server/payroll/loans"
import { notFound, PayrollError, sameRevision, type PayrollContext } from "@/server/payroll/guard"
import type { PayrollTx } from "@/server/payroll/db"
import { changedPeople } from "@/server/payroll/jobs"
import { FIXED, monthName, period } from "@/server/payroll/months"
import type { InputCopy } from "@/server/payroll/person-input"
import { lock, toDay } from "@/server/payroll/structures"

/**
 * What happens to a calculated payroll: sent for approval, approved or sent back, locked, unlocked.
 * The database refuses every other order, and a result that changes after it was sent.
 */
export const FINISHED = { in: ["LOCKED" as const, "PAID" as const] }
type Days = Awaited<ReturnType<typeof unpaidDaysFor>>
type Step = { runId: string; revision: number }
type Done = { message: string; data: { month: string; preparedById: string } }

/** Income tax and ESI of a month need the final result of the month before. */
export async function finishedBefore(tx: PayrollTx, orgId: string, p: { payGroupId: string }, month: string) {
  const old = addMonths(month, -1), before = await tx.payrollPeriod.findFirst({ where: { orgId, payGroupId: p.payGroupId, month: toDay(firstDay(old)) }, include: { runs: { where: { type: "REGULAR", status: FINISHED }, take: 1 } } })
  if (before && !before.runs.length) throw new PayrollError(`First finish the payroll of ${monthName(old)}`, 409)
}

/** For the days of the leave module, which are read before the transaction of a decision. */
export async function peopleOfRun({ tx, actor }: PayrollContext, runId: string) {
  const run = await tx.payrollRun.findFirst({ where: { id: runId, orgId: actor.orgId }, select: { period: { select: { month: true } } } })
  if (!run) throw notFound()
  return { orgId: actor.orgId, month: monthOf(isoDay(run.period.month)) }
}

/** Who prepared it: the person who sent it, and the one who started the last calculation. Neither may approve it. */
export async function makersOf(tx: PayrollTx, run: PayrollRun) {
  const last = await tx.payrollRunEvent.findFirst({ where: { orgId: run.orgId, runId: run.id, toStatus: "CALCULATING" }, orderBy: { revision: "desc" }, select: { byId: true } })
  return [...new Set([run.preparedById, ...(last ? [last.byId] : [])])]
}

/** Waits for other changes of this month, then reads the run. Always the month first, so two people cannot wait for each other. */
async function open(tx: PayrollTx, orgId: string, d: Step) {
  const found = await tx.payrollRun.findFirst({ where: { id: d.runId, orgId }, select: { periodId: true } })
  if (!found) throw notFound()
  const p = await period(tx, orgId, found.periodId)
  await lock(tx, `payroll-run:${d.runId}`)
  const run = await tx.payrollRun.findFirstOrThrow({ where: { id: d.runId, orgId } })
  sameRevision(run.revision, d.revision)
  return { p, run, month: monthOf(isoDay(p.month)) }
}
async function secondPerson({ tx, allow }: PayrollContext, run: PayrollRun) {
  let onePerson = false
  for (const madeById of await makersOf(tx, run)) if ((await allow({ madeById })).onePerson) onePerson = true
  return onePerson
}

async function move({ tx, actor, log }: PayrollContext, run: PayrollRun, status: PayrollRun["status"], data: Prisma.PayrollRunUncheckedUpdateInput, more: { reason?: string; [k: string]: unknown }) {
  const revision = run.revision + 1, { reason = null } = more
  await tx.payrollRun.update({ where: { id: run.id }, data: { ...data, status, revision } })
  await tx.payrollRunEvent.create({ data: { orgId: run.orgId, runId: run.id, fromStatus: run.status, toStatus: status, revision, byId: actor.userId, reason } })
  const t = await tx.payrollRunEmployee.aggregate({ where: { orgId: run.orgId, runId: run.id }, _count: true, _sum: { gross: true, net: true } })
  await log({ entity: "payroll_run", entityId: run.id, before: { status: run.status }, after: { status, revision, people: t._count, gross: text(t._sum.gross ?? D(0)), net: text(t._sum.net ?? D(0)), ...more, reason } })
}
const BACK = { submittedAt: null, approvedById: null, approvedAt: null, onePersonApproved: false, lockedById: null, lockedAt: null }

async function sameAsNow(tx: PayrollTx, run: PayrollRun, month: string, days: Days | null, then: string) {
  if (!days) throw new PayrollError("Could not compare the inputs. Try again.", 409)
  const names = await changedPeople(tx, run, month, days)
  if (!names.length) return
  const rest = names.length - 3
  throw new PayrollError(`Something changed after the calculation for ${names.slice(0, 3).join(", ")}${rest > 0 ? ` and ${rest} more` : ""}. ${then}`, 409)
}

export async function submitRun(c: PayrollContext, d: Step & { submit: boolean }, days: Days | null): Promise<Done> {
  const { tx, actor } = c, orgId = actor.orgId, { p, run, month } = await open(tx, orgId, d), name = monthName(month)
  if (!d.submit) {
    if (run.status !== "SUBMITTED") throw new PayrollError("This payroll does not wait for approval", 409)
    if (!(await makersOf(tx, run)).includes(actor.userId)) throw new PayrollError("Only the person who prepared it can take it back. You can send it back with a reason", 403)
    await move(c, run, "REVIEW", BACK, { takenBack: true })
    return { message: `The payroll of ${name} is open for changes again`, data: { month, preparedById: run.preparedById } }
  }
  if (run.status !== "REVIEW") throw new PayrollError(run.status === "CALCULATING" ? "Wait until the calculation is ready" : "Calculate the salaries first", 409)
  if (p.status !== "INPUTS_CLOSED") throw new PayrollError("First close the inputs of this month", 409)
  await finishedBefore(tx, orgId, p, month)
  const where = { orgId, runId: run.id }
  const [blocking, warnings, paid, broken] = await Promise.all([
    tx.payrollRunIssue.count({ where: { ...where, level: "BLOCKING" } }), tx.payrollRunIssue.count({ where: { ...where, level: "WARNING", acceptedById: null } }),
    tx.payrollRunEmployee.count({ where: { ...where, resultHash: { not: null } } }), tx.payrollRunEmployee.count({ where: { ...where, resultHash: null } }),
  ])
  if (blocking || broken) throw new PayrollError(`${blocking || broken} ${(blocking || broken) === 1 ? "problem" : "problems"} must be solved first`, 409)
  if (!paid) throw new PayrollError("There is no salary in this payroll", 409)
  await sameAsNow(tx, run, month, days, "Calculate again first")
  await move(c, run, "SUBMITTED", { ...BACK, preparedById: actor.userId, submittedAt: new Date() }, { month, openWarnings: warnings })
  return { message: `The payroll of ${name} waits for approval`, data: { month, preparedById: actor.userId } }
}

/** Approves, sends back, or takes back an approval before the month is locked. */
export async function decideRun(c: PayrollContext, d: Step & { approve: boolean; reason?: string }, days: Days | null): Promise<Done> {
  const { tx, actor } = c, { run, month } = await open(tx, actor.orgId, d), data = { month, preparedById: run.preparedById }, name = monthName(month)
  const onePerson = await secondPerson(c, run)
  if (!d.approve) {
    if (run.status !== "SUBMITTED" && run.status !== "APPROVED") throw new PayrollError("This payroll does not wait for approval", 409)
    await move(c, run, "REVIEW", BACK, { month, reason: d.reason })
    return { message: run.status === "APPROVED" ? `The approval of ${name} is taken back` : `The payroll of ${name} is sent back`, data }
  }
  if (run.status !== "SUBMITTED") throw new PayrollError("This payroll does not wait for approval", 409)
  await sameAsNow(tx, run, month, days, "Send it back, so it can be calculated again")
  await move(c, run, "APPROVED", { approvedById: actor.userId, approvedAt: new Date(), onePersonApproved: onePerson }, { month, preparedBy: run.preparedById, onePerson })
  return { message: `The payroll of ${name} is approved`, data }
}

export async function lockRun(c: PayrollContext, d: Step): Promise<Done> {
  const { tx, actor } = c, orgId = actor.orgId, { p, run, month } = await open(tx, orgId, d)
  await secondPerson(c, run)
  if (run.status !== "APPROVED") throw new PayrollError("Only an approved payroll can be locked", 409)
  await finishedBefore(tx, orgId, p, month)
  await move(c, run, "LOCKED", { lockedById: actor.userId, lockedAt: new Date() }, { month })
  await tx.payrollPeriod.update({ where: { id: p.id }, data: { status: "CLOSED" } })
  // The next months of the tax year start from here
  const people = await tx.payrollRunEmployee.findMany({ where: { orgId, runId: run.id }, select: { id: true, employeeId: true, inputCopy: true, lines: { select: { componentCode: true, kind: true, amount: true } } } })
  const lines = (r: (typeof people)[number]) => r.lines.map((l) => ({ code: l.componentCode, kind: l.kind, amount: l.amount }))
  await tx.taxLedger.createMany({
    data: people.map((r) => ({
      orgId, employeeId: r.employeeId, taxYear: taxYearOf(month), month: p.month, runEmployeeId: r.id,
      taxableIncome: text(taxableOf(lines(r), (r.inputCopy as unknown as InputCopy).input)), taxDeducted: text(sum(lines(r).filter((l) => l.code === "INCOME_TAX").map((l) => l.amount))),
    })),
  })
  await markInputs(tx, orgId, run.id, true)
  await settleClaims(tx, orgId, run.id, actor.userId)
  // Somebody without a salary in this month: the claim can go to a later month
  await releaseClaims(tx, orgId, { periodId: p.id }, "Not paid in this month")
  await settleLoans(tx, orgId, run.id, true)
  return { message: `${monthName(month)} is locked`, data: { month, preparedById: run.preparedById } }
}

/** Super Admin only, and only while nothing depends on this month. */
export async function unlockRun(c: PayrollContext, d: Step & { reason: string }): Promise<Done> {
  const { tx, actor } = c, orgId = actor.orgId, { p, run, month } = await open(tx, orgId, d)
  if (run.status === "PAID") throw new PayrollError("The salaries are paid already, so this month cannot be unlocked", 409)
  if (run.status !== "LOCKED") throw new PayrollError("This month is not locked", 409)
  if (await tx.payoutBatch.count({ where: { orgId, runId: run.id, status: { not: "CANCELLED" } } })) throw new PayrollError("There is a bank payment for this month. Cancel it first", 409)
  const later = await tx.payrollRun.findFirst({ where: { orgId, status: { in: ["CALCULATING", ...FIXED.in] }, period: { payGroupId: p.payGroupId, month: { gt: p.month } } }, orderBy: { period: { month: "asc" } }, include: { period: true } })
  if (later) throw new PayrollError(`The payroll of ${monthName(monthOf(isoDay(later.period.month)))} already uses this month. Open that one again first`, 409)
  await move(c, run, "REVIEW", BACK, { month, reason: d.reason, payslipsTakenBack: await tx.payslip.count({ where: { orgId, runEmployee: { runId: run.id } } }) })
  await tx.payrollPeriod.update({ where: { id: p.id }, data: { status: "INPUTS_CLOSED" } })
  await tx.taxLedger.deleteMany({ where: { orgId, source: "RUN", runEmployee: { runId: run.id } } })
  await settleClaims(tx, orgId, run.id, null)
  await markInputs(tx, orgId, run.id, false)
  await settleLoans(tx, orgId, run.id, false)
  // The salary may change, so nobody keeps a payslip of it
  const { count } = await tx.payslip.deleteMany({ where: { orgId, runEmployee: { runId: run.id } } })
  return { message: `${monthName(month)} is unlocked${count ? `, and ${count} ${count === 1 ? "payslip is" : "payslips are"} taken back` : ""}. Send it for approval again when it is right`, data: { month, preparedById: run.preparedById } }
}

/** In SQL, because it must not count as a change of the input (updatedAt). */
async function markInputs(tx: PayrollTx, orgId: string, runId: string, paid: boolean) {
  const [from, to] = paid ? ["ACTIVE", "PAID"] : ["PAID", "ACTIVE"]
  await tx.$executeRaw`
    UPDATE payroll_inputs i SET status = ${to}::"PayrollInputStatus" FROM payroll_run_lines l JOIN payroll_run_employees e ON e.id = l."runEmployeeId"
    WHERE i."orgId" = ${orgId} AND i.id = l."inputId" AND e."orgId" = ${orgId} AND e."runId" = ${runId} AND i.status = ${from}::"PayrollInputStatus"`
}
