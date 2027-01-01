import "server-only"
import { randomUUID } from "node:crypto"
import type { ComponentMethod, SalaryComponent, SalaryComponentKind, WageClass } from "@prisma/client"
import { isoDay } from "@/lib/dates"
import { monthOf } from "@/lib/payroll/dates"
import { rupees } from "@/lib/payroll/format"
import { D, sum, text, ZERO } from "@/lib/payroll/money"
import { pickRule, RuleError, type RuleCode } from "@/lib/payroll/rules"
import { monthFromStructure, RESERVED_CODES, StructureError, type MonthLine, type StructureLine } from "@/lib/payroll/salary"
import { esiCovered, providentFund, stateInsurance, statutoryWages } from "@/lib/payroll/statutory"
import { PayrollError, type PayrollContext } from "@/server/payroll/guard"
import type { PayrollTx } from "@/server/payroll/db"
import { ruleRows } from "@/server/payroll/rules"

export const toDay = (s: string) => new Date(`${s}T00:00:00Z`)
/** One change at a time for the same thing. Ends with the transaction. */
export const lock = (tx: PayrollTx, key: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`

/** Turns a mistake in a structure into a message beside the component. */
export function checked<T>(work: () => T): T {
  try { return work() } catch (e) {
    if (e instanceof StructureError) throw new PayrollError(e.message, 422, e.componentCode ? { [e.componentCode]: e.message } : undefined)
    throw e
  }
}

// ---- Components

export type ComponentInput = { id?: string; code: string; name: string; kind: SalaryComponentKind; taxable: boolean; wageClass: WageClass; reducedByLop: boolean; onPayslip: boolean; active: boolean; claimLimit?: string | null }

export async function saveComponent({ tx, actor, log }: PayrollContext, d: ComponentInput) {
  const orgId = actor.orgId, { id, code, claimLimit, ...rest } = d, values = { ...rest, claimLimit: d.kind === "REIMBURSEMENT" ? claimLimit ?? null : null }
  const pick = (c: SalaryComponent) => ({ code: c.code, name: c.name, kind: c.kind, taxable: c.taxable, wageClass: c.wageClass, reducedByLop: c.reducedByLop, onPayslip: c.onPayslip, active: c.active, claimLimit: c.claimLimit && text(c.claimLimit) })
  if (!id) {
    if ((RESERVED_CODES as readonly string[]).includes(code)) throw new PayrollError("Payroll makes this line itself. Choose another code", 422, { code: "Choose another code" })
    if (await tx.salaryComponent.findFirst({ where: { orgId, code } })) throw new PayrollError("This code is already used", 422, { code: "This code is already used" })
    const c = await tx.salaryComponent.create({ data: { orgId, code, ...values } })
    await log({ entity: "salary_component", entityId: c.id, after: pick(c) })
    return { message: `${c.name} added` }
  }
  const old = await tx.salaryComponent.findFirst({ where: { id, orgId }, include: { lines: { where: { version: { status: "ACTIVE", structure: { retiredAt: null } } }, take: 1 }, _count: { select: { lines: true, inputs: true } } } })
  if (!old) throw new PayrollError("Not found", 404)
  if (old.code !== code) throw new PayrollError("The code cannot change. Old payslips use it")
  if (old.kind !== values.kind && old._count.lines + old._count.inputs > 0) throw new PayrollError("The type cannot change, because this component is in use")
  if (old.active && !values.active && old.lines.length) throw new PayrollError("A structure uses this component. Change or retire the structure first")
  const c = await tx.salaryComponent.update({ where: { id: old.id }, data: values })
  await log({ entity: "salary_component", entityId: c.id, before: pick(old), after: pick(c) })
  return { message: `${c.name} saved` }
}

// ---- Structures

export type LineInput = { componentId: string; method: ComponentMethod; value: string | null; basedOnCode: string | null }
const SAMPLE_CTC = "120000000" // large enough for every fixed amount, so only real mistakes are found

async function toLines(tx: PayrollTx, orgId: string, lines: LineInput[]): Promise<StructureLine[]> {
  const found = await tx.salaryComponent.findMany({ where: { orgId, id: { in: lines.map((l) => l.componentId) }, active: true } })
  return lines.map((l) => {
    const component = found.find((c) => c.id === l.componentId)
    if (!component) throw new PayrollError("A component of this structure was removed. Reload the page.")
    return { component, method: l.method, value: l.method === "REMAINDER" ? null : l.value, basedOnCode: l.method === "PERCENT_OF_COMPONENT" ? l.basedOnCode : null }
  })
}

/** A structure in use never changes: saving makes a new version from a date. People move to it with their next salary. */
export async function saveStructure({ tx, actor, log }: PayrollContext, d: { structureId?: string; name: string; effectiveFrom: string; lines: LineInput[] }) {
  const orgId = actor.orgId
  await lock(tx, `structure:${orgId}`)
  const lines = await toLines(tx, orgId, d.lines)
  checked(() => monthFromStructure(lines, SAMPLE_CTC))
  const twin = await tx.salaryStructure.findFirst({ where: { orgId, name: { equals: d.name, mode: "insensitive" }, NOT: { id: d.structureId } } })
  if (twin) throw new PayrollError("This name is already used", 422, { name: "This name is already used" })

  let structureId = d.structureId, version = 1
  if (structureId) {
    const old = await tx.salaryStructure.findFirst({ where: { id: structureId, orgId }, include: { versions: { orderBy: { version: "desc" }, take: 1 } } })
    if (!old) throw new PayrollError("Not found", 404)
    const last = old.versions[0]
    if (last && isoDay(last.effectiveFrom) >= d.effectiveFrom) throw new PayrollError(`Choose a date after ${isoDay(last.effectiveFrom)}, when the present version starts`, 422, { effectiveFrom: "Choose a later date" })
    version = (last?.version ?? 0) + 1
    await tx.salaryStructure.update({ where: { id: old.id }, data: { name: d.name } })
  } else structureId = (await tx.salaryStructure.create({ data: { orgId, name: d.name } })).id

  const v = await tx.salaryStructureVersion.create({ data: { orgId, structureId, version, effectiveFrom: toDay(d.effectiveFrom), createdById: actor.userId } })
  await tx.salaryStructureLine.createMany({ data: lines.map((l, i) => ({ orgId, versionId: v.id, componentId: d.lines[i].componentId, method: l.method, value: l.value, basedOnCode: l.basedOnCode ?? null, position: i + 1 })) })
  await tx.salaryStructureVersion.update({ where: { id: v.id }, data: { status: "ACTIVE" } }) // from here the database refuses a change
  await log({
    entity: "salary_structure", entityId: structureId,
    after: { name: d.name, version, from: d.effectiveFrom, lines: lines.map((l) => [l.component.code, l.method, l.value, l.basedOnCode].filter(Boolean).join(" ")) },
  })
  return { message: version === 1 ? `${d.name} added` : `Version ${version} of ${d.name} saved` }
}

/** The usual start: basic, HRA and special allowance. The company says if its CTC includes the employer's PF. */
export async function addStandard(c: PayrollContext, d: { effectiveFrom: string; employerShareInCtc: boolean }) {
  const { tx, actor } = c, orgId = actor.orgId
  const set = [
    { code: "BASIC", name: "Basic", wageClass: "WAGE" }, { code: "HRA", name: "House rent allowance", wageClass: "EXCLUDED" }, { code: "SPECIAL", name: "Special allowance", wageClass: "WAGE" },
    ...(d.employerShareInCtc ? [{ code: "EMPLOYER_SHARE", name: "Employer contributions in the CTC", kind: "EMPLOYER_CONTRIBUTION", taxable: false, wageClass: "OUTSIDE" }] : []),
  ] as { code: string; name: string; wageClass: WageClass; kind?: SalaryComponentKind; taxable?: boolean }[]
  await tx.salaryComponent.createMany({ data: set.map((s) => ({ orgId, kind: "EARNING" as const, ...s })), skipDuplicates: true })
  const all = await tx.salaryComponent.findMany({ where: { orgId, code: { in: set.map((s) => s.code) } } })
  const line = (code: string, method: ComponentMethod, value: string | null, basedOnCode: string | null = null): LineInput => ({ componentId: all.find((x) => x.code === code)!.id, method, value, basedOnCode })
  return saveStructure(c, {
    name: "Standard", effectiveFrom: d.effectiveFrom, lines: [
      line("BASIC", "PERCENT_OF_CTC", "50"), line("HRA", "PERCENT_OF_COMPONENT", "50", "BASIC"),
      ...(d.employerShareInCtc ? [line("EMPLOYER_SHARE", "FIXED", "3250")] : []), // 13% of the PF ceiling of 25,000
      line("SPECIAL", "REMAINDER", null),
    ],
  })
}

export async function retireStructure({ tx, actor, log }: PayrollContext, d: { structureId: string; retired: boolean }) {
  const s = await tx.salaryStructure.findFirst({ where: { id: d.structureId, orgId: actor.orgId } })
  if (!s) throw new PayrollError("Not found", 404)
  await tx.salaryStructure.update({ where: { id: s.id }, data: { retiredAt: d.retired ? new Date() : null } })
  await log({ entity: "salary_structure", entityId: s.id, before: { retired: !!s.retiredAt }, after: { retired: d.retired, name: s.name } })
  return { message: d.retired ? `${s.name} is retired. People who have it keep their salary` : `${s.name} can be used again` }
}

export async function listStructures({ tx, actor }: PayrollContext) {
  const orgId = actor.orgId
  const [components, structures, used] = await Promise.all([
    tx.salaryComponent.findMany({ where: { orgId }, orderBy: [{ active: "desc" }, { createdAt: "asc" }], include: { _count: { select: { lines: true, inputs: true } } } }),
    tx.salaryStructure.findMany({ where: { orgId }, orderBy: [{ retiredAt: { sort: "asc", nulls: "first" } }, { name: "asc" }], include: { versions: { orderBy: { version: "desc" }, include: { lines: { orderBy: { position: "asc" }, include: { component: true } } } } } }),
    tx.salaryAssignment.groupBy({ by: ["versionId"], where: { orgId, status: "APPROVED", effectiveTo: null }, _count: true }),
  ])
  return {
    components: components.map((c) => ({ id: c.id, code: c.code, name: c.name, kind: c.kind, taxable: c.taxable, wageClass: c.wageClass, reducedByLop: c.reducedByLop, onPayslip: c.onPayslip, active: c.active, claimLimit: c.claimLimit && text(c.claimLimit), used: c._count.lines + c._count.inputs > 0 })),
    structures: structures.map((s) => ({
      id: s.id, name: s.name, retired: !!s.retiredAt,
      versions: s.versions.map((v) => ({
        id: v.id, version: v.version, from: isoDay(v.effectiveFrom), people: used.find((u) => u.versionId === v.id)?._count ?? 0,
        lines: v.lines.map((l) => ({ componentId: l.componentId, code: l.component.code, name: l.component.name, method: l.method, value: l.value?.toString() ?? null, basedOnCode: l.basedOnCode })),
      })),
    })),
  }
}
export type Structures = Awaited<ReturnType<typeof listStructures>>

/** The version of a structure for a date, with its lines ready for the calculation. */
export async function versionOn(tx: PayrollTx, orgId: string, structureId: string, on: string) {
  const v = await tx.salaryStructureVersion.findFirst({
    where: { orgId, structureId, status: "ACTIVE", structure: { retiredAt: null }, effectiveFrom: { lte: toDay(on) } }, orderBy: { version: "desc" },
    include: { structure: { select: { name: true } }, lines: { orderBy: { position: "asc" }, include: { component: true } } },
  })
  if (!v) throw new PayrollError("This structure has no version for this date. Choose a later date or another structure", 422, { effectiveFrom: "Choose a later date" })
  return { id: v.id, name: v.structure.name, lines: v.lines.map((l): StructureLine & { componentId: string } => ({ componentId: l.componentId, component: l.component, method: l.method, value: l.value?.toString() ?? null, basedOnCode: l.basedOnCode })) }
}

// ---- Preview

export type Profile = { pfOption: "UP_TO_CEILING" | "FULL_WAGES" | "NOT_COVERED"; pensionMember: boolean; hasDisability: boolean }
export const NEW_PROFILE: Profile = { pfOption: "UP_TO_CEILING", pensionMember: true, hasDisability: false }

/** One full month, with what the employer pays on top. An estimate: the real amounts come from each payroll run. */
export async function previewOf(tx: PayrollTx, orgId: string, lines: (MonthLine & { overridden: boolean })[], on: string, profile: Profile = NEW_PROFILE) {
  const rows = await ruleRows(tx, orgId), month = monthOf(on), notes: string[] = []
  const rule = <C extends RuleCode>(code: C) => {
    try {
      const r = pickRule(rows.map((x) => ({ ...x, checked: true })), code, null, month)
      if (!rows.find((x) => x.id === r.id)!.checked) notes.push(`${code === "EPF" ? "PF" : code}: your payroll adviser has not confirmed this rule yet`)
      return r.value
    } catch (e) {
      if (!(e instanceof RuleError)) throw e
      notes.push(e.message)
      return null
    }
  }
  const w = statutoryWages(lines), epf = profile.pfOption === "NOT_COVERED" ? null : rule("EPF"), esi = rule("ESI")
  const pf = epf && providentFund(w.wages, epf, profile.pfOption, profile.pensionMember)
  const ins = esi && esiCovered(w.wages, month, esi, { coveredInPeriod: false, disability: profile.hasDisability }) ? stateInsurance(w.wages, D(30), esi) : null
  const of = (kind: SalaryComponentKind) => sum(lines.filter((l) => l.component.kind === kind).map((l) => l.amount))
  const pfEmployer = pf ? sum([pf.employer, pf.pension, pf.insurance, pf.admin]) : ZERO, employer = pfEmployer.plus(ins?.employer ?? ZERO)
  const reserved = of("EMPLOYER_CONTRIBUTION"), gross = of("EARNING")
  if (reserved.gt(0) && !reserved.eq(employer)) notes.push(`The CTC keeps ${rupees(text(reserved))} for the employer's share, but it is about ${rupees(text(employer))}. Change that amount if it should be exact`)
  if (w.addedBack.gt(0)) notes.push("The allowances are more than half of the pay. The part above half counts as wages")
  return {
    lines: lines.map((l) => ({ code: l.component.code, name: l.component.name, kind: l.component.kind, amount: text(l.amount), overridden: l.overridden })),
    gross: text(gross), wages: text(w.wages), pfEmployee: text(pf?.employee ?? ZERO), esiEmployee: text(ins?.employee ?? ZERO),
    pfEmployer: text(pfEmployer), esiEmployer: text(ins?.employer ?? ZERO), employerCost: text(gross.plus(employer)), notes,
  }
}
export type Preview = Awaited<ReturnType<typeof previewOf>>

/** While a structure is being edited, before it is saved. */
export async function previewLines({ tx, actor }: PayrollContext, d: { lines: LineInput[]; ctcYear: string; on: string }) {
  const lines = await toLines(tx, actor.orgId, d.lines)
  return { message: "", data: await previewOf(tx, actor.orgId, checked(() => monthFromStructure(lines, d.ctcYear)), d.on) }
}

export const newId = () => randomUUID()
