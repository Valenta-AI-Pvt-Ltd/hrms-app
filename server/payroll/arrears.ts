import "server-only"
import type { Prisma } from "@prisma/client"
import type { z } from "zod"
import { isoDay } from "@/lib/dates"
import { differences, totalOf, type Amount } from "@/lib/payroll/arrears"
import { firstDay, lastDay, monthOf } from "@/lib/payroll/dates"
import type { arrearsInput, cancelArrearsInput } from "@/lib/payroll/inputs"
import { sum, text } from "@/lib/payroll/money"
import { earnedLines, RESERVED_CODES, splitMonth } from "@/lib/payroll/salary"
import { unpaidDaysFor } from "@/server/loss-of-pay"
import { FINISHED } from "@/server/payroll/decisions"
import { notFound, PayrollError, type PayrollContext } from "@/server/payroll/guard"
import type { PayrollTx } from "@/server/payroll/db"
import { monthName, openMonth, takesInputs, worksIn } from "@/server/payroll/months"
import { readPeople } from "@/server/payroll/person-input"
import { nameOf, today } from "@/server/payroll/salaries"
import { lock, newId, toDay } from "@/server/payroll/structures"
import { stateOf } from "@/lib/payroll/months"

/**
 * Pay for months that are finished: a late raise, or unpaid days that were corrected. The finished month never changes.
 * The difference of each component is paid in an open month, as a line that names the earlier month.
 */
export const MOST_BACK = 12
/** For everybody at once fewer months, because each one is calculated again */
export const BACK_FOR_ALL = 3
export type FinishedMonth = { id: string; month: string }
export type DaysOf = Map<string, Awaited<ReturnType<typeof unpaidDaysFor>>>

export async function finishedMonths(tx: PayrollTx, orgId: string, from: string, before: string): Promise<FinishedMonth[]> {
  const list = await tx.payrollPeriod.findMany({ where: { orgId, month: { gte: toDay(firstDay(from)), lt: toDay(firstDay(before)) }, runs: { some: { type: "REGULAR", status: FINISHED } } }, orderBy: { month: "asc" } })
  return list.map((p) => ({ id: p.id, month: monthOf(isoDay(p.month)) }))
}
/** The leave module reads outside the transaction of payroll, so this comes first */
export async function daysOf(orgId: string, months: FinishedMonth[], ids: string[] | null): Promise<DaysOf> {
  const out: DaysOf = new Map()
  for (const m of months) out.set(m.month, await unpaidDaysFor(orgId, m.month, ids))
  return out
}

export type PersonDifference = { employeeId: string; name: string; code: string; notes: string[]; rows: { month: string; code: string; old: Prisma.Decimal; new: Prisma.Decimal }[] }

/** What finished months would pay now, less what was paid for them. onlyPaid: leaves out months without a salary, for example a stopped payroll. */
export async function differencesOf(tx: PayrollTx, orgId: string, months: FinishedMonth[], only: string[] | null, days: DaysOf, onlyPaid = false): Promise<PersonDifference[]> {
  const out = new Map<string, PersonDifference>()
  for (const m of months) {
    const lop = days.get(m.month)
    if (!lop) throw new PayrollError("A month was finished just now. Try again.", 409)
    const [paid, there, staff] = await Promise.all([
      tx.payrollRunEmployee.findMany({
        where: { orgId, resultHash: { not: null }, run: { periodId: m.id, status: FINISHED }, ...(only ? { employeeId: { in: only } } : {}) },
        select: { employeeId: true, employee: { select: { firstName: true, lastName: true, employeeCode: true, exitDate: true } }, lines: { where: { inputId: null, loanInstalmentId: null, componentCode: { notIn: [...RESERVED_CODES] } }, select: { componentCode: true, amount: true } } },
      }),
      tx.arrearLine.findMany({ where: { orgId, forMonth: toDay(firstDay(m.month)), batch: { status: { not: "CANCELLED" } }, ...(only ? { employeeId: { in: only } } : {}) } }),
      tx.employee.findMany({ where: { AND: [{ orgId, ...(only ? { id: { in: only } } : {}) }, worksIn(m.month)] }, select: { id: true }, orderBy: { id: "asc" } }),
    ])
    const add = (p: { id: string; name: string; code: string }, now: Amount[] | null, notes: string[]) => {
      const row = out.get(p.id) ?? { employeeId: p.id, name: p.name, code: p.code, notes: [], rows: [] }
      const was = [...paid.filter((r) => r.employeeId === p.id).flatMap((r) => r.lines.map((l) => ({ code: l.componentCode, amount: l.amount }))), ...there.filter((l) => l.employeeId === p.id).map((l) => ({ code: l.componentCode, amount: l.newAmount.minus(l.oldAmount) }))]
      const found = now ? differences(now, was) : []
      row.rows.push(...found.map((d) => ({ month: m.month, ...d })))
      if (found.length || !now) row.notes.push(...notes)
      out.set(p.id, row)
    }
    const ids = staff.map((s) => s.id)
    for (let i = 0; i < ids.length; i += 200) {
      for (const p of await readPeople(tx, orgId, m, ids.slice(i, i + 200), lop)) {
        const inRun = paid.some((r) => r.employeeId === p.employeeId)
        if (p.stopped || (onlyPaid && !inRun)) continue
        const d = splitMonth(p.input), who = { id: p.employeeId, ...p.person }
        if (d.noSalaryFrom) add(who, null, [`No approved salary from ${d.noSalaryFrom}, so ${monthName(m.month)} is left out`])
        else add(who, earnedLines(d).map((l) => ({ code: l.component.code, amount: l.amount })), inRun ? [] : [`Was not paid in ${monthName(m.month)}`])
      }
    }
    // Paid, but the last day is now before this month
    for (const r of paid) if (r.employee.exitDate && isoDay(r.employee.exitDate) < firstDay(m.month)) add({ id: r.employeeId, name: nameOf(r.employee), code: r.employee.employeeCode }, [], [`Left before ${monthName(m.month)}`])
  }
  return [...out.values()].filter((p) => p.rows.length || p.notes.length).sort((a, b) => a.name.localeCompare(b.name))
}

/** Which months a request is about. The open month must be able to take the arrears. */
export async function arrearMonths({ tx, actor }: PayrollContext, d: { periodId: string; fromMonth: string }, forAll: boolean) {
  const p = await openMonth(tx, actor.orgId, d.periodId), months = await finishedMonths(tx, actor.orgId, d.fromMonth, p.month), most = forAll ? BACK_FOR_ALL : MOST_BACK
  if (!months.length) throw new PayrollError("There is no finished month to calculate again", 422, { fromMonth: "Choose an earlier month" })
  if (months.length > most) throw new PayrollError(`Choose at most ${most} finished months${forAll ? ", or one person" : ""}`, 422, { fromMonth: "Choose a later month" })
  return { orgId: actor.orgId, month: p.month, months }
}

const namesOf = async (tx: PayrollTx, orgId: string) => {
  const list = await tx.salaryComponent.findMany({ where: { orgId }, select: { id: true, code: true, name: true } })
  return (code: string) => list.find((c) => c.code === code)
}
export async function previewArrears(c: PayrollContext, d: { periodId: string; fromMonth: string; employeeId?: string }, days: DaysOf) {
  const { tx, actor } = c, orgId = actor.orgId, { months, month } = await arrearMonths(c, d, !d.employeeId), name = await namesOf(tx, orgId)
  const list = await differencesOf(tx, orgId, months, d.employeeId ? [d.employeeId] : null, days)
  const can = new Set((await tx.employee.findMany({ where: { AND: [{ orgId, id: { in: list.map((p) => p.employeeId) } }, takesInputs(month)] }, select: { id: true } })).map((e) => e.id))
  return {
    message: "", data: {
      month: monthName(month), months: months.map((m) => monthName(m.month)), checked: d.employeeId ? 1 : null,
      people: list.map((p) => ({
        id: p.employeeId, name: p.name, code: p.code, notes: p.notes, total: text(totalOf(p.rows)),
        stop: !p.rows.length ? "Nothing to pay" : p.employeeId === actor.employeeId ? "Ask another admin to add your own" : can.has(p.employeeId) ? null : `Not paid in ${monthName(month)}. Use the final settlement`,
        rows: p.rows.map((r) => ({ month: monthName(r.month), name: name(r.code)?.name ?? r.code, old: text(r.old), new: text(r.new), change: text(r.new.minus(r.old)) })),
      })),
    },
  }
}
export type ArrearsPreview = Awaited<ReturnType<typeof previewArrears>>["data"]

/** Writes the lines and the one-time pay of one person. The caller has checked the month and the person. */
export async function writeArrears(c: PayrollContext, p: { id: string }, d: { batchId: string; employeeId: string; fromMonth: string; reason: string; rows: PersonDifference["rows"] }) {
  const { tx, actor } = c, orgId = actor.orgId, component = await namesOf(tx, orgId)
  await tx.arrearBatch.create({ data: { id: d.batchId, orgId, fromMonth: toDay(firstDay(d.fromMonth)), status: "IN_PAYROLL", reason: d.reason, createdById: actor.userId } })
  for (const r of d.rows) {
    const id = newId(), part = component(r.code)
    if (!part) throw new PayrollError(`The component ${r.code} was removed. Add it again under Structures`)
    await tx.arrearLine.create({ data: { id, orgId, batchId: d.batchId, employeeId: d.employeeId, forMonth: toDay(firstDay(r.month)), componentCode: r.code, oldAmount: text(r.old), newAmount: text(r.new) } })
    await tx.payrollInput.create({ data: { orgId, periodId: p.id, employeeId: d.employeeId, componentId: part.id, amount: text(r.new.minus(r.old)), source: "ARREARS", sourceId: id, note: `For ${monthName(r.month)}: ${d.reason}`.slice(0, 300), createdById: actor.userId } })
  }
}

export async function createArrears(c: PayrollContext, d: z.infer<typeof arrearsInput>, days: DaysOf) {
  const { tx, actor, allow, log } = c, orgId = actor.orgId, ids = [...new Set(d.employeeIds)].sort()
  for (const employeeId of ids) { await allow({ employeeId }); await lock(tx, `arrears:${employeeId}`) }
  const p = await openMonth(tx, orgId, d.periodId), { months } = await arrearMonths(c, d, false)
  if ((await tx.employee.count({ where: { AND: [{ orgId, id: { in: ids } }, takesInputs(p.month)] } })) !== ids.length) throw new PayrollError(`Somebody is not paid here in ${monthName(p.month)}. Reload the page.`, 409)
  const list = (await differencesOf(tx, orgId, months, ids, days)).filter((x) => x.rows.length), total = text(sum(list.map((x) => totalOf(x.rows))))
  if (!list.length || list.length !== ids.length || total !== d.total) throw new PayrollError("The amounts have just changed. Calculate them again.", 409)
  for (const x of list) await writeArrears(c, p, { batchId: newId(), employeeId: x.employeeId, fromMonth: x.rows[0].month, reason: d.reason, rows: x.rows })
  await log({ entity: "arrears", entityId: null, after: { month: p.month, from: d.fromMonth, employeeIds: ids, total, reason: d.reason } })
  return { message: `Arrears of ${list.length} ${list.length === 1 ? "person are" : "people are"} in the payroll of ${monthName(p.month)}` }
}

/** Takes arrears out of a month that is still open */
export async function cancelArrears({ tx, actor, allow, log }: PayrollContext, d: z.infer<typeof cancelArrearsInput>) {
  const orgId = actor.orgId, b = await tx.arrearBatch.findFirst({ where: { id: d.batchId, orgId }, include: { lines: { include: { employee: true } } } })
  if (!b) throw notFound()
  for (const l of b.lines) await allow({ employeeId: l.employeeId })
  if (await tx.finalSettlement.count({ where: { id: b.id, orgId } })) throw new PayrollError("These belong to a final settlement. Change or remove that one", 409)
  const inputs = { orgId, source: "ARREARS" as const, sourceId: { in: b.lines.map((l) => l.id) }, status: "ACTIVE" as const }, first = await tx.payrollInput.findFirst({ where: inputs })
  if (!first) throw new PayrollError("They are removed or paid already. Reload the page.", 409)
  const p = await openMonth(tx, orgId, first.periodId), who = b.lines[0].employee
  if (!(await tx.employee.count({ where: { AND: [{ id: who.id, orgId }, takesInputs(p.month)] } }))) throw new PayrollError("They are in a final settlement that waits for approval or is paid", 409)
  await dropBatches(tx, orgId, [b.id], d.reason)
  await log({ entity: "arrears", entityId: b.id, before: { employeeId: who.id, month: p.month, total: text(totalOf(b.lines.map((l) => ({ code: l.componentCode, old: l.oldAmount, new: l.newAmount })))) }, after: { status: "CANCELLED", reason: d.reason } })
  return { message: `Arrears of ${nameOf(who)} removed` }
}
export async function dropBatches(tx: PayrollTx, orgId: string, batchIds: string[], reason: string) {
  const lines = await tx.arrearLine.findMany({ where: { orgId, batchId: { in: batchIds } }, select: { id: true } })
  await tx.payrollInput.updateMany({ where: { orgId, source: "ARREARS", status: "ACTIVE", sourceId: { in: lines.map((l) => l.id) } }, data: { status: "CANCELLED", cancelReason: reason } })
  await tx.arrearBatch.updateMany({ where: { orgId, id: { in: batchIds }, status: "IN_PAYROLL" }, data: { status: "CANCELLED" } })
}

/** After a lock the arrears of this run are paid, after an unlock they wait again. */
export async function settleArrears(tx: PayrollTx, orgId: string, runId: string, paid: boolean) {
  const lines = await tx.payrollRunLine.findMany({ where: { orgId, runEmployee: { runId }, input: { source: "ARREARS" } }, select: { input: { select: { sourceId: true } } } })
  if (!lines.length) return
  const batches = await tx.arrearLine.findMany({ where: { orgId, id: { in: lines.map((l) => l.input!.sourceId!) } }, select: { batchId: true }, distinct: ["batchId"] })
  await tx.arrearBatch.updateMany({ where: { orgId, id: { in: batches.map((b) => b.batchId) }, status: { not: "CANCELLED" } }, data: { status: paid ? "PAID" : "IN_PAYROLL" } })
}
/** Arrears of somebody who got no salary in a month that is now finished. They can be calculated again for a later month. */
export async function releaseArrears(tx: PayrollTx, orgId: string, periodId: string, except: string[]) {
  const left = await tx.payrollInput.findMany({ where: { orgId, periodId, source: "ARREARS", status: "ACTIVE", employeeId: { notIn: except } }, select: { sourceId: true } })
  if (!left.length) return
  const batches = await tx.arrearLine.findMany({ where: { orgId, id: { in: left.map((i) => i.sourceId!) } }, select: { batchId: true }, distinct: ["batchId"] })
  await dropBatches(tx, orgId, batches.map((b) => b.batchId), "Not paid in this month")
}

/** The page: which finished months have a newer salary, and the arrears made so far. */
export async function listArrears({ tx, actor }: PayrollContext) {
  const orgId = actor.orgId, now = await today(orgId)
  const [periods, runs, batches, people] = await Promise.all([
    tx.payrollPeriod.findMany({ where: { orgId, status: { not: "CLOSED" }, runs: { none: { type: "REGULAR", status: { in: ["SUBMITTED", "APPROVED", "LOCKED", "PAID"] } } } }, orderBy: { month: "asc" } }),
    tx.payrollRun.findMany({ where: { orgId, type: "REGULAR", status: FINISHED }, include: { period: true }, orderBy: { period: { month: "desc" } }, take: MOST_BACK }),
    tx.arrearBatch.findMany({ where: { orgId }, orderBy: [{ createdAt: "desc" }, { id: "asc" }], take: 100, include: { lines: { orderBy: [{ forMonth: "asc" }, { componentCode: "asc" }], include: { employee: { select: { firstName: true, lastName: true, employeeCode: true } } } } } }),
    tx.employee.findMany({ where: { orgId, ...worksIn(monthOf(now)) }, select: { id: true, firstName: true, lastName: true, employeeCode: true }, orderBy: [{ firstName: "asc" }, { lastName: "asc" }] }),
  ])
  const open = periods.filter((p) => stateOf(p.status, isoDay(p.cutoffDate), now) === "OPEN").map((p) => ({ id: p.id, month: monthOf(isoDay(p.month)) })), target = open[0]
  const done = runs.map((r) => ({ month: monthOf(isoDay(r.period.month)), lockedAt: r.lockedAt! })).reverse(), name = await namesOf(tx, orgId)
  const late = done.length && target ? await tx.salaryAssignment.findMany({
    where: { orgId, status: "APPROVED", decidedAt: { gt: done[0].lockedAt }, effectiveFrom: { lte: toDay(lastDay(done.at(-1)!.month)) }, employee: takesInputs(target.month) },
    orderBy: { effectiveFrom: "asc" }, include: { employee: { select: { firstName: true, lastName: true, employeeCode: true } } },
  }) : []
  const made = await tx.arrearLine.findMany({ where: { orgId, employeeId: { in: late.map((a) => a.employeeId) }, batch: { status: { not: "CANCELLED" } } }, select: { employeeId: true, batch: { select: { createdAt: true } } } })
  const inputs = await tx.payrollInput.findMany({ where: { orgId, source: "ARREARS", sourceId: { in: batches.flatMap((b) => b.lines.map((l) => l.id)) } }, select: { sourceId: true, period: { select: { month: true } } } })
  const settled = new Set((await tx.finalSettlement.findMany({ where: { orgId, id: { in: batches.map((b) => b.id) } }, select: { id: true } })).map((s) => s.id))
  return {
    open: open.map((p) => ({ id: p.id, month: p.month, name: monthName(p.month) })), finished: done.map((m) => ({ month: m.month, name: monthName(m.month) })), people: people.map((e) => ({ id: e.id, name: nameOf(e), code: e.employeeCode })),
    late: late.flatMap((a) => {
      const from = isoDay(a.effectiveFrom), first = done.find((m) => lastDay(m.month) >= from && a.decidedAt! > m.lockedAt)
      return !first || made.some((l) => l.employeeId === a.employeeId && l.batch.createdAt > a.decidedAt!) ? [] : [{ id: a.id, employeeId: a.employeeId, name: nameOf(a.employee), code: a.employee.employeeCode, from, fromMonth: first.month }]
    }),
    batches: batches.filter((b) => b.lines.length).map((b) => {
      const l = b.lines, paidIn = inputs.find((i) => i.sourceId === l[0].id)?.period.month, months = [...new Set(l.map((x) => monthOf(isoDay(x.forMonth))))]
      return {
        id: b.id, name: nameOf(l[0].employee), code: l[0].employee.employeeCode, status: b.status, reason: b.reason, settlement: settled.has(b.id), paidIn: paidIn ? monthName(monthOf(isoDay(paidIn))) : null, for: months.map(monthName).join(", "),
        total: text(totalOf(l.map((x) => ({ code: x.componentCode, old: x.oldAmount, new: x.newAmount })))),
        rows: l.map((x) => ({ month: monthName(monthOf(isoDay(x.forMonth))), name: name(x.componentCode)?.name ?? x.componentCode, old: text(x.oldAmount), new: text(x.newAmount), change: text(x.newAmount.minus(x.oldAmount)) })),
      }
    }),
  }
}
export type Arrears = Awaited<ReturnType<typeof listArrears>>
