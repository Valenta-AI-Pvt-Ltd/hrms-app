import "server-only"
import type { Prisma } from "@prisma/client"
import type { z } from "zod"
import { isoDay } from "@/lib/dates"
import { contextFor, dayOff, loadCalendar } from "@/lib/holidays"
import { addDays, addMonths, firstDay, monthOf } from "@/lib/payroll/dates"
import type { cancelSettlementInput, settlementInput } from "@/lib/payroll/inputs"
import { D, text } from "@/lib/payroll/money"
import { pickRule, RuleError } from "@/lib/payroll/rules"
import { dailyPay, daysParts, dueDay, gratuity, service, SETTLEMENT_PARTS } from "@/lib/payroll/settlement"
import { differencesOf, dropBatches, finishedMonths, MOST_BACK, writeArrears, type DaysOf } from "@/server/payroll/arrears"
import { addClaims, canTravel, releaseClaims } from "@/server/payroll/claims"
import { finishedBefore, FINISHED } from "@/server/payroll/decisions"
import { notFound, PayrollError, type PayrollContext } from "@/server/payroll/guard"
import type { PayrollTx } from "@/server/payroll/db"
import { storePeople } from "@/server/payroll/jobs"
import { monthName, ONE_TIME, period } from "@/server/payroll/months"
import { paidInMonth, readPeople } from "@/server/payroll/person-input"
import { ruleRows } from "@/server/payroll/rules"
import { approvalOf } from "@/server/payroll/runs"
import { nameOf, PAID_HERE } from "@/server/payroll/salaries"
import { lock, newId, toDay } from "@/server/payroll/structures"

/**
 * The last payment of a person who leaves: a payroll run of its own, for one person, in the month of the last day.
 * It can be made on any day. When the monthly payroll has not paid that month yet, the settlement has the salary
 * and the person is left out of the monthly payroll. Otherwise it has only the other parts.
 */
const PEOPLE: Prisma.EmployeeWhereInput = { employmentType: PAID_HERE.employmentType, exitDate: { not: null } }
const OPEN = { status: { not: "CANCELLED" as const } }

/** The second working day after the last day. Reads the calendar outside payroll. */
export async function dueDays(orgId: string, people: { lastDay: string; locationId: string | null }[]) {
  if (!people.length) return []
  const days = people.map((p) => p.lastDay).sort(), calendar = await loadCalendar(orgId, toDay(days[0]), toDay(addDays(days.at(-1)!, 61)))
  return people.map((p) => { const ctx = contextFor(calendar, p.locationId); return dueDay(p.lastDay, (d) => !!dayOff(ctx, toDay(d))) })
}

export type LeaverFilter = { search?: string; show: "OPEN" | "DONE" }
export async function listSettlements({ tx, actor }: PayrollContext, f: LeaverFilter) {
  const orgId = actor.orgId, first = await tx.payrollPeriod.findFirst({ where: { orgId }, orderBy: { month: "asc" } })
  const found = (f.search ?? "").trim().split(/\s+/).filter(Boolean).slice(0, 5).map((w): Prisma.EmployeeWhereInput => ({ OR: (["firstName", "lastName", "employeeCode"] as const).map((k) => ({ [k]: { contains: w, mode: "insensitive" as const } })) }))
  const paid = { some: { status: "PAID" as const } }
  const rows = first ? await tx.employee.findMany({
    where: { AND: [{ orgId }, PEOPLE, { exitDate: { gte: first.month } }, { finalSettlement: f.show === "DONE" ? paid : { none: paid.some } }, ...found] }, orderBy: [{ exitDate: "desc" }, { id: "asc" }], take: 200,
    include: { department: { select: { name: true } }, finalSettlement: { where: OPEN, orderBy: { lastDay: "desc" }, include: { run: { select: { status: true } } } }, clearances: { orderBy: { relievingDate: "desc" }, take: 1, include: { steps: true } } },
  }) : []
  return rows.map((e) => {
    const s = e.finalSettlement[0], c = e.clearances[0]
    return {
      id: e.id, name: nameOf(e), code: e.employeeCode, department: e.department?.name ?? null, lastDay: isoDay(e.exitDate!), locationId: e.locationId, mine: e.id === actor.employeeId,
      due: s ? isoDay(s.dueDate) : null, state: s?.run?.status ?? null, net: s ? text(s.net) : null, clearance: !c ? "None" as const : c.steps.some((x) => x.step === "finance" && x.signedAt) ? "Signed" as const : "Open" as const,
    }
  })
}
export type Leavers = Awaited<ReturnType<typeof listSettlements>>

const leaver = async (tx: PayrollTx, orgId: string, id: string) => {
  const e = await tx.employee.findFirst({
    where: { AND: [{ id, orgId }, PEOPLE] },
    include: { salaryAssignment: { where: { status: "APPROVED" }, orderBy: { effectiveFrom: "asc" }, include: { lines: { include: { component: true } } } }, finalSettlement: { where: OPEN, include: { run: true }, orderBy: { createdAt: "desc" } }, clearances: { orderBy: { relievingDate: "desc" }, take: 1 } },
  })
  if (!e) throw notFound()
  const last = isoDay(e.exitDate!), salary = e.salaryAssignment.findLast((a) => isoDay(a.effectiveFrom) <= last)
  return { e, last, month: monthOf(last), pay: salary ? dailyPay(salary.lines.map((l) => ({ component: l.component, amount: l.monthAmount }))) : null }
}
/** Before the transaction: the finished months that are calculated again, and the last month itself */
export async function settlementMonths({ tx, actor }: PayrollContext, employeeId: string) {
  const { e, last, month } = await leaver(tx, actor.orgId, employeeId), months = await finishedMonths(tx, actor.orgId, addMonths(month, 1 - MOST_BACK), addMonths(month, 1))
  return { orgId: actor.orgId, month, last, locationId: e.locationId, months: months.some((m) => m.month === month) ? months : [...months, { id: "", month }] }
}

/** Calculates the settlement, for the first time or again. Everything HR filled in is kept with it. */
export async function prepareSettlement(c: PayrollContext, d: z.infer<typeof settlementInput>, days: DaysOf, due: string) {
  const { tx, actor, allow, log } = c, orgId = actor.orgId
  await allow({ employeeId: d.employeeId })
  await lock(tx, `arrears:${d.employeeId}`)
  const { e, last, month, pay } = await leaver(tx, orgId, d.employeeId), name = nameOf(e), found = await tx.payrollPeriod.findFirst({ where: { orgId, month: toDay(firstDay(month)) } })
  if (!found) throw new PayrollError(`First open ${monthName(month)} under Months`, 409)
  if (!pay) throw new PayrollError(`${name} has no approved salary`, 409)
  const p = await period(tx, orgId, found.id)
  await finishedBefore(tx, orgId, p, month)
  const inRun = await tx.payrollRun.findFirst({ where: { orgId, periodId: p.id, type: "REGULAR", OR: [{ status: "CALCULATING" }, { status: { in: ["SUBMITTED", "APPROVED"] }, people: { some: { employeeId: e.id } } }] } })
  if (inRun) throw new PayrollError(inRun.status === "CALCULATING" ? "The salaries of this month are being calculated. Try again in a minute" : `${name} is in the payroll of ${monthName(month)}, which waits for approval or lock. Finish it, or send it back first`, 409)

  if (!due) throw new PayrollError("The days of this person could not be read. Try again.", 409)
  const paid = e.finalSettlement.find((x) => x.status === "PAID" && x.lastDay >= e.joinDate!)
  if (paid) throw new PayrollError(`The final settlement of ${name} is final already. A Super Admin can unlock it`, 409)

  let s = e.finalSettlement.find((x) => x.lastDay.getTime() === e.exitDate!.getTime()) ?? e.finalSettlement.find((x) => x.status !== "PAID") ?? null
  if (s?.run) { await lock(tx, `payroll-run:${s.run.id}`); s.run = await tx.payrollRun.findFirstOrThrow({ where: { id: s.run.id, orgId } }) }
  if (s?.run && s.run.status !== "REVIEW") throw new PayrollError(FINISHED.in.some((x) => x === s!.run!.status) ? "This settlement is final already" : "This settlement waits for approval. Take it back first", 409)
  if (s?.run && s.run.periodId !== p.id) { await drop(tx, orgId, { ...s, run: s.run }, actor.userId, "The last day changed"); s = null }

  // Start again from what is there now
  const again = s, id = s?.id ?? newId()
  if (again) {
    const lines = await tx.finalSettlementLine.findMany({ where: { orgId, settlementId: id }, select: { id: true } }), arrears = await tx.arrearLine.findMany({ where: { orgId, batchId: id }, select: { id: true } })
    const old = await tx.payrollInput.findMany({ where: { orgId, OR: [{ source: "SETTLEMENT", sourceId: { in: lines.map((l) => l.id) } }, { source: "ARREARS", sourceId: { in: arrears.map((l) => l.id) } }] }, select: { id: true } })
    await tx.payrollRunEmployee.deleteMany({ where: { orgId, runId: again.runId! } })
    await tx.payrollInput.deleteMany({ where: { orgId, id: { in: old.map((i) => i.id) } } })
    await tx.arrearBatch.deleteMany({ where: { orgId, id } })
    await tx.finalSettlementLine.deleteMany({ where: { orgId, settlementId: id } })
  }

  // The parts that payroll makes itself, and what HR adds
  await tx.salaryComponent.createMany({ data: SETTLEMENT_PARTS.map((x) => ({ ...x, orgId, wageClass: "OUTSIDE" as const, reducedByLop: false })), skipDuplicates: true })
  const components = await tx.salaryComponent.findMany({ where: { orgId, OR: [{ code: { in: SETTLEMENT_PARTS.map((x) => x.code) } }, { id: { in: d.extras.map((x) => x.componentId) }, ...ONE_TIME }] } })
  let rule
  try { rule = pickRule(await ruleRows(tx, orgId), "GRATUITY", null, month).value } catch (err) { if (err instanceof RuleError) throw new PayrollError(err.message, 409); throw err }
  const joined = isoDay(e.joinDate!), own = gratuity({ joined, left: last, wages: pay.wages, kind: d.gratuity }, rule)
  const parts = [...daysParts({ noticeDays: d.noticeDays, leaveDays: d.leaveDays, noticeRate: d.noticeRate ? D(d.noticeRate) : pay.notice, leaveRate: d.leaveRate ? D(d.leaveRate) : pay.leave }), ...(own ? [own] : [])]
  const lines = [
    ...parts.map((x) => ({ component: components.find((y) => y.code === x.code)!, amount: x.amount, trace: x.trace, note: "Final settlement" })),
    ...d.extras.map((x) => {
      const component = components.find((y) => y.id === x.componentId)
      if (!component) throw new PayrollError("Choose a component for one-time pay", 422, { extras: "Choose another component" })
      return { component, amount: D(x.amount), trace: { formula: "entered amount", note: x.note } as Record<string, unknown>, note: x.note }
    }),
  ]
  const values = { lastDay: e.exitDate!, dueDate: toDay(due), noticeDays: d.noticeDays, leaveDays: d.leaveDays, clearanceId: e.clearances[0]?.id ?? null, entered: { ...d, employeeId: undefined } as Prisma.InputJsonObject, createdById: actor.userId }
  let run = again?.run ?? null
  if (!run) {
    run = await tx.payrollRun.create({ data: { orgId, periodId: p.id, type: "SETTLEMENT", preparedById: actor.userId } })
    await tx.payrollRunEvent.create({ data: { orgId, runId: run.id, toStatus: "DRAFT", revision: 1, byId: actor.userId } })
  }
  if (again) await tx.finalSettlement.update({ where: { id }, data: values })
  else await tx.finalSettlement.create({ data: { id, orgId, employeeId: e.id, runId: run.id, ...values } })
  for (const [position, l] of lines.entries()) {
    const lineId = newId()
    await tx.finalSettlementLine.create({ data: { id: lineId, orgId, settlementId: id, code: l.component.code, name: l.component.name, kind: l.component.kind, amount: text(l.amount), trace: l.trace as Prisma.InputJsonObject, position } })
    await tx.payrollInput.create({ data: { orgId, periodId: p.id, employeeId: e.id, componentId: l.component.id, amount: text(l.amount), source: "SETTLEMENT", sourceId: lineId, note: l.note, createdById: actor.userId } })
  }
  const months = await finishedMonths(tx, orgId, addMonths(month, 1 - MOST_BACK), addMonths(month, 1))
  const [late] = await differencesOf(tx, orgId, months, [e.id], days, true)
  if (late?.rows.length) await writeArrears(c, p, { batchId: id, employeeId: e.id, fromMonth: late.rows[0].month, reason: "Final settlement", rows: late.rows })
  const claimIds = (await tx.reimbursementClaim.findMany({ where: { orgId, employeeId: e.id, status: "APPROVED" }, select: { id: true } })).map((x) => x.id)
  const travelIds = (await canTravel(tx, orgId)) ? (await tx.travelExpense.findMany({ where: { orgId, employeeId: e.id, status: "APPROVED", payrollInputId: null, totalAmount: { gt: 0 } }, select: { id: true } })).map((x) => x.id) : []
  if (claimIds.length + travelIds.length) await addClaims(c, { id: p.id, month }, { claimIds, travelIds })

  // One person, so the calculation does not need a job
  const event = async (fromStatus: "DRAFT" | "REVIEW" | "CALCULATING", status: "CALCULATING" | "REVIEW", revision: number) => {
    await tx.payrollRun.update({ where: { id: run.id }, data: { status, revision } })
    await tx.payrollRunEvent.create({ data: { orgId, runId: run.id, fromStatus, toStatus: status, revision, byId: actor.userId } })
  }
  await event(run.status as "DRAFT" | "REVIEW", "CALCULATING", run.revision + 1)
  await storePeople(tx, orgId, run.id, [e.id], await readPeople(tx, orgId, { id: p.id, month }, [e.id], days.get(month) ?? new Map(), false, true))
  await event("CALCULATING", "REVIEW", run.revision + 2)
  const result = await tx.payrollRunEmployee.findFirst({ where: { orgId, runId: run.id } }), net = text(result?.net ?? D(0))
  await tx.finalSettlement.update({ where: { id }, data: { net } })
  await log({ entity: "settlement", entityId: id, after: { employeeId: e.id, lastDay: last, noticeDays: d.noticeDays, leaveDays: d.leaveDays, net, claims: claimIds.length + travelIds.length, again: !!again } })
  return { message: `Final settlement of ${name} calculated` }
}

async function drop(tx: PayrollTx, orgId: string, s: { id: string; employeeId: string; run: { id: string; periodId: string; status: "REVIEW" | string; revision: number } }, byId: string, reason: string) {
  const lines = await tx.finalSettlementLine.findMany({ where: { orgId, settlementId: s.id }, select: { id: true } })
  await tx.payrollInput.updateMany({ where: { orgId, source: "SETTLEMENT", status: "ACTIVE", sourceId: { in: lines.map((l) => l.id) } }, data: { status: "CANCELLED", cancelReason: reason } })
  await dropBatches(tx, orgId, [s.id], reason)
  await releaseClaims(tx, orgId, { periodId: s.run.periodId, employeeId: s.employeeId }, reason)
  await tx.payrollRun.update({ where: { id: s.run.id }, data: { status: "CANCELLED", revision: s.run.revision + 1 } })
  await tx.payrollRunEvent.create({ data: { orgId, runId: s.run.id, fromStatus: "REVIEW", toStatus: "CANCELLED", revision: s.run.revision + 1, byId, reason } })
  await tx.finalSettlement.update({ where: { id: s.id }, data: { status: "CANCELLED" } })
}
/** For example when somebody stays after all. The monthly payroll then pays this person again. */
export async function cancelSettlement({ tx, actor, allow, log }: PayrollContext, d: z.infer<typeof cancelSettlementInput>) {
  const orgId = actor.orgId, s = await tx.finalSettlement.findFirst({ where: { id: d.settlementId, orgId }, include: { employee: true, run: true } })
  if (!s?.run) throw notFound()
  await allow({ employeeId: s.employeeId })
  const p = await period(tx, orgId, s.run.periodId)
  await lock(tx, `payroll-run:${s.run.id}`)
  const run = await tx.payrollRun.findFirstOrThrow({ where: { id: s.run.id, orgId } })
  if (run.status !== "REVIEW") throw new PayrollError("Only a settlement that is not sent for approval can be removed", 409)
  await drop(tx, orgId, { ...s, run }, actor.userId, d.reason)
  await log({ entity: "settlement", entityId: s.id, before: { employeeId: s.employeeId, net: text(s.net) }, after: { status: "CANCELLED", reason: d.reason } })
  const unpaid = p.status === "CLOSED" && !(await paidInMonth(tx, orgId, p.id, s.employeeId)), month = monthName(monthOf(isoDay(p.month)))
  return { message: `Final settlement of ${nameOf(s.employee)} removed${unpaid ? `. ${month} is finished without this person: pay that month under Arrears, or prepare the settlement again` : ""}` }
}

export type Entered = Omit<z.infer<typeof settlementInput>, "employeeId">
/** Everything on the page of one person */
export async function getSettlement({ tx, actor }: PayrollContext, employeeId: string) {
  const orgId = actor.orgId, { e, last, month, pay } = await leaver(tx, orgId, employeeId), p = await tx.payrollPeriod.findFirst({ where: { orgId, month: toDay(firstDay(month)) } })
  const s = e.finalSettlement[0] ?? null, run = s?.run ?? null, joined = isoDay(e.joinDate!), years = service(joined, last, 6)
  const [balances, components, clearance, salaryPaid, person, issues] = await Promise.all([
    tx.leaveBalance.findMany({ where: { orgId, employeeId, year: toDay(last).getUTCFullYear(), leaveType: { isPaid: true } }, include: { leaveType: { select: { name: true } } } }),
    tx.salaryComponent.findMany({ where: { orgId, ...ONE_TIME, code: { ...ONE_TIME.code, not: "OVERTIME" } }, orderBy: [{ kind: "asc" }, { name: "asc" }], select: { id: true, name: true, kind: true } }),
    tx.clearance.findFirst({ where: { orgId, employeeId }, orderBy: { relievingDate: "desc" }, include: { steps: { select: { step: true, signedAt: true } } } }),
    p ? paidInMonth(tx, orgId, p.id, employeeId) : false,
    run ? tx.payrollRunEmployee.findFirst({ where: { orgId, runId: run.id } }) : null,
    run ? tx.payrollRunIssue.findMany({ where: { orgId, runId: run.id }, orderBy: [{ level: "asc" }, { code: "asc" }] }) : [],
  ])
  const approval = run && await approvalOf(tx, actor.userId, run), amount = (v?: Prisma.Decimal) => text(v ?? D(0))
  return {
    employeeId, name: nameOf(e), code: e.employeeCode, mine: e.id === actor.employeeId, joined, lastDay: last, locationId: e.locationId, month, monthName: monthName(month), monthOpen: !!p, salaryPaid,
    years: years.years, pay: pay && { notice: text(pay.notice), leave: text(pay.leave) }, clearance: !clearance ? "None" as const : clearance.steps.some((x) => x.step === "finance" && x.signedAt) ? "Signed" as const : "Open" as const,
    balances: balances.map((b) => ({ name: b.leaveType.name, left: Math.max(0, Math.round((b.allocated + b.carried + b.adjusted + b.creditLeft - b.used) * 100) / 100) })).filter((b) => b.left > 0),
    components, settlement: s && { id: s.id, due: isoDay(s.dueDate), entered: s.entered as unknown as Entered, otherDay: isoDay(s.lastDay) !== last },
    run: run && approval && {
      id: run.id, status: run.status, changed: false, people: 1, approval, ok: !!person?.resultHash,
      totals: { gross: amount(person?.gross), deductions: amount(person?.deductions), reimbursements: amount(person?.reimbursements), net: amount(person?.net), employerCost: amount(person?.employerCost) },
      issues: issues.map((i) => ({ id: i.id, level: i.level, message: i.message, accepted: i.acceptReason, name: nameOf(e) })),
    },
  }
}
export type SettlementPage = Awaited<ReturnType<typeof getSettlement>>
