import "server-only"
import type { Prisma } from "@prisma/client"
import { INDIA_STATES } from "@/lib/india-states"
import { isoDay, orgToday } from "@/lib/dates"
import { addDays } from "@/lib/payroll/dates"
import { D, rupee, text } from "@/lib/payroll/money"
import { mayApprove } from "@/lib/payroll/operations"
import { monthFromStructure, StructureError } from "@/lib/payroll/salary"
import { getOrgSettings } from "@/lib/settings"
import { notFound, PayrollError, type PayrollContext } from "@/server/payroll/guard"
import type { PayrollTx } from "@/server/payroll/db"
import { checked, lock, newId, NEW_PROFILE, previewOf, toDay, versionOn, type Preview } from "@/server/payroll/structures"

/** People who are paid here. Contractors and consultants have other tax rules. */
export const PAID_HERE: Prisma.EmployeeWhereInput = { status: { not: "SEPARATED" }, employmentType: { notIn: ["CONTRACT", "CONSULTANT"] } }
export const today = async (orgId: string) => isoDay(orgToday((await getOrgSettings(orgId)).timezone))
export const nameOf = (e: { firstName: string; lastName: string }) => `${e.firstName} ${e.lastName}`.trim()

// ---- List

export const PAGE = 50
export type SalaryFilter = { search?: string; departmentId?: string; status?: "NONE" | "WAITING" | "SET"; page: number }

export async function listSalaries({ tx, actor }: PayrollContext, f: SalaryFilter) {
  const orgId = actor.orgId, day = toDay(await today(orgId))
  const words = (f.search ?? "").trim().split(/\s+/).filter(Boolean).slice(0, 5)
  const some = (status: "PENDING" | "APPROVED") => ({ salaryAssignment: { some: { status } } })
  const where: Prisma.EmployeeWhereInput = {
    orgId, ...PAID_HERE, departmentId: f.departmentId,
    AND: words.map((w) => ({ OR: (["firstName", "lastName", "employeeCode"] as const).map((k) => ({ [k]: { contains: w, mode: "insensitive" as const } })) })),
    ...(f.status === "WAITING" ? some("PENDING") : f.status === "SET" ? some("APPROVED") : f.status === "NONE" ? { salaryAssignment: { none: { status: "APPROVED" } } } : {}),
  }
  const [setting, total, departments, waiting, without] = await Promise.all([
    tx.payrollSetting.findUnique({ where: { orgId } }),
    tx.employee.count({ where }),
    tx.department.findMany({ where: { orgId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    tx.employee.count({ where: { orgId, ...PAID_HERE, ...some("PENDING") } }),
    tx.employee.count({ where: { orgId, ...PAID_HERE, salaryAssignment: { none: { status: "APPROVED" } } } }),
  ])
  const pages = Math.max(1, Math.ceil(total / PAGE)), page = Math.min(Math.max(1, f.page), pages)
  const people = await tx.employee.findMany({
    where, orderBy: [{ firstName: "asc" }, { lastName: "asc" }, { id: "asc" }], skip: (page - 1) * PAGE, take: PAGE,
    select: {
      id: true, firstName: true, lastName: true, employeeCode: true, joinDate: true, department: { select: { name: true } },
      salaryAssignment: { where: { OR: [{ status: "PENDING" }, { status: "APPROVED", OR: [{ effectiveTo: null }, { effectiveTo: { gte: day } }] }] }, orderBy: { effectiveFrom: "asc" }, include: { version: { select: { structure: { select: { name: true } } } } } },
    },
  })
  const makers = await tx.employee.findMany({ where: { orgId, userId: { in: people.flatMap((p) => p.salaryAssignment.map((a) => a.createdById)) } }, select: { userId: true, firstName: true, lastName: true } })
  return {
    total, page, pages, waiting, without, departments, mayDecide: mayApprove("decideSalary", actor.role, false, false), onePerson: !!setting?.onePersonApproval,
    rows: people.map((p) => {
      const cell = (a?: (typeof p.salaryAssignment)[number]) => a && { id: a.id, ctc: text(a.ctcYear), from: isoDay(a.effectiveFrom), structure: a.version.structure.name }
      const ok = p.salaryAssignment.filter((a) => a.status === "APPROVED"), wait = p.salaryAssignment.find((a) => a.status === "PENDING")
      const now = ok.find((a) => a.effectiveFrom <= day)
      const maker = wait && makers.find((m) => m.userId === wait.createdById)
      return {
        id: p.id, name: nameOf(p), code: p.employeeCode, department: p.department?.name ?? null, joined: p.joinDate && isoDay(p.joinDate), self: p.id === actor.employeeId,
        now: cell(now) ?? null, next: cell(ok.find((a) => a.effectiveFrom > day)) ?? null,
        waiting: wait ? { ...cell(wait)!, reason: wait.reason, mine: wait.createdById === actor.userId, by: maker ? nameOf(maker) : "Somebody", change: change(now?.ctcYear, wait.ctcYear) } : null,
      }
    }),
  }
}
export type SalaryRow = Awaited<ReturnType<typeof listSalaries>>["rows"][number]

const change = (before: Prisma.Decimal | undefined, after: Prisma.Decimal) => before ? `${after.gte(before) ? "+" : ""}${after.minus(before).times(100).div(before).toFixed(1)}%` : null

// ---- One person

/** Admins see everything, and it is written to the audit log. A person sees only the own approved salaries. */
export async function getSalaryHistory({ tx, actor, scope, allow, log }: PayrollContext, d: { employeeId: string }) {
  await allow({ employeeId: d.employeeId })
  const e = await tx.employee.findFirst({
    where: { id: d.employeeId, orgId: actor.orgId },
    include: { employeePayrollProfile: true, location: { select: { state: true } }, salaryAssignment: { where: scope === "OWN" ? { status: "APPROVED" } : {}, orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }], include: { version: { select: { structureId: true, version: true, structure: { select: { name: true } } } }, lines: { include: { component: { select: { code: true, name: true, kind: true } } } } } } },
  })
  if (!e) throw notFound()
  if (e.id !== actor.employeeId) await log({ entity: "salary", entityId: e.id })
  const users = await tx.employee.findMany({ where: { orgId: actor.orgId, userId: { in: e.salaryAssignment.flatMap((a) => [a.createdById, a.decidedById ?? ""]) } }, select: { userId: true, firstName: true, lastName: true } })
  const who = (id: string | null) => { const u = users.find((x) => x.userId === id); return u ? nameOf(u) : id ? "Somebody" : null }
  const p = e.employeePayrollProfile
  return {
    message: "", data: {
      id: e.id, name: nameOf(e), joined: e.joinDate && isoDay(e.joinDate),
      profile: { pfOption: p?.pfOption ?? NEW_PROFILE.pfOption, pensionMember: p?.pensionMember ?? true, esiCovered: p?.esiCovered ?? false, hasDisability: p?.hasDisability ?? false, workState: p?.workState ?? null, ptTable: p?.ptTable ?? null, payrollStopped: p?.payrollStopped ?? false, stopReason: p?.stopReason ?? null },
      locationState: e.location?.state ?? null, gender: e.gender,
      salaries: e.salaryAssignment.map((a) => ({
        id: a.id, ctc: text(a.ctcYear), from: isoDay(a.effectiveFrom), to: a.effectiveTo && isoDay(a.effectiveTo), status: a.status, structureId: a.version.structureId, structure: a.version.structure.name, version: a.version.version,
        ...(scope === "OWN" ? {} : { reason: a.reason, by: who(a.createdById), decidedBy: who(a.decidedById), note: a.decisionNote, alone: a.onePersonApproved }),
        lines: a.lines.map((l) => ({ code: l.component.code, name: l.component.name, kind: l.component.kind, amount: text(l.monthAmount), overridden: l.overridden })),
      })),
    },
  }
}
export type SalaryHistory = Awaited<ReturnType<typeof getSalaryHistory>>["data"]

// ---- New salary or revision

/** Either the new CTC, or a raise in percent on the salary of that day */
export type SalaryInput = { employeeId: string; structureId: string; ctcYear?: string; raisePercent?: string; effectiveFrom: string; overrides?: { code: string; amount: string }[] }

async function prepare(tx: PayrollTx, orgId: string, d: SalaryInput) {
  const e = await tx.employee.findFirst({ where: { id: d.employeeId, orgId, ...PAID_HERE }, include: { employeePayrollProfile: true, salaryAssignment: { where: { status: "APPROVED" }, orderBy: { effectiveFrom: "asc" } } } })
  if (!e) throw notFound()
  if (!e.joinDate) throw new PayrollError("Add the joining date of this person first")
  if (d.effectiveFrom < isoDay(e.joinDate)) throw new PayrollError(`This person joined on ${isoDay(e.joinDate)}. The salary cannot start before that`, 422, { effectiveFrom: "Choose a later date" })
  if (e.salaryAssignment.some((a) => isoDay(a.effectiveFrom) === d.effectiveFrom)) throw new PayrollError("There is already an approved salary from this date. Choose another date", 422, { effectiveFrom: "Choose another date" })
  const before = e.salaryAssignment.findLast((a) => isoDay(a.effectiveFrom) < d.effectiveFrom)
  if (d.raisePercent !== undefined && !before) throw new PayrollError("There is no salary to raise. Enter the yearly CTC", 422, { raisePercent: "No salary before this date" })
  const ctc = d.raisePercent !== undefined ? text(rupee(before!.ctcYear.times(D(d.raisePercent).plus(100)).div(100))) : text(D(d.ctcYear!))
  const version = await versionOn(tx, orgId, d.structureId, d.effectiveFrom)
  const lines = checked(() => monthFromStructure(version.lines, ctc, Object.fromEntries((d.overrides ?? []).map((o) => [o.code, o.amount]))))
  const band = e.grade ? await tx.salaryBand.findFirst({ where: { orgId, grade: e.grade, effectiveYear: { lte: toDay(d.effectiveFrom).getUTCFullYear() } }, orderBy: { effectiveYear: "desc" } }) : null
  const warnings = [
    ...(band && (D(ctc).lt(band.minCTC) || D(ctc).gt(band.maxCTC)) ? [`Outside the salary band of grade ${e.grade}`] : []),
    ...(before && D(ctc).lt(before.ctcYear) ? ["Lower than the salary before"] : []),
    ...(e.salaryAssignment.some((a) => isoDay(a.effectiveFrom) > d.effectiveFrom) ? ["There is a later salary. This one ends the day before it"] : []),
  ]
  return { e, before, ctc, version, lines, warnings }
}

export async function previewSalary({ tx, actor }: PayrollContext, d: SalaryInput): Promise<{ message: string; data: Preview & { ctc: string; change: string | null; warnings: string[] } }> {
  const p = await prepare(tx, actor.orgId, d)
  const preview = await previewOf(tx, actor.orgId, p.lines, d.effectiveFrom, p.e.employeePayrollProfile ?? NEW_PROFILE)
  return { message: "", data: { ...preview, ctc: p.ctc, change: change(p.before?.ctcYear, D(p.ctc)), warnings: p.warnings } }
}

export async function assignSalary({ tx, actor, allow, log }: PayrollContext, d: SalaryInput & { reason: string }) {
  const orgId = actor.orgId
  await allow({ employeeId: d.employeeId })
  await lock(tx, `salary:${d.employeeId}`)
  const p = await prepare(tx, orgId, d)
  // One open request for each person: a new one replaces it
  const replaced = await tx.salaryAssignment.updateMany({ where: { orgId, employeeId: p.e.id, status: "PENDING" }, data: { status: "CANCELLED" } })
  const a = await tx.salaryAssignment.create({ data: { orgId, employeeId: p.e.id, versionId: p.version.id, ctcYear: p.ctc, effectiveFrom: toDay(d.effectiveFrom), reason: d.reason, createdById: actor.userId } })
  await tx.salaryAssignmentLine.createMany({ data: p.lines.map((l, i) => ({ orgId, assignmentId: a.id, componentId: p.version.lines[i].componentId, monthAmount: l.amount, overridden: l.overridden })) })
  await log({ entity: "salary", entityId: p.e.id, before: { ctcYear: p.before ? text(p.before.ctcYear) : null }, after: { ctcYear: p.ctc, from: d.effectiveFrom, reason: d.reason, structure: p.version.name, replacedRequests: replaced.count } })
  return { message: `Salary of ${nameOf(p.e)} sent for approval` }
}

/** Takes back a request that nobody has decided yet. */
export async function withdrawSalary({ tx, actor, allow, log }: PayrollContext, d: { assignmentId: string }) {
  const a = await tx.salaryAssignment.findFirst({ where: { id: d.assignmentId, orgId: actor.orgId } })
  if (!a) throw notFound()
  await allow({ employeeId: a.employeeId })
  const { count } = await tx.salaryAssignment.updateMany({ where: { id: a.id, status: "PENDING" }, data: { status: "CANCELLED" } })
  if (!count) throw new PayrollError("Somebody has already decided this. Reload the page.", 409)
  await log({ entity: "salary", entityId: a.employeeId, before: { status: "PENDING" }, after: { status: "CANCELLED" } })
  return { message: "Request taken back" }
}

/** Approves or rejects one or more requests: all of them, or none. */
export async function decideSalaries({ tx, actor, allow, log }: PayrollContext, d: { assignmentIds: string[]; approve: boolean; note?: string }) {
  const orgId = actor.orgId
  const list = await tx.salaryAssignment.findMany({ where: { orgId, id: { in: d.assignmentIds } }, include: { employee: { select: { firstName: true, lastName: true } } }, orderBy: { employeeId: "asc" } })
  if (list.length !== new Set(d.assignmentIds).size) throw notFound()
  for (const a of list) {
    const { onePerson } = await allow({ employeeId: a.employeeId, madeById: a.createdById })
    await lock(tx, `salary:${a.employeeId}`)
    const decision = { decidedById: actor.userId, decidedAt: new Date(), decisionNote: d.note || null }
    let effectiveTo: Date | null = null
    if (d.approve) {
      const others = await tx.salaryAssignment.findMany({ where: { orgId, employeeId: a.employeeId, status: "APPROVED" }, orderBy: { effectiveFrom: "asc" } })
      if (others.some((o) => +o.effectiveFrom === +a.effectiveFrom)) throw new PayrollError(`${nameOf(a.employee)} already has an approved salary from this date`, 409)
      const before = others.findLast((o) => o.effectiveFrom < a.effectiveFrom), after = others.find((o) => o.effectiveFrom > a.effectiveFrom)
      const dayBefore = (x: Date) => toDay(addDays(isoDay(x), -1))
      if (before) await tx.salaryAssignment.update({ where: { id: before.id }, data: { effectiveTo: dayBefore(a.effectiveFrom) } })
      if (after) effectiveTo = dayBefore(after.effectiveFrom)
    }
    const { count } = await tx.salaryAssignment.updateMany({
      where: { id: a.id, status: "PENDING" },
      data: d.approve ? { ...decision, status: "APPROVED", effectiveTo, onePersonApproved: onePerson } : { ...decision, status: "REJECTED" },
    })
    if (!count) throw new PayrollError(`Somebody has already decided the salary of ${nameOf(a.employee)}. Reload the page.`, 409)
    await log({ entity: "salary", entityId: a.employeeId, before: { status: "PENDING" }, after: { status: d.approve ? "APPROVED" : "REJECTED", ctcYear: text(a.ctcYear), from: isoDay(a.effectiveFrom), madeBy: a.createdById, onePerson, note: d.note || null } })
  }
  const first = list.map((a) => a.effectiveFrom).sort((a, b) => +a - +b)[0]
  // A finished month stays as it is. The difference is paid as arrears
  const late = d.approve && !!(await tx.payrollRun.count({ where: { orgId, type: "REGULAR", status: { in: ["LOCKED", "PAID"] }, period: { month: { gte: toDay(`${isoDay(first).slice(0, 7)}-01`) } } } }))
  const n = list.length === 1 ? `Salary of ${nameOf(list[0].employee)}` : `${list.length} salaries`
  return { message: `${n} ${d.approve ? "approved" : "rejected"}${late ? ". It starts in a month that is finished: pay the difference under Arrears" : ""}` }
}

// ---- Many revisions from a file

export type ImportRow = { employeecode: string; ctcyear: string; effectivefrom: string; reason: string; structure?: string }
export type ImportLine = { row: number; name: string; before: string | null; after: string; change: string | null; from: string }

/** First with dryRun, to see every change. It is saved only when no row has a mistake. */
export async function importRevisions({ tx, actor, allow, log }: PayrollContext, d: { rows: ImportRow[]; dryRun: boolean }) {
  const orgId = actor.orgId, errors: { row: number; message: string }[] = [], lines: ImportLine[] = []
  const codes = d.rows.map((r) => r.employeecode)
  await allow({}) // each row is checked below, but a file can have only wrong rows
  const [people, structures] = await Promise.all([
    tx.employee.findMany({ where: { orgId, ...PAID_HERE, employeeCode: { in: codes } }, include: { salaryAssignment: { where: { status: "APPROVED" }, orderBy: { effectiveFrom: "asc" }, include: { version: { select: { structureId: true } }, lines: { where: { overridden: true }, take: 1 } } } } }),
    tx.salaryStructure.findMany({ where: { orgId, retiredAt: null } }),
  ])
  const versions = new Map<string, Awaited<ReturnType<typeof versionOn>>>()
  const made: { a: Prisma.SalaryAssignmentCreateManyInput; lines: Prisma.SalaryAssignmentLineCreateManyInput[] }[] = []
  for (const [i, r] of d.rows.entries()) {
    const row = i + 2 // the first line of the file has the names
    try {
      const e = people.find((p) => p.employeeCode === r.employeecode)
      if (!e) throw new PayrollError(`No employee with the code ${r.employeecode}, or not paid here`)
      if (codes.indexOf(r.employeecode) !== i) throw new PayrollError("This person is in the file twice")
      await allow({ employeeId: e.id })
      if (!e.joinDate || r.effectivefrom < isoDay(e.joinDate)) throw new PayrollError(e.joinDate ? `Joined on ${isoDay(e.joinDate)}, after this date` : "Has no joining date")
      if (e.salaryAssignment.some((a) => isoDay(a.effectiveFrom) === r.effectivefrom)) throw new PayrollError("Already has an approved salary from this date")
      const before = e.salaryAssignment.findLast((a) => isoDay(a.effectiveFrom) < r.effectivefrom)
      if (before?.lines.length) throw new PayrollError("Has amounts that were set by hand. Revise this person on the page")
      const structureId = r.structure ? structures.find((s) => s.name.toLowerCase() === r.structure!.toLowerCase())?.id : before?.version.structureId ?? (structures.length === 1 ? structures[0].id : undefined)
      if (!structureId) throw new PayrollError(r.structure ? `No structure with the name ${r.structure}` : "Write the name of the structure")
      const key = `${structureId}:${r.effectivefrom}`, v = versions.get(key) ?? (await versionOn(tx, orgId, structureId, r.effectivefrom))
      versions.set(key, v)
      const split = monthFromStructure(v.lines, r.ctcyear), id = newId()
      lines.push({ row, name: nameOf(e), before: before ? text(before.ctcYear) : null, after: text(D(r.ctcyear)), change: change(before?.ctcYear, D(r.ctcyear)), from: r.effectivefrom })
      made.push({
        a: { id, orgId, employeeId: e.id, versionId: v.id, ctcYear: r.ctcyear, effectiveFrom: toDay(r.effectivefrom), reason: r.reason, createdById: actor.userId },
        lines: split.map((l, n) => ({ orgId, assignmentId: id, componentId: v.lines[n].componentId, monthAmount: l.amount })),
      })
    } catch (e) {
      if (!(e instanceof PayrollError || e instanceof StructureError)) throw e
      errors.push({ row, message: e.message })
    }
  }
  const save = !d.dryRun && !errors.length
  if (save) {
    for (const id of made.map((m) => m.a.employeeId).sort()) await lock(tx, `salary:${id}`)
    await tx.salaryAssignment.updateMany({ where: { orgId, status: "PENDING", employeeId: { in: made.map((m) => m.a.employeeId) } }, data: { status: "CANCELLED" } })
    await tx.salaryAssignment.createMany({ data: made.map((m) => m.a) })
    await tx.salaryAssignmentLine.createMany({ data: made.flatMap((m) => m.lines) })
  }
  await log({ entity: "salary", entityId: null, after: { rows: d.rows.length, errors: errors.length, saved: save ? made.length : 0, dryRun: d.dryRun } })
  return {
    message: errors.length ? `${errors.length} ${errors.length === 1 ? "row has a mistake" : "rows have mistakes"}. Nothing was saved` : save ? `${made.length} salaries sent for approval` : `${made.length} rows are correct. Nothing is saved yet`,
    data: { errors, lines, saved: save ? made.length : 0 },
  }
}

// ---- Payroll details of a person

/** The company has one group that is paid each month. It is made when it is first needed. */
export const payGroup = async (tx: PayrollTx, orgId: string) =>
  (await tx.payGroup.findFirst({ where: { orgId, active: true }, orderBy: { createdAt: "asc" } })) ?? (await tx.payGroup.create({ data: { orgId, name: "Monthly" } }))

export type ProfileInput = { employeeId: string; pfOption: "UP_TO_CEILING" | "FULL_WAGES" | "NOT_COVERED"; pensionMember: boolean; esiCovered: boolean; hasDisability: boolean; workState: string | null; ptTable: "male" | "female" | null; payrollStopped: boolean; stopReason: string | null }

export async function saveProfile({ tx, actor, allow, log }: PayrollContext, { employeeId, ...d }: ProfileInput) {
  const orgId = actor.orgId
  await allow({ employeeId })
  const e = await tx.employee.findFirst({ where: { id: employeeId, orgId }, include: { employeePayrollProfile: true } })
  if (!e) throw notFound()
  if (d.workState && !INDIA_STATES[d.workState]) throw new PayrollError("Choose a state", 422, { workState: "Choose a state" })
  const group = await payGroup(tx, orgId)
  const values = { ...d, stopReason: d.payrollStopped ? d.stopReason : null }
  await tx.employeePayrollProfile.upsert({ where: { employeeId }, create: { employeeId, orgId, payGroupId: group.id, ...values }, update: values })
  const old = e.employeePayrollProfile
  await log({ entity: "payroll_profile", entityId: employeeId, before: old && { pfOption: old.pfOption, pensionMember: old.pensionMember, esiCovered: old.esiCovered, hasDisability: old.hasDisability, workState: old.workState, ptTable: old.ptTable, payrollStopped: old.payrollStopped, stopReason: old.stopReason }, after: values })
  return { message: `Payroll details of ${nameOf(e)} saved` }
}
