import "server-only"
import type { Prisma } from "@prisma/client"
import { isoDay } from "@/lib/dates"
import { firstDay, monthOf } from "@/lib/payroll/dates"
import { D, sum, ZERO, type Money } from "@/lib/payroll/money"
import type { PayrollTx } from "@/server/payroll/db"
import { FINISHED } from "@/server/payroll/decisions"
import { monthName } from "@/server/payroll/months"
import type { InputCopy } from "@/server/payroll/person-input"
import { nameOf } from "@/server/payroll/salaries"
import { toDay } from "@/server/payroll/structures"

/** The months with a finished monthly payroll, the newest first */
export async function finishedList(tx: PayrollTx, orgId: string, take = 15) {
  const rows = await tx.payrollRun.findMany({ where: { orgId, type: "REGULAR", status: FINISHED }, orderBy: { period: { month: "desc" } }, take, select: { period: { select: { month: true } } } })
  return rows.map((r) => monthOf(isoDay(r.period.month))).map((month) => ({ month, name: monthName(month) }))
}

/** Final results of some months. A month and a final settlement in it are two rows of the same person. */
export async function resultsOf(tx: PayrollTx, orgId: string, from: string, to = from, sealed = false) {
  const rows = await tx.payrollRunEmployee.findMany({
    where: { orgId, resultHash: { not: null }, run: { status: FINISHED, period: { month: { gte: toDay(firstDay(from)), lte: toDay(firstDay(to)) } } } },
    orderBy: [{ run: { period: { month: "asc" } } }, { employee: { firstName: "asc" } }, { employee: { lastName: "asc" } }, { employeeId: "asc" }, { run: { type: "asc" } }],
    include: { lines: { orderBy: { position: "asc" } }, run: { select: { type: true, period: { select: { month: true } } } }, employee: { select: { firstName: true, lastName: true, employeeCode: true, exitDate: true, payment: sealed } } },
  })
  return rows.map(({ inputCopy, ...r }) => ({ ...r, copy: inputCopy as unknown as InputCopy, month: monthOf(isoDay(r.run.period.month)), settlement: r.run.type === "SETTLEMENT", name: nameOf(r.employee), code: r.employee.employeeCode }))
}
export type ResultRow = Awaited<ReturnType<typeof resultsOf>>[number]

/** One entry for each person, in the same order */
export function byPerson(rows: ResultRow[]) {
  const map = new Map<string, ResultRow[]>()
  for (const r of rows) map.set(r.employeeId, [...(map.get(r.employeeId) ?? []), r])
  return [...map.entries()].map(([employeeId, all]) => ({ employeeId, name: all[0].name, code: all[0].code, rows: all }))
}
type Line = ResultRow["lines"][number]
export const linesOf = (rows: ResultRow[], ...codes: string[]): Line[] => rows.flatMap((r) => r.lines.filter((l) => codes.includes(l.componentCode)))
export const amountOf = (rows: ResultRow[], ...codes: string[]): Money => sum(linesOf(rows, ...codes).map((l) => l.amount))
/** A value that the calculation wrote down with a line, such as the wages it used */
export const traced = (rows: ResultRow[], code: string, key: string): Money => sum(linesOf(rows, code).map((l) => { const v = (l.trace as Prisma.JsonObject)[key]; return typeof v === "string" ? D(v) : ZERO }))
