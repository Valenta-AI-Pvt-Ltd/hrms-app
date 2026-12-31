import "server-only"
import type { SalaryComponentKind } from "@prisma/client"
import type { z } from "zod"
import { toCsv } from "@/lib/csv"
import { addMonths, firstDay, taxYearOf } from "@/lib/payroll/dates"
import type { reportInput } from "@/lib/payroll/inputs"
import { D, sum, text, ZERO, type Money } from "@/lib/payroll/money"
import { allowCall } from "@/lib/rate-limit"
import { amountOf, byPerson, finishedList, resultsOf, traced } from "@/server/payroll/finished"
import { PayrollError, type PayrollContext } from "@/server/payroll/guard"
import { nameOf } from "@/server/payroll/salaries"
import { toDay } from "@/server/payroll/structures"

type Kind = z.infer<typeof reportInput>["kind"]
/** A cell is text, an amount or a number of days. The total is only for amounts. */
type Cell = string | Money
export type Column = { label: string; money?: boolean }
const PAY = (label: string): Column => ({ label, money: true })
const PERSON: Column[] = [{ label: "Code" }, { label: "Name" }]
const ORDER: SalaryComponentKind[] = ["EARNING", "DEDUCTION", "REIMBURSEMENT", "EMPLOYER_CONTRIBUTION"]

async function build({ tx, actor }: PayrollContext, d: { kind: Kind; month: string }): Promise<{ columns: Column[]; rows: Cell[][] }> {
  const orgId = actor.orgId
  if (d.kind === "TAX") {
    const rows = await tx.taxLedger.findMany({ where: { orgId, taxYear: taxYearOf(d.month), month: { lte: toDay(firstDay(d.month)) } }, include: { employee: { select: { firstName: true, lastName: true, employeeCode: true } } } })
    const people = new Map<string, typeof rows>()
    for (const r of rows) people.set(r.employeeId, [...(people.get(r.employeeId) ?? []), r])
    return {
      columns: [...PERSON, { label: "Months" }, PAY("Taxable pay"), PAY("Income tax")],
      rows: [...people.values()].map((all) => [all[0].employee.employeeCode, nameOf(all[0].employee), String(new Set(all.map((r) => +r.month)).size), sum(all.map((r) => r.taxableIncome)), sum(all.map((r) => r.taxDeducted))] as Cell[]).sort((a, b) => String(a[1]).localeCompare(String(b[1]))),
    }
  }
  const now = await resultsOf(tx, orgId, d.month), people = byPerson(now)
  const total = (rows: typeof now, key: "gross" | "deductions" | "reimbursements" | "net" | "employerCost") => sum(rows.map((r) => r[key]))
  if (d.kind === "REGISTER") {
    // A line for an earlier month has the same code as the usual line, so both are in one column
    const parts = new Map<string, { name: string; kind: SalaryComponentKind; position: number }>()
    for (const l of now.flatMap((r) => r.lines)) { const p = parts.get(l.componentCode); if (!p || l.name.length < p.name.length) parts.set(l.componentCode, { name: l.name, kind: l.kind, position: p?.position ?? l.position }) }
    const of = (k: SalaryComponentKind) => [...parts].filter(([, p]) => p.kind === k).sort((a, b) => a[1].position - b[1].position)
    const [earnings, deductions, costs, employer] = ORDER.map(of), pay = (list: typeof earnings) => list.map(([, p]) => PAY(p.name))
    return {
      columns: [...PERSON, { label: "Department" }, { label: "Paid days" }, { label: "Unpaid days" }, ...pay(earnings), PAY("Gross"), ...pay(deductions), PAY("All deductions"), ...pay(costs), PAY("Net salary"), ...pay(employer), PAY("Cost for the company")],
      rows: people.map((p) => {
        const cells = (list: typeof earnings) => list.map(([code]) => amountOf(p.rows, code))
        return [p.code, p.name, p.rows[0].copy.person.department ?? "", sum(p.rows.map((r) => r.paidDays)).toString(), sum(p.rows.map((r) => r.unpaidDays)).toString(), ...cells(earnings), total(p.rows, "gross"), ...cells(deductions), total(p.rows, "deductions"), ...cells(costs), total(p.rows, "net"), ...cells(employer), total(p.rows, "employerCost")]
      }),
    }
  }
  if (d.kind === "COMPARE") {
    const old = byPerson(await resultsOf(tx, orgId, addMonths(d.month, -1))), all = [...people, ...old.filter((o) => !people.some((p) => p.employeeId === o.employeeId))]
    return {
      columns: [...PERSON, PAY("Net salary the month before"), PAY("Net salary this month"), PAY("Difference"), { label: "Note" }],
      rows: all.map((p) => {
        const a = old.find((x) => x.employeeId === p.employeeId), b = people.find((x) => x.employeeId === p.employeeId), was = total(a?.rows ?? [], "net"), is = total(b?.rows ?? [], "net")
        return [p.code, p.name, was, is, is.minus(was), !a ? "Not paid the month before" : !b ? "Not paid this month" : ""]
      }),
    }
  }
  if (d.kind === "STATUTORY") return {
    columns: [...PERSON, { label: "State" }, PAY("PF wages"), PAY("PF, employee"), PAY("PF, employer"), PAY("Pension, employer"), PAY("ESI wages"), PAY("ESI, employee"), PAY("ESI, employer"), PAY("Professional Tax"), PAY("Welfare fund, employee"), PAY("Welfare fund, employer"), PAY("Income tax")],
    rows: people.map(({ rows: r, code, name }) => [code, name, r[0].copy.input.state ?? "", traced(r, "PF_EMPLOYEE", "base"), amountOf(r, "PF_EMPLOYEE"), amountOf(r, "PF_EMPLOYER"), amountOf(r, "PENSION_EMPLOYER"), traced(r, "ESI_EMPLOYER", "wages"), amountOf(r, "ESI_EMPLOYEE"), amountOf(r, "ESI_EMPLOYER"), amountOf(r, "PROFESSIONAL_TAX"), amountOf(r, "LWF_EMPLOYEE"), amountOf(r, "LWF_EMPLOYER"), amountOf(r, "INCOME_TAX")]),
  }
  const paid = now.filter((r) => r.net.gt(0)), items = await tx.payoutItem.findMany({ where: { orgId, runEmployeeId: { in: paid.map((r) => r.id) } }, orderBy: { updatedAt: "desc" } })
  return {
    columns: [...PERSON, { label: "Account" }, PAY("Net salary"), PAY("Paid"), { label: "State" }, { label: "Bank reference" }],
    rows: paid.map((r) => {
      const mine = items.filter((i) => i.runEmployeeId === r.id), i = mine.find((x) => x.status !== "FAILED") ?? mine[0]
      return [r.code, r.settlement ? `${r.name}, final settlement` : r.name, i ? `••••${i.accountLast4}` : "", r.net, i?.status === "PAID" ? i.amount : ZERO, !i ? "No payment yet" : i.status === "PAID" ? "Paid" : i.status === "FAILED" ? `Not paid: ${i.failReason ?? ""}` : "Waits for the bank", i?.bankReference ?? ""]
    }),
  }
}
const totals = (r: { columns: Column[]; rows: Cell[][] }) => r.columns.map((c, i) => (i === 0 ? "Total" : c.money ? sum(r.rows.map((x) => D(x[i]))) : ""))
const shown = (row: Cell[]) => row.map((c) => (typeof c === "string" ? c : text(c)))

export const REPORT_PAGE = 50
export async function getReport(c: PayrollContext, d: { kind: Kind; month?: string; page: number }) {
  const months = await finishedList(c.tx, c.actor.orgId, 36), month = months.some((m) => m.month === d.month) ? d.month! : months[0]?.month
  if (!month) return { months, month: null, columns: [], rows: [], totals: [], people: 0, page: 1, pages: 1 }
  const r = await build(c, { kind: d.kind, month }), pages = Math.max(1, Math.ceil(r.rows.length / REPORT_PAGE)), page = Math.min(Math.max(1, d.page), pages)
  return { months, month, columns: r.columns, rows: r.rows.slice((page - 1) * REPORT_PAGE, page * REPORT_PAGE).map(shown), totals: shown(totals(r)), people: r.rows.length, page, pages }
}
export type Report = Awaited<ReturnType<typeof getReport>>

export async function reportFile(c: PayrollContext, d: { kind: Kind; month: string }) {
  const { tx, actor, log } = c, orgId = actor.orgId
  if (!allowCall(`payroll-export:${actor.userId}`, 10, 10 * 60 * 1000)) throw new PayrollError("Too many files. Try again in 10 minutes", 429)
  const r = await build(c, d)
  if (!r.rows.length) throw new PayrollError("There is nothing in this month")
  const saved = await tx.reportExport.create({ data: { orgId, kind: d.kind, filters: { month: d.month }, rowCount: r.rows.length, byId: actor.userId } })
  await log({ entity: "report_export", entityId: saved.id, after: { kind: d.kind, month: d.month, rows: r.rows.length } })
  // An amount stays a Decimal here, so a minus is not taken for a formula
  const plain = (row: Cell[]) => row.map((v) => (typeof v === "string" ? v : D(text(v))))
  return { name: `${d.kind.toLowerCase()} ${d.month}.csv`, type: "text/csv; charset=utf-8", body: toCsv(r.columns.map((x) => x.label), [...r.rows.map(plain), plain(totals(r))]) }
}
