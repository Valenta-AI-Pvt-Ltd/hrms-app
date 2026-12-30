// Workspace settings: what can be set, the defaults, and how stored values are read.
// No database or server code here, so forms and tests can import it.
import { z } from "zod"
import { GEOFENCE_MODES, type GeofenceMode } from "@/lib/geofence"

export const ROLES = ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER", "MANAGER", "EMPLOYEE"] as const
export type SettingsRole = (typeof ROLES)[number]

export const DATE_FORMATS = ["DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"] as const

// Who approves a request type: the requester's manager (HR can always step in), or HR roles only
export const APPROVER_MODES = ["manager", "hr"] as const
export type ApproverMode = (typeof APPROVER_MODES)[number]

// How often the forecasts of a company are made again without anybody asking
export const FORECAST_SCHEDULES = ["weekly", "monthly", "manual"] as const
export type ForecastSchedule = (typeof FORECAST_SCHEDULES)[number]
/** Forecasts come in two groups, each with its own schedule: months (headcount, people leaving) and days (attendance, leave). */
export const FORECAST_PARTS = { people: ["headcount", "attrition"], time: ["attendance", "leave"] } as const
export type ForecastPart = keyof typeof FORECAST_PARTS
// Only a Super Admin may change these: who sees pay figures, and how forecasts run
export const SUPER_ADMIN_SETTINGS = ["forecastPeopleSchedule", "forecastTimeSchedule", "payrollAccess"] as const

const HR_PROMPTS = ["Headcount by department", "Who is on leave today?", "Joiners in the last 90 days"]
const MANAGER_PROMPTS = ["Who in my team is off this week?", "Leave balances for my team", "Who joined recently?"]
const EMPLOYEE_PROMPTS = ["How much leave do I have left?", "Who is on leave today?", "Who joined recently?"]

export type OrgSettings = {
  weekendDays: number[] // 0 = Sunday ... 6 = Saturday
  weeklyHours: number
  inviteDays: number
  passwordMinLength: number
  dateFormat: (typeof DATE_FORMATS)[number]
  leaveYearStartMonth: number // 1 = January
  timesheetMaxRows: number
  helpdeskCategories: string[]
  leaveApprover: ApproverMode
  timesheetApprover: ApproverMode
  approvalReminderDays: number // a request waiting longer than this reminds its approver once
  lateAfterMinutes: number // Analytics: a check-in this many minutes after the shift starts counts as late
  historyStart: string // Analytics: everyone who left since this day is in the system (YYYY-MM-DD); empty: not confirmed
  forecastPeopleSchedule: ForecastSchedule // Forecasting: how often headcount and people leaving are made again
  forecastTimeSchedule: ForecastSchedule // Forecasting: how often attendance and leave are made again
  payrollAccess: string[] // users besides Super Admins who may open Payroll analytics (HR Admins and HR Managers only)
  geofence: GeofenceMode // check-in at the office from outside its area: allowed, allowed with a reason, or blocked
  ai: {
    enabled: boolean
    roles: SettingsRole[]
    prompts: Record<SettingsRole, string[]>
  }
}

// Each default equals the value that was fixed in code before settings existed.
export function defaultSettings(): OrgSettings {
  return {
    weekendDays: [6, 0],
    weeklyHours: 40,
    inviteDays: 7,
    passwordMinLength: 10,
    dateFormat: "DD/MM/YYYY",
    leaveYearStartMonth: 1,
    timesheetMaxRows: 20,
    helpdeskCategories: ["IT", "HR", "Finance", "Letter request", "Expense claim", "Other"],
    leaveApprover: "manager",
    timesheetApprover: "manager",
    approvalReminderDays: 3,
    lateAfterMinutes: 15,
    historyStart: "",
    forecastPeopleSchedule: "weekly",
    forecastTimeSchedule: "weekly",
    payrollAccess: [],
    geofence: "off", // location is asked for only after an admin turns the rule on
    ai: {
      enabled: true,
      roles: [...ROLES],
      prompts: {
        SUPER_ADMIN: [...HR_PROMPTS],
        HR_ADMIN: [...HR_PROMPTS],
        HR_MANAGER: [...HR_PROMPTS],
        MANAGER: [...MANAGER_PROMPTS],
        EMPLOYEE: [...EMPLOYEE_PROMPTS],
      },
    },
  }
}

const unique = <T>(list: T[]) => new Set(list).size === list.length

// The rules for each value. Used both when saving and when reading stored data.
const FIELDS = {
  weekendDays: z
    .array(z.number().int().min(0).max(6))
    .max(6, "At least one working day is needed")
    .refine(unique, "A day is listed twice"),
  weeklyHours: z.number().min(1).max(168),
  inviteDays: z.number().int().min(1).max(30),
  passwordMinLength: z.number().int().min(8).max(72),
  dateFormat: z.enum(DATE_FORMATS),
  leaveYearStartMonth: z.number().int().min(1).max(12),
  timesheetMaxRows: z.number().int().min(1).max(50),
  helpdeskCategories: z
    .array(z.string().trim().min(1).max(40))
    .min(1, "Keep at least one category")
    .max(30)
    .refine(unique, "A category is listed twice"),
  leaveApprover: z.enum(APPROVER_MODES),
  timesheetApprover: z.enum(APPROVER_MODES),
  approvalReminderDays: z.number().int().min(1).max(30),
  lateAfterMinutes: z.number().int().min(0).max(240),
  historyStart: z.string().refine((s) => s === "" || (/^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`))), "Choose a valid date"),
  forecastPeopleSchedule: z.enum(FORECAST_SCHEDULES),
  forecastTimeSchedule: z.enum(FORECAST_SCHEDULES),
  payrollAccess: z.array(z.string().min(1).max(40)).max(50, "At most 50 people").refine(unique, "A person is listed twice"),
  geofence: z.enum(GEOFENCE_MODES),
}

const PROMPTS = z.array(z.string().trim().min(1).max(120)).max(6)

const AI_FIELDS = {
  enabled: z.boolean(),
  roles: z.array(z.enum(ROLES)).refine(unique, "A role is listed twice"),
}

type TopKey = keyof typeof FIELDS

// What a save may contain. Every key is optional; unknown keys are dropped.
export const settingsPatchSchema = z.object({
  ...Object.fromEntries(Object.entries(FIELDS).map(([k, s]) => [k, s.optional()])),
  ai: z
    .object({
      enabled: AI_FIELDS.enabled.optional(),
      roles: AI_FIELDS.roles.optional(),
      prompts: z.object(Object.fromEntries(ROLES.map((r) => [r, PROMPTS.optional()]))).optional(),
    })
    .optional(),
}) as unknown as z.ZodType<SettingsPatch>

export type SettingsPatch = Partial<Omit<OrgSettings, "ai">> & {
  ai?: Partial<Omit<OrgSettings["ai"], "prompts">> & { prompts?: Partial<Record<SettingsRole, string[]>> }
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v)

/**
 * The values an admin has actually set, taken from the stored JSON.
 * Anything missing, unknown or invalid is left out, so it falls back to its default.
 */
export function storedSettings(raw: unknown): SettingsPatch {
  const out: Record<string, unknown> = {}
  if (!isPlainObject(raw)) return {}
  for (const key of Object.keys(FIELDS) as TopKey[]) {
    if (!(key in raw)) continue
    const r = FIELDS[key].safeParse(raw[key])
    if (r.success) out[key] = r.data
  }
  if (isPlainObject(raw.ai)) {
    const ai: Record<string, unknown> = {}
    for (const key of ["enabled", "roles"] as const) {
      const r = AI_FIELDS[key].safeParse(raw.ai[key])
      if (key in raw.ai && r.success) ai[key] = r.data
    }
    if (isPlainObject(raw.ai.prompts)) {
      const prompts: Record<string, string[]> = {}
      for (const role of ROLES) {
        const r = PROMPTS.safeParse(raw.ai.prompts[role])
        if (role in raw.ai.prompts && r.success) prompts[role] = r.data
      }
      if (Object.keys(prompts).length) ai.prompts = prompts
    }
    if (Object.keys(ai).length) out.ai = ai
  }
  return out as SettingsPatch
}

/** Combines saved values with a change. Values not in the change are kept. */
export function mergeSettings(stored: SettingsPatch, patch: SettingsPatch): SettingsPatch {
  const merged: SettingsPatch = { ...stored }
  for (const key of Object.keys(FIELDS) as TopKey[]) {
    if (patch[key] !== undefined) (merged as Record<string, unknown>)[key] = patch[key]
  }
  if (patch.ai) {
    const ai = { ...stored.ai }
    if (patch.ai.enabled !== undefined) ai.enabled = patch.ai.enabled
    if (patch.ai.roles !== undefined) ai.roles = patch.ai.roles
    if (patch.ai.prompts) {
      const prompts = { ...stored.ai?.prompts }
      for (const role of ROLES) if (patch.ai.prompts[role] !== undefined) prompts[role] = patch.ai.prompts[role]
      ai.prompts = prompts
    }
    merged.ai = ai
  }
  return merged
}

/** The full settings a workspace uses: its saved values on top of the defaults. */
export function withDefaults(stored: SettingsPatch): OrgSettings {
  const d = defaultSettings()
  return {
    ...d,
    ...Object.fromEntries(Object.entries(stored).filter(([k, v]) => k !== "ai" && v !== undefined)),
    ai: {
      enabled: stored.ai?.enabled ?? d.ai.enabled,
      roles: stored.ai?.roles ?? d.ai.roles,
      prompts: { ...d.ai.prompts, ...stored.ai?.prompts },
    },
  } as OrgSettings
}

/** Reads the stored JSON field. Never throws: bad data falls back to defaults. */
export function parseSettings(raw: unknown): OrgSettings {
  return withDefaults(storedSettings(raw))
}

export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== "string" || !tz || tz.length > 64) return false
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: tz })
    return true
  } catch {
    return false
  }
}
