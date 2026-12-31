import "server-only"
import type { SalaryComponentKind } from "@prisma/client"
import type { z } from "zod"
import { toCsv } from "@/lib/csv"
import { isoDay } from "@/lib/dates"
import { lastDay, monthOf } from "@/lib/payroll/dates"
import type { mappingInput } from "@/lib/payroll/inputs"
import { balanced, journal, sides, tallyXml, USUAL_CONTROL, usualFor, type Mapping } from "@/lib/payroll/journal"
import { sum, text } from "@/lib/payroll/money"
import type { PayrollTx } from "@/server/payroll/db"
import { FINISHED } from "@/server/payroll/decisions"
import { notFound, PayrollError, type PayrollContext } from "@/server/payroll/guard"
import { monthName } from "@/server/payroll/months"
import type { InputCopy } from "@/server/payroll/person-input"
import { nameOf } from "@/server/payroll/salaries"
import { lock, newId } from "@/server/payroll/structures"

/** The account for net salaries that are not paid yet. It is stored like a component with this code. */
const CONTROL = "NET_SALARY"
/** Lines that payroll makes itself in most months. The others appear once they were used. */
const ALWAYS: [string, string, SalaryComponentKind][] = [
  ["PF_EMPLOYEE", "Provident Fund", "DEDUCTION"], ["ESI_EMPLOYEE", "State insurance (ESI)", "DEDUCTION"], ["PROFESSIONAL_TAX", "Professional Tax", "DEDUCTION"], ["INCOME_TAX", "Income tax", "DEDUCTION"], ["ROUNDING", "Rounding", "DEDUCTION"],
  ["PF_EMPLOYER", "Employer Provident Fund", "EMPLOYER_CONTRIBUTION"], ["PENSION_EMPLOYER", "Employer pension", "EMPLOYER_CONTRIBUTION"], ["PF_INSURANCE", "PF insurance", "EMPLOYER_CONTRIBUTION"], ["PF_ADMIN", "PF administration", "EMPLOYER_CONTRIBUTION"], ["ESI_EMPLOYER", "Employer state insurance (ESI)", "EMPLOYER_CONTRIBUTION"],
]
const ORDER: SalaryComponentKind[] = ["EARNING", "REIMBURSEMENT", "DEDUCTION", "EMPLOYER_CONTRIBUTION"]

async function codes(tx: PayrollTx, orgId: string) {
  const [components, used] = await Promise.all([
    tx.salaryComponent.findMany({ where: { orgId }, orderBy: { createdAt: "asc" } }),
    tx.payrollRunLine.findMany({ where: { orgId, runEmployee: { run: { status: FINISHED } } }, distinct: ["componentCode"], orderBy: [{ componentCode: "asc" }, { position: "asc" }], select: { componentCode: true, name: true, kind: true } }),
  ])
  const all = new Map<string, { code: string; name: string; kind: SalaryComponentKind }>()
  // An employer's share inside the CTC only keeps room free, so it is never a line of the payroll
  for (const c of components) if (used.some((u) => u.componentCode === c.code) || (c.active && c.kind !== "EMPLOYER_CONTRIBUTION")) all.set(c.code, { code: c.code, name: c.name, kind: c.kind })
  for (const [code, name, kind] of ALWAYS) all.set(code, { code, name, kind })
  for (const u of used) if (!all.has(u.componentCode)) all.set(u.componentCode, { code: u.componentCode, name: u.name, kind: u.kind })
  return [...all.values()].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))
}

export async function listJournals({ tx, actor }: PayrollContext) {
  const orgId = actor.orgId
  const [list, saved, accounts, runs] = await Promise.all([
    codes(tx, orgId), tx.componentAccount.findMany({ where: { orgId }, include: { debitAccount: true, creditAccount: true } }), tx.ledgerAccount.findMany({ where: { orgId, active: true }, orderBy: { name: "asc" }, select: { name: true } }),
    tx.payrollRun.findMany({ where: { orgId, status: FINISHED }, orderBy: [{ period: { month: "desc" } }, { type: "asc" }, { lockedAt: "desc" }], take: 40, include: { period: true, settlements: { include: { employee: true } }, journals: { orderBy: { createdAt: "desc" }, include: { lines: { orderBy: { position: "asc" }, include: { account: true } } } } } }),
  ])
  const control = saved.find((s) => s.componentCode === CONTROL)?.creditAccount?.name
  return {
    saved: !!control, control: control ?? USUAL_CONTROL, accounts: accounts.map((a) => a.name),
    rows: list.map((c) => {
      const m = saved.find((s) => s.componentCode === c.code), need = sides(c.kind), usual = usualFor(c.code, c.kind)
      // Before the first save the usual names are proposed. Later a new line stays empty, so nobody overlooks it
      return { ...c, need, debit: m?.debitAccount?.name ?? (control ? "" : usual[0]), credit: m?.creditAccount?.name ?? (control ? "" : usual[1]), perDepartment: m?.perDepartment ?? false }
    }),
    runs: runs.map((r) => {
      const who = r.settlements[0]?.employee
      return {
        id: r.id, title: `${monthName(monthOf(isoDay(r.period.month)))}${who ? `, final settlement of ${nameOf(who)}` : ""}`,
        journals: r.journals.map((j) => ({
          id: j.id, at: j.createdAt.toISOString(), exported: j.status === "EXPORTED", old: j.createdAt < r.lockedAt!, total: text(sum(j.lines.map((l) => l.debit))),
          lines: j.lines.map((l) => ({ account: l.account.name, text: l.text, debit: text(l.debit), credit: text(l.credit) })),
        })),
      }
    }),
  }
}
export type Journals = Awaited<ReturnType<typeof listJournals>>

export async function saveMapping({ tx, actor, log }: PayrollContext, d: z.infer<typeof mappingInput>) {
  const orgId = actor.orgId
  await lock(tx, `payroll-accounts:${orgId}`)
  const list = await codes(tx, orgId), rows = d.rows.map((r) => {
    const c = list.find((x) => x.code === r.code)
    if (!c) throw notFound()
    const need = sides(c.kind)
    return { ...r, debit: need.debit ? r.debit : "", credit: need.credit ? r.credit : "", half: need.debit && need.credit && !r.debit !== !r.credit, name: c.name }
  })
  const half = rows.find((r) => r.half)
  if (half) throw new PayrollError(`${half.name} needs both accounts`)
  if (rows.some((r) => [r.debit, r.credit].some((n) => n.toLowerCase() === d.control.toLowerCase()))) throw new PayrollError("The account for salaries to pay cannot be used for another line")
  // The same name in other capital letters is the same account
  const known = new Map((await tx.ledgerAccount.findMany({ where: { orgId } })).map((a) => [a.name.toLowerCase(), a.id])), added: string[] = []
  const idOf = async (name: string) => {
    if (!name) return null
    const old = known.get(name.toLowerCase())
    if (old) return old
    const a = await tx.ledgerAccount.create({ data: { id: newId(), orgId, code: name, name } })
    known.set(name.toLowerCase(), a.id); added.push(name)
    return a.id
  }
  const data: { orgId: string; componentCode: string; debitAccountId: string | null; creditAccountId: string | null; perDepartment: boolean }[] = [{ orgId, componentCode: CONTROL, debitAccountId: null, creditAccountId: await idOf(d.control), perDepartment: false }]
  for (const r of rows) if (r.debit || r.credit) data.push({ orgId, componentCode: r.code, debitAccountId: await idOf(r.debit), creditAccountId: await idOf(r.credit), perDepartment: r.perDepartment })
  await tx.componentAccount.deleteMany({ where: { orgId, componentCode: { in: [CONTROL, ...rows.map((r) => r.code)] } } })
  await tx.componentAccount.createMany({ data })
  await log({ entity: "component_accounts", entityId: orgId, after: { control: d.control, lines: data.length - 1, newAccounts: added } })
  const empty = rows.filter((r) => !r.debit && !r.credit).length
  return { message: empty ? `Accounts saved. ${empty} ${empty === 1 ? "line has" : "lines have"} no account yet` : "Accounts saved" }
}

const runOf = async (tx: PayrollTx, orgId: string, runId: string) => {
  await lock(tx, `payroll-run:${runId}`)
  const run = await tx.payrollRun.findFirst({ where: { id: runId, orgId }, include: { period: true, settlements: { include: { employee: true } } } })
  if (!run) throw notFound()
  return run
}

export async function createJournal({ tx, actor, log }: PayrollContext, d: { runId: string }) {
  const orgId = actor.orgId, run = await runOf(tx, orgId, d.runId)
  if (!FINISHED.in.some((s) => s === run.status)) throw new PayrollError("First lock this payroll", 409)
  // A journal from before an unlock stays, because it may be in the books already
  if (await tx.journalBatch.count({ where: { orgId, runId: run.id, createdAt: { gte: run.lockedAt! } } })) throw new PayrollError("There is already a journal for this payroll", 409)
  const saved = await tx.componentAccount.findMany({ where: { orgId } }), control = saved.find((s) => s.componentCode === CONTROL)?.creditAccountId
  if (!control) throw new PayrollError("First save the accounts")
  const people = await tx.payrollRunEmployee.findMany({ where: { orgId, runId: run.id }, orderBy: { id: "asc" }, select: { inputCopy: true, lines: { orderBy: { position: "asc" } } } })
  const mapping = new Map<string, Mapping>(saved.map((s) => [s.componentCode, { debit: s.debitAccountId, credit: s.creditAccountId, perDepartment: s.perDepartment }]))
  const names = new Map((await codes(tx, orgId)).map((c) => [c.code, c.name]))
  const r = journal(people.flatMap((p) => p.lines.map((l) => ({ code: l.componentCode, name: names.get(l.componentCode) ?? l.name, kind: l.kind, amount: l.amount, department: (p.inputCopy as unknown as InputCopy).person?.department ?? null }))), mapping, control)
  if (r.missing.length) throw new PayrollError(`These lines have no account yet: ${r.missing.map((c) => names.get(c) ?? c).join(", ")}`)
  if (!r.entries.length) throw new PayrollError("There is nothing to book")
  if (!balanced(r.entries)) throw new Error("The journal does not balance")
  const j = await tx.journalBatch.create({ data: { orgId, runId: run.id, createdById: actor.userId } })
  await tx.journalLine.createMany({ data: r.entries.map((e, position) => ({ orgId, journalId: j.id, ...e, position })) })
  await tx.journalBatch.update({ where: { id: j.id }, data: { status: "READY" } }) // the database checks the balance again
  await log({ entity: "journal_batch", entityId: j.id, after: { runId: run.id, lines: r.entries.length, total: text(sum(r.entries.map((e) => e.debit))) } })
  return { message: "Journal made. Debit and credit are equal" }
}

export async function journalFile({ tx, actor, log }: PayrollContext, id: string, format: "csv" | "tally") {
  const orgId = actor.orgId, j = await tx.journalBatch.findFirst({ where: { id, orgId, status: { not: "DRAFT" } }, include: { lines: { orderBy: { position: "asc" }, include: { account: true } } } })
  if (!j) throw notFound()
  const run = await runOf(tx, orgId, j.runId), month = monthOf(isoDay(run.period.month)), who = run.settlements[0]?.employee
  if (j.status === "READY") await tx.journalBatch.update({ where: { id: j.id }, data: { status: "EXPORTED" } })
  await log({ entity: "journal_batch", entityId: j.id, after: { month, format } })
  const day = who ? isoDay(run.settlements[0].lastDay) : lastDay(month), about = who ? `Final settlement of ${nameOf(who)}, ${monthName(month)}` : `Salaries of ${monthName(month)}`, number = `PAY-${month}-${j.id.slice(-6)}`
  const entries = j.lines.map((l) => ({ account: l.account.name, text: l.text, debit: l.debit, credit: l.credit }))
  return format === "tally" ? { name: `Journal ${month}.xml`, type: "application/xml; charset=utf-8", body: tallyXml({ number, day, about, entries }) }
    : { name: `Journal ${month}.csv`, type: "text/csv; charset=utf-8", body: toCsv(["Date", "Number", "Account", "Description", "Debit", "Credit"], entries.map((e) => [day, number, e.account, e.text, e.debit, e.credit])) }
}
