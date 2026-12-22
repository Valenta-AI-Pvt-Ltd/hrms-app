import "server-only"
import type { ClearanceStep, Prisma } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { audit, AUDIT_ACTIONS } from "@/lib/audit"
import {
  checkItems, fitsClearance, fromToday, inOrder, isOverdue, ITEM_STATUS, mayWork, newItems, nextStep, openItems, PROGRESS, progressOf, STEP_KEYS, stepOf, STEPS,
  type ChosenStep, type ClearanceFilters, type Item, type StepKey,
} from "@/lib/clearance"
import { DAY_MS, isoDay } from "@/lib/dates"
import { UserError } from "@/lib/employee-edit"
import { dayIn } from "@/lib/hr-desk"
import { notifyEmployee, notifyHr } from "@/lib/notify"
import { getDisplay } from "@/lib/preferences"
import { unscopedPrisma } from "@/lib/prisma"
import { getOrgSettings } from "@/lib/settings"
import { loadSigners, seesAllWith, signsFor, type Signers } from "@/server/clearance-signers"
import { isHr, loadPeople, todayOf, userNames, type PersonLine } from "@/server/it-assets"

const CHANGED = "This form was just changed. Reload the page."
const NOT_FOUND = "This clearance was not found. Reload the page."
const OWN = "You cannot change or sign off your own clearance"
const nameOf = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`.trim()
const itemsOf = (s: { items: Prisma.JsonValue }) => s.items as Item[]
const signedOf = (steps: ClearanceStep[]) => STEP_KEYS.filter((k) => steps.some((s) => s.step === k && s.signedAt))

/* ---------------- The list ---------------- */

export type StepLine = {
  key: StepKey
  signer: string // whose sign-off it is
  signed: { by: string; on: string } | null
  may: boolean // the signed-in person may fill it in
  items: (Item & { on: string })[] // on: the date as this person reads it
  seen: string // the version, so a save never overwrites a change nobody saw
}
export type ClearanceRow = {
  id: string
  person: PersonLine
  own: boolean
  designation: string | null
  department: string | null
  manager: { id: string; name: string } | null
  joined: string | null
  relieving: string // "2026-12-31"
  relievingText: string
  when: string // "In 12 days"
  overdue: boolean
  signed: StepKey[]
  next: StepKey | null
  cleared: boolean
  clearedOn: string | null
  clearedDay: string | null
  left: boolean // already marked as left
  steps: StepLine[]
}

function signerLine(step: StepKey, signers: Signers, manager: { name: string } | null) {
  const names = step === "manager" ? (manager ? [manager.name] : []) : step === "hr" ? [] : signers[step].map((s) => s.name)
  return [stepOf(step).signer, names.join(", ")].filter(Boolean).join(" · ")
}

async function findClearances(actor: Actor, f: ClearanceFilters, signers: Signers) {
  const { orgId } = actor
  const hr = isHr(actor)
  const signs = signsFor(signers, actor.employeeId)
  const [{ people, lists }, show, today, { timezone }] = await Promise.all([loadPeople(actor, seesAllWith(actor, signers), { ...f, status: "all" }), getDisplay(), todayOf(orgId), getOrgSettings(orgId)])
  const saved = await unscopedPrisma.clearance.findMany({
    where: { orgId, employeeId: { in: [...people.keys()] } },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    include: {
      steps: true,
      employee: { select: { designation: true, joinDate: true, status: true, department: { select: { name: true } }, manager: { select: { id: true, firstName: true, lastName: true } } } },
    },
  })
  const by = await userNames(orgId, saved.flatMap((c) => c.steps.map((s) => s.signedById)))
  const all = saved.map((c): ClearanceRow => {
    const { employee: e } = c
    const own = c.employeeId === actor.employeeId
    const who = { isHr: hr, isSelf: own, isManager: !!actor.employeeId && e.manager?.id === actor.employeeId, signs }
    const manager = e.manager && { id: e.manager.id, name: nameOf(e.manager) }
    const relieving = isoDay(c.relievingDate)
    const signed = signedOf(c.steps)
    const cleared = !!c.clearedAt
    const stepLine = (key: StepKey): StepLine => {
      const s = c.steps.find((x) => x.step === key)!
      const may = mayWork(key, who)
      return {
        key,
        signer: signerLine(key, signers, manager),
        signed: s.signedAt && { by: by(s.signedById), on: show.on(s.signedAt) },
        may,
        // Remarks can be about money or conduct: only for HR and the team that writes them
        items: itemsOf(s).map((i) => ({ ...i, on: i.date && show.day(i.date), remarks: may ? i.remarks : "" })),
        seen: s.updatedAt.toISOString(),
      }
    }
    return {
      id: c.id,
      person: people.get(c.employeeId)!,
      own,
      designation: e.designation,
      department: e.department?.name ?? null,
      manager,
      joined: e.joinDate && show.day(isoDay(e.joinDate)),
      relieving,
      relievingText: show.day(relieving),
      when: fromToday(relieving, today),
      overdue: isOverdue({ relieving, cleared }, today),
      signed,
      next: nextStep(signed),
      cleared,
      clearedOn: c.clearedAt && show.on(c.clearedAt),
      clearedDay: c.clearedAt && dayIn(timezone, c.clearedAt),
      left: e.status === "SEPARATED",
      steps: STEP_KEYS.map(stepLine),
    }
  })
  const designations = [...new Set(all.map((c) => c.designation).filter((d) => d !== null))].sort((a, b) => a.localeCompare(b))
  const boss = f.reportingTo ? await unscopedPrisma.employee.findFirst({ where: { id: f.reportingTo, orgId }, select: { id: true, firstName: true, lastName: true } }) : null
  return { all, rows: all.filter((c) => fitsClearance(c, f)).sort(inOrder), today, lists: { ...lists, designations, reportingTo: boss && { id: boss.id, name: nameOf(boss) } } }
}

/** `open`: a clearance from a notice, shown even when it is not on this page of the list. */
export async function clearancePage(actor: Actor, f: ClearanceFilters, signers: Signers, open?: string) {
  const { all, rows, today, lists } = await findClearances(actor, f, signers)
  const pages = Math.max(1, Math.ceil(rows.length / f.size))
  const page = Math.min(f.page, pages)
  return {
    lists,
    rows: rows.slice((page - 1) * f.size, page * f.size),
    opened: (open && all.find((c) => c.id === open)) || null,
    total: rows.length,
    page,
    pages,
    today,
    figures: {
      leaving: rows.filter((c) => c.relieving.slice(0, 7) === today.slice(0, 7)).length,
      open: rows.filter((c) => !c.cleared).length,
      cleared: rows.filter((c) => c.clearedDay?.slice(0, 4) === today.slice(0, 4)).length,
      overdue: rows.filter((c) => c.overdue).length,
    },
  }
}

export const CLEARANCE_HEAD = ["Name", "Employee ID", "Designation", "Department", "Relieving date", "Reporting to", "Clearance progress", "Sign-offs", "Pending with", ...STEPS.flatMap((s) => [s.title, `${s.title}: items`]), "Cleared on"]
export async function clearanceExport(actor: Actor, f: ClearanceFilters, signers: Signers) {
  const { rows } = await findClearances(actor, f, signers)
  const itemText = (i: StepLine["items"][number]) => `${i.name}: ${ITEM_STATUS[i.status]}${i.on ? ` (${i.on})` : ""}${i.remarks ? `, ${i.remarks}` : ""}`
  return rows.map((c) => [
    c.person.name, c.person.code, c.designation ?? "", c.department ?? "", c.relievingText, c.manager?.name ?? "", PROGRESS[progressOf(c.signed.length)], `${c.signed.length} of ${STEPS.length}`, c.next ? stepOf(c.next).team : "",
    ...c.steps.flatMap((s) => [s.signed ? `Signed by ${s.signed.by} on ${s.signed.on}` : "Pending", s.items.map(itemText).join("; ")]),
    c.clearedOn ?? "",
  ])
}

/* ---------------- Changes ---------------- */

type Leaving = { name: string; employeeId: string; managerId: string | null }
const notice = ({ orgId, orgSlug }: Actor, id: string) => ({ orgId, type: "hrdesk", link: `/${orgSlug}/hr-desk/clearance?open=${id}` })

async function relievingDay(orgId: string, day: string, joinDate: Date | null): Promise<Date> {
  const date = new Date(day)
  if (joinDate && date < joinDate) throw new UserError("The relieving date is before the joining date")
  if (Math.abs(date.getTime() - Date.parse(await todayOf(orgId))) > 366 * DAY_MS) throw new UserError("The relieving date must be within a year of today")
  return date
}

/** Tells the people who sign next. Without a manager or a chosen signer it is for HR. */
async function askNext(actor: Actor, id: string, step: StepKey, person: Leaving) {
  const n = { ...notice(actor, id), title: `Sign-off needed: ${stepOf(step).title}`, body: `${person.name} is leaving. Please check the items and sign off.` }
  let to: string[] = []
  if (step === "manager") {
    const manager = person.managerId && (await unscopedPrisma.employee.findFirst({ where: { id: person.managerId, orgId: actor.orgId, status: { not: "SEPARATED" } }, select: { id: true } }))
    if (manager) to = [manager.id]
  } else if (step !== "hr") to = (await loadSigners(actor.orgId))[step].map((s) => s.id)
  to = to.filter((e) => e !== person.employeeId)
  if (!to.length) return notifyHr({ ...n, exceptUserId: actor.userId })
  await Promise.all(to.filter((e) => e !== actor.employeeId).map((employeeId) => notifyEmployee({ ...n, employeeId })))
}

/** Starts the exit of a person. HR only; the action checks it. */
export async function startClearance(actor: Actor, employeeId: string, day: string): Promise<string> {
  const { orgId } = actor
  const person = await unscopedPrisma.employee.findFirst({ where: { id: employeeId, orgId }, select: { firstName: true, lastName: true, managerId: true, joinDate: true } })
  if (!person) throw new UserError("Choose the employee from the list")
  const name = nameOf(person)
  const relievingDate = await relievingDay(orgId, day, person.joinDate)
  const today = new Date(await todayOf(orgId))
  const id = await unscopedPrisma.$transaction(async (tx) => {
    // One at a time per person, so two HR people cannot start the same exit
    await tx.$queryRaw`SELECT "id" FROM "employees" WHERE "id" = ${employeeId} FOR UPDATE`
    // A finished exit of the past does not count: the person was hired again
    const there = await tx.clearance.findFirst({ where: { orgId, employeeId, OR: [{ clearedAt: null }, { relievingDate: { gte: today } }] }, select: { id: true } })
    if (there) throw new UserError(`The clearance of ${name} was already started`)
    const c = await tx.clearance.create({
      data: { orgId, employeeId, relievingDate, createdById: actor.userId, steps: { create: STEP_KEYS.map((step) => ({ orgId, step, items: newItems(step) })) } },
    })
    await audit(tx, actor, { action: AUDIT_ACTIONS.clearanceStarted, entity: "clearance", entityId: c.id, after: { employee: employeeId, relieving: day } })
    return c.id
  })
  if (employeeId !== actor.employeeId)
    await notifyEmployee({ ...notice(actor, id), employeeId, title: "Your exit clearance has started", body: `${STEPS.length} teams sign off before ${(await getDisplay()).day(day)}` })
  await askNext(actor, id, STEP_KEYS[0], { name, employeeId, managerId: person.managerId })
  return name
}

const withAll = { steps: true, employee: { select: { firstName: true, lastName: true, managerId: true, joinDate: true } } } satisfies Prisma.ClearanceInclude
type Whole = Prisma.ClearanceGetPayload<{ include: typeof withAll }>
const leaving = (c: Whole): Leaving => ({ name: nameOf(c.employee), employeeId: c.employeeId, managerId: c.employee.managerId })

/** Changes a clearance that stays locked until the change is saved: the sign-offs depend on each other. */
async function change<T>(actor: Actor, id: string, work: (tx: Prisma.TransactionClient, c: Whole) => Promise<T>): Promise<T> {
  return unscopedPrisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "clearances" WHERE "id" = ${id} FOR UPDATE`
    const c = await tx.clearance.findFirst({ where: { id, orgId: actor.orgId }, include: withAll })
    if (!c) throw new UserError(NOT_FOUND)
    if (c.employeeId === actor.employeeId) throw new UserError(OWN)
    return work(tx, c)
  })
}

/** Saves the items of one team, and signs when asked. Items can be filled in early, but the sign-offs keep their order. */
export async function saveStep(actor: Actor, id: string, step: StepKey, v: { items: Item[]; sign: boolean; seen: string }): Promise<string> {
  const [signers, today] = await Promise.all([loadSigners(actor.orgId), todayOf(actor.orgId)])
  const signs = signsFor(signers, actor.employeeId)
  const { person, next } = await change(actor, id, async (tx, c) => {
    const isManager = !!actor.employeeId && c.employee.managerId === actor.employeeId
    if (!mayWork(step, { isHr: isHr(actor), isSelf: false, isManager, signs })) {
      // The same answer for a clearance that does not exist and one this person has nothing to do with
      if (!signs.length && !isManager) throw new UserError(NOT_FOUND)
      throw new UserError(step === "hr" ? "Only HR can do this" : `Only ${stepOf(step).signer} or HR can do this`)
    }
    const row = c.steps.find((s) => s.step === step)!
    if (row.signedAt) throw new UserError("This step is already signed off. Reload the page.")
    if (row.updatedAt.toISOString() !== v.seen) throw new UserError(CHANGED)
    const items = checkItems(itemsOf(row), v.items, today)
    if (typeof items === "string") throw new UserError(items)
    const before = signedOf(c.steps)
    const open = openItems(items)
    if (v.sign) {
      const first = nextStep(before)!
      if (first !== step) throw new UserError(`${stepOf(first).title} has to be signed off first`)
      if (open) throw new UserError(`${open} ${open === 1 ? "item is" : "items are"} still pending. Choose Done or Not applicable.`)
    }
    const now = new Date()
    await tx.clearanceStep.update({ where: { id: row.id }, data: { items, ...(v.sign && { signedById: actor.userId, signedAt: now }) } })
    const after = nextStep(v.sign ? [...before, step] : before)
    if (!after) await tx.clearance.update({ where: { id }, data: { clearedAt: now } })
    // Never the remarks: they can be private
    await audit(tx, actor, { action: v.sign ? AUDIT_ACTIONS.clearanceSigned : AUDIT_ACTIONS.clearanceItemsSaved, entity: "clearance", entityId: id, after: { step, pending: open } })
    return { person: leaving(c), next: after }
  })
  if (!v.sign) return "Saved"
  if (next) await askNext(actor, id, next, person)
  else {
    await notifyHr({ ...notice(actor, id), exceptUserId: actor.userId, title: "Clearance complete", body: `${person.name}: all ${STEPS.length} sign-offs are there` })
    await notifyEmployee({ ...notice(actor, id), employeeId: person.employeeId, title: "Your exit clearance is complete", body: "Every team has signed off" })
  }
  return "Signed off"
}

/** Takes a sign-off back, for example when something was missed. HR only; the action checks it. */
export async function reopenStep(actor: Actor, id: string, step: StepKey) {
  const person = await change(actor, id, async (tx, c) => {
    const row = c.steps.find((s) => s.step === step)!
    if (!row.signedAt) throw new UserError("This step is not signed off. Reload the page.")
    await tx.clearanceStep.update({ where: { id: row.id }, data: { signedById: null, signedAt: null } })
    await tx.clearance.update({ where: { id }, data: { clearedAt: null } })
    await audit(tx, actor, { action: AUDIT_ACTIONS.clearanceReopened, entity: "clearance", entityId: id, before: { step, signedBy: row.signedById } })
    return leaving(c)
  })
  await askNext(actor, id, step, person)
}

/** HR only; the action checks it. */
export async function changeRelieving(actor: Actor, id: string, day: string) {
  const { employeeId } = await change(actor, id, async (tx, c) => {
    const before = isoDay(c.relievingDate)
    if (before === day) throw new UserError("Nothing was changed")
    await tx.clearance.update({ where: { id }, data: { relievingDate: await relievingDay(actor.orgId, day, c.employee.joinDate) } })
    await audit(tx, actor, { action: AUDIT_ACTIONS.clearanceDateChanged, entity: "clearance", entityId: id, before: { relieving: before }, after: { relieving: day } })
    return c
  })
  await notifyEmployee({ ...notice(actor, id), employeeId, title: "Your relieving date was changed", body: `It is now ${(await getDisplay()).day(day)}` })
}

/** For a person who stays after all. HR only; the action checks it. */
export async function removeClearance(actor: Actor, id: string) {
  await change(actor, id, async (tx, c) => {
    await tx.clearance.delete({ where: { id } })
    await audit(tx, actor, { action: AUDIT_ACTIONS.clearanceRemoved, entity: "clearance", entityId: id, before: { employee: c.employeeId, relieving: isoDay(c.relievingDate), signed: signedOf(c.steps).join(", ") } })
  })
}

/** Who signs for a team from now on. HR only; the action checks it. */
export async function setSigners(actor: Actor, step: ChosenStep, ids: string[]) {
  const { orgId, orgSlug } = actor
  const wanted = [...new Set(ids)]
  const found = await unscopedPrisma.employee.count({ where: { orgId, id: { in: wanted }, status: { not: "SEPARATED" }, user: { isActive: true } } })
  if (found !== wanted.length) throw new UserError("Choose people from the list who can sign in")
  const added = await unscopedPrisma.$transaction(async (tx) => {
    const before = (await tx.clearanceSigner.findMany({ where: { orgId, step }, select: { employeeId: true } })).map((s) => s.employeeId)
    await tx.clearanceSigner.deleteMany({ where: { orgId, step, employeeId: { notIn: wanted } } })
    await tx.clearanceSigner.createMany({ data: wanted.map((employeeId) => ({ orgId, step, employeeId })), skipDuplicates: true })
    await audit(tx, actor, { action: AUDIT_ACTIONS.clearanceSigners, entity: "clearance_signers", entityId: step, before: { people: before.join(", ") }, after: { people: wanted.join(", ") } })
    return wanted.filter((w) => !before.includes(w) && w !== actor.employeeId)
  })
  const { signer, title } = stepOf(step)
  for (const employeeId of added)
    await notifyEmployee({ orgId, employeeId, type: "hrdesk", link: `/${orgSlug}/hr-desk/clearance?pending=${step}`, title: `You now sign off for ${signer}`, body: `${title}, for everybody who leaves` })
}
