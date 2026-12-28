"use server"

import { z } from "zod"
import { revalidatePath } from "next/cache"
import type { Prisma, Role } from "@prisma/client"
import { unscopedPrisma } from "@/lib/prisma"
import { requireActor, type Actor } from "@/lib/access"
import { audit, AUDIT_ACTIONS } from "@/lib/audit"
import { getOrgSettings, updateOrgSettings } from "@/lib/settings"
import { orgYear } from "@/lib/dates"

const ROLES: Role[] = ["SUPER_ADMIN", "HR_ADMIN"]
const MAX_PASTE = 100

/** A leave request that includes a holiday date, listed so HR can adjust the balance by hand. */
export type AffectedRequest = {
  id: string
  employeeId: string
  employee: string
  leaveType: string
  from: string
  to: string
  days: number
  status: string
  holiday: string
}

export type HolidayResult =
  | { ok: true; message: string; affected?: AffectedRequest[]; skipped?: string[] }
  | { ok: false; message: string }

class UserError extends Error {}

function failure(e: unknown): HolidayResult {
  if (e instanceof UserError) return { ok: false, message: e.message }
  if (e instanceof Error && ["Not signed in", "Not allowed", "Not found"].includes(e.message))
    return { ok: false, message: "You do not have permission to do this" }
  if ((e as { code?: string })?.code === "P2002")
    return { ok: false, message: "There is already a holiday on that date for that location" }
  console.error("[holidays]", e)
  return { ok: false, message: "Something went wrong. Please try again." }
}

type Tx = Prisma.TransactionClient
type NewHoliday = { date: Date; name: string; locationId: string | null }

const isoDay = (d: Date) => d.toISOString().slice(0, 10)

// Midnight UTC of a calendar date; accepts YYYY-MM-DD or DD/MM/YYYY (also with - or .)
function parseDay(s: string): Date | null {
  let y: number, m: number, d: number
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s)
  if (isoMatch) [y, m, d] = [Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3])]
  else if (dmy) [d, m, y] = [Number(dmy[1]), Number(dmy[2]), Number(dmy[3])]
  else return null
  const date = new Date(Date.UTC(y, m - 1, d))
  // Rejects 31/02 and the like, which Date would roll over into the next month
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null
  return date
}

const name = z.string().trim().min(1, "Enter a name").max(80)
const id = z.string().min(1).max(100)

async function allowedYears(orgId: string) {
  const { timezone } = await getOrgSettings(orgId)
  const y = orgYear(timezone)
  return { min: y - 1, max: y + 2 }
}

/** Runs under the workspace lock, re-checking inside it that the actor is still an active admin. */
async function locked<T>(actor: Actor, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return unscopedPrisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${actor.orgId}))`
      const me = await tx.user.findFirst({
        where: { id: actor.userId, orgId: actor.orgId },
        select: { role: true, isActive: true },
      })
      if (!me || !me.isActive || !ROLES.includes(me.role)) throw new UserError("You do not have permission to do this")
      return fn(tx)
    },
    { timeout: 15000 }
  )
}

async function checkLocation(tx: Tx, orgId: string, locationId: string | null) {
  if (!locationId) return
  const loc = await tx.location.findFirst({ where: { id: locationId, orgId }, select: { id: true } })
  if (!loc) throw new UserError("Location not found")
}

/**
 * Inserts holidays, skipping any date that already has one for the same location (or for
 * everyone). Postgres does not treat two empty locations as equal in the unique index, so
 * workspace-wide duplicates are checked here, under the lock.
 */
async function insertHolidays(tx: Tx, actor: Actor, items: NewHoliday[]) {
  const existing = await tx.holiday.findMany({
    where: { orgId: actor.orgId, date: { in: items.map((i) => i.date) } },
    select: { date: true, locationId: true },
  })
  const taken = new Set(existing.map((h) => `${isoDay(h.date)}|${h.locationId ?? ""}`))
  const added: NewHoliday[] = []
  const skipped: string[] = []
  for (const h of items) {
    const key = `${isoDay(h.date)}|${h.locationId ?? ""}`
    if (taken.has(key)) {
      skipped.push(`${isoDay(h.date)} ${h.name}`)
      continue
    }
    taken.add(key)
    const created = await tx.holiday.create({ data: { ...h, orgId: actor.orgId } })
    await audit(tx, actor, {
      action: AUDIT_ACTIONS.holidayCreated,
      entity: "holiday",
      entityId: created.id,
      after: { date: isoDay(h.date), name: h.name, locationId: h.locationId },
    })
    added.push(h)
  }
  return { added, skipped }
}

/**
 * Leave already requested or approved that includes one of these holidays. Nothing is
 * recalculated: the list is shown to HR, who can adjust balances by hand. Holidays on a weekend
 * day change nothing, so they are left out.
 */
async function affectedRequests(orgId: string, holidays: NewHoliday[]): Promise<AffectedRequest[]> {
  const { weekendDays } = await getOrgSettings(orgId)
  const relevant = holidays.filter((h) => !weekendDays.includes(h.date.getUTCDay()))
  if (relevant.length === 0) return []
  const found = new Map<string, AffectedRequest>()
  for (const h of relevant) {
    const rows = await unscopedPrisma.leaveRequest.findMany({
      where: {
        orgId,
        status: { in: ["PENDING", "APPROVED", "AUTO_APPROVED"] },
        fromDate: { lte: h.date },
        toDate: { gte: h.date },
        ...(h.locationId ? { employee: { locationId: h.locationId } } : {}),
      },
      select: {
        id: true, fromDate: true, toDate: true, days: true, status: true, employeeId: true,
        leaveType: { select: { name: true } },
        employee: { select: { firstName: true, lastName: true, displayName: true } },
      },
      take: 200,
    })
    for (const r of rows) {
      if (found.has(r.id)) continue
      found.set(r.id, {
        id: r.id,
        employeeId: r.employeeId,
        employee: r.employee.displayName || `${r.employee.firstName} ${r.employee.lastName}`.trim(),
        leaveType: r.leaveType.name,
        from: isoDay(r.fromDate),
        to: isoDay(r.toDate),
        days: r.days,
        status: r.status,
        holiday: `${h.name} (${isoDay(h.date)})`,
      })
    }
  }
  return [...found.values()].sort((a, b) => a.from.localeCompare(b.from))
}

function refresh(orgSlug: string) {
  revalidatePath(`/${orgSlug}/settings/holidays`)
  revalidatePath(`/${orgSlug}`, "layout")
}

function summary(added: number, skipped: string[], affected: AffectedRequest[]) {
  let m = `${added} holiday${added === 1 ? "" : "s"} added.`
  if (skipped.length > 0) m += ` ${skipped.length} skipped because the date already has one.`
  if (affected.length > 0)
    m += ` ${affected.length} leave request${affected.length === 1 ? " includes" : "s include"} a new holiday. Balances were not changed.`
  return m
}

const oneInput = z.object({
  date: z.string(),
  name,
  locationId: id.nullable(),
})

export async function addHoliday(orgSlug: string, input: z.input<typeof oneInput>): Promise<HolidayResult> {
  try {
    const actor = await requireActor(orgSlug, ROLES)
    const p = oneInput.safeParse(input)
    if (!p.success) throw new UserError(p.error.issues[0]?.message ?? "Check the form")
    const date = parseDay(p.data.date.trim())
    if (!date) throw new UserError("Enter a valid date")
    const years = await allowedYears(actor.orgId)
    if (date.getUTCFullYear() < years.min || date.getUTCFullYear() > years.max)
      throw new UserError(`Holidays can be added for ${years.min} to ${years.max}`)

    const item = { date, name: p.data.name, locationId: p.data.locationId }
    const { added, skipped } = await locked(actor, async (tx) => {
      await checkLocation(tx, actor.orgId, item.locationId)
      return insertHolidays(tx, actor, [item])
    })
    if (added.length === 0) throw new UserError("There is already a holiday on that date for that location")
    const affected = await affectedRequests(actor.orgId, added)
    refresh(orgSlug)
    return { ok: true, message: summary(added.length, skipped, affected), affected }
  } catch (e) {
    return failure(e)
  }
}

/**
 * Adds a pasted list, one holiday per line: a date (YYYY-MM-DD or DD/MM/YYYY), then the name,
 * separated by a comma, tab or spaces. Lines that cannot be read are reported, nothing is
 * added until every line reads.
 */
export async function addHolidayList(
  orgSlug: string,
  input: { text: string; locationId: string | null }
): Promise<HolidayResult> {
  try {
    const actor = await requireActor(orgSlug, ROLES)
    const text = String(input?.text ?? "").slice(0, 20000)
    const locationId = input?.locationId ? id.parse(input.locationId) : null
    const years = await allowedYears(actor.orgId)

    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
    if (lines.length === 0) throw new UserError("Paste at least one line")
    if (lines.length > MAX_PASTE) throw new UserError(`Paste at most ${MAX_PASTE} lines at a time`)

    const items: NewHoliday[] = []
    const bad: string[] = []
    lines.forEach((line, i) => {
      const m = /^(\S+?)[,\t ]+(.+)$/.exec(line)
      const date = m ? parseDay(m[1].replace(/,$/, "")) : null
      const n = m ? name.safeParse(m[2].replace(/^[,\t ]+/, "")) : null
      if (!date || !n?.success || date.getUTCFullYear() < years.min || date.getUTCFullYear() > years.max) {
        bad.push(`line ${i + 1}`)
        return
      }
      items.push({ date, name: n.data, locationId })
    })
    if (bad.length > 0)
      throw new UserError(
        `Could not read ${bad.slice(0, 5).join(", ")}${bad.length > 5 ? " and more" : ""}. ` +
          `Use one line per holiday: a date (YYYY-MM-DD or DD/MM/YYYY from ${years.min} to ${years.max}) then the name.`
      )

    const { added, skipped } = await locked(actor, async (tx) => {
      await checkLocation(tx, actor.orgId, locationId)
      return insertHolidays(tx, actor, items)
    })
    const affected = await affectedRequests(actor.orgId, added)
    refresh(orgSlug)
    return { ok: true, message: summary(added.length, skipped, affected), affected, skipped }
  } catch (e) {
    return failure(e)
  }
}

const MAX_IMPORT = 500
const importRow = z.object({ date: z.string(), name: z.string(), location: z.string().optional().default("") })
const importInput = z.array(importRow).max(MAX_IMPORT)

/**
 * Adds holidays parsed from an uploaded spreadsheet (CSV). Each row is a date, a name and an
 * optional location name; a blank location (or "everyone"/"all") means the whole workspace.
 * Location names are matched to this org's locations. Nothing is added unless every row reads.
 */
export async function importHolidays(orgSlug: string, rows: z.input<typeof importInput>): Promise<HolidayResult> {
  try {
    const actor = await requireActor(orgSlug, ROLES)
    const parsed = importInput.safeParse(rows)
    if (!parsed.success) throw new UserError("Could not read the file")
    const data = parsed.data.filter((r) => String(r.date ?? "").trim() || String(r.name ?? "").trim())
    if (data.length === 0) throw new UserError("The file has no holiday rows")
    const years = await allowedYears(actor.orgId)

    // Map location names to ids once, case-insensitive. Blank / "everyone" / "all" = workspace-wide.
    const locations = await unscopedPrisma.location.findMany({ where: { orgId: actor.orgId }, select: { id: true, name: true } })
    const byName = new Map(locations.map((l) => [l.name.trim().toLowerCase(), l.id]))

    const items: NewHoliday[] = []
    const bad: string[] = []
    data.forEach((r, i) => {
      const date = parseDay(String(r.date).trim())
      const nm = name.safeParse(String(r.name).trim())
      const loc = String(r.location ?? "").trim().toLowerCase()
      const locationId = !loc || loc === "everyone" || loc === "all" ? null : byName.get(loc) ?? "MISSING"
      if (!date || !nm.success || date.getUTCFullYear() < years.min || date.getUTCFullYear() > years.max || locationId === "MISSING") {
        bad.push(`row ${i + 1}`)
        return
      }
      items.push({ date, name: nm.data, locationId })
    })
    if (bad.length > 0)
      throw new UserError(
        `Could not read ${bad.slice(0, 5).join(", ")}${bad.length > 5 ? " and more" : ""}. ` +
          `Each row needs a date (YYYY-MM-DD or DD/MM/YYYY, ${years.min} to ${years.max}) and a name; ` +
          `a location, if given, must match one of your locations.`
      )

    const { added, skipped } = await locked(actor, async (tx) => insertHolidays(tx, actor, items))
    const affected = await affectedRequests(actor.orgId, added)
    refresh(orgSlug)
    return { ok: true, message: summary(added.length, skipped, affected), affected, skipped }
  } catch (e) {
    return failure(e)
  }
}

/**
 * Copies one year's holidays to the next on the same day and month. Festivals that follow
 * the lunar calendar move every year, so the page asks HR to check the dates afterwards.
 */
export async function copyHolidaysForward(orgSlug: string, fromYear: number): Promise<HolidayResult> {
  try {
    const actor = await requireActor(orgSlug, ROLES)
    const y = z.number().int().parse(fromYear)
    const years = await allowedYears(actor.orgId)
    if (y + 1 < years.min || y + 1 > years.max) throw new UserError(`Holidays can be added for ${years.min} to ${years.max}`)

    const { added, skipped } = await locked(actor, async (tx) => {
      const source = await tx.holiday.findMany({
        where: { orgId: actor.orgId, date: { gte: new Date(Date.UTC(y, 0, 1)), lte: new Date(Date.UTC(y, 11, 31)) } },
        orderBy: { date: "asc" },
      })
      if (source.length === 0) throw new UserError(`There are no holidays in ${y} to copy`)
      const items: NewHoliday[] = []
      const leapSkips: string[] = []
      for (const h of source) {
        const m = h.date.getUTCMonth(), d = h.date.getUTCDate()
        const next = new Date(Date.UTC(y + 1, m, d))
        if (next.getUTCMonth() !== m) { leapSkips.push(`${isoDay(h.date)} ${h.name}`); continue } // 29 February
        items.push({ date: next, name: h.name, locationId: h.locationId })
      }
      const r = await insertHolidays(tx, actor, items)
      return { added: r.added, skipped: [...r.skipped, ...leapSkips] }
    })
    const affected = await affectedRequests(actor.orgId, added)
    refresh(orgSlug)
    return {
      ok: true,
      message: summary(added.length, skipped, affected) + ` Check festival dates for ${y + 1}: many move every year.`,
      affected,
      skipped,
    }
  } catch (e) {
    return failure(e)
  }
}

/** Removes a holiday. Leave that already counted around it is listed, not recalculated. */
export async function deleteHoliday(orgSlug: string, holidayId: string): Promise<HolidayResult> {
  try {
    const actor = await requireActor(orgSlug, ROLES)
    const hid = id.parse(holidayId)
    const removed = await locked(actor, async (tx) => {
      const h = await tx.holiday.findFirst({ where: { id: hid, orgId: actor.orgId } })
      if (!h) throw new UserError("Holiday not found")
      await tx.holiday.delete({ where: { id: h.id } })
      await audit(tx, actor, {
        action: AUDIT_ACTIONS.holidayDeleted,
        entity: "holiday",
        entityId: h.id,
        before: { date: isoDay(h.date), name: h.name, locationId: h.locationId },
      })
      return h
    })
    const affected = await affectedRequests(actor.orgId, [removed])
    refresh(orgSlug)
    let message = `${removed.name} removed.`
    if (affected.length > 0)
      message += ` ${affected.length} leave request${affected.length === 1 ? " was" : "s were"} counted without this date. Balances were not changed.`
    return { ok: true, message, affected }
  } catch (e) {
    return failure(e)
  }
}

/** Saves the workspace's weekend days. Requests already made keep the days they were given. */
export async function setWeekendDays(orgSlug: string, days: number[]): Promise<HolidayResult> {
  try {
    const actor = await requireActor(orgSlug, ROLES)
    const r = await updateOrgSettings(actor, { weekendDays: days })
    if (!r.ok) throw new UserError(r.message === "Not allowed" ? "You do not have permission to do this" : r.message)
    refresh(orgSlug)
    revalidatePath(`/${orgSlug}/leave`)
    revalidatePath(`/${orgSlug}/attendance`)
    revalidatePath(`/${orgSlug}/timesheets`)
    return { ok: true, message: "Weekend saved. It applies to leave requested from now on." }
  } catch (e) {
    return failure(e)
  }
}
