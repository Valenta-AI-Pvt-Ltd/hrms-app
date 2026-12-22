import "server-only"
import type { Prisma } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { audit, AUDIT_ACTIONS } from "@/lib/audit"
import { DAY_MS, isoDay } from "@/lib/dates"
import { UserError } from "@/lib/employee-edit"
import {
  ALLOCATION_STATUS, dayFrom, durationText, ENDING_SOON_DAYS, fitsAllocation, isCurrent, MAX_REGION, SERVICE_LINES, SERVICE_REGIONS, statusFrom,
  type AllocationFilters, type AllocationStatus,
} from "@/lib/general"
import { everyoneUnder } from "@/lib/it-assets"
import { notifyEmployee } from "@/lib/notify"
import { getDisplay } from "@/lib/preferences"
import { unscopedPrisma } from "@/lib/prisma"
import { isHr, loadPeople, todayOf, userNames, type PersonLine } from "@/server/it-assets"

/*
 * Allocation logs: who works on which service line and region, from when to when. HR keeps them for
 * everybody, a manager for the people under them; everybody sees their own. A new allocation ends the
 * one before it on the day before it starts, so a person is never on two at once.
 */

type Tx = Prisma.TransactionClient
const nameOf = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`.trim()
const plusDays = (day: string, n: number) => isoDay(new Date(Date.parse(day) + n * DAY_MS))

/** The people this person may add and change allocations for: HR everyone, a manager the people under them. */
async function editable(actor: Actor): Promise<{ all: boolean; ids: Set<string> }> {
  if (isHr(actor)) return { all: true, ids: new Set() }
  if (!actor.employeeId) return { all: false, ids: new Set() }
  const people = await unscopedPrisma.employee.findMany({ where: { orgId: actor.orgId }, select: { id: true, managerId: true } })
  return { all: false, ids: everyoneUnder(people, actor.employeeId) }
}
const mayEdit = (e: { all: boolean; ids: Set<string> }, employeeId: string) => e.all || e.ids.has(employeeId)

export type AllocationRow = {
  id: string
  person: PersonLine
  status: AllocationStatus
  start: string
  startText: string
  end: string | null
  endText: string // "Ongoing" without an end
  duration: string
  region: string
  line: string
  place: string | null
  draft: boolean
  current: boolean
  may: boolean // the signed-in person may change it
  added: string // "18 Dec 2026 by Hema Shah"
}

/** A person who can be chosen in the form, with what the form shows about them. */
export type AllocationPerson = {
  id: string
  name: string
  code: string
  department: string | null
  manager: string | null
  joined: string | null
  joinDay: string | null // yyyy-mm-dd, the earliest start
  line: string | null // from the profile
  region: string | null
  current: { status: AllocationStatus; start: string; line: string } | null
}

async function findAllocations(actor: Actor, f: AllocationFilters) {
  const { orgId } = actor
  const hr = isHr(actor)
  const [{ people, lists }, today, show, may] = await Promise.all([loadPeople(actor, hr, { ...f, status: "all" }), todayOf(orgId), getDisplay(), editable(actor)])
  const saved = await unscopedPrisma.allocation.findMany({
    where: { orgId, employeeId: { in: [...people.keys()] }, ...(hr ? {} : { OR: [{ draft: false }, { createdById: actor.userId }] }) },
    orderBy: [{ startDate: "desc" }, { id: "asc" }],
  })
  const by = await userNames(orgId, saved.map((a) => a.createdById))
  const all = saved.map((a): AllocationRow => {
    const p = people.get(a.employeeId)!
    const start = isoDay(a.startDate)
    const end = a.endDate && isoDay(a.endDate)
    return {
      id: a.id,
      person: p,
      status: a.status as AllocationStatus,
      start,
      startText: show.day(start),
      end,
      endText: end ? show.day(end) : "Ongoing",
      duration: durationText(start, end, today),
      region: a.serviceRegion,
      line: a.serviceLine,
      place: a.location,
      draft: a.draft,
      current: !a.draft && isCurrent({ start, end }, today),
      may: mayEdit(may, a.employeeId),
      added: `${show.on(a.createdAt)} by ${by(a.createdById)}`,
    }
  })
  const rows = all.filter((r) => fitsAllocation({ ...r.person, ...r }, f, today))
  return { all, rows, people, lists, today, may }
}

export async function allocationsPage(actor: Actor, f: AllocationFilters) {
  const { orgId } = actor
  const { rows, people, lists, today, may } = await findAllocations(actor, f)
  const pages = Math.max(1, Math.ceil(rows.length / f.size))
  const page = Math.min(f.page, pages)
  // The figures count the people in this view, by their current allocation
  const current = new Map<string, AllocationRow>()
  for (const r of rows) if (r.current && !current.has(r.person.id)) current.set(r.person.id, r)
  const now = [...current.values()]
  const shown = new Set(rows.map((r) => r.person.id))
  const looking = f.status.length || f.startFrom || f.startTo || f.endFrom || f.endTo || f.current !== "all" || f.region.length || f.line || f.place || f.q
  // Without column filters, the people in view who have no allocation now are on the bench too
  const free = looking ? 0 : [...people.values()].filter((p) => p.active && !current.has(p.id)).length

  const [team, profileLines, savedLines, regions, savedPlaces] = await Promise.all([
    unscopedPrisma.employee.findMany({
      where: { orgId, status: { not: "SEPARATED" }, ...(may.all ? {} : { id: { in: [...may.ids] } }) },
      select: {
        id: true, firstName: true, lastName: true, employeeCode: true, joinDate: true, serviceLine: true, serviceRegion: true,
        department: { select: { name: true } }, manager: { select: { firstName: true, lastName: true } },
        allocations: { where: { draft: false, startDate: { lte: new Date(today) }, OR: [{ endDate: null }, { endDate: { gte: new Date(today) } }] }, orderBy: { startDate: "desc" }, take: 1 },
      },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
      take: 2000,
    }),
    unscopedPrisma.employee.findMany({ where: { orgId, serviceLine: { not: null } }, select: { serviceLine: true }, distinct: ["serviceLine"] }),
    unscopedPrisma.allocation.findMany({ where: { orgId }, select: { serviceLine: true }, distinct: ["serviceLine"] }),
    knownRegions(orgId),
    unscopedPrisma.allocation.findMany({ where: { orgId, location: { not: null } }, select: { location: true }, distinct: ["location"] }),
  ])
  const show = await getDisplay()
  const lines = [...new Set([...SERVICE_LINES, ...profileLines.map((e) => e.serviceLine!.trim()), ...savedLines.map((a) => a.serviceLine)].filter(Boolean))].sort((a, b) => a.localeCompare(b))
  return {
    // Offices from the profiles, and any location typed on an allocation
    lists: { ...lists, lines, regions, places: [...new Set([...lists.locations, ...savedPlaces.map((a) => a.location!.trim())].filter(Boolean))].sort((a, b) => a.localeCompare(b)) },
    rows: rows.slice((page - 1) * f.size, page * f.size),
    total: rows.length,
    page,
    pages,
    canAdd: may.all || may.ids.size > 0,
    canImport: may.all,
    figures: {
      full: now.filter((r) => r.status === "full_time").length,
      part: now.filter((r) => r.status === "part_time").length,
      bench: now.filter((r) => r.status === "bench").length + free,
      ending: now.filter((r) => r.end && r.end >= today && Date.parse(r.end) - Date.parse(today) <= ENDING_SOON_DAYS * DAY_MS).length,
      people: shown.size,
    },
    choices: team.map((e): AllocationPerson => {
      const c = e.allocations[0]
      return {
        id: e.id,
        name: nameOf(e),
        code: e.employeeCode,
        department: e.department?.name ?? null,
        manager: e.manager && nameOf(e.manager),
        joined: e.joinDate && show.day(isoDay(e.joinDate)), joinDay: e.joinDate && isoDay(e.joinDate),
        line: e.serviceLine,
        region: e.serviceRegion,
        current: c ? { status: c.status as AllocationStatus, start: show.day(isoDay(c.startDate)), line: c.serviceLine } : null,
      }
    }),
  }
}

export const ALLOCATION_HEAD = ["Employee", "Employee ID", "Status", "Start date", "End date", "Duration", "Service region", "Service line", "Location", "Draft", "Added"]
export async function allocationsExport(actor: Actor, f: AllocationFilters) {
  const { rows } = await findAllocations(actor, f)
  return rows.map((r) => [r.person.name, r.person.code, ALLOCATION_STATUS[r.status], r.start, r.end ?? "", r.duration, r.region, r.line, r.place ?? "", r.draft ? "Yes" : "No", r.added])
}

/** How many allocations this person can see, for the tab. */
export async function allocationCount(actor: Actor): Promise<number> {
  const { orgId, employeeId } = actor
  if (isHr(actor)) return unscopedPrisma.allocation.count({ where: { orgId } })
  const people = await unscopedPrisma.employee.findMany({ where: { orgId }, select: { id: true, managerId: true } })
  const mine = employeeId ? [employeeId, ...everyoneUnder(people, employeeId)] : []
  return unscopedPrisma.allocation.count({ where: { orgId, employeeId: { in: mine }, OR: [{ draft: false }, { createdById: actor.userId }] } })
}

/* ---------------- Changes ---------------- */

export type AllocationInput = {
  employeeId: string
  status: AllocationStatus
  region: string
  line: string
  place: string
  start: string // "2027-01-01"
  end: string // empty: ongoing
  draft: boolean
}

type Saved = Prisma.AllocationGetPayload<object>

/**
 * Gives back what allocation `id` changed in the person's other allocations, before it is removed, moved or made a draft:
 * the one it ended early gets its old end date again, and the rest of one it was put inside joins it again
 * (unless that rest was changed since). The end never runs into an allocation that starts later.
 */
async function undoCuts(tx: Tx, actor: Actor, id: string) {
  const { orgId } = actor
  const [cut, rests] = await Promise.all([
    tx.allocation.findMany({ where: { orgId, cutById: id } }),
    tx.allocation.findMany({ where: { orgId, splitById: id } }),
  ])
  const day = (d: Date | null) => (d ? isoDay(d) : null)
  const gone = new Set<string>()
  for (const o of cut) {
    for (const r of rests) {
      const same = r.employeeId === o.employeeId && r.status === o.status && r.serviceRegion === o.serviceRegion && r.serviceLine === o.serviceLine &&
        r.location === o.location && day(r.endDate) === day(o.endBeforeCut) && !r.cutById && !r.draft
      if (same) { await tx.allocation.delete({ where: { id: r.id } }); gone.add(r.id) }
    }
    let end = day(o.endBeforeCut)
    const next = await tx.allocation.findFirst({
      where: { orgId, employeeId: o.employeeId, draft: false, id: { notIn: [o.id, id, ...gone] }, startDate: { gt: o.startDate } },
      orderBy: { startDate: "asc" }, select: { startDate: true },
    })
    if (next && (!end || end >= isoDay(next.startDate))) end = plusDays(isoDay(next.startDate), -1)
    await tx.allocation.update({ where: { id: o.id }, data: { endDate: end ? new Date(end) : null, cutById: null, endBeforeCut: null, changedById: actor.userId } })
  }
  // A rest that was changed since stays as it is
  await tx.allocation.updateMany({ where: { orgId, splitById: id }, data: { splitById: null } })
}

/**
 * Puts one allocation in place. The one before it that is still running is ended on the day before; when the new
 * one lies inside it, the rest of it goes on again the day after the new one ends. One that starts on or after the new
 * one (and before its end) is refused, so nothing is lost by mistake. Returns what changed, for the message.
 */
async function place(tx: Tx, actor: Actor, v: AllocationInput, id: string | null): Promise<{ id: string; ended: { name: string; on: string; again: string | null } | null }> {
  const { orgId } = actor
  if (!v.region.trim() || v.region.length > MAX_REGION || v.region.includes(",")) throw new UserError("Choose the service region")
  if (v.end && v.end < v.start) throw new UserError("The end date cannot be before the start date")
  // One change at a time per person
  await tx.$queryRaw`SELECT "id" FROM "employees" WHERE "id" = ${v.employeeId} AND "orgId" = ${orgId} FOR UPDATE`
  const person = await tx.employee.findFirst({ where: { id: v.employeeId, orgId }, select: { firstName: true, lastName: true, joinDate: true } })
  if (!person) throw new UserError("Choose the employee from the list")
  if (person.joinDate && v.start < isoDay(person.joinDate)) throw new UserError(`${nameOf(person)} joined on ${(await getDisplay()).day(isoDay(person.joinDate))}. The start date cannot be before that.`)
  // A change starts from how things were before this allocation: what it cut is given back, then cut again below
  if (id) await undoCuts(tx, actor, id)
  let ended: { name: string; on: string; again: string | null } | null = null
  let before: Saved[] = []
  const show = await getDisplay()
  if (!v.draft) {
    const others = await tx.allocation.findMany({ where: { orgId, employeeId: v.employeeId, draft: false, ...(id ? { id: { not: id } } : {}) }, orderBy: { startDate: "asc" } })
    const later = others.find((o) => isoDay(o.startDate) >= v.start && (!v.end || isoDay(o.startDate) <= v.end))
    if (later) throw new UserError(`${nameOf(person)} already has an allocation from ${show.day(isoDay(later.startDate))}. Change that one, or start this one after it.`)
    before = others.filter((o) => isoDay(o.startDate) < v.start && (!o.endDate || isoDay(o.endDate) >= v.start))
  }
  const data = {
    status: v.status, serviceRegion: v.region, serviceLine: v.line, location: v.place || null,
    startDate: new Date(v.start), endDate: v.end ? new Date(v.end) : null, draft: v.draft,
  }
  const saved = id
    ? await tx.allocation.update({ where: { id }, data: { ...data, changedById: actor.userId } })
    : await tx.allocation.create({ data: { ...data, orgId, employeeId: v.employeeId, createdById: actor.userId } })
  for (const o of before) {
    const on = plusDays(v.start, -1)
    const oldEnd = o.endDate ? isoDay(o.endDate) : null
    await tx.allocation.update({ where: { id: o.id }, data: { endDate: new Date(on), cutById: saved.id, endBeforeCut: o.endDate, changedById: actor.userId } })
    // The new one lies inside it: the rest of it goes on after the new one ends
    let again: string | null = null
    if (v.end && (!oldEnd || oldEnd > v.end)) {
      again = plusDays(v.end, 1)
      await tx.allocation.create({
        data: {
          orgId, employeeId: o.employeeId, status: o.status, serviceRegion: o.serviceRegion, serviceLine: o.serviceLine, location: o.location,
          startDate: new Date(again), endDate: o.endDate, splitById: saved.id, createdById: actor.userId,
        },
      })
    }
    ended = { name: nameOf(person), on: show.day(on), again: again && show.day(again) }
  }
  await audit(tx, actor, { action: AUDIT_ACTIONS.allocationSaved, entity: "allocation", entityId: saved.id, after: { employee: v.employeeId, ...v } })
  return { id: saved.id, ended }
}

/** Adds an allocation, or changes one when `id` is given. */
export async function saveAllocation(actor: Actor, v: AllocationInput, id?: string): Promise<string> {
  const may = await editable(actor)
  if (id) {
    const old = await unscopedPrisma.allocation.findFirst({ where: { id, orgId: actor.orgId }, select: { employeeId: true, draft: true, createdById: true } })
    if (!old || !mayEdit(may, old.employeeId) || (old.draft && old.createdById !== actor.userId && !may.all)) throw new UserError("This allocation was not found. Reload the page.")
    v = { ...v, employeeId: old.employeeId } // the person of an allocation stays
  }
  if (!mayEdit(may, v.employeeId)) throw new UserError(isHr(actor) ? "Choose the employee from the list" : "You can add allocations only for people who report to you")
  const { ended } = await unscopedPrisma.$transaction((tx) => place(tx, actor, v, id ?? null))
  if (!v.draft && v.employeeId !== actor.employeeId) {
    await notifyEmployee({
      orgId: actor.orgId, employeeId: v.employeeId, type: "general", link: `/${actor.orgSlug}/general?showing=me`,
      title: "Your allocation was updated", body: `${ALLOCATION_STATUS[v.status]} · ${v.line} · ${v.region}, from ${(await getDisplay()).day(v.start)}`,
    }).catch((e) => console.error("[allocations] the person was not told", e))
  }
  if (v.draft) return "Draft saved. It is not counted until you save it as an allocation."
  if (ended?.again) return `Allocation saved. The one before now ends on ${ended.on} and goes on again from ${ended.again}, so they do not overlap.`
  return ended ? `Allocation saved. The one before now ends on ${ended.on}, so they do not overlap.` : "Allocation saved"
}

export async function removeAllocation(actor: Actor, id: string) {
  const may = await editable(actor)
  await unscopedPrisma.$transaction(async (tx) => {
    const a = await tx.allocation.findFirst({ where: { id, orgId: actor.orgId } })
    if (!a || !mayEdit(may, a.employeeId)) throw new UserError("This allocation was already removed")
    // One change at a time per person, then give back what this allocation cut short
    await tx.$queryRaw`SELECT "id" FROM "employees" WHERE "id" = ${a.employeeId} AND "orgId" = ${actor.orgId} FOR UPDATE`
    await undoCuts(tx, actor, id)
    await tx.allocation.delete({ where: { id } })
    await audit(tx, actor, { action: AUDIT_ACTIONS.allocationRemoved, entity: "allocation", entityId: id, before: { employee: a.employeeId, line: a.serviceLine, start: isoDay(a.startDate) } })
  })
}

/* ---------------- Import ---------------- */

export type ImportRow = Record<string, string> // the columns of the file, named in lower case without spaces
export type ImportResult = { added: number; errors: { row: number; message: string }[] }
const cell = (r: ImportRow, ...names: string[]) => names.map((n) => r[n]).find((v) => v !== undefined && v.trim() !== "")?.trim() ?? ""

/** Allocations from a file, HR only. Each person's rows are put in place oldest first; a wrong row is skipped and reported. */
/** The usual regions, plus any region already used on a profile or an allocation of this company. */
async function knownRegions(orgId: string): Promise<string[]> {
  const [onProfiles, onAllocations] = await Promise.all([
    unscopedPrisma.employee.findMany({ where: { orgId, serviceRegion: { not: null } }, select: { serviceRegion: true }, distinct: ["serviceRegion"] }),
    unscopedPrisma.allocation.findMany({ where: { orgId }, select: { serviceRegion: true }, distinct: ["serviceRegion"] }),
  ])
  const all = [...SERVICE_REGIONS, ...onProfiles.map((e) => e.serviceRegion!.trim()), ...onAllocations.map((a) => a.serviceRegion.trim())]
  // One spelling per region, the first one seen; no commas, as the filter is a comma list
  const seen = new Map<string, string>()
  for (const r of all) if (r && !r.includes(",") && r.length <= MAX_REGION && !seen.has(r.toLowerCase())) seen.set(r.toLowerCase(), r)
  return [...seen.values()]
}

export async function importAllocations(actor: Actor, rows: ImportRow[]): Promise<ImportResult> {
  if (!isHr(actor)) throw new UserError("Only HR can import allocations")
  const people = await unscopedPrisma.employee.findMany({ where: { orgId: actor.orgId }, select: { id: true, employeeCode: true, user: { select: { email: true } } } })
  const byRef = new Map<string, string>()
  for (const p of people) {
    byRef.set(p.employeeCode.toLowerCase(), p.id)
    byRef.set(p.user.email.toLowerCase(), p.id)
  }
  const regions = await knownRegions(actor.orgId)
  const errors: ImportResult["errors"] = []
  const ready: { row: number; v: AllocationInput }[] = []
  rows.forEach((r, i) => {
    const row = i + 2 // the first line of the file is the header
    const ref = cell(r, "employeeid", "employee", "employeecode", "email")
    // "2004 - Sonu Goyal" as Zoho writes it
    const employeeId = byRef.get(ref.toLowerCase()) ?? byRef.get(ref.split(/\s+-\s+/)[0]?.toLowerCase() ?? "")
    const status = statusFrom(cell(r, "status", "allocationstatus"))
    const regionText = cell(r, "serviceregion", "region")
    // A region already in use keeps its spelling; a new one is taken as written
    const region = regionText && regionText.length <= MAX_REGION && !regionText.includes(",") ? (regions.find((s) => s.toLowerCase() === regionText.toLowerCase()) ?? regionText) : null
    const line = cell(r, "serviceline", "line")
    const start = dayFrom(cell(r, "startdate", "start", "from"))
    const endText = cell(r, "enddate", "end", "to")
    const end = endText ? dayFrom(endText) : ""
    const problem = !employeeId ? `Employee "${ref}" not found` : !status ? "Status must be Full time, Part time or Bench" : !region ? (regionText ? `Service region "${regionText}" is too long or has a comma` : "Service region is empty") : !line ? "Service line is empty" : line.length > 80 ? "Service line is longer than 80 characters" : !start ? "Start date is missing or not a date" : end === null ? "End date is not a date" : null
    if (problem) errors.push({ row, message: problem })
    else ready.push({ row, v: { employeeId: employeeId!, status: status!, region: region!, line, place: cell(r, "location").slice(0, 80), start: start!, end: end ?? "", draft: false } })
  })
  ready.sort((a, b) => a.v.start.localeCompare(b.v.start) || a.row - b.row)
  let added = 0
  for (const { row, v } of ready) {
    try {
      await unscopedPrisma.$transaction((tx) => place(tx, actor, v, null))
      added++
    } catch (e) {
      errors.push({ row, message: e instanceof UserError ? e.message : "Could not be saved" })
    }
  }
  if (added) await audit(unscopedPrisma, actor, { action: AUDIT_ACTIONS.allocationsImported, entity: "allocation", entityId: actor.orgId, after: { added } })
  return { added, errors: errors.sort((a, b) => a.row - b.row) }
}
