import "server-only"
import { randomUUID } from "node:crypto"
import type { Prisma, TaxDeclarationItem, TaxProof } from "@prisma/client"
import type { z } from "zod"
import { isoDay } from "@/lib/dates"
import { cleanFileName, contentTypeOf, MAX_DOCUMENT_BYTES, TOO_LARGE } from "@/lib/document-types"
import { calculate } from "@/lib/payroll/calculate"
import { firstDay, monthOf, taxYearOf } from "@/lib/payroll/dates"
import type { decideItemInput, declarationInput, previousIncomeInput } from "@/lib/payroll/inputs"
import { D, sum, text } from "@/lib/payroll/money"
import { isHealth, SECTIONS, type Section } from "@/lib/payroll/sections"
import { openFile, saveFile } from "@/lib/storage"
import { notFound, PayrollError, type PayrollContext } from "@/server/payroll/guard"
import type { PayrollTx } from "@/server/payroll/db"
import { monthsBetween, readPeople } from "@/server/payroll/person-input"
import { ruleRows } from "@/server/payroll/rules"
import { nameOf, PAID_HERE, today } from "@/server/payroll/salaries"
import { lock, toDay } from "@/server/payroll/structures"

/** What people declare for the income tax of a year, their proofs, and what HR accepts. Only for the old tax regime. */
const MAX_PROOFS = 5
const range = (from: Date | null | undefined, to: Date | null | undefined, now: string) => ({ opens: from ? isoDay(from) : null, closes: to ? isoDay(to) : null, open: !!from && !!to && isoDay(from) <= now && now <= isoDay(to) })
async function windows(tx: PayrollTx, orgId: string) {
  const s = await tx.payrollSetting.findUnique({ where: { orgId } }), now = await today(orgId)
  return { taxYear: taxYearOf(monthOf(now)), declaration: range(s?.declarationOpens, s?.declarationCloses, now), proof: range(s?.proofOpens, s?.proofCloses, now) }
}
export type Windows = Awaited<ReturnType<typeof windows>>
const firstMonth = (taxYear: string) => `${taxYear.slice(0, 4)}-04`
const yearMonths = (taxYear: string) => monthsBetween(firstMonth(taxYear), "9999-12")

type Details = { senior?: boolean; from?: string; to?: string; city?: string; monthlyRent?: string }
const itemView = (i: TaxDeclarationItem & { proofs: TaxProof[] }) => ({
  id: i.id, section: i.sectionCode as Section, details: i.details as Details, declared: text(i.declared), accepted: i.accepted && text(i.accepted), status: i.status, reason: i.reason, updatedAt: i.updatedAt.toISOString(),
  proofs: i.proofs.map((p) => ({ id: p.id, name: p.fileName, size: p.fileSize })),
})
export type ItemView = ReturnType<typeof itemView>
const incomeView = (p: Prisma.PreviousEmployerIncomeGetPayload<object>) => ({ id: p.id, employerName: p.employerName, taxableIncome: text(p.taxableIncome), taxDeducted: text(p.taxDeducted), providentFund: text(p.providentFund), professionalTax: text(p.professionalTax) })
export type IncomeView = ReturnType<typeof incomeView>
const ITEMS = { items: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], include: { proofs: { orderBy: { createdAt: "asc" } } } } } satisfies Prisma.TaxDeclarationInclude

// ---- The person

export async function getMyDeclaration({ tx, actor, allow }: PayrollContext) {
  const orgId = actor.orgId, employeeId = actor.employeeId!
  await allow({ employeeId })
  const w = await windows(tx, orgId)
  const [d, incomes] = await Promise.all([
    tx.taxDeclaration.findFirst({ where: { orgId, employeeId, taxYear: w.taxYear }, include: ITEMS }),
    tx.previousEmployerIncome.findMany({ where: { orgId, employeeId, taxYear: w.taxYear }, orderBy: { createdAt: "asc" } }),
  ])
  return { windows: w, regime: d?.regime ?? "NEW" as const, status: d?.status ?? null, submittedAt: d?.submittedAt?.toISOString() ?? null, items: (d?.items ?? []).map(itemView), incomes: incomes.map(incomeView), compare: await compareRegimes(tx, orgId, employeeId, w.taxYear), months: yearMonths(w.taxYear) }
}
export type MyDeclaration = Awaited<ReturnType<typeof getMyDeclaration>>

/** The tax of the whole year in both regimes, by the same calculation as the salary. Null while something is missing for it. */
async function compareRegimes(tx: PayrollTx, orgId: string, employeeId: string, taxYear: string) {
  const months = yearMonths(taxYear)
  const p = await tx.payrollPeriod.findFirst({ where: { orgId, month: { gte: toDay(firstDay(months[0])), lte: toDay(firstDay(months[11])) } }, orderBy: { month: "desc" } })
  if (!p) return null
  const [read] = await readPeople(tx, orgId, { id: p.id, month: monthOf(isoDay(p.month)) }, [employeeId], new Map(), true)
  if (!read) return null
  const rules = await ruleRows(tx, orgId)
  const of = (regime: "NEW" | "OLD") => {
    const r = calculate({ ...read.input, dayBasis: "CALENDAR_DAYS", workingDates: undefined, hasPan: true, tax: { ...read.input.tax, regime } }, rules)
    return r.year && { income: text(r.year.income), tax: text(r.year.tax), savings: text(r.year.savings) }
  }
  const now = of("NEW"), old = of("OLD")
  // Without the earlier months the income of the year is too low
  const complete = !read.problems.some((x) => x.code === "NO_TAX_HISTORY" || x.code === "NO_EARLIER_INCOME")
  return now || old ? { new: now, old, complete } : null
}

type Entry = z.infer<typeof declarationInput>["items"][number]
function valuesOf(e: Entry, taxYear: string): { declared: string; details: Details } {
  if (e.section !== "RENT") return { declared: text(D(e.amount)), details: isHealth(e.section) ? { senior: !!e.senior } : {} }
  if (e.from < firstMonth(taxYear) || e.to > yearMonths(taxYear)[11]) throw new PayrollError(`The months of the rent must be in the tax year ${taxYear}`)
  return { declared: text(D(e.monthlyRent).times(monthsBetween(e.from, e.to).length)), details: { from: e.from, to: e.to, city: e.city, monthlyRent: text(D(e.monthlyRent)) } }
}
const detailKeys = (d: Details) => JSON.stringify([d.senior ?? null, d.from ?? null, d.to ?? null, d.city ?? null, d.monthlyRent ?? null])

/** Saves the whole declaration. An entry that changed must be checked by HR again. `files` are proofs of removed entries. */
export async function saveMyDeclaration({ tx, actor, allow, log }: PayrollContext, d: z.infer<typeof declarationInput>) {
  const orgId = actor.orgId, employeeId = actor.employeeId!
  await allow({ employeeId })
  await lock(tx, `declaration:${employeeId}`)
  const w = await windows(tx, orgId)
  if (!w.declaration.open) throw new PayrollError("The declaration is closed now. Ask HR to open it", 409)
  if (d.taxYear !== w.taxYear) throw new PayrollError("A new tax year has started. Reload the page.", 409)
  if (!(await tx.employee.count({ where: { id: employeeId, orgId, ...PAID_HERE } }))) throw new PayrollError("Your salary is not paid here, so there is nothing to declare")
  const rentMonths = d.items.flatMap((i) => (i.section === "RENT" ? monthsBetween(i.from, i.to) : []))
  if (new Set(rentMonths).size !== rentMonths.length) throw new PayrollError("Two rent entries have the same month")
  const next = d.items.map((i) => ({ id: i.id, section: i.section, ...valuesOf(i, d.taxYear) }))

  const old = await tx.taxDeclaration.findFirst({ where: { orgId, employeeId, taxYear: d.taxYear }, include: ITEMS })
  const had = old?.items ?? [], sent = old ? old.status !== "OPEN" : false
  if (next.some((n) => n.id && !had.some((i) => i.id === n.id && i.sectionCode === n.section)) || new Set(next.flatMap((n) => n.id ?? [])).size !== next.filter((n) => n.id).length) throw new PayrollError("Your declaration was just changed. Reload the page.", 409)
  const submit = d.submit || sent // a draft must not take back what payroll already uses
  const declaration = old ?? (await tx.taxDeclaration.create({ data: { orgId, employeeId, taxYear: d.taxYear } }))
  const gone = had.filter((i) => !next.some((n) => n.id === i.id))
  await tx.taxProof.deleteMany({ where: { orgId, itemId: { in: gone.map((i) => i.id) } } })
  await tx.taxDeclarationItem.deleteMany({ where: { orgId, id: { in: gone.map((i) => i.id) } } })
  let open = false
  for (const n of next) {
    const before = had.find((i) => i.id === n.id), data = { declared: n.declared, details: n.details }
    if (!before) { await tx.taxDeclarationItem.create({ data: { orgId, declarationId: declaration.id, sectionCode: n.section, ...data } }); open = true; continue }
    if (text(before.declared) === n.declared && detailKeys(before.details as Details) === detailKeys(n.details)) { if (before.status === "DECLARED" || before.status === "PROOF_SENT") open = true; continue }
    await tx.taxDeclarationItem.update({ where: { id: before.id }, data: { ...data, status: before.proofs.length ? "PROOF_SENT" : "DECLARED", accepted: null, decidedById: null, decidedAt: null, reason: null } })
    open = true
  }
  await tx.taxDeclaration.update({ where: { id: declaration.id }, data: { regime: d.regime, status: submit ? (open || !next.length ? "SUBMITTED" : "CONSIDERED") : "OPEN", ...(submit ? { submittedAt: new Date() } : {}) } })
  await log({ entity: "tax_declaration", entityId: declaration.id, before: old && { regime: old.regime, status: old.status, entries: had.length }, after: { taxYear: d.taxYear, regime: d.regime, submitted: submit, entries: next.length } })
  return { message: submit ? "Your declaration is sent to HR" : "Draft saved. Payroll does not use it until you send it", files: gone.flatMap((i) => i.proofs.map((p) => p.fileUrl)) }
}

/** The own entry, ready for a change of its proofs. */
async function ownItem({ tx, actor, allow }: PayrollContext, itemId: string) {
  const find = () => tx.taxDeclarationItem.findFirst({ where: { id: itemId, orgId: actor.orgId }, include: { proofs: true, declaration: true } })
  const first = await find()
  if (!first) throw notFound()
  await allow({ employeeId: first.declaration.employeeId })
  await lock(tx, `declaration:${first.declaration.employeeId}`)
  const item = await find()
  if (!item) throw notFound()
  const w = await windows(tx, actor.orgId)
  if (item.declaration.status === "OPEN") throw new PayrollError("First send your declaration to HR", 409)
  if (item.declaration.taxYear !== w.taxYear || !w.proof.open) throw new PayrollError("Proofs are closed now. Ask HR to open them", 409)
  if (item.status === "ACCEPTED" && item.accepted?.eq(item.declared)) throw new PayrollError("HR has accepted this already", 409)
  return item
}
const waitsAgain = async (tx: PayrollTx, item: { id: string; declarationId: string }, status: "DECLARED" | "PROOF_SENT") => {
  await tx.taxDeclarationItem.update({ where: { id: item.id }, data: { status, accepted: null, decidedById: null, decidedAt: null, reason: null } })
  await tx.taxDeclaration.update({ where: { id: item.declarationId }, data: { status: "SUBMITTED" } })
}

export async function addProof(c: PayrollContext, d: { itemId: string; name: string; data: Uint8Array }, saved: (ref: string) => void) {
  const { tx, actor, log } = c, item = await ownItem(c, d.itemId)
  if (item.proofs.length >= MAX_PROOFS) throw new PayrollError(`Up to ${MAX_PROOFS} files for each entry`)
  if (d.data.byteLength > MAX_DOCUMENT_BYTES) throw new PayrollError(TOO_LARGE)
  const contentType = contentTypeOf(d.name, d.data)
  if (contentType !== "application/pdf" && !contentType?.startsWith("image/")) throw new PayrollError("Choose a PDF, JPG or PNG file")
  const fileUrl = await saveFile(`${actor.orgId}/tax-proofs/${item.declaration.employeeId}/${randomUUID()}`, d.data, contentType)
  saved(fileUrl)
  const proof = await tx.taxProof.create({ data: { orgId: actor.orgId, itemId: item.id, fileUrl, fileName: cleanFileName(d.name), contentType, fileSize: d.data.byteLength, uploadedById: actor.userId } })
  await waitsAgain(tx, item, "PROOF_SENT")
  await log({ entity: "tax_proof", entityId: proof.id, after: { itemId: item.id, section: item.sectionCode, size: proof.fileSize } })
}

/** Returns the file to remove after the change is saved. */
export async function removeProof(c: PayrollContext, proofId: string) {
  const { tx, actor, log } = c, found = await tx.taxProof.findFirst({ where: { id: proofId, orgId: actor.orgId } })
  if (!found) throw notFound()
  const item = await ownItem(c, found.itemId), proof = item.proofs.find((p) => p.id === proofId)
  if (!proof) throw notFound()
  await tx.taxProof.delete({ where: { id: proof.id } })
  await waitsAgain(tx, item, item.proofs.length > 1 ? "PROOF_SENT" : "DECLARED")
  await log({ entity: "tax_proof", entityId: proof.id, after: { itemId: item.id, section: item.sectionCode, removed: true } })
  return proof.fileUrl
}

export async function openProof({ tx, actor, allow, log }: PayrollContext, proofId: string) {
  const p = await tx.taxProof.findFirst({ where: { id: proofId, orgId: actor.orgId }, include: { item: { include: { declaration: { select: { employeeId: true } } } } } })
  if (!p) throw notFound()
  const { employeeId } = p.item.declaration
  await allow({ employeeId })
  if (employeeId !== actor.employeeId) await log({ entity: "tax_proof", entityId: p.id, after: { employeeId, section: p.item.sectionCode } })
  const body = await openFile(p.fileUrl)
  if (!body) throw new PayrollError("The file is missing in the storage", 404)
  return { name: p.fileName, contentType: p.contentType, size: p.fileSize, body }
}

// ---- HR

export const TAX_PAGE = 50
export type TaxFilter = { search?: string; show?: "WAITING" | "SENT" | "NONE"; page: number }

export async function listDeclarations({ tx, actor }: PayrollContext, f: TaxFilter) {
  const orgId = actor.orgId, w = await windows(tx, orgId), taxYear = w.taxYear, sent = { taxYear, status: { not: "OPEN" as const } }
  const toCheck = { ...sent, regime: "OLD" as const, items: { some: { status: { in: ["DECLARED" as const, "PROOF_SENT" as const] } } } }
  const words = (f.search ?? "").trim().split(/\s+/).filter(Boolean).slice(0, 5)
  const paid: Prisma.EmployeeWhereInput = { orgId, ...PAID_HERE }
  const where: Prisma.EmployeeWhereInput = {
    ...paid, AND: words.map((word) => ({ OR: (["firstName", "lastName", "employeeCode"] as const).map((k) => ({ [k]: { contains: word, mode: "insensitive" as const } })) })),
    ...(f.show === "WAITING" ? { taxDeclaration: { some: toCheck } } : f.show === "SENT" ? { taxDeclaration: { some: sent } } : f.show === "NONE" ? { taxDeclaration: { none: sent } } : {}),
  }
  const [found, people, sentCount, waiting] = await Promise.all([
    tx.employee.count({ where }), tx.employee.count({ where: paid }), tx.employee.count({ where: { ...paid, taxDeclaration: { some: sent } } }), tx.employee.count({ where: { ...paid, taxDeclaration: { some: toCheck } } }),
  ])
  const pages = Math.max(1, Math.ceil(found / TAX_PAGE)), page = Math.min(Math.max(1, f.page), pages)
  const rows = await tx.employee.findMany({
    where, orderBy: [{ firstName: "asc" }, { lastName: "asc" }, { id: "asc" }], skip: (page - 1) * TAX_PAGE, take: TAX_PAGE,
    select: { id: true, firstName: true, lastName: true, employeeCode: true, joinDate: true, taxDeclaration: { where: { taxYear }, include: ITEMS }, previousEmployerIncome: { where: { taxYear }, orderBy: { createdAt: "asc" } } },
  })
  return {
    windows: w, people, sent: sentCount, waiting, found, page, pages,
    rows: rows.map((e) => {
      const d = e.taxDeclaration[0], items = d && d.status !== "OPEN" ? d.items : [] // a draft is private
      return {
        id: e.id, name: nameOf(e), code: e.employeeCode, mine: e.id === actor.employeeId, joinedThisYear: !!e.joinDate && isoDay(e.joinDate) > firstDay(firstMonth(taxYear)),
        status: d?.status ?? null, regime: d && d.status !== "OPEN" ? d.regime : null, submittedAt: d?.status !== "OPEN" ? d?.submittedAt?.toISOString() ?? null : null,
        toCheck: items.filter((i) => i.status === "DECLARED" || i.status === "PROOF_SENT").length, declared: text(sum(items.map((i) => i.declared))), accepted: text(sum(items.map((i) => i.accepted ?? D(0)))),
        items: items.map(itemView), incomes: e.previousEmployerIncome.map(incomeView),
      }
    }),
  }
}
export type Declarations = Awaited<ReturnType<typeof listDeclarations>>

/** HR accepts all, a part, or nothing (0) of one entry. */
export async function decideItem({ tx, actor, allow, log }: PayrollContext, d: z.infer<typeof decideItemInput>) {
  const orgId = actor.orgId, find = () => tx.taxDeclarationItem.findFirst({ where: { id: d.itemId, orgId, declaration: { status: { not: "OPEN" } } }, include: { declaration: true } })
  const first = await find()
  if (!first) throw notFound()
  const { employeeId } = first.declaration
  await allow({ employeeId })
  await lock(tx, `declaration:${employeeId}`)
  const item = await find()
  if (!item || item.updatedAt.toISOString() !== d.updatedAt) throw new PayrollError("This entry was just changed. Reload the page.", 409)
  const accepted = D(d.accepted)
  if (accepted.gt(item.declared)) throw new PayrollError("You cannot accept more than the person declared", 422, { accepted: "Too much" })
  if (accepted.lt(item.declared) && (d.reason ?? "").length < 3) throw new PayrollError("Write why you do not accept all of it", 422, { reason: "Write the reason" })
  const status = accepted.isZero() ? "REJECTED" : "ACCEPTED"
  await tx.taxDeclarationItem.update({ where: { id: item.id }, data: { accepted, status, reason: d.reason || null, decidedById: actor.userId, decidedAt: new Date() } })
  const left = await tx.taxDeclarationItem.count({ where: { orgId, declarationId: item.declarationId, status: { in: ["DECLARED", "PROOF_SENT"] } } })
  await tx.taxDeclaration.update({ where: { id: item.declarationId }, data: { status: left ? "SUBMITTED" : "CONSIDERED" } })
  await log({ entity: "tax_declaration", entityId: item.declarationId, before: { status: item.status, accepted: item.accepted && text(item.accepted) }, after: { employeeId, section: item.sectionCode, declared: text(item.declared), accepted: text(accepted), status, reason: d.reason ?? null } })
  return { message: status === "REJECTED" ? "Entry rejected" : "Entry accepted", data: { employeeId, section: SECTIONS[item.sectionCode as Section]?.label ?? "An entry", all: accepted.eq(item.declared) } }
}

/** Pay and tax from an earlier employer in this tax year. HR enters it from the document of that employer, because it changes the tax. */
export async function savePreviousIncome({ tx, actor, allow, log }: PayrollContext, d: z.infer<typeof previousIncomeInput>) {
  const orgId = actor.orgId, { id, remove, employeeId, taxYear, ...values } = d
  await allow({ employeeId })
  const w = await windows(tx, orgId)
  if (taxYear !== w.taxYear) throw new PayrollError("A new tax year has started. Reload the page.", 409)
  if (!(await tx.employee.count({ where: { id: employeeId, orgId, ...PAID_HERE } }))) throw notFound()
  const old = id ? await tx.previousEmployerIncome.findFirst({ where: { id, orgId, employeeId, taxYear } }) : null
  if (id && !old) throw notFound()
  if (D(values.taxDeducted).gt(values.taxableIncome)) throw new PayrollError("The tax cannot be more than the pay", 422, { taxDeducted: "Too much" })
  const saved = remove ? null : old ? await tx.previousEmployerIncome.update({ where: { id: old.id }, data: values }) : await tx.previousEmployerIncome.create({ data: { orgId, employeeId, taxYear, ...values } })
  if (remove) { if (!old) throw notFound(); await tx.previousEmployerIncome.delete({ where: { id: old.id } }) }
  await log({ entity: "previous_income", entityId: (saved ?? old)!.id, before: old && incomeView(old), after: { employeeId, taxYear, ...(saved ? incomeView(saved) : { removed: true }) } })
  return { message: remove ? "Removed" : "Saved" }
}
