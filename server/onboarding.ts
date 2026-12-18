import "server-only"
import type { Actor } from "@/lib/access"
import { audit, AUDIT_ACTIONS } from "@/lib/audit"
import { UserError } from "@/lib/employee-edit"
import { dayIn } from "@/lib/hr-desk"
import { notifyEmployee } from "@/lib/notify"
import { doneItems, fitsOnboarding, ITEMS, KEYS, MAX_NOTE, mayTick, percent, progressOf, type ItemKey, type OnboardingFilters, type Progress } from "@/lib/onboarding"
import { getDisplay } from "@/lib/preferences"
import { unscopedPrisma } from "@/lib/prisma"
import { isHr, loadPeople, type PersonLine } from "@/server/it-assets"
import { isAbove } from "@/server/reporting-line"

export type ChecklistRow = {
  id: string
  person: PersonLine
  added: string
  done: ItemKey[]
  may: ItemKey[] // the items the signed-in person may change
  changedBy: { name: string; code: string | null } | null
  changed: string | null
  note: string | null
  version: string // when it last changed; the edit form sends it back
}

async function findChecklists(actor: Actor, f: OnboardingFilters) {
  const { orgId } = actor
  const hr = isHr(actor)
  const [{ people, lists }, show] = await Promise.all([loadPeople(actor, hr, { ...f, status: "all" }), getDisplay()])
  const saved = await unscopedPrisma.onboardingChecklist.findMany({ where: { orgId, employeeId: { in: [...people.keys()] } }, orderBy: [{ createdAt: "desc" }, { id: "asc" }] })
  const users = await unscopedPrisma.user.findMany({
    where: { orgId, id: { in: [...new Set(saved.map((c) => c.changedById).filter((x) => x !== null))] } },
    select: { id: true, name: true, email: true, employee: { select: { employeeCode: true } } },
  })
  const by = new Map(users.map((u) => [u.id, { name: u.name ?? u.email, code: u.employee?.employeeCode ?? null }]))
  const found: ChecklistRow[] = []
  for (const c of saved) {
    const isSelf = c.employeeId === actor.employeeId
    const row: ChecklistRow = {
      id: c.id,
      person: people.get(c.employeeId)!,
      added: show.on(c.createdAt),
      done: doneItems(c.done),
      // Whoever is in this list and is not the person or seen by HR reports to the signed-in user
      may: mayTick({ isHr: hr, isSelf, isAbove: !hr && !isSelf }),
      changedBy: c.changedById ? (by.get(c.changedById) ?? { name: "Unknown", code: null }) : null,
      changed: c.changedAt && show.on(c.changedAt),
      note: c.note,
      version: versionOf(c),
    }
    if (fitsOnboarding({ ...row, addedDay: dayIn(show.timeZone, c.createdAt), changedDay: c.changedAt && dayIn(show.timeZone, c.changedAt) }, f)) found.push(row)
  }
  return { lists, found, rows: f.progress ? found.filter((r) => progressOf(r.done) === f.progress) : found }
}

export async function onboardingPage(actor: Actor, f: OnboardingFilters) {
  const { lists, found, rows } = await findChecklists(actor, f)
  const pages = Math.max(1, Math.ceil(rows.length / f.size))
  const page = Math.min(f.page, pages)
  const complete = found.filter((r) => progressOf(r.done) === "complete").length
  const ticked = found.reduce((n, r) => n + r.done.length, 0)
  const all = found.length * KEYS.length
  const counts: Record<Progress | "all", number> = { all: found.length, complete, pending: found.length - complete }
  return { lists, rows: rows.slice((page - 1) * f.size, page * f.size), total: rows.length, page, pages, counts, open: all - ticked, average: percent(ticked, all) }
}

export const ONBOARDING_HEAD = ["Employee", "Employee ID", "Added time", "Progress", ...ITEMS.map((i) => i.label), "Comment", "Modified by", "Modified time"]
export async function onboardingExport(actor: Actor, f: OnboardingFilters) {
  const { rows } = await findChecklists(actor, f)
  return rows.map((r) => [
    r.person.name, r.person.code, r.added, `${percent(r.done.length, KEYS.length)}%`, ...KEYS.map((k) => (r.done.includes(k) ? "Yes" : "No")), r.note ?? "", r.changedBy?.name ?? "", r.changed ?? "",
  ])
}

/* ---------------- Changes ---------------- */

/** Starts the checklist of a new joiner with every item open. HR only; the action checks it. */
export async function addJoiner(actor: Actor, employeeId: string): Promise<string> {
  const { orgId, orgSlug } = actor
  const person = await unscopedPrisma.employee.findFirst({ where: { id: employeeId, orgId }, select: { firstName: true, lastName: true, managerId: true, status: true } })
  if (!person) throw new UserError("Choose the employee from the list")
  const name = `${person.firstName} ${person.lastName}`.trim()
  if (person.status === "SEPARATED") throw new UserError(`${name} has left the company`)
  await unscopedPrisma.$transaction(async (tx) => {
    // skipDuplicates: two HR people adding the same person at the same moment
    const { count } = await tx.onboardingChecklist.createMany({ data: [{ orgId, employeeId, createdById: actor.userId }], skipDuplicates: true })
    if (!count) throw new UserError(`${name} already has an onboarding checklist`)
    await audit(tx, actor, { action: AUDIT_ACTIONS.onboardingStarted, entity: "onboarding", entityId: employeeId })
  })
  const notice = { orgId, type: "hrdesk", link: `/${orgSlug}/hr-desk/onboarding` }
  if (employeeId !== actor.employeeId) await notifyEmployee({ ...notice, employeeId, title: "Your onboarding checklist is ready", body: `${KEYS.length} items to complete` })
  if (person.managerId && person.managerId !== actor.employeeId)
    await notifyEmployee({ ...notice, employeeId: person.managerId, title: `${name} is joining your team`, body: "Two onboarding items are for you: the introductory call and the first-week goals" })
  return name
}

const versionOf = (c: { changedAt: Date | null; createdAt: Date }) => (c.changedAt ?? c.createdAt).toISOString()

/**
 * Saves the whole checklist at once: the ticked items and the comment. HR and the new joiner may
 * change every item, the managers above their two; all of them may write the comment. `version` is
 * what the form was opened with, so a change someone else made meanwhile is never overwritten.
 */
export async function saveChecklist(actor: Actor, id: string, edit: { done: ItemKey[]; note: string; version: string }) {
  const { orgId } = actor
  const c = await unscopedPrisma.onboardingChecklist.findFirst({ where: { id, orgId }, select: { employeeId: true } })
  const who = { isHr: isHr(actor), isSelf: c?.employeeId === actor.employeeId, isAbove: false }
  if (c && !who.isHr && !who.isSelf) who.isAbove = await isAbove(actor, c.employeeId)
  const may = mayTick(who)
  // The same answer for a checklist that does not exist and one this person may not see
  if (!c || !may.length) throw new UserError("This checklist was not found. Reload the page.")
  const note = edit.note.trim().slice(0, MAX_NOTE) || null
  return unscopedPrisma.$transaction(async (tx) => {
    // One change at a time per checklist
    await tx.$queryRaw`SELECT "id" FROM "onboarding_checklists" WHERE "id" = ${id} FOR UPDATE`
    const now = await tx.onboardingChecklist.findUnique({ where: { id }, select: { done: true, note: true, changedAt: true, createdAt: true } })
    if (!now) throw new UserError("This checklist was removed. Reload the page.")
    if (versionOf(now) !== edit.version) throw new UserError("Someone changed this checklist a moment ago. Close the form, reload the page and edit it again.")
    const before = doneItems(now.done)
    const changed = KEYS.filter((k) => before.includes(k) !== edit.done.includes(k))
    const notMine = changed.find((k) => !may.includes(k))
    if (notMine) throw new UserError(`Only HR or the new joiner can change "${ITEMS.find((i) => i.key === notMine)!.label}"`)
    const noteChanged = note !== now.note
    if (!changed.length && !noteChanged) return false
    await tx.onboardingChecklist.update({
      where: { id },
      data: { done: KEYS.filter((k) => edit.done.includes(k)), note, changedById: actor.userId, changedAt: new Date() },
    })
    await audit(tx, actor, {
      action: AUDIT_ACTIONS.onboardingChanged,
      entity: "onboarding",
      entityId: c.employeeId,
      before: { ...Object.fromEntries(changed.map((k) => [k, before.includes(k)])), ...(noteChanged ? { comment: now.note ?? "" } : {}) },
      after: { ...Object.fromEntries(changed.map((k) => [k, edit.done.includes(k)])), ...(noteChanged ? { comment: note ?? "" } : {}) },
    })
    return true
  })
}

/** For a person who was added by mistake. HR only; the action checks it. */
export async function removeChecklist(actor: Actor, id: string) {
  await unscopedPrisma.$transaction(async (tx) => {
    const c = await tx.onboardingChecklist.findFirst({ where: { id, orgId: actor.orgId } })
    const { count } = await tx.onboardingChecklist.deleteMany({ where: { id, orgId: actor.orgId } })
    if (!c || !count) throw new UserError("This checklist was already removed")
    await audit(tx, actor, { action: AUDIT_ACTIONS.onboardingRemoved, entity: "onboarding", entityId: c.employeeId, before: { done: c.done.join(", ") } })
  })
}
