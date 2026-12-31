import "server-only"
import { isoDay } from "@/lib/dates"
import { firstDay, monthOf, taxYearOf } from "@/lib/payroll/dates"
import { D, sum, text, type Money } from "@/lib/payroll/money"
import { FINISHED } from "@/server/payroll/decisions"
import { notFound, PayrollError, type PayrollContext } from "@/server/payroll/guard"
import { monthName } from "@/server/payroll/months"
import type { InputCopy } from "@/server/payroll/person-input"
import { lock } from "@/server/payroll/structures"

/**
 * Payslips of locked months. The page and the PDF are made from the same stored result, which cannot change
 * any more, so no file is kept. Unlocking a month takes its payslips back (decisions.ts).
 */
export async function publishPayslips({ tx, actor, log }: PayrollContext, d: { runId: string; employeeIds?: string[] }) {
  const orgId = actor.orgId
  await lock(tx, `payroll-run:${d.runId}`) // not while the month is being unlocked
  const run = await tx.payrollRun.findFirst({ where: { id: d.runId, orgId }, include: { period: true } })
  if (!run) throw notFound()
  if (!FINISHED.in.some((s) => s === run.status)) throw new PayrollError("First lock the month", 409)
  const month = monthOf(isoDay(run.period.month))
  const rows = await tx.payrollRunEmployee.findMany({ where: { orgId, runId: run.id, resultHash: { not: null }, payslip: null, ...(d.employeeIds ? { employeeId: { in: d.employeeIds } } : {}) }, select: { id: true, employeeId: true } })
  if (!rows.length) throw new PayrollError(d.employeeIds ? "This payslip is already published" : "All payslips of this month are already published", 409)
  await tx.payslip.createMany({ data: rows.map((r) => ({ orgId, runEmployeeId: r.id, publishedAt: new Date(), publishedById: actor.userId })) })
  await log({ entity: "payroll_run", entityId: run.id, after: { month, payslips: rows.length, everybody: !d.employeeIds, ...(d.employeeIds ? { employeeIds: rows.map((r) => r.employeeId) } : {}) } })
  return { message: `${rows.length} ${rows.length === 1 ? "payslip is" : "payslips are"} published`, data: { month, employeeIds: rows.map((r) => r.employeeId) } }
}

const lineOf = (l: { name: string; amount: Money }) => ({ name: l.name, amount: text(l.amount) })

/** One payslip. An employee gets only the own one, after it is published. An admin can check it before. */
export async function payslipOf({ tx, actor, scope, allow, log }: PayrollContext, d: { runEmployeeId: string }) {
  const orgId = actor.orgId
  const r = await tx.payrollRunEmployee.findFirst({
    where: { id: d.runEmployeeId, orgId, resultHash: { not: null }, run: { status: FINISHED }, ...(scope === "ALL" ? {} : { payslip: { publishedAt: { not: null } } }) },
    include: { lines: { orderBy: { position: "asc" } }, run: { include: { period: true } }, payslip: true },
  })
  if (!r) throw notFound()
  await allow({ employeeId: r.employeeId })
  const month = monthOf(isoDay(r.run.period.month)), { person, input } = r.inputCopy as unknown as InputCopy
  if (r.employeeId !== actor.employeeId) await log({ entity: "payslip", entityId: r.id, after: { employeeId: r.employeeId, month } })
  const settlement = r.run.type === "SETTLEMENT" ? await tx.finalSettlement.findFirst({ where: { orgId, runId: r.runId } }) : null
  const org = await tx.organization.findUniqueOrThrow({ where: { id: orgId }, select: { name: true } })
  // Components that the company does not show are one line, so the lines still add up
  const hidden = new Set([...input.salaries.flatMap((s) => s.lines), ...input.extras].filter((l) => l.component.onPayslip === false).map((l) => l.component.code))
  const part = (kind: string, other: string) => {
    const all = r.lines.filter((l) => l.kind === kind), rest = all.filter((l) => hidden.has(l.componentCode))
    const seen = all.filter((l) => !hidden.has(l.componentCode)).map(lineOf)
    return rest.length ? [...seen, lineOf({ name: other, amount: sum(rest.map((l) => l.amount)) })] : seen
  }
  return {
    id: r.id, company: org.name, month, monthName: `${settlement ? "Final settlement, " : ""}${monthName(month)}`, payDate: isoDay(settlement?.dueDate ?? r.run.period.payDate), published: !!r.payslip?.publishedAt,
    name: person.name, code: person.code, department: person.department, designation: person.designation, joined: person.joined,
    daysInMonth: r.daysInMonth.toString(), paidDays: r.paidDays.toString(), unpaidDays: r.unpaidDays.toString(),
    earnings: part("EARNING", "Other pay"), deductions: part("DEDUCTION", "Other deductions"), reimbursements: part("REIMBURSEMENT", "Other costs paid back"),
    employer: r.lines.filter((l) => l.kind === "EMPLOYER_CONTRIBUTION").map(lineOf),
    gross: text(r.gross), totalDeductions: text(r.deductions), totalReimbursements: text(r.reimbursements), net: text(r.net),
  }
}
export type PayslipData = Awaited<ReturnType<typeof payslipOf>>

/** The own published payslips, the newest first, with the totals of each tax year. */
export async function listMyPayslips({ tx, actor, people }: PayrollContext) {
  const rows = await tx.payrollRunEmployee.findMany({
    where: { orgId: actor.orgId, employee: people(), payslip: { publishedAt: { not: null } }, run: { status: FINISHED } }, orderBy: { run: { period: { month: "desc" } } },
    select: { id: true, gross: true, deductions: true, reimbursements: true, net: true, run: { select: { type: true, period: { select: { month: true, payDate: true } } } }, lines: { where: { componentCode: { in: ["INCOME_TAX", "PF_EMPLOYEE"] } }, select: { componentCode: true, amount: true } } },
  })
  const slips = rows.map((r) => ({ r, month: monthOf(isoDay(r.run.period.month)) }))
  return {
    payslips: slips.map(({ r, month }) => ({ id: r.id, month, name: `${monthName(month)}${r.run.type === "SETTLEMENT" ? ", final settlement" : ""}`, payDate: isoDay(r.run.period.payDate), net: text(r.net) })),
    years: [...new Set(slips.map((s) => taxYearOf(s.month)))].map((year) => {
      const own = slips.filter((s) => taxYearOf(s.month) === year).map((s) => s.r), total = (f: (r: (typeof own)[number]) => Money) => text(sum(own.map(f)))
      const line = (code: string) => total((r) => sum(r.lines.filter((l) => l.componentCode === code).map((l) => D(l.amount))))
      return { year, months: new Set(own.map((r) => +r.run.period.month)).size, gross: total((r) => r.gross), deductions: total((r) => r.deductions), reimbursements: total((r) => r.reimbursements), net: total((r) => r.net), incomeTax: line("INCOME_TAX"), providentFund: line("PF_EMPLOYEE") }
    }),
  }
}
export type MyPayslips = Awaited<ReturnType<typeof listMyPayslips>>
export const payslipFile = (p: Pick<PayslipData, "code" | "month">) => `Payslip ${firstDay(p.month).slice(0, 7)} ${p.code}.pdf`
