import "server-only"
import type { Prisma } from "@prisma/client"
import type { z } from "zod"
import { toCsv } from "@/lib/csv"
import { isoDay } from "@/lib/dates"
import { INDIA_STATES } from "@/lib/india-states"
import { addMonths, firstDay, isEsiPeriodStart, lastDay, monthOf } from "@/lib/payroll/dates"
import type { filedInput, registrationInput, returnInput } from "@/lib/payroll/inputs"
import { D, rupee, rupeeUp, sum, text, ZERO, type Money } from "@/lib/payroll/money"
import { dueDate, endsQuarter, pfFile, returnName, type PfRow } from "@/lib/payroll/returns"
import { seal, SecretBoxError, unseal } from "@/lib/secret-box"
import { openPayment } from "@/server/payment-details"
import type { PayrollTx } from "@/server/payroll/db"
import { amountOf, byPerson, finishedList, linesOf, resultsOf, traced, type ResultRow } from "@/server/payroll/finished"
import { notFound, PayrollError, type PayrollContext } from "@/server/payroll/guard"
import { monthName } from "@/server/payroll/months"
import { today } from "@/server/payroll/salaries"
import { newId, toDay } from "@/server/payroll/structures"

/**
 * What the company pays and reports after each finished month. The amounts are read from the locked results
 * each time, so nothing is stored until somebody records that a return was filed.
 */
const PF_CODES = ["PF_EMPLOYEE", "PF_EMPLOYER", "PENSION_EMPLOYER", "PF_INSURANCE", "PF_ADMIN"], ESI_CODES = ["ESI_EMPLOYEE", "ESI_EMPLOYER"], LWF_CODES = ["LWF_EMPLOYEE", "LWF_EMPLOYER"]
const context = (orgId: string, kind: string, state: string) => `registration:${orgId}:${kind}:${state}`
const periodOf = (kind: string, month: string) => ({ start: kind === "TAX_QUARTER" ? addMonths(month, -2) : month, end: month })
const label = (kind: string, month: string) => (kind === "TAX_QUARTER" ? `${monthName(periodOf(kind, month).start)} to ${monthName(month)}` : monthName(month))

/** The amount of each return, by month. The state of Professional Tax and the welfare fund is in the line. */
async function amounts(tx: PayrollTx, orgId: string, from: string) {
  const rows = await tx.$queryRaw<{ month: Date; code: string; state: string | null; total: Prisma.Decimal }[]>`
    SELECT p.month, l."componentCode" code, l.trace->>'state' state, SUM(l.amount) total
    FROM payroll_run_lines l JOIN payroll_run_employees e ON e.id = l."runEmployeeId" JOIN payroll_runs r ON r.id = e."runId" JOIN payroll_periods p ON p.id = r."periodId"
    WHERE l."orgId" = ${orgId} AND e."orgId" = ${orgId} AND r.status IN ('LOCKED', 'PAID') AND p.month >= ${toDay(firstDay(from))} AND l."componentCode" = ANY(${[...PF_CODES, ...ESI_CODES, ...LWF_CODES, "PROFESSIONAL_TAX", "INCOME_TAX"]})
    GROUP BY 1, 2, 3`
  const found = new Map<string, Money>()
  for (const r of rows) {
    const kind = PF_CODES.includes(r.code) ? "PF" : ESI_CODES.includes(r.code) ? "ESI" : r.code === "INCOME_TAX" ? "TAX" : `${r.code === "PROFESSIONAL_TAX" ? "PT" : "LWF"}-${r.state}`
    const key = `${monthOf(isoDay(r.month))}|${kind}`
    found.set(key, D(r.total).plus(found.get(key) ?? ZERO))
  }
  return found
}
async function allReturns(tx: PayrollTx, orgId: string) {
  const months = await finishedList(tx, orgId)
  if (!months.length) return []
  const found = await amounts(tx, orgId, addMonths(months.at(-1)!.month, -2)), list = [...found].map(([k, amount]) => { const [month, kind] = k.split("|"); return { month, kind, amount } }).filter((r) => months.some((m) => m.month === r.month))
  for (const { month } of months) if (endsQuarter(month)) {
    const amount = sum([-2, -1, 0].map((n) => found.get(`${addMonths(month, n)}|TAX`) ?? ZERO))
    if (amount.gt(0)) list.push({ month, kind: "TAX_QUARTER", amount })
  }
  return list
}

export async function listReturns({ tx, actor }: PayrollContext) {
  const orgId = actor.orgId
  const [list, filed, numbers, now] = [await allReturns(tx, orgId), await tx.statutoryFiling.findMany({ where: { orgId } }), await tx.statutoryRegistration.findMany({ where: { orgId }, orderBy: [{ kind: "asc" }, { state: "asc" }] }), await today(orgId)]
  const rows = list.map((r) => {
    const f = filed.find((x) => x.kind === r.kind && monthOf(isoDay(x.periodEnd)) === r.month)
    return {
      kind: r.kind, month: r.month, name: returnName(r.kind), period: label(r.kind, r.month), amount: text(r.amount), due: dueDate(r.kind, r.month),
      filed: f ? { on: isoDay(f.filedOn!), receipt: f.receiptNumber!, amount: text(f.amount), differs: !f.amount.eq(r.amount) } : null,
    }
  })
  return {
    today: now, sandbox: !!actor.sandbox,
    open: rows.filter((r) => !r.filed).sort((a, b) => (a.due + a.name).localeCompare(b.due + b.name)), done: rows.filter((r) => r.filed).sort((a, b) => (b.month + a.name).localeCompare(a.month + b.name)),
    states: [...new Set(rows.map((r) => r.kind.split("-")[1]).filter(Boolean))].map((code) => ({ code, name: INDIA_STATES[code] ?? code })),
    numbers: numbers.map((n) => { try { return { kind: n.kind, state: n.state, number: unseal(n.sealed, context(orgId, n.kind, n.state)) } } catch { return { kind: n.kind, state: n.state, number: "Could not be opened" } } }),
  }
}
export type Returns = Awaited<ReturnType<typeof listReturns>>

export async function saveRegistration({ tx, actor, log }: PayrollContext, d: z.infer<typeof registrationInput>) {
  const orgId = actor.orgId, where = { orgId_kind_state: { orgId, kind: d.kind, state: d.state } }, old = await tx.statutoryRegistration.findUnique({ where })
  let sealed: string
  try { sealed = seal(d.number, context(orgId, d.kind, d.state)) } catch (e) { throw e instanceof SecretBoxError ? new PayrollError("Numbers cannot be stored on this server yet. Ask your administrator") : e }
  const r = await tx.statutoryRegistration.upsert({ where, create: { id: newId(), orgId, kind: d.kind, state: d.state, sealed }, update: { sealed } })
  await log({ entity: "statutory_registration", entityId: r.id, after: { kind: d.kind, state: d.state, last4: d.number.slice(-4), changed: !!old } })
  return { message: "Number saved" }
}

export async function markFiled({ tx, actor, log }: PayrollContext, d: z.infer<typeof filedInput>) {
  const orgId = actor.orgId, { start, end } = periodOf(d.kind, d.month), r = (await allReturns(tx, orgId)).find((x) => x.kind === d.kind && x.month === d.month)
  if (!r) throw notFound()
  if (d.filedOn > (await today(orgId))) throw new PayrollError("The day cannot be in the future", 422, { filedOn: "Choose today or an earlier day" })
  if (d.filedOn <= lastDay(start)) throw new PayrollError("The day must be after the month", 422, { filedOn: "Choose a later day" })
  const [kind, state = ""] = d.kind.split("-"), number = await tx.statutoryRegistration.findFirst({ where: { orgId, kind: kind.startsWith("TAX") ? "TAN" : kind, state } })
  const where = { orgId_kind_periodStart: { orgId, kind: d.kind, periodStart: toDay(firstDay(start)) } }, old = await tx.statutoryFiling.findUnique({ where })
  const data = { status: "FILED" as const, receiptNumber: d.receiptNumber, filedOn: toDay(d.filedOn), amount: d.amount, filedById: actor.userId, registrationId: number?.id ?? null }
  const f = await tx.statutoryFiling.upsert({ where, create: { orgId, kind: d.kind, periodStart: toDay(firstDay(start)), periodEnd: toDay(lastDay(end)), dueDate: toDay(dueDate(d.kind, d.month)), ...data }, update: data })
  await log({ entity: "statutory_filing", entityId: f.id, before: old ? { receipt: old.receiptNumber, amount: text(old.amount) } : null, after: { kind: d.kind, month: d.month, receipt: d.receiptNumber, filedOn: d.filedOn, amount: d.amount, payroll: text(r.amount) } })
  return { message: `${returnName(d.kind)} for ${label(d.kind, d.month)} is recorded` }
}

// ---- Files

const numbers = (orgId: string, r: ResultRow) => openPayment("saved", orgId, r.employeeId, (r.employee.payment as { sealed: string } | null)?.sealed)
const missing = (what: string, names: string[]) => { if (names.length) throw new PayrollError(`${what} is missing for ${names.slice(0, 5).join(", ")}${names.length > 5 ? ` and ${names.length - 5} more` : ""}. Add it to their bank and ID details`) }
const indian = (day: string) => day.split("-").reverse().join("/")
/** In a CSV a number must not be text, so that Excel does not show a quote before a minus */
const csv = (head: string[], rows: (string | number | Money)[][]) => ({ body: toCsv(head, rows), extension: "csv", type: "text/csv; charset=utf-8" })

function pfRows(orgId: string, rows: ResultRow[]) {
  const none: string[] = [], list: PfRow[] = []
  for (const p of byPerson(rows)) {
    // A settlement after the monthly payroll of the same month has no PF of its own
    const own = p.rows.filter((r) => r.copy.input.pfOption !== "NOT_COVERED" && !r.copy.input.settlement?.salaryPaid)
    if (!own.length) continue
    const uan = numbers(orgId, own[0]).uan, epf = traced(own, "PF_EMPLOYEE", "base")
    if (!uan) { none.push(p.name); continue }
    list.push({
      uan, name: p.name, gross: sum(own.map((r) => r.gross)), epf, eps: traced(own, "PENSION_EMPLOYER", "base"), edli: traced(own, "PF_INSURANCE", "base"),
      employee: amountOf(own, "PF_EMPLOYEE"), pension: amountOf(own, "PENSION_EMPLOYER"), employer: amountOf(own, "PF_EMPLOYER"),
      unpaidDays: epf.isZero() ? own[0].daysInMonth : sum(own.map((r) => r.unpaidDays)),
    })
  }
  missing("The UAN", none)
  return list
}

export async function returnFile({ tx, actor, log }: PayrollContext, d: z.infer<typeof returnInput>) {
  const orgId = actor.orgId, { start, end } = periodOf(d.kind, d.month), [kind, state] = d.kind.split("-")
  const rows = await resultsOf(tx, orgId, start, end, true)
  if (!rows.length || (kind === "TAX_QUARTER" && !endsQuarter(d.month))) throw notFound()
  const people = byPerson(rows)
  let file: { body: string; extension: string; type: string }, count: number
  if (kind === "PF") {
    const list = pfRows(orgId, rows)
    if (!list.length) throw new PayrollError("Nobody has Provident Fund in this month")
    file = { body: pfFile(list), extension: "txt", type: "text/plain; charset=utf-8" }; count = list.length
  } else if (kind === "ESI") {
    const own = people.map((p) => ({ ...p, rows: p.rows.filter((r) => !r.copy.input.settlement?.salaryPaid) }))
      .filter((p) => linesOf(p.rows, "ESI_EMPLOYER").length || p.rows.some((r) => r.copy.input.esi.coveredInPeriod && !isEsiPeriodStart(r.month)))
    missing("The ESI number", own.filter((p) => !numbers(orgId, p.rows[0]).esiNumber).map((p) => p.name))
    if (!own.length) throw new PayrollError("Nobody has ESI in this month")
    file = csv(["IP Number", "IP Name", "No of Days for which wages paid/payable during the month", "Total Monthly Wages", "Reason Code for Zero workings days", "Last Working Day"], own.map((p) => {
      const left = p.rows[0].copy.person.left, gone = !!left && monthOf(left) === d.month
      return [numbers(orgId, p.rows[0]).esiNumber, p.name, rupeeUp(sum(p.rows.map((r) => r.paidDays))).toFixed(0), rupee(traced(p.rows, "ESI_EMPLOYER", "wages")).toFixed(0), gone ? "2" : "", gone ? indian(left) : ""]
    })); count = own.length
  } else if (kind === "PT" || kind === "LWF") {
    const codes = kind === "PT" ? ["PROFESSIONAL_TAX"] : LWF_CODES, own = people.filter((p) => p.rows.some((r) => r.copy.input.state === state))
    if (!own.length || (kind === "LWF" && !linesOf(rows, ...codes).length)) throw notFound()
    // The return asks how many people paid each amount
    const bands = new Map<string, { each: Money; people: number }>()
    for (const p of own) { const each = amountOf(p.rows, ...codes), k = text(each); bands.set(k, { each, people: (bands.get(k)?.people ?? 0) + 1 }) }
    file = csv(["Amount for one person", "People", "Total"], [...bands.values()].sort((a, b) => a.each.cmp(b.each)).map((b) => [b.each, b.people, b.each.times(b.people)])); count = own.length
  } else {
    const list = rows.filter((r) => linesOf([r], "INCOME_TAX").length), ledger = await tx.taxLedger.findMany({ where: { orgId, runEmployeeId: { in: list.map((r) => r.id) } } })
    if (!list.length) throw new PayrollError("No income tax was deducted")
    file = csv(["Month", "Employee code", "Name", "PAN", "Taxable pay", "Income tax"], list.map((r) => { const l = ledger.find((x) => x.runEmployeeId === r.id); return [r.month, r.code, r.name, numbers(orgId, r).pan ?? "", l?.taxableIncome ?? ZERO, l?.taxDeducted ?? ZERO] })); count = list.length
  }
  await log({ entity: "statutory_filing", entityId: `${d.kind}:${d.month}`, after: { kind: d.kind, month: d.month, people: count } })
  return { ...file, name: `${d.kind} ${d.month}.${file.extension}` }
}
