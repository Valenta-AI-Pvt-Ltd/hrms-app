import "server-only"
import type { Actor } from "@/lib/access"
import { contextFor, loadCalendar, type DayContext } from "@/lib/holidays"
import { DAY_MS, orgToday } from "@/lib/dates"
import { everyoneUnder } from "@/lib/it-assets"
import { readFilters, readPeriod, TYPES, type Asked, type Filters, type Period } from "@/lib/analytics/period"
import { getDisplay } from "@/lib/preferences"
import type { Display } from "@/lib/display"
import { hasPermission } from "@/lib/rbac"
import { getOrgSettings, type WorkspaceSettings } from "@/lib/settings"
import { unscopedPrisma } from "@/lib/prisma"

/*
 * Whose data an analytics page may use. Every figure, chart, list, file and forecast starts from Scope.people,
 * so nothing outside it can be counted. It is worked out from the session on each request; the filters of the
 * address can only make it smaller.
 */

/** The page answers this with "not found", as everywhere in the app. */
export class NotAllowed extends Error {}
export function need(actor: Actor, permission: string) {
  if (!hasPermission(actor.role, permission)) throw new NotAllowed(permission)
}
export const may = (actor: Actor, permission: string) => hasPermission(actor.role, permission)
/** Payroll analytics: Super Admins, and the HR Admins and HR Managers a Super Admin gave access to. The role is checked again on every visit. */
export const mayPayroll = (actor: Actor, settings: { payrollAccess: string[] }) =>
  may(actor, "analytics.payroll.view") || (["HR_ADMIN", "HR_MANAGER"].includes(actor.role) && settings.payrollAccess.includes(actor.userId))

const HR = ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"]
const FIELDS = {
  id: true, firstName: true, lastName: true, displayName: true, managerId: true, departmentId: true, locationId: true, employmentType: true, status: true, gender: true,
  joinDate: true, exitDate: true, shiftTimings: true, profile: { select: { resignationDate: true, lastWorkingDay: true } },
} as const
export type Person = Awaited<ReturnType<typeof loadPeople>>[number]
export const loadPeople = (orgId: string) => unscopedPrisma.employee.findMany({ where: { orgId }, select: FIELDS })

export const nameOf = (p: { firstName: string; lastName: string; displayName: string | null }) => p.displayName || `${p.firstName} ${p.lastName}`.trim()
export const ACTIVE = ["ACTIVE", "ON_LEAVE", "NOTICE_PERIOD"] // the same as Headcount on the Employees page
export const isActive = (p: { status: string }) => ACTIVE.includes(p.status)

export type Scope = {
  actor: Actor
  orgId: string
  company: boolean // false: only the people below a manager
  all: Person[] // everyone the viewer may see
  people: Person[] // the same after the filters, also people who left
  today: Date
  now: Date
  period: Period
  filters: Filters
  settings: WorkspaceSettings
  payroll: boolean // may open Payroll analytics
  show: Display
  departments: Map<string, string>
  locations: Map<string, string>
}

/** Who the viewer may see: HR everyone, a manager everyone below them, others nobody. */
export function peopleOf(actor: Actor, everyone: Person[]): { company: boolean; people: Person[] } {
  if (HR.includes(actor.role)) return { company: true, people: everyone }
  if (actor.role !== "MANAGER" || !actor.employeeId) return { company: false, people: [] }
  const below = everyoneUnder(everyone, actor.employeeId)
  return { company: false, people: everyone.filter((p) => below.has(p.id)) }
}

export async function loadScope(actor: Actor, asked: Asked, now = new Date()): Promise<Scope> {
  need(actor, "analytics.view")
  const { orgId } = actor
  const [everyone, settings, show, departments, locations] = await Promise.all([
    loadPeople(orgId), getOrgSettings(orgId), getDisplay(),
    unscopedPrisma.department.findMany({ where: { orgId }, select: { id: true, name: true } }),
    unscopedPrisma.location.findMany({ where: { orgId }, select: { id: true, name: true } }),
  ])
  const today = orgToday(settings.timezone, now)
  const filters = readFilters(asked)
  const { company, people: all } = peopleOf(actor, everyone)
  const below = filters.manager ? everyoneUnder(everyone, filters.manager) : null
  const people = all.filter((p) =>
    (!filters.department || (p.departmentId ?? "none") === filters.department) && (!filters.location || (p.locationId ?? "none") === filters.location) &&
    (!filters.type || p.employmentType === filters.type) && (!below || below.has(p.id)))
  return { actor, orgId, company, all, people, today, now, period: readPeriod(asked, today), filters, settings, payroll: mayPayroll(actor, settings), show, departments: new Map(departments.map((d) => [d.id, d.name])), locations: new Map(locations.map((l) => [l.id, l.name])) }
}

export const departmentOf = (s: Scope, p: { departmentId: string | null }) => s.departments.get(p.departmentId ?? "") ?? "Not recorded"
export const locationOf = (s: Scope, p: { locationId: string | null }) => s.locations.get(p.locationId ?? "") ?? "Not recorded"

/** Each person's calendar for a range, one per location. */
export async function calendars(s: Scope, from: Date, to: Date): Promise<(p: { locationId: string | null }) => DayContext> {
  const cal = await loadCalendar(s.orgId, from, to)
  const made = new Map<string | null, DayContext>()
  return (p) => { let c = made.get(p.locationId); if (!c) made.set(p.locationId, (c = contextFor(cal, p.locationId))); return c }
}
/** For `where`: everyone when nothing is filtered, so a company of thousands does not send thousands of ids. */
export const idsWhere = (s: Scope) => (s.company && s.people.length === s.all.length ? {} : { employeeId: { in: s.people.map((p) => p.id) } })

/** What the filter bar offers: only groups that have people the viewer may see. */
export function filterOptions(s: Scope) {
  const here = s.all.filter(isActive)
  const group = (key: "departmentId" | "locationId", names: Map<string, string>) =>
    [...new Set(here.map((p) => p[key] ?? "none"))].map((id) => ({ id, name: names.get(id) ?? "Not recorded" })).sort((a, b) => a.name.localeCompare(b.name))
  const byId = new Map(s.all.map((p) => [p.id, p]))
  const managers = [...new Set(here.map((p) => p.managerId))].flatMap((id) => { const m = id && byId.get(id); return m ? [{ id: m.id, name: nameOf(m) }] : [] }).sort((a, b) => a.name.localeCompare(b.name))
  const types = [...new Set(here.map((p) => p.employmentType))].map((id) => ({ id: id as string, name: TYPES[id] as string }))
  return { departments: group("departmentId", s.departments), locations: group("locationId", s.locations), managers, types }
}
export type FilterOptions = ReturnType<typeof filterOptions>

export const days = (from: Date, to: Date) => Array.from({ length: Math.max(0, Math.round((to.getTime() - from.getTime()) / DAY_MS) + 1) }, (_, i) => new Date(from.getTime() + i * DAY_MS))
