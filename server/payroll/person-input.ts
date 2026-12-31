import "server-only"
import type { SalaryComponent, TaxDeclarationItem } from "@prisma/client"
import { isoDay } from "@/lib/dates"
import type { PersonInput } from "@/lib/payroll/calculate"
import { claimsOf, metroCity, onlyAccepted, type DeclaredItem, type Savings } from "@/lib/payroll/savings"
import { RULE_VALUES } from "@/lib/payroll/rules"
import { addMonths, firstDay, lastDay, monthNumber, monthOf, taxYearEnd, taxYearOf } from "@/lib/payroll/dates"
import { ADVANCE_CODE, dueIn, LOAN_CODE, openPart } from "@/lib/payroll/loans"
import { sum, text } from "@/lib/payroll/money"
import type { Component, Salary } from "@/lib/payroll/salary"
import type { unpaidDaysFor } from "@/server/loss-of-pay"
import { openPayment } from "@/server/payment-details"
import { monthName, worksIn } from "@/server/payroll/months"
import type { PayrollTx } from "@/server/payroll/db"
import { NEW_PROFILE, toDay } from "@/server/payroll/structures"

export type Problem = { level: "BLOCKING" | "WARNING"; code: string; message: string }
/** What the calculation of one person used. It is stored with the result, so a later change to the person cannot alter it. */
export type InputCopy = { hash: string; person: { name: string; code: string; department: string | null; designation: string | null; joined: string; left: string | null }; input: PersonInput }
export type Read = { employeeId: string; person: InputCopy["person"]; input: PersonInput; stopped: boolean; problems: Problem[]; netBefore: string | null }

const component = (c: SalaryComponent): Component => ({ code: c.code, name: c.name, kind: c.kind, taxable: c.taxable, wageClass: c.wageClass, reducedByLop: c.reducedByLop, onPayslip: c.onPayslip })
/** The first month of the tax year, and of the ESI half year */
const taxYearStart = (month: string) => addMonths(taxYearEnd(month), -11)
const esiStart = (month: string) => addMonths(month, -((monthNumber(month) + 2) % 6))
const DONE = { in: ["LOCKED" as const, "PAID" as const] }

/** Every month from the first to the last, both included */
export function monthsBetween(from: string, to: string) {
  const list: string[] = []
  for (let m = from; m && m <= to && list.length < 12; m = addMonths(m, 1)) list.push(m)
  return list
}
export const declared = (i: TaxDeclarationItem): DeclaredItem => ({ section: i.sectionCode, declared: i.declared, accepted: i.accepted, status: i.status, details: i.details as DeclaredItem["details"] })

/**
 * Everything the calculation needs, for some people at once. `days` comes from the leave module.
 * compare: only to show both tax regimes to a person, so a draft and entries that wait for HR count, and the savings are read for each regime.
 */
export async function readPeople(tx: PayrollTx, orgId: string, period: { id: string; month: string }, employeeIds: string[], days: Awaited<ReturnType<typeof unpaidDaysFor>>, compare = false): Promise<Read[]> {
  const { month } = period, first = toDay(firstDay(month)), last = toDay(lastDay(month)), yearStart = taxYearStart(month)
  const [staff, inputs, setting, group, results, esi, savingsRules, paid] = await Promise.all([
    tx.employee.findMany({
      where: { AND: [{ orgId, id: { in: employeeIds } }, worksIn(month)] }, orderBy: { id: "asc" },
      include: {
        department: { select: { name: true } }, location: { select: { state: true } }, employeePayrollProfile: true, payment: true,
        salaryAssignment: { where: { status: "APPROVED", effectiveFrom: { lte: last }, OR: [{ effectiveTo: null }, { effectiveTo: { gte: toDay(firstDay(yearStart)) } }] }, orderBy: { effectiveFrom: "asc" }, include: { lines: { include: { component: true }, orderBy: { component: { code: "asc" } } } } },
        taxLedger: { where: { taxYear: taxYearOf(month), month: { lt: first } } }, previousEmployerIncome: { where: { taxYear: taxYearOf(month) } },
        employeeLoan: { where: { status: { in: ["ACTIVE", "PAUSED"] } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], include: { instalments: true } },
        taxDeclaration: { where: { taxYear: taxYearOf(month) }, include: { items: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] } } },
      },
    }),
    tx.payrollInput.findMany({ where: { orgId, periodId: period.id, status: compare ? { not: "CANCELLED" } : "ACTIVE", employeeId: { in: employeeIds } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], include: { component: true } }),
    tx.payrollSetting.findUnique({ where: { orgId } }),
    tx.payrollPeriod.findFirstOrThrow({ where: { id: period.id, orgId }, select: { payGroup: { select: { dayBasis: true } } } }),
    tx.payrollRunEmployee.findMany({ where: { orgId, employeeId: { in: employeeIds }, run: { type: "REGULAR", status: DONE, period: { month: toDay(firstDay(addMonths(month, -1))) } } }, select: { employeeId: true, net: true } }),
    tx.payrollRunLine.findMany({ where: { orgId, componentCode: { in: ["ESI_EMPLOYEE", "ESI_EMPLOYER"] }, runEmployee: { employeeId: { in: employeeIds }, run: { status: DONE, period: { month: { gte: toDay(firstDay(esiStart(month))), lt: first } } } } }, select: { runEmployee: { select: { employeeId: true } } } }),
    tx.statutoryRule.findMany({ where: { code: "SAVINGS", effectiveFrom: { lte: last }, OR: [{ effectiveTo: null }, { effectiveTo: { gte: last } }] } }),
    tx.payrollRunLine.findMany({
      where: { orgId, componentCode: { in: ["BASIC", "HRA", "PF_EMPLOYEE"] }, runEmployee: { employeeId: { in: employeeIds }, run: { status: DONE, period: { month: { gte: toDay(firstDay(yearStart)), lt: first } } } } },
      select: { componentCode: true, amount: true, runEmployee: { select: { employeeId: true, run: { select: { period: { select: { month: true } } } } } } },
    }),
  ])
  const rule = savingsRules[0] ? RULE_VALUES.SAVINGS.parse(savingsRules[0].value) : null, accepted = !compare && onlyAccepted(month, setting?.proofCloses ? isoDay(setting.proofCloses) : null)
  const hadEsi = new Set(esi.map((l) => l.runEmployee.employeeId))
  return staff.map((e) => {
    const joined = isoDay(e.joinDate!), left = e.exitDate && isoDay(e.exitDate), profile = e.employeePayrollProfile, lop = days.get(e.id), problems: Problem[] = []
    const warn = (code: string, message: string) => { problems.push({ level: "WARNING", code, message }) }
    let payment: { pan?: string; accountNumber?: string } = {}
    try { payment = openPayment("saved", orgId, e.id, e.payment?.sealed) } catch { problems.push({ level: "BLOCKING", code: "DETAILS_LOCKED", message: "The bank and tax details cannot be opened. Check PROFILE_ENCRYPTION_KEY on the server" }) }
    if (!payment.accountNumber && !problems.length) warn("NO_BANK_ACCOUNT", "There is no bank account to pay to")
    if (left && left <= lastDay(month)) warn("LEAVER", `Leaves on ${left}. This pays the salary until that day, not a final settlement`)
    if (left && left <= lastDay(month) && e.employeeLoan.length) warn("LOAN_OPEN", "A loan or advance is not fully paid back, and this person leaves")
    const history = [...e.taxLedger, ...e.previousEmployerIncome], started = monthOf(joined)
    // Without the earlier months the income tax of the year is wrong
    if (month > yearStart && !history.length) {
      if (started < month) warn("NO_TAX_HISTORY", "The pay and income tax of the earlier months of this tax year are missing, so the income tax is not correct")
      else warn("NO_EARLIER_INCOME", "No income of an earlier employer in this tax year is recorded. Ask this person")
    }
    const inMonth = e.salaryAssignment.filter((a) => !a.effectiveTo || a.effectiveTo >= first)
    const salaries: Salary[] = inMonth.map((a) => ({ from: isoDay(a.effectiveFrom), to: a.effectiveTo && isoDay(a.effectiveTo), lines: a.lines.map((l) => ({ component: component(l.component), amount: l.monthAmount })) }))
    // A draft does not count
    const declaration = e.taxDeclaration.find((d) => compare || d.status !== "OPEN"), regime = declaration?.regime ?? "NEW"
    let savings: Savings | undefined
    if (compare || regime === "OLD") {
      const items = declaration?.items ?? []
      if (accepted && items.some((i) => i.status === "DECLARED" || i.status === "PROOF_SENT")) warn("PROOFS_WAIT", "Some tax savings are not checked yet, so they do not count")
      savings = {
        ...claimsOf(items.map(declared), accepted, (city) => !!rule && metroCity(city, rule), monthsBetween),
        otherPf: text(sum(e.previousEmployerIncome.map((p) => p.providentFund))),
        earlier: monthsBetween(yearStart, addMonths(month, -1)).filter((m) => m >= started).map((m) => {
          const own = paid.filter((l) => l.runEmployee.employeeId === e.id && monthOf(isoDay(l.runEmployee.run.period.month)) === m), of = (code: string) => text(sum(own.filter((l) => l.componentCode === code).map((l) => l.amount)))
          if (own.length) return { month: m, basic: of("BASIC"), hra: of("HRA"), pf: of("PF_EMPLOYEE") }
          // Paid before payroll started here: the salary of that month, and no PF, because it is not known
          const then = e.salaryAssignment.findLast((a) => isoDay(a.effectiveFrom) <= lastDay(m) && (!a.effectiveTo || isoDay(a.effectiveTo) >= firstDay(m))), full = (code: string) => text(sum((then?.lines ?? []).filter((l) => l.component.code === code).map((l) => l.monthAmount)))
          return { month: m, basic: full("BASIC"), hra: full("HRA"), pf: "0.00" }
        }),
      }
    }
    return {
      employeeId: e.id, stopped: !!profile?.payrollStopped, problems, netBefore: results.find((r) => r.employeeId === e.id)?.net.toFixed(2) ?? null,
      person: { name: `${e.firstName} ${e.lastName}`.trim(), code: e.employeeCode, department: e.department?.name ?? null, designation: e.designation, joined, left },
      input: {
        month, dayBasis: group.payGroup.dayBasis, joined, left, salaries,
        ...(group.payGroup.dayBasis === "WORKING_DAYS" ? { workingDates: lop?.working ?? [] } : {}),
        unpaid: (lop?.unpaid ?? []).map((u) => ({ date: u.date, days: String(u.days) })), unpaidAdjustment: String(lop?.adjusted ?? 0),
        extras: inputs.filter((i) => i.employeeId === e.id).map((i) => ({ inputId: i.id, component: component(i.component), ...(i.units ? { hours: i.units.toString() } : { amount: text(i.amount!) }) })),
        recoveries: e.employeeLoan.filter((l) => l.status === "ACTIVE").flatMap((l) => {
          const what = l.kind === "LOAN" ? "Loan" : "Salary advance", list = l.instalments.map((i) => ({ ...i, month: monthOf(isoDay(i.dueMonth)) }))
          return dueIn(list, month).map((i) => ({ loanInstalmentId: i.id, code: l.kind === "LOAN" ? LOAN_CODE : ADVANCE_CODE, name: i.month === month ? what : `${what}, rest of ${monthName(i.month)}`, amount: text(openPart(i)) }))
        }),
        ...(setting?.overtimeHours && setting.overtimeTimes ? { overtime: { hoursPerDay: setting.overtimeHours.toString(), times: setting.overtimeTimes.toString() } } : {}),
        pfOption: profile?.pfOption ?? NEW_PROFILE.pfOption, pensionMember: profile?.pensionMember ?? true,
        esi: { coveredInPeriod: !!profile?.esiCovered || hadEsi.has(e.id), disability: !!profile?.hasDisability },
        state: profile?.workState ?? e.location?.state ?? null, gender: profile?.ptTable ?? e.gender, birthDate: e.dateOfBirth && isoDay(e.dateOfBirth), hasPan: /^[A-Z]{5}\d{4}[A-Z]$/.test(payment.pan ?? ""),
        tax: {
          regime, ...(savings ? { savings } : {}),
          paidBefore: text(sum(history.map((h) => h.taxableIncome))), taxBefore: text(sum(history.map((h) => h.taxDeducted))),
        },
      },
    }
  })
}
