import "server-only"
import type { Actor } from "@/lib/access"
import type { PayrollRun, Prisma } from "@prisma/client"
import { isoDay } from "@/lib/dates"
import { compareWithOld } from "@/lib/payroll/compare"
import { addMonths, firstDay, monthOf } from "@/lib/payroll/dates"
import { D, text } from "@/lib/payroll/money"
import { mayApprove } from "@/lib/payroll/operations"
import { notFound, PayrollError, type PayrollContext } from "@/server/payroll/guard"
import type { PayrollTx } from "@/server/payroll/db"
import { FINISHED, finishedBefore, makersOf } from "@/server/payroll/decisions"
import { JOB_SIZE } from "@/server/payroll/jobs"
import { monthName, paidMonthly, period } from "@/server/payroll/months"
import type { InputCopy } from "@/server/payroll/person-input"
import { lock, toDay } from "@/server/payroll/structures"

const REGULAR = { type: "REGULAR" as const, status: { not: "CANCELLED" as const } }

/** Calculates everybody, or some people again. The work is done by the jobs. */
export async function startCalculation({ tx, actor, log }: PayrollContext, d: { periodId: string; employeeIds?: string[] }) {
  const orgId = actor.orgId, p = await period(tx, orgId, d.periodId), month = monthOf(isoDay(p.month))
  if (p.status === "CLOSED") throw new PayrollError(`${monthName(month)} is finished`, 409)
  await finishedBefore(tx, orgId, p, month)
  let run = await tx.payrollRun.findFirst({ where: { orgId, periodId: p.id, ...REGULAR } })
  if (run?.status === "CALCULATING") throw new PayrollError("The calculation is already running", 409)
  if (run && !["DRAFT", "FAILED", "REVIEW"].includes(run.status)) throw new PayrollError("This payroll was already sent for approval", 409)
  const staff = (await tx.employee.findMany({ where: { orgId, ...paidMonthly(month) }, select: { id: true }, orderBy: { id: "asc" } })).map((e) => e.id)
  if (!staff.length) throw new PayrollError(`Nobody works in ${monthName(month)}`)
  if (d.employeeIds) {
    if (run?.status !== "REVIEW") throw new PayrollError("First calculate everybody")
    if (d.employeeIds.some((id) => !staff.includes(id))) throw notFound()
  }
  const created = !run
  if (!run) {
    run = await tx.payrollRun.create({ data: { orgId, periodId: p.id, preparedById: actor.userId } })
    await tx.payrollRunEvent.create({ data: { orgId, runId: run.id, toStatus: "DRAFT", revision: 1, byId: actor.userId } })
  }
  const ids = d.employeeIds ? [...new Set(d.employeeIds)] : staff, revision = run.revision + 1
  await tx.payrollRun.update({ where: { id: run.id }, data: { status: "CALCULATING", revision, inputHash: null } })
  await tx.payrollRunEvent.create({ data: { orgId, runId: run.id, fromStatus: run.status, toStatus: "CALCULATING", revision, byId: actor.userId } })
  await tx.payrollJob.deleteMany({ where: { orgId, runId: run.id } })
  if (!d.employeeIds) { // people who left the list since the last calculation
    await tx.payrollRunIssue.deleteMany({ where: { orgId, runId: run.id, NOT: { employeeId: { in: ids } } } })
    await tx.payrollRunEmployee.deleteMany({ where: { orgId, runId: run.id, employeeId: { notIn: ids } } })
  }
  const parts = Array.from({ length: Math.ceil(ids.length / JOB_SIZE) }, (_, i) => ids.slice(i * JOB_SIZE, (i + 1) * JOB_SIZE))
  await tx.payrollJob.createMany({ data: parts.map((employeeIds) => ({ orgId, runId: run.id, kind: "CALCULATE", payload: { employeeIds }, createdById: actor.userId })) })
  await log({ entity: "payroll_run", entityId: run.id, before: { status: run.status }, after: { month, status: "CALCULATING", revision, people: ids.length, everybody: !d.employeeIds, created } })
  return { message: `Calculating ${ids.length} ${ids.length === 1 ? "person" : "people"}`, data: { runId: run.id } }
}

// ---- Reading

const nameOf = (e: { firstName: string; lastName: string }) => `${e.firstName} ${e.lastName}`.trim()
const runOf = async (tx: PayrollTx, orgId: string, month: string) => {
  const p = await tx.payrollPeriod.findFirst({ where: { orgId, month: toDay(firstDay(month)) }, orderBy: { createdAt: "asc" }, include: { runs: { where: REGULAR } } })
  if (!p) throw notFound()
  return { period: p, run: p.runs[0] ?? null }
}
/** The finished result of the month before, to compare with */
const lastMonth = (orgId: string, month: string): Prisma.PayrollRunEmployeeWhereInput => ({ orgId, run: { type: "REGULAR", status: FINISHED, period: { month: toDay(firstDay(addMonths(month, -1))) } } })

export const RUN_PAGE = 50
export type RunFilter = { search?: string; show?: "BLOCKING" | "WARNING"; page: number }

export async function getRun({ tx, actor }: PayrollContext, month: string, f: RunFilter) {
  const orgId = actor.orgId, { period: p, run } = await runOf(tx, orgId, month)
  const base = { periodId: p.id, inputsOpen: p.status === "OPEN" }
  if (!run) return { ...base, run: null }
  const words = (f.search ?? "").trim().split(/\s+/).filter(Boolean).slice(0, 5)
  const where: Prisma.PayrollRunEmployeeWhereInput = {
    orgId, runId: run.id,
    employee: {
      AND: words.map((w) => ({ OR: (["firstName", "lastName", "employeeCode"] as const).map((k) => ({ [k]: { contains: w, mode: "insensitive" as const } })) })),
      ...(f.show ? { payrollRunIssue: { some: { runId: run.id, level: f.show, acceptedById: null } } } : {}),
    },
  }
  const [total, found, oldest, before] = await Promise.all([
    tx.payrollRunEmployee.aggregate({ where: { orgId, runId: run.id }, _count: true, _sum: { gross: true, deductions: true, reimbursements: true, net: true, employerCost: true } }),
    tx.payrollRunEmployee.count({ where }),
    tx.payrollRunEmployee.aggregate({ where: { orgId, runId: run.id }, _min: { calculatedAt: true } }),
    tx.payrollRunEmployee.aggregate({ where: lastMonth(orgId, month), _count: true, _sum: { net: true } }),
  ])
  const pages = Math.max(1, Math.ceil(found / RUN_PAGE)), page = Math.min(Math.max(1, f.page), pages)
  const rows = await tx.payrollRunEmployee.findMany({
    where, orderBy: [{ employee: { firstName: "asc" } }, { employee: { lastName: "asc" } }, { id: "asc" }], skip: (page - 1) * RUN_PAGE, take: RUN_PAGE,
    select: { employeeId: true, paidDays: true, unpaidDays: true, gross: true, deductions: true, reimbursements: true, net: true, employerCost: true, resultHash: true, employee: { select: { firstName: true, lastName: true, employeeCode: true } } },
  })
  const ids = rows.map((r) => r.employeeId)
  const [old, issues, changed, approval, payable, published] = await Promise.all([
    tx.payrollRunEmployee.findMany({ where: { ...lastMonth(orgId, month), employeeId: { in: ids } }, select: { employeeId: true, net: true } }),
    tx.payrollRunIssue.groupBy({ by: ["employeeId", "level"], where: { orgId, runId: run.id, employeeId: { in: ids }, acceptedById: null }, _count: true }),
    run.status === "REVIEW" && oldest._min.calculatedAt ? changesSince(tx, orgId, p.id, oldest._min.calculatedAt) : false,
    approvalOf(tx, actor, run),
    tx.payrollRunEmployee.count({ where: { orgId, runId: run.id, resultHash: { not: null } } }), tx.payslip.count({ where: { orgId, runEmployee: { runId: run.id } } }),
  ])
  const s = total._sum, amount = (v: Prisma.Decimal | null) => text(v ?? D(0))
  return {
    ...base,
    run: {
      id: run.id, status: run.status, people: total._count, calculatedAt: oldest._min.calculatedAt?.toISOString() ?? null, changed, approval, payslips: { published, people: payable },
      totals: { gross: amount(s.gross), deductions: amount(s.deductions), reimbursements: amount(s.reimbursements), net: amount(s.net), employerCost: amount(s.employerCost) },
      before: before._count ? amount(before._sum.net) : null, found, page, pages,
      rows: rows.map((r) => {
        const last = old.find((o) => o.employeeId === r.employeeId)?.net
        const count = (level: "BLOCKING" | "WARNING") => issues.find((i) => i.employeeId === r.employeeId && i.level === level)?._count ?? 0
        return {
          id: r.employeeId, name: nameOf(r.employee), code: r.employee.employeeCode, ok: !!r.resultHash, paidDays: r.paidDays.toString(), unpaidDays: r.unpaidDays.toString(),
          gross: text(r.gross), deductions: text(r.deductions), reimbursements: text(r.reimbursements), net: text(r.net), employerCost: text(r.employerCost), change: last?.gt(0) && r.resultHash ? r.net.minus(last).times(100).div(last).toFixed(1) : null,
          blocking: count("BLOCKING"), warnings: count("WARNING"),
        }
      }),
    },
  }
}
export type Run = NonNullable<Awaited<ReturnType<typeof getRun>>["run"]>

/** Who did what, and what this person may do now. */
export async function approvalOf(tx: PayrollTx, { userId, role }: Pick<Actor, "userId" | "role">, run: PayrollRun) {
  const orgId = run.orgId
  const [events, makers, setting] = await Promise.all([
    tx.payrollRunEvent.findMany({ where: { orgId, runId: run.id, toStatus: { notIn: ["DRAFT", "CALCULATING"] } }, orderBy: { revision: "desc" }, take: 30 }), makersOf(tx, run), tx.payrollSetting.findUnique({ where: { orgId } }),
  ])
  const users = await tx.employee.findMany({ where: { orgId, userId: { in: [run.preparedById, ...events.map((e) => e.byId)] } }, select: { userId: true, firstName: true, lastName: true } })
  const who = (id: string) => { const u = users.find((x) => x.userId === id); return u ? nameOf(u) : "An admin" }
  return {
    revision: run.revision, preparedBy: who(run.preparedById), onePerson: run.onePersonApproved, mine: makers.includes(userId), mayDecide: mayApprove("decideRun", role, makers.includes(userId), !!setting?.onePersonApproval),
    events: events.filter((e) => e.fromStatus !== "CALCULATING").map((e) => ({ id: e.id, from: e.fromStatus, to: e.toStatus, by: who(e.byId), at: e.createdAt.toISOString(), reason: e.reason })),
  }
}

/** A quick check for the page. Approval compares every input. */
async function changesSince(tx: PayrollTx, orgId: string, periodId: string, at: Date) {
  const since = { updatedAt: { gt: at } }
  const all = await Promise.all([
    tx.payrollInput.count({ where: { orgId, periodId, ...since } }), tx.salaryAssignment.count({ where: { orgId, status: "APPROVED", decidedAt: { gt: at } } }),
    tx.employeePayrollProfile.count({ where: { orgId, ...since } }), tx.payrollSetting.count({ where: { orgId, ...since } }),
    tx.taxDeclaration.count({ where: { orgId, ...since } }), tx.taxDeclarationItem.count({ where: { orgId, ...since } }), tx.previousEmployerIncome.count({ where: { orgId, ...since } }),
    tx.employeeLoan.count({ where: { orgId, status: { in: ["ACTIVE", "PAUSED", "CLOSED"] }, ...since } }),
  ])
  return all.some((n) => n > 0)
}

/** Also for an HR manager, who sees no amounts: not how much a salary changed, and not the reasons that admins write. */
export async function listIssues({ tx, actor, amounts }: PayrollContext, month: string) {
  const orgId = actor.orgId, { run } = await runOf(tx, orgId, month)
  if (!run) return { status: null, runId: null, issues: [] }
  const issues = await tx.payrollRunIssue.findMany({ where: { orgId, runId: run.id }, orderBy: [{ level: "asc" }, { code: "asc" }, { employee: { firstName: "asc" } }, { id: "asc" }], include: { employee: { select: { firstName: true, lastName: true } } } })
  return { status: run.status, runId: run.id, issues: issues.map((i) => ({ id: i.id, level: i.level, code: i.code, message: !amounts && i.code === "NET_CHANGED" ? "The net salary changed a lot against last month" : i.message, employeeId: i.employeeId, name: i.employee && nameOf(i.employee), accepted: amounts ? i.acceptReason : i.acceptReason && "Accepted" })) }
}
export type Issues = Awaited<ReturnType<typeof listIssues>>

export async function getRunPerson({ tx, actor, allow, log }: PayrollContext, d: { runId: string; employeeId: string }) {
  const orgId = actor.orgId
  await allow({ employeeId: d.employeeId })
  const include = { lines: { orderBy: { position: "asc" as const } }, run: { include: { period: true } } }
  const r = await tx.payrollRunEmployee.findFirst({ where: { orgId, ...d }, include })
  if (!r) throw notFound()
  const month = monthOf(isoDay(r.run.period.month))
  const [old, issues] = await Promise.all([
    tx.payrollRunEmployee.findFirst({ where: { ...lastMonth(orgId, month), employeeId: d.employeeId }, include }),
    tx.payrollRunIssue.findMany({ where: { orgId, ...d }, orderBy: [{ level: "asc" }, { code: "asc" }] }),
  ])
  await log({ entity: "payroll_run", entityId: r.runId, after: { employeeId: d.employeeId, month } })
  const slip = r.resultHash && FINISHED.in.some((s) => s === r.run.status) ? { id: r.id, published: !!(await tx.payslip.count({ where: { orgId, runEmployeeId: r.id } })) } : null
  const { person } = r.inputCopy as unknown as InputCopy, before = (code: string) => old?.lines.filter((l) => l.componentCode === code).reduce((a, l) => a.plus(l.amount), D(0))
  const same = (l: { forMonth: Date }) => r.run.type === "REGULAR" && +l.forMonth === +r.run.period.month
  const lines = r.lines.map((l) => ({ code: l.componentCode, name: l.name, kind: l.kind, amount: text(l.amount), before: old && same(l) ? text(before(l.componentCode)!) : null, trace: l.trace as Record<string, unknown> }))
  return {
    message: "", data: {
      slip, name: person.name, code: person.code, month: r.run.type === "SETTLEMENT" ? "final settlement" : monthName(month), ok: !!r.resultHash, paidDays: r.paidDays.toString(), unpaidDays: r.unpaidDays.toString(), daysInMonth: r.daysInMonth.toString(),
      gross: text(r.gross), deductions: text(r.deductions), reimbursements: text(r.reimbursements), net: text(r.net), employerCost: text(r.employerCost), netBefore: old && r.run.type === "REGULAR" ? text(old.net) : null, lines,
      issues: issues.map((i) => ({ id: i.id, level: i.level, message: i.message, accepted: i.acceptReason })),
    },
  }
}
export type RunPerson = Awaited<ReturnType<typeof getRunPerson>>["data"]

/** The parallel run: the same month in the payroll that the company uses today. Also before the approval. */
export async function compareRun({ tx, actor, log }: PayrollContext, d: { runId: string; rows: Record<string, string>[] }) {
  const orgId = actor.orgId, run = await tx.payrollRun.findFirst({ where: { id: d.runId, orgId }, include: { period: true } })
  if (!run) throw notFound()
  if (run.status === "CALCULATING") throw new PayrollError("Wait until the calculation is ready", 409)
  const own = await tx.payrollRunEmployee.findMany({ where: { orgId, runId: run.id }, orderBy: [{ employee: { firstName: "asc" } }, { employeeId: "asc" }], include: { lines: { orderBy: { position: "asc" } }, employee: { select: { firstName: true, lastName: true, employeeCode: true } } } })
  const r = compareWithOld(d.rows, own.map((e) => ({ code: e.employee.employeeCode, name: nameOf(e.employee), ok: !!e.resultHash, gross: e.gross, deductions: e.deductions, net: e.net, lines: e.lines.map((l) => ({ code: l.componentCode, name: l.name, amount: l.amount })) })))
  const wrong = "errors" in r
  await log({ entity: "payroll_run", entityId: run.id, after: { month: monthOf(isoDay(run.period.month)), rows: d.rows.length, ...(wrong ? { mistakes: r.errors.length } : { same: r.same, different: r.different.length, onlyHere: r.onlyHere.length, onlyFile: r.onlyFile.length, waiting: r.waiting.length }) } })
  return { message: wrong ? "The file has mistakes. Nothing was compared" : "Compared", data: wrong ? { errors: r.errors.slice(0, 100) } : r }
}
export type Compared = Awaited<ReturnType<typeof compareRun>>["data"]

/** Somebody looked at a warning and says why it is right. A blocking problem must be solved instead. */
export async function acceptWarning({ tx, actor, allow, log }: PayrollContext, d: { issueId: string; reason: string }) {
  const orgId = actor.orgId, i = await tx.payrollRunIssue.findFirst({ where: { id: d.issueId, orgId } })
  if (!i) throw new PayrollError("The payroll was calculated again. Reload the page.", 409)
  await allow({ employeeId: i.employeeId })
  if (i.level !== "WARNING") throw new PayrollError("This must be solved. It cannot be accepted")
  await lock(tx, `payroll-run:${i.runId}`)
  const run = await tx.payrollRun.findFirstOrThrow({ where: { id: i.runId, orgId } })
  if (run.status !== "REVIEW") throw new PayrollError(run.status === "CALCULATING" ? "Wait until the calculation is ready" : "This payroll can no longer be changed", 409)
  const { count } = await tx.payrollRunIssue.updateMany({ where: { id: i.id, acceptedById: null }, data: { acceptedById: actor.userId, acceptReason: d.reason, acceptedAt: new Date() } })
  if (!count) throw new PayrollError("Somebody has already accepted this", 409)
  await log({ entity: "payroll_run", entityId: i.runId, after: { employeeId: i.employeeId, warning: i.code, reason: d.reason } })
  return { message: "Warning accepted" }
}
