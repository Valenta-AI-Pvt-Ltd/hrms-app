import "server-only"
import type { Actor } from "@/lib/access"
import { audit, AUDIT_ACTIONS } from "@/lib/audit"
import { isoDay } from "@/lib/dates"
import { UserError } from "@/lib/employee-edit"
import {
  CLEARANCE_STATE, dayFrom, fitsExit, MAX_ANSWER, MAX_REASON_OTHER, reasonFromCell, reasonText, REJOIN, rejoinFrom, rejoinShare,
  type ClearanceState, type ExitFilters, type Reason, type Rejoin,
} from "@/lib/general"
import { dayIn } from "@/lib/hr-desk"
import { everyoneUnder } from "@/lib/it-assets"
import { notifyEmployee, notifyHr } from "@/lib/notify"
import { getDisplay } from "@/lib/preferences"
import { unscopedPrisma } from "@/lib/prisma"
import { getOrgSettings } from "@/lib/settings"
import type { ImportResult, ImportRow } from "@/server/allocations"
import { changeRelieving, startClearance } from "@/server/clearance"
import { isHr, loadPeople, todayOf, type PersonLine } from "@/server/it-assets"

/*
 * Exit interviews: what a person who leaves says about it. The person fills in their own, or HR does
 * it for them. Submitting it starts their clearance in HR Desk, with the separation date as the
 * relieving date. A draft is seen only by the one who wrote it and HR, and starts nothing.
 */

const nameOf = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`.trim()

export type ExitRow = {
  id: string
  person: PersonLine
  separation: string
  separationText: string
  reason: Reason
  reasonOther: string // what "other" means; empty for the other reasons
  rejoin: Rejoin | null
  liked: string
  shared: string
  clearance: ClearanceState
  clearanceId: string | null
  draft: boolean
  by: { name: string; code: string | null }
  added: string
  changedBy: { name: string; code: string | null } | null
  changed: string | null
  may: boolean // may change it
  mayRemove: boolean
  version: string
}

/** Who the person writing an interview can choose: HR everybody still here; anybody else only themselves. */
export type ExitPerson = { id: string; name: string; code: string; department: string | null; manager: string | null; joined: string | null; joinDay: string | null; line: string | null }

async function names(orgId: string, ids: (string | null)[]) {
  const users = await unscopedPrisma.user.findMany({
    where: { orgId, id: { in: [...new Set(ids.filter((x) => x !== null))] } },
    select: { id: true, name: true, email: true, employee: { select: { employeeCode: true } } },
  })
  const by = new Map(users.map((u) => [u.id, { name: u.name ?? u.email, code: u.employee?.employeeCode ?? null }]))
  return (id: string) => by.get(id) ?? { name: "Unknown", code: null }
}

async function findExits(actor: Actor, f: ExitFilters) {
  const { orgId } = actor
  const hr = isHr(actor)
  const [{ people, lists }, show, { timezone }] = await Promise.all([loadPeople(actor, hr, { ...f, status: "all" }), getDisplay(), getOrgSettings(orgId)])
  const saved = await unscopedPrisma.exitInterview.findMany({
    where: { orgId, employeeId: { in: [...people.keys()] }, ...(hr ? {} : { OR: [{ draft: false }, { createdById: actor.userId }] }) },
    orderBy: [{ separationDate: "desc" }, { id: "asc" }],
  })
  const clearances = await unscopedPrisma.clearance.findMany({
    where: { orgId, OR: [{ id: { in: saved.map((s) => s.clearanceId).filter((x) => x !== null) } }, { employeeId: { in: saved.map((s) => s.employeeId) } }] },
    select: { id: true, employeeId: true, clearedAt: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  })
  const by = await names(orgId, saved.flatMap((s) => [s.createdById, s.changedById]))
  // A rehired person's interview from an earlier stay is history: it is not this stay's interview and links no clearance of this stay
  const joined = new Map((await unscopedPrisma.employee.findMany({ where: { orgId, id: { in: saved.map((s) => s.employeeId) } }, select: { id: true, joinDate: true } })).map((p) => [p.id, p.joinDate]))
  const thisStay = (s: { employeeId: string; separationDate: Date }) => {
    const j = joined.get(s.employeeId)
    return !j || s.separationDate >= j
  }
  const currentIds = new Set(saved.filter(thisStay).map((s) => s.id))
  const all = saved.map((s): ExitRow => {
    const j = joined.get(s.employeeId)
    const c = clearances.find((x) => x.id === s.clearanceId) ??
      (s.draft || !thisStay(s) ? undefined : clearances.find((x) => x.employeeId === s.employeeId && x.createdAt >= s.createdAt && (!j || x.createdAt >= j)))
    const separation = isoDay(s.separationDate)
    const own = s.employeeId === actor.employeeId
    return {
      id: s.id,
      person: people.get(s.employeeId)!,
      separation,
      separationText: show.day(separation),
      reason: s.reason as Reason,
      reasonOther: s.reasonOther ?? "",
      rejoin: (s.wouldRejoin as Rejoin | null) ?? null,
      liked: s.likedMost ?? "",
      shared: s.toShare ?? "",
      clearance: !c ? "none" : c.clearedAt ? "cleared" : "open",
      clearanceId: c?.id ?? null,
      draft: s.draft,
      by: by(s.createdById),
      added: show.on(s.createdAt),
      changedBy: s.changedById ? by(s.changedById) : null,
      changed: s.changedById ? show.on(s.updatedAt) : null,
      // HR always; the person (or whoever wrote it) while it is a draft
      may: hr || (s.draft && (own || s.createdById === actor.userId)),
      mayRemove: hr || (s.draft && s.createdById === actor.userId),
      version: s.updatedAt.toISOString(),
    }
  })
  const rows = all.filter((r) =>
    fitsExit({ ...r.person, ...r, addedDay: dayIn(timezone, saved.find((s) => s.id === r.id)!.createdAt), changedDay: r.changedBy ? dayIn(timezone, saved.find((s) => s.id === r.id)!.updatedAt) : null }, f)
  )
  return { all, rows, people, lists, currentIds }
}

export async function exitsPage(actor: Actor, f: ExitFilters) {
  const { orgId } = actor
  const hr = isHr(actor)
  const [{ all, rows, people, lists, currentIds }, today, show] = await Promise.all([findExits(actor, f), todayOf(orgId), getDisplay()])
  const pages = Math.max(1, Math.ceil(rows.length / f.size))
  const page = Math.min(f.page, pages)
  const sent = rows.filter((r) => !r.draft)
  const month = today.slice(0, 7)
  // People in view who are serving notice and have no interview yet
  const done = new Set(all.filter((r) => !r.draft && currentIds.has(r.id)).map((r) => r.person.id))
  const resigned = await unscopedPrisma.employee.findMany({ where: { orgId, id: { in: [...people.keys()] }, status: "NOTICE_PERIOD" }, select: { id: true } })
  const choices = await unscopedPrisma.employee.findMany({
    where: { orgId, status: { not: "SEPARATED" }, ...(hr ? {} : { id: actor.employeeId ?? "" }) },
    select: { id: true, firstName: true, lastName: true, employeeCode: true, joinDate: true, serviceLine: true, department: { select: { name: true } }, manager: { select: { firstName: true, lastName: true } } },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    take: 2000,
  })
  return {
    lists,
    rows: rows.slice((page - 1) * f.size, page * f.size),
    total: rows.length,
    page,
    pages,
    monthName: show.day(`${month}-01`, { month: "long" }),
    figures: {
      thisMonth: sent.filter((r) => r.separation.startsWith(month)).length,
      pending: resigned.filter((p) => !done.has(p.id)).length,
      rejoin: rejoinShare(sent.map((r) => r.rejoin)),
      open: sent.filter((r) => r.clearance === "open").length,
    },
    choices: choices.map((e): ExitPerson => ({
      id: e.id, name: nameOf(e), code: e.employeeCode, department: e.department?.name ?? null, manager: e.manager && nameOf(e.manager),
      joined: e.joinDate && show.day(isoDay(e.joinDate)), joinDay: e.joinDate && isoDay(e.joinDate), line: e.serviceLine,
    })),
    canImport: hr,
  }
}

export const EXIT_HEAD = ["Employee", "Employee ID", "Separation date", "Reason for leaving", "Would work here again", "Liked most", "Anything to share", "Clearance", "Draft", "Added by", "Added time", "Modified by", "Modified time"]
export async function exitsExport(actor: Actor, f: ExitFilters) {
  const { rows } = await findExits(actor, f)
  return rows.map((r) => [
    r.person.name, r.person.code, r.separation, reasonText(r.reason, r.reasonOther), r.rejoin ? REJOIN[r.rejoin] : "", r.liked, r.shared, CLEARANCE_STATE[r.clearance], r.draft ? "Yes" : "No",
    r.by.name, r.added, r.changedBy?.name ?? "", r.changed ?? "",
  ])
}

export async function exitCount(actor: Actor): Promise<number> {
  const { orgId, employeeId } = actor
  if (isHr(actor)) return unscopedPrisma.exitInterview.count({ where: { orgId } })
  const people = await unscopedPrisma.employee.findMany({ where: { orgId }, select: { id: true, managerId: true } })
  const mine = employeeId ? [employeeId, ...everyoneUnder(people, employeeId)] : []
  return unscopedPrisma.exitInterview.count({ where: { orgId, employeeId: { in: mine }, OR: [{ draft: false }, { createdById: actor.userId }] } })
}

/* ---------------- Changes ---------------- */

export type ExitInput = { employeeId: string; separation: string; reason: Reason; reasonOther: string; rejoin: Rejoin | null; liked: string; shared: string; draft: boolean; version: string }

/**
 * Saves an interview. Submitted (not a draft), it starts the clearance of the person; one that is
 * running already is kept and linked. Returns the message for the person.
 */
export async function saveExit(actor: Actor, v: ExitInput, id?: string): Promise<string> {
  const { orgId, orgSlug } = actor
  const hr = isHr(actor)
  const text = (t: string) => t.trim().slice(0, MAX_ANSWER) || null
  const { saved, person, submittedNow, moved } = await unscopedPrisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "employees" WHERE "id" = ${v.employeeId} AND "orgId" = ${orgId} FOR UPDATE`
    const person = await tx.employee.findFirst({ where: { id: v.employeeId, orgId }, select: { firstName: true, lastName: true, joinDate: true, managerId: true, status: true } })
    if (!person || (!hr && v.employeeId !== actor.employeeId)) throw new UserError(hr ? "Choose the employee from the list" : "You can fill in only your own exit interview")
    if (person.joinDate && v.separation < isoDay(person.joinDate)) throw new UserError("The separation date is before the joining date")
    const other = v.reason === "other" ? v.reasonOther.trim().slice(0, MAX_REASON_OTHER) : ""
    if (v.reason === "other" && !other && !v.draft) throw new UserError("Write the reason for leaving under Other")
    // Submitting starts the clearance, so a person submits their own only while serving notice; HR starts it for anyone
    if (!hr && !v.draft && person.status !== "NOTICE_PERIOD")
      throw new UserError("You can submit your exit interview once you are serving your notice period. Save it as a draft for now, or ask HR.")
    const data = { separationDate: new Date(v.separation), reason: v.reason, reasonOther: other || null, wouldRejoin: v.rejoin, likedMost: text(v.liked), toShare: text(v.shared), draft: v.draft }
    let saved
    let wasDraft = true
    let moved: { clearanceId: string; from: string } | null = null
    if (id) {
      const old = await tx.exitInterview.findFirst({ where: { id, orgId } })
      if (!old || old.employeeId !== v.employeeId) throw new UserError("This exit interview was not found. Reload the page.")
      if (!hr && !(old.draft && (old.employeeId === actor.employeeId || old.createdById === actor.userId))) throw new UserError("Only HR can change an exit interview after it was submitted")
      if (old.updatedAt.toISOString() !== v.version) throw new UserError("Someone changed this exit interview a moment ago. Close the form, reload the page and open it again.")
      if (!old.draft && v.draft) throw new UserError("A submitted exit interview cannot go back to being a draft")
      wasDraft = old.draft
      if (!old.draft && old.clearanceId && isoDay(old.separationDate) !== v.separation) moved = { clearanceId: old.clearanceId, from: isoDay(old.separationDate) }
      saved = await tx.exitInterview.update({ where: { id }, data: { ...data, changedById: actor.userId } })
    } else {
      // One interview per stay: a new one only after the last one's separation date is behind a new joining date
      const last = await tx.exitInterview.findFirst({ where: { orgId, employeeId: v.employeeId }, orderBy: { createdAt: "desc" } })
      const sameStay = last && !(person.joinDate && last.separationDate < person.joinDate)
      if (sameStay && last.draft && !hr && last.createdById !== actor.userId) {
        // A draft HR started is not shown to the person: their own interview takes its place
        saved = await tx.exitInterview.update({ where: { id: last.id }, data: { ...data, createdById: actor.userId, changedById: null } })
      } else if (sameStay) {
        throw new UserError(`${nameOf(person)} already has ${last.draft ? "a draft" : "an"} exit interview. Open it from the list to change it.`)
      } else {
        saved = await tx.exitInterview.create({ data: { ...data, orgId, employeeId: v.employeeId, createdById: actor.userId } })
      }
    }
    await audit(tx, actor, { action: AUDIT_ACTIONS.exitInterviewSaved, entity: "exit_interview", entityId: saved.id, after: { employee: v.employeeId, separation: v.separation, reason: v.reason, draft: v.draft } })
    return { saved, person, submittedNow: !v.draft && wasDraft, moved }
  })
  const name = nameOf(person)
  if (v.draft) return "Draft saved. Nothing starts until you submit it."

  // The clearance starts only when an interview is submitted. Changing one that was submitted (or imported) starts nothing,
  // but a new separation date moves the relieving date of its clearance while that is still running.
  if (!submittedNow) {
    if (!moved) return "Exit interview saved"
    const c = await unscopedPrisma.clearance.findFirst({ where: { id: moved.clearanceId, orgId }, select: { clearedAt: true } })
    if (!c || c.clearedAt) return "Exit interview saved. Its clearance is already done, so the relieving date there was not changed."
    try {
      await changeRelieving(actor, moved.clearanceId, v.separation)
      return `Exit interview saved. The relieving date in the clearance is now ${(await getDisplay()).day(v.separation)}.`
    } catch (e) {
      if (!(e instanceof UserError)) throw e
      return `Exit interview saved, but the relieving date in the clearance was not changed: ${e.message}. HR can change it in HR Desk › Clearance.`
    }
  }
  let said: string

  try {
    await startClearance(actor, v.employeeId, v.separation)
    said = `Exit interview submitted. The clearance of ${name} has started in HR Desk › Clearance, with relieving date ${(await getDisplay()).day(v.separation)}.`
  } catch (e) {
    if (!(e instanceof UserError)) throw e
    said = /already started/.test(e.message)
      ? `Exit interview submitted. The clearance of ${name} was already running, so it was linked.`
      : `Exit interview submitted, but the clearance could not be started: ${e.message}. HR can start it in HR Desk › Clearance.`
  }
  const running = await unscopedPrisma.clearance.findFirst({ where: { orgId, employeeId: v.employeeId, clearedAt: null }, orderBy: { createdAt: "desc" }, select: { id: true } })
  const clearanceId = running?.id ?? null
  if (clearanceId) await unscopedPrisma.exitInterview.update({ where: { id: saved.id }, data: { clearanceId } })
  // HR hears about an interview the person filled in; the manager about anyone on their team
  const notice = { orgId, type: "general", link: `/${orgSlug}/general/exit-interviews`, title: `Exit interview: ${name}`, body: `${reasonText(v.reason, v.reasonOther.trim())}. Separation date ${(await getDisplay()).day(v.separation)}.` }
  try {
    if (!hr) await notifyHr({ ...notice, exceptUserId: actor.userId })
    if (person.managerId && person.managerId !== actor.employeeId) await notifyEmployee({ ...notice, employeeId: person.managerId })
  } catch (e) {
    console.error("[exit] nobody was told", e)
  }
  return said
}

export async function removeExit(actor: Actor, id: string) {
  await unscopedPrisma.$transaction(async (tx) => {
    const e = await tx.exitInterview.findFirst({ where: { id, orgId: actor.orgId } })
    if (!e || !(isHr(actor) || (e.draft && e.createdById === actor.userId))) throw new UserError("This exit interview was already removed")
    await tx.exitInterview.delete({ where: { id } })
    await audit(tx, actor, { action: AUDIT_ACTIONS.exitInterviewRemoved, entity: "exit_interview", entityId: id, before: { employee: e.employeeId, separation: isoDay(e.separationDate) } })
  })
}

/** Past interviews from a file, HR only. They are history: no clearance is started for them. */
export async function importExits(actor: Actor, rows: ImportRow[]): Promise<ImportResult> {
  if (!isHr(actor)) throw new UserError("Only HR can import exit interviews")
  const { orgId } = actor
  const people = await unscopedPrisma.employee.findMany({ where: { orgId }, select: { id: true, employeeCode: true, joinDate: true, user: { select: { email: true } } } })
  const byRef = new Map<string, (typeof people)[number]>()
  for (const p of people) {
    byRef.set(p.employeeCode.toLowerCase(), p)
    byRef.set(p.user.email.toLowerCase(), p)
  }
  const cell = (r: ImportRow, ...n: string[]) => n.map((k) => r[k]).find((x) => x !== undefined && x.trim() !== "")?.trim() ?? ""
  const errors: ImportResult["errors"] = []
  let added = 0
  for (const [i, r] of rows.entries()) {
    const row = i + 2
    const ref = cell(r, "employeeid", "employee", "employeecode", "email")
    const p = byRef.get(ref.toLowerCase()) ?? byRef.get(ref.split(/\s+-\s+/)[0]?.toLowerCase() ?? "")
    const separation = dayFrom(cell(r, "separationdate", "dateofleaving", "relievingdate", "lastworkingday"))
    const reason = reasonFromCell(cell(r, "reasonforleaving", "reason"))
    const rejoinText = cell(r, "wouldyouworkforthisorganisationagain", "wouldyouworkforthisorganizationagain", "wouldrejoin", "rejoin", "wouldworkhereagain")
    const rejoin = rejoinText ? rejoinFrom(rejoinText) : null
    const problem = !p ? `Employee "${ref}" not found` : !separation ? "Separation date is missing or not a date" : !reason ? "Reason for leaving is empty" : rejoinText && !rejoin ? "Would work here again must be Yes, No or Maybe" : null
    if (problem) {
      errors.push({ row, message: problem })
      continue
    }
    const there = await unscopedPrisma.exitInterview.findFirst({ where: { orgId, employeeId: p!.id, separationDate: new Date(separation!) }, select: { id: true } })
    if (there) {
      errors.push({ row, message: "This person already has an exit interview with this separation date" })
      continue
    }
    await unscopedPrisma.exitInterview.create({
      data: {
        orgId, employeeId: p!.id, separationDate: new Date(separation!), reason: reason!.reason, reasonOther: reason!.other, wouldRejoin: rejoin,
        likedMost: cell(r, "whatdidyoulikemostabouttheorganisation", "whatdidyoulikemostabouttheorganization", "likedmost").slice(0, MAX_ANSWER) || null,
        toShare: cell(r, "anythingelseyouwouldliketosharewithus", "anythingtoshare", "anythingelse").slice(0, MAX_ANSWER) || null,
        createdById: actor.userId,
      },
    })
    added++
  }
  if (added) await audit(unscopedPrisma, actor, { action: AUDIT_ACTIONS.exitInterviewsImported, entity: "exit_interview", entityId: orgId, after: { added } })
  return { added, errors }
}
