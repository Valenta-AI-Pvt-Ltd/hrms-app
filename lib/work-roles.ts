// Several roles at one company, for example two years as a developer and then a manager. Used by the
// work experience of a profile (dates as "YYYY-MM-DD") and of the candidate form (dates as "YYYY-MM").
// Pure, no database access, so the forms, the server and the tests agree.
import { parseDay } from "@/lib/employee-edit"

/** One role. An empty to date means the person is still in it. */
export type WorkRole = { jobTitle: string | null; fromDate: string | null; toDate: string | null; description: string | null }
export type DateFormat = "day" | "month"

export const MAX_ROLES = 15
export const ROLE_TITLE_MAX = 120
export const ROLE_DESCRIPTION_MAX = 2000

type Parsed<T> = { ok: true; value: T } | { ok: false; message: string }

const validDate = (v: string, format: DateFormat): boolean => {
  if (format === "day") {
    const d = parseDay(v)
    return d.ok && !!d.day
  }
  const m = /^(\d{4})-(\d{2})$/.exec(v)
  return !!m && Number(m[1]) >= 1900 && Number(m[1]) <= 2100 && Number(m[2]) >= 1 && Number(m[2]) <= 12
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "")

/**
 * Roles in the order of a career: the earliest first, roles without a start date last. Two roles
 * that start together keep the order they were given in.
 */
export function sortRoles(roles: WorkRole[]): WorkRole[] {
  return roles
    .map((r, i) => ({ r, i }))
    .sort((a, b) => {
      const [x, y] = [a.r.fromDate, b.r.fromDate]
      if (x && y && x !== y) return x < y ? -1 : 1
      if (!x !== !y) return x ? -1 : 1
      return a.i - b.i
    })
    .map(({ r }) => r)
}

/**
 * Checks the roles the form sent: a list of { jobTitle, fromDate, toDate, description }. Roles left
 * completely empty are dropped. Returns them sorted, with empty values as null.
 */
export function parseRoles(raw: unknown, format: DateFormat): Parsed<WorkRole[]> {
  if (raw === null || raw === undefined || raw === "") return { ok: true, value: [] }
  if (!Array.isArray(raw)) return { ok: false, message: "Roles could not be read" }
  const roles: WorkRole[] = []
  for (const item of raw) {
    const o = item && typeof item === "object" ? (item as Record<string, unknown>) : {}
    const [jobTitle, fromDate, toDate, description] = [str(o.jobTitle), str(o.fromDate), str(o.toDate), str(o.description)]
    if (!jobTitle && !fromDate && !toDate && !description) continue
    const n = roles.length + 1
    if (!jobTitle) return { ok: false, message: `Role ${n}: enter the job title` }
    if (jobTitle.length > ROLE_TITLE_MAX) return { ok: false, message: `Role ${n}: the job title can be up to ${ROLE_TITLE_MAX} characters` }
    if (description.length > ROLE_DESCRIPTION_MAX) return { ok: false, message: `Role ${n}: the description can be up to ${ROLE_DESCRIPTION_MAX} characters` }
    if (fromDate && !validDate(fromDate, format)) return { ok: false, message: `Role ${n}: the from date is not a valid date` }
    if (toDate && !validDate(toDate, format)) return { ok: false, message: `Role ${n}: the to date is not a valid date` }
    if (fromDate && toDate && toDate < fromDate) return { ok: false, message: `Role ${n}: the to date cannot be before the from date` }
    roles.push({ jobTitle, fromDate: fromDate || null, toDate: toDate || null, description: description || null })
  }
  if (roles.length > MAX_ROLES) return { ok: false, message: `At most ${MAX_ROLES} roles at one company` }
  return { ok: true, value: sortRoles(roles) }
}

/** Roles as they are stored, read leniently: anything that is not a role is left out. */
export function readRoles(v: unknown): WorkRole[] {
  const raw = typeof v === "string" ? safeJson(v) : v
  if (!Array.isArray(raw)) return []
  return raw.flatMap((o) =>
    o && typeof o === "object"
      ? [{ jobTitle: str(o.jobTitle) || null, fromDate: str(o.fromDate) || null, toDate: str(o.toDate) || null, description: str(o.description) || null }]
      : []
  )
}

function safeJson(s: string): unknown {
  try {
    return JSON.parse(s)
  } catch {
    return null
  }
}

/**
 * Roles as one text, the same for the same roles whatever order the database keeps the keys in, so
 * comparing two texts tells whether the roles changed. Empty text: no roles.
 */
export const rolesText = (roles: WorkRole[]): string =>
  roles.length ? JSON.stringify(roles.map((r) => ({ jobTitle: r.jobTitle, fromDate: r.fromDate, toDate: r.toDate, description: r.description }))) : ""

/**
 * What the company entry shows when only one line fits: the latest job title, the first start and
 * the last end. The end is empty while a started role has no end date, meaning "until now".
 */
export function rolesSummary(roles: WorkRole[]): { jobTitle: string | null; fromDate: string | null; toDate: string | null; current: boolean } {
  if (!roles.length) return { jobTitle: null, fromDate: null, toDate: null, current: false }
  const sorted = sortRoles(roles)
  const current = sorted.some((r) => r.fromDate && !r.toDate)
  const froms = sorted.map((r) => r.fromDate).filter((d): d is string => !!d)
  const tos = sorted.map((r) => r.toDate).filter((d): d is string => !!d)
  const latest = [...sorted].reverse().find((r) => r.fromDate && !r.toDate) ?? sorted[sorted.length - 1]
  return {
    jobTitle: latest.jobTitle,
    fromDate: froms.length ? froms.reduce((a, b) => (a < b ? a : b)) : null,
    toDate: current || !tos.length ? null : tos.reduce((a, b) => (a > b ? a : b)),
    current,
  }
}

/** "Developer (Jan 2020 – Dec 2021)": one role on one line, for lists and the approval screen. */
export function roleLine(r: WorkRole, day: (d: string) => string): string {
  const span = r.fromDate || r.toDate ? `${r.fromDate ? day(r.fromDate) : "?"} – ${r.toDate ? day(r.toDate) : "Present"}` : ""
  return [r.jobTitle, span && `(${span})`].filter(Boolean).join(" ")
}

/** The roles of a candidate's stored entry. Entries saved before roles show their one job as a role. */
export function rolesOf(e: { roles: unknown; jobTitle: string | null; current: string | null; fromDate: string | null; toDate: string | null; description: string | null }): WorkRole[] {
  const roles = readRoles(e.roles)
  if (roles.length || !e.jobTitle?.trim()) return roles
  return [{ jobTitle: e.jobTitle.trim(), fromDate: e.fromDate || null, toDate: e.current === "current" ? null : e.toDate || null, description: e.description || null }]
}
