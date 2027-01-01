import "server-only"
import type { PayoutBatch, PayrollRun, Prisma } from "@prisma/client"
import type { z } from "zod"
import { AUDIT_ACTIONS } from "@/lib/audit"
import { isoDay } from "@/lib/dates"
import { BANK_FORMATS, type BankFile, type BankRow } from "@/lib/payroll/bank-files"
import { monthOf } from "@/lib/payroll/dates"
import type { bankAccountInput, batchInput, holdInput, resultInput } from "@/lib/payroll/inputs"
import { sum, text, ZERO } from "@/lib/payroll/money"
import { mayApprove } from "@/lib/payroll/operations"
import { fingerprint, seal, SecretBoxError, unseal } from "@/lib/secret-box"
import { openPayment } from "@/server/payment-details"
import type { PayrollTx } from "@/server/payroll/db"
import { FINISHED } from "@/server/payroll/decisions"
import { notFound, PayrollError, type PayrollContext } from "@/server/payroll/guard"
import { monthName } from "@/server/payroll/months"
import { nameOf } from "@/server/payroll/salaries"
import { lock, newId } from "@/server/payroll/structures"

/**
 * The payment of a locked payroll. One admin makes a batch, another releases it, then the file can be downloaded
 * for the bank. This app never sends money itself. Whether the bank paid is recorded by hand.
 */
const ACTIVE = { in: ["PENDING" as const, "PAID" as const] }
const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`
const WHO = { select: { firstName: true, lastName: true, employeeCode: true } } as const

type Account = { holder: string; accountNumber: string; ifsc: string }
const context = (orgId: string, id: string) => `company-bank:${orgId}:${id}`
const secret = <T>(work: () => T): T => {
  try { return work() } catch (e) { throw e instanceof SecretBoxError ? new PayrollError("The bank details could not be opened on this server. Ask your administrator") : e }
}

export async function saveBankAccount({ tx, actor, log }: PayrollContext, d: z.infer<typeof bankAccountInput>) {
  const orgId = actor.orgId
  if (d.change === "USE") {
    const a = await tx.companyBankAccount.findFirst({ where: { id: d.id, orgId } })
    if (!a) throw notFound()
    await tx.companyBankAccount.update({ where: { id: a.id }, data: { active: d.active } })
    await log({ entity: "company_bank_account", entityId: a.id, before: { active: a.active }, after: { active: d.active } })
    return { message: d.active ? `${a.name} can be used again` : `${a.name} is not used any more` }
  }
  if (await tx.companyBankAccount.count({ where: { orgId, name: d.name } })) throw new PayrollError("There is already an account with this name", 409, { name: "Choose another name" })
  const id = newId(), accountLast4 = d.accountNumber.slice(-4)
  const sealed = secret(() => seal(JSON.stringify({ holder: d.holder, accountNumber: d.accountNumber, ifsc: d.ifsc } satisfies Account), context(orgId, id)))
  await tx.companyBankAccount.create({ data: { id, orgId, name: d.name, sealed, accountLast4, fileFormat: "CSV" } })
  await log({ entity: "company_bank_account", entityId: id, after: { name: d.name, accountLast4 } })
  return { message: `${d.name} added` }
}

/** Every change of a payment waits for the others of the same payroll, and for an unlock. */
async function runOf(tx: PayrollTx, orgId: string, runId: string) {
  await lock(tx, `payroll-run:${runId}`)
  const run = await tx.payrollRun.findFirst({ where: { id: runId, orgId }, include: { period: true } })
  if (!run) throw notFound()
  return run
}
async function batchOf(tx: PayrollTx, orgId: string, id: string) {
  const found = await tx.payoutBatch.findFirst({ where: { id, orgId }, select: { runId: true } })
  if (!found) throw notFound()
  const run = await runOf(tx, orgId, found.runId), batch = await tx.payoutBatch.findFirst({ where: { id, orgId } })
  if (!batch) throw notFound() // removed while this waited
  return { run, batch }
}
const titleOf = (run: PayrollRun & { period: { month: Date } }) => `${run.type === "SETTLEMENT" ? "final settlement, " : ""}${monthName(monthOf(isoDay(run.period.month)))}`

/** What goes into the file. Null: a person has no complete bank details any more */
async function fileOf(tx: PayrollTx, b: PayoutBatch, run: { type: string; period: { month: Date; payDate: Date } }): Promise<BankFile | null> {
  const orgId = b.orgId, account = await tx.companyBankAccount.findFirstOrThrow({ where: { id: b.bankAccountId, orgId } })
  const items = await tx.payoutItem.findMany({ where: { orgId, batchId: b.id }, orderBy: { id: "asc" }, include: { runEmployee: { include: { employee: { include: { payment: true } } } } } })
  const rows: BankRow[] = []
  for (const i of items) {
    const e = i.runEmployee.employee, p = openPayment("saved", orgId, e.id, e.payment?.sealed)
    if (!p.accountNumber || !p.ifsc) return null
    rows.push({ code: e.employeeCode, name: p.accountHolder || nameOf(e), accountNumber: p.accountNumber, ifsc: p.ifsc, amount: i.amount })
  }
  const from = secret(() => JSON.parse(unseal(account.sealed, context(orgId, account.id))) as Account)
  return { from, payDate: isoDay(run.period.payDate), reference: `Salary ${monthOf(isoDay(run.period.month))}`, rows }
}
/** The same people, accounts and amounts give the same mark. Names may change. */
const accountMark = (p: { accountNumber?: string; ifsc?: string }) => secret(() => fingerprint(`${p.accountNumber}|${p.ifsc}`))
const markOf = (f: BankFile) => secret(() => fingerprint(JSON.stringify([f.from.accountNumber, f.from.ifsc, f.rows.map((r) => [r.code, r.accountNumber, r.ifsc, text(r.amount)])])))

export async function createBatch({ tx, actor, log }: PayrollContext, d: z.infer<typeof batchInput>) {
  const orgId = actor.orgId, run = await runOf(tx, orgId, d.runId)
  if (run.status === "PAID") throw new PayrollError("Everybody is paid already", 409)
  if (run.status !== "LOCKED") throw new PayrollError("First lock this payroll", 409)
  if (!(await tx.companyBankAccount.count({ where: { id: d.bankAccountId, orgId, active: true } }))) throw new PayrollError("Choose a bank account of the company")
  const open = (await openPeople(tx, orgId, run.id)).filter((p) => !d.employeeIds || d.employeeIds.includes(p.employeeId))
  const ready = open.filter((p) => !p.why), left = open.length - ready.length
  if (!ready.length) throw new PayrollError(open.length ? "Nobody of these people can be paid now. The list says why" : "Nobody is left to pay", 409)
  const total = sum(ready.map((p) => p.amount))
  const batch = await tx.payoutBatch.create({ data: { orgId, runId: run.id, bankAccountId: d.bankAccountId, createdById: actor.userId } })
  await tx.payoutItem.createMany({ data: ready.map((p) => ({ orgId, batchId: batch.id, runEmployeeId: p.runEmployeeId, amount: p.amount, accountLast4: p.last4!, accountMark: p.mark })) })
  const file = await fileOf(tx, batch, run)
  await tx.payoutBatch.update({ where: { id: batch.id }, data: { itemCount: ready.length, total, fileHash: file && markOf(file) } })
  await log({ entity: "payout_batch", entityId: batch.id, after: { runId: run.id, people: ready.length, total: text(total), leftOut: left } })
  return { message: `Payment for ${people(ready.length)} made. A Super Admin must release it${left ? `. ${people(left)} left out` : ""}`, data: { title: titleOf(run), runId: run.id } }
}

/** Only before the release. Its people can then be in a new one. */
export async function removeBatch({ tx, actor, log }: PayrollContext, d: { batchId: string }) {
  const orgId = actor.orgId, { batch: b } = await batchOf(tx, orgId, d.batchId)
  if (b.status !== "DRAFT") throw new PayrollError("This payment was released, so it cannot be removed. Record what the bank did", 409)
  await tx.payoutItem.deleteMany({ where: { orgId, batchId: b.id } })
  await tx.payoutBatch.delete({ where: { id: b.id } })
  await log({ entity: "payout_batch", entityId: b.id, before: { runId: b.runId, people: b.itemCount, total: text(b.total) }, after: { removed: true } })
  return { message: "Payment removed" }
}

export async function releaseBatch({ tx, actor, allow, log }: PayrollContext, d: { batchId: string }) {
  const orgId = actor.orgId, { batch: b, run } = await batchOf(tx, orgId, d.batchId), { onePerson } = await allow({ madeById: b.createdById })
  if (b.status !== "DRAFT") throw new PayrollError("This payment was already released", 409)
  const mine = (await accountsOf(tx, orgId, [b.id], b.runId)).filter((x) => x.changedById === actor.userId)
  if (mine.length && !(await tx.payrollSetting.findUnique({ where: { orgId } }))?.onePersonApproval) throw new PayrollError(`You changed the bank details of ${mine.slice(0, 3).map((x) => x.name).join(", ")}, so another Super Admin must release this payment`, 403)
  const file = await fileOf(tx, b, run)
  if (!file || markOf(file) !== b.fileHash) throw new PayrollError("Bank details changed after this payment was made. Remove it and make a new one", 409)
  await tx.payoutBatch.update({ where: { id: b.id }, data: { status: "RELEASED", releasedById: actor.userId, releasedAt: new Date(), onePersonApproved: onePerson } })
  await log({ entity: "payout_batch", entityId: b.id, before: { status: b.status }, after: { status: "RELEASED", people: b.itemCount, total: text(b.total), onePerson } })
  return { message: "Released. Now download the file and give it to the bank", data: { title: titleOf(run), runId: run.id, createdById: b.createdById } }
}

/** The file is made each time and never stored. */
export async function bankFile({ tx, actor, log }: PayrollContext, batchId: string) {
  const orgId = actor.orgId, { batch: b, run } = await batchOf(tx, orgId, batchId)
  if (b.status !== "RELEASED") throw new PayrollError(b.status === "DRAFT" ? "A Super Admin must release this payment first" : "The result of the bank is already recorded, so this file must not be used again", 409)
  if (await tx.payoutItem.count({ where: { orgId, batchId: b.id, status: { not: "PENDING" } } })) throw new PayrollError("A result is already recorded, so this file must not be used again", 409)
  const file = await fileOf(tx, b, run)
  if (!file || markOf(file) !== b.fileHash) throw new PayrollError("Bank details changed after the release. Record this payment as failed, then make a new one", 409)
  const account = await tx.companyBankAccount.findFirstOrThrow({ where: { id: b.bankAccountId, orgId } }), format = BANK_FORMATS[account.fileFormat]
  if (!format) throw new PayrollError("The file format of this bank is not known")
  await log({ entity: "payout_batch", entityId: b.id, after: { people: b.itemCount, total: text(b.total), fingerprint: b.fileHash } })
  return { name: `Bank payment ${monthOf(isoDay(run.period.month))} ${b.id.slice(-6)}.${format.extension}`, type: format.type, body: format.make(file) }
}

/** Paid when nobody is left. A payment that comes back opens the payroll for payment again. */
async function settleRun(tx: PayrollTx, run: PayrollRun, byId: string) {
  const where = { orgId: run.orgId, runId: run.id, net: { gt: 0 } }, left = await tx.payrollRunEmployee.count({ where: { ...where, payouts: { none: { status: "PAID" } } } })
  const status = left ? "LOCKED" as const : "PAID" as const, revision = run.revision + 1
  if (status === run.status) return
  await tx.payrollRun.update({ where: { id: run.id }, data: { status, revision } })
  await tx.payrollRunEvent.create({ data: { orgId: run.orgId, runId: run.id, fromStatus: run.status, toStatus: status, revision, byId, ...(left ? { reason: "The bank sent a payment back" } : {}) } })
}

export async function recordResult({ tx, actor, allow, log }: PayrollContext, d: z.infer<typeof resultInput>) {
  const orgId = actor.orgId, { batch: b, run } = await batchOf(tx, orgId, d.batchId)
  if (b.status !== "RELEASED" && b.status !== "COMPLETED") throw new PayrollError("This payment was not released yet", 409)
  const items = await tx.payoutItem.findMany({ where: { orgId, batchId: b.id }, include: { runEmployee: { select: { employeeId: true } } } })
  let message: string
  if (d.kind === "ALL") {
    const waiting = items.filter((i) => i.status === "PENDING"), failed = new Map(d.failed.map((f) => [f.itemId, f.reason]))
    if (!waiting.length) throw new PayrollError("The result is already recorded. Reload the page", 409)
    if ([...failed.keys()].some((id) => !waiting.some((i) => i.id === id))) throw notFound()
    await allow({}) // everybody at once. The own salary only as paid
    for (const i of waiting) if (failed.has(i.id)) await allow({ employeeId: i.runEmployee.employeeId })
    for (const [id, failReason] of failed) await tx.payoutItem.update({ where: { id }, data: { status: "FAILED", failReason } })
    const { count } = await tx.payoutItem.updateMany({ where: { orgId, batchId: b.id, status: "PENDING" }, data: { status: "PAID", bankReference: d.reference } })
    await log({ entity: "payout_batch", entityId: b.id, after: { paid: count, failed: failed.size, reference: d.reference } })
    message = failed.size ? `${people(count)} paid, ${failed.size} not paid. Correct their bank details, then make a new payment for them` : `${people(count)} paid`
  } else {
    const i = items.find((x) => x.id === d.itemId), status = d.kind
    if (!i) throw notFound()
    await allow({ employeeId: i.runEmployee.employeeId })
    // Before that, the file with this person can still be downloaded
    if (b.status !== "COMPLETED") throw new PayrollError("First record the result of the whole payment", 409)
    if (i.status === status) throw new PayrollError("This is already recorded", 409)
    if (status === "PAID" && (await tx.payoutItem.count({ where: { orgId, runEmployeeId: i.runEmployeeId, id: { not: i.id }, status: ACTIVE } }))) throw new PayrollError("This person is already in another payment", 409)
    await tx.payoutItem.update({ where: { id: i.id }, data: d.kind === "PAID" ? { status, bankReference: d.reference, failReason: null } : { status, failReason: d.reason } })
    await log({ entity: "payout_batch", entityId: b.id, before: { itemId: i.id, status: i.status }, after: { itemId: i.id, status, ...(d.kind === "PAID" ? { reference: d.reference } : { reason: d.reason }) } })
    message = status === "PAID" ? "Recorded as paid" : "Recorded as not paid. This person can be in a new payment"
  }
  if (b.status === "RELEASED" && !(await tx.payoutItem.count({ where: { orgId, batchId: b.id, status: "PENDING" } }))) await tx.payoutBatch.update({ where: { id: b.id }, data: { status: "COMPLETED" } })
  await settleRun(tx, run, actor.userId)
  return { message }
}

export async function holdSalary({ tx, actor, allow, log }: PayrollContext, d: z.infer<typeof holdInput>) {
  const orgId = actor.orgId, found = await tx.payrollRunEmployee.findFirst({ where: { id: d.runEmployeeId, orgId }, include: { employee: WHO, hold: true } })
  if (!found) throw notFound()
  await allow({ employeeId: found.employeeId })
  const run = await runOf(tx, orgId, found.runId), where = { orgId_runEmployeeId: { orgId, runEmployeeId: found.id } }, name = nameOf(found.employee)
  if (run.status !== "LOCKED") throw new PayrollError("This is only possible while the payroll is locked and not paid", 409)
  const now = await tx.salaryHold.findUnique({ where }), held = !!now && !now.releasedAt
  if (held === d.hold) throw new PayrollError(d.hold ? "This salary is already on hold" : "This salary is not on hold", 409)
  if (d.hold) {
    if (await tx.payoutItem.count({ where: { orgId, runEmployeeId: found.id, status: ACTIVE } })) throw new PayrollError("This salary is already in a payment", 409)
    const data = { reason: d.reason, heldById: actor.userId, heldAt: new Date(), releasedById: null, releasedAt: null }
    await tx.salaryHold.upsert({ where, create: { orgId, runEmployeeId: found.id, ...data }, update: data })
  } else await tx.salaryHold.update({ where, data: { releasedById: actor.userId, releasedAt: new Date() } })
  await log({ entity: "payroll_run_employee", entityId: found.id, before: { hold: held }, after: { employeeId: found.employeeId, hold: d.hold, ...(d.hold ? { reason: d.reason } : {}) } })
  return { message: d.hold ? `The salary of ${name} is on hold` : `The salary of ${name} can be paid` }
}

// ---- Reading

/** The accounts of some payments, compared with the last time each person was paid in another payroll */
async function accountsOf(tx: PayrollTx, orgId: string, batchIds: string[], runId: string) {
  const items = await tx.payoutItem.findMany({ where: { orgId, batchId: { in: batchIds } }, include: { runEmployee: { select: { employeeId: true, employee: WHO } } } }), staff = [...new Set(items.map((i) => i.runEmployee.employeeId))]
  const earlier = await tx.payoutItem.findMany({ where: { orgId, status: "PAID", runEmployee: { employeeId: { in: staff }, runId: { not: runId } } }, orderBy: { updatedAt: "desc" }, distinct: ["runEmployeeId"], select: { accountMark: true, accountLast4: true, updatedAt: true, runEmployee: { select: { employeeId: true } } } })
  const last = new Map<string, (typeof earlier)[number]>()
  for (const e of earlier) if (!last.has(e.runEmployee.employeeId)) last.set(e.runEmployee.employeeId, e)
  const edits = last.size ? await tx.auditLog.findMany({ where: { orgId, action: AUDIT_ACTIONS.paymentUpdated, entityId: { in: [...last.keys()] } }, orderBy: { createdAt: "desc" }, select: { entityId: true, userId: true, createdAt: true, after: true } }) : []
  return items.map((i) => {
    const employeeId = i.runEmployee.employeeId, before = last.get(employeeId)
    const changed = !!before && (before.accountMark && i.accountMark ? before.accountMark !== i.accountMark : before.accountLast4 !== i.accountLast4)
    const edit = changed ? edits.find((e) => e.entityId === employeeId && e.createdAt > before.updatedAt && /accountNumber|ifsc/.test(JSON.stringify(e.after))) : undefined
    return { itemId: i.id, name: nameOf(i.runEmployee.employee), account: !before ? "FIRST" as const : changed ? "CHANGED" as const : "SAME" as const, changedById: edit?.userId ?? null }
  })
}

/** Everybody of a payroll who is not in a payment. why: what stops the payment */
async function openPeople(tx: PayrollTx, orgId: string, runId: string) {
  const rows = await tx.payrollRunEmployee.findMany({
    where: { orgId, runId, resultHash: { not: null }, net: { gt: 0 }, payouts: { none: { status: ACTIVE } } }, orderBy: [{ employee: { firstName: "asc" } }, { employee: { lastName: "asc" } }, { id: "asc" }],
    include: { hold: true, employee: { include: { payment: true } }, payouts: { where: { status: "FAILED" }, orderBy: { updatedAt: "desc" }, take: 1 } },
  })
  return rows.map((r) => {
    const p = openPayment("saved", orgId, r.employeeId, r.employee.payment?.sealed), held = r.hold && !r.hold.releasedAt ? r.hold.reason : null
    return {
      runEmployeeId: r.id, employeeId: r.employeeId, name: nameOf(r.employee), code: r.employee.employeeCode, amount: r.net, mark: p.accountNumber ? accountMark(p) : null, last4: p.accountNumber?.slice(-4) ?? null, held, failed: r.payouts[0]?.failReason ?? null,
      why: held !== null ? `On hold: ${held}` : !p.accountNumber ? "The bank account is missing" : !p.ifsc ? "The IFSC code is missing" : null,
    }
  })
}

/** Finished payrolls, the newest first, and the bank accounts of the company */
export async function listPayments({ tx, actor }: PayrollContext) {
  const orgId = actor.orgId
  const [runs, accounts] = await Promise.all([
    tx.payrollRun.findMany({ where: { orgId, status: FINISHED }, orderBy: [{ period: { month: "desc" } }, { type: "asc" }, { lockedAt: "desc" }], take: 60, include: { period: true, settlements: { include: { employee: WHO } }, payouts: { select: { status: true } } } }),
    tx.companyBankAccount.findMany({ where: { orgId }, orderBy: [{ active: "desc" }, { name: "asc" }] }),
  ])
  const totals = await tx.$queryRaw<{ runId: string; people: number; net: Prisma.Decimal; paid: Prisma.Decimal | null; paidPeople: number }[]>`
    SELECT e."runId", COUNT(*)::int people, SUM(e.net) net, SUM(e.net) FILTER (WHERE p.id IS NOT NULL) paid, COUNT(p.id)::int "paidPeople"
    FROM payroll_run_employees e LEFT JOIN payout_items p ON p."runEmployeeId" = e.id AND p.status = 'PAID'
    WHERE e."orgId" = ${orgId} AND e.net > 0 AND e."runId" = ANY(${runs.map((r) => r.id)}) GROUP BY 1`
  return {
    sandbox: !!actor.sandbox,
    accounts: accounts.map((a) => ({ id: a.id, name: a.name, last4: a.accountLast4, format: BANK_FORMATS[a.fileFormat]?.label ?? a.fileFormat, active: a.active })),
    runs: runs.map((r) => {
      const t = totals.find((x) => x.runId === r.id), who = r.settlements[0]?.employee
      return {
        id: r.id, title: monthName(monthOf(isoDay(r.period.month))), settlement: who ? nameOf(who) : null, payDate: isoDay(r.settlements[0]?.dueDate ?? r.period.payDate), people: t?.people ?? 0, paidPeople: t?.paidPeople ?? 0, net: text(t?.net ?? ZERO), paid: text(t?.paid ?? ZERO),
        toRelease: r.payouts.filter((b) => b.status === "DRAFT").length, atBank: r.payouts.filter((b) => b.status === "RELEASED").length,
      }
    }),
  }
}
export type Payments = Awaited<ReturnType<typeof listPayments>>

export async function getPayment(c: PayrollContext, runId: string) {
  const { tx, actor } = c, orgId = actor.orgId
  const run = await tx.payrollRun.findFirst({ where: { id: runId, orgId, status: FINISHED }, include: { period: true, settlements: { include: { employee: WHO } } } })
  if (!run) throw notFound()
  const batches = await tx.payoutBatch.findMany({ where: { orgId, runId }, orderBy: [{ createdAt: "desc" }, { id: "asc" }], include: { bankAccount: true, items: { include: { runEmployee: { include: { employee: WHO } } } } } })
  const ids = batches.map((b) => b.id)
  const [open, accounts, setting, users, files, compared] = await Promise.all([
    openPeople(tx, orgId, runId), tx.companyBankAccount.findMany({ where: { orgId, active: true }, orderBy: { name: "asc" } }), tx.payrollSetting.findUnique({ where: { orgId } }),
    tx.employee.findMany({ where: { orgId, userId: { in: batches.flatMap((b) => [b.createdById, b.releasedById ?? ""]) } }, select: { userId: true, firstName: true, lastName: true } }),
    tx.auditLog.groupBy({ by: ["entityId"], where: { orgId, action: "payroll.downloadBankFile", entityId: { in: ids } }, _count: true }),
    accountsOf(tx, orgId, ids, runId),
  ])
  const who = (id: string | null) => { const u = users.find((x) => x.userId === id); return u ? nameOf(u) : "An admin" }
  const settled = run.settlements[0]?.employee
  return {
    runId, title: monthName(monthOf(isoDay(run.period.month))), settlement: settled ? nameOf(settled) : null, payDate: isoDay(run.settlements[0]?.dueDate ?? run.period.payDate), paid: run.status === "PAID", sandbox: !!actor.sandbox,
    accounts: accounts.map((a) => ({ id: a.id, name: a.name, last4: a.accountLast4 })),
    open: open.map((p) => ({ ...p, amount: text(p.amount), mine: p.employeeId === actor.employeeId })), ready: { people: open.filter((p) => !p.why).length, total: text(sum(open.filter((p) => !p.why).map((p) => p.amount))) },
    batches: batches.map((b) => ({
      id: b.id, status: b.status, people: b.itemCount, total: text(b.total), account: `${b.bankAccount.name}, ••••${b.bankAccount.accountLast4}`, createdBy: who(b.createdById), createdAt: b.createdAt.toISOString(), releasedBy: b.releasedById && who(b.releasedById), releasedAt: b.releasedAt?.toISOString() ?? null,
      onePerson: b.onePersonApproved, mayRelease: mayApprove("releaseBatch", actor.role, b.createdById === actor.userId, !!setting?.onePersonApproval), downloads: files.find((f) => f.entityId === b.id)?._count ?? 0,
      items: b.items.map((i) => {
        const account = compared.find((x) => x.itemId === i.id)?.account ?? "FIRST"
        return { id: i.id, name: nameOf(i.runEmployee.employee), code: i.runEmployee.employee.employeeCode, amount: text(i.amount), last4: i.accountLast4, status: i.status, reference: i.bankReference, reason: i.failReason, account }
      }).sort((x, y) => x.name.localeCompare(y.name)),
    })),
  }
}
export type Payment = Awaited<ReturnType<typeof getPayment>>
