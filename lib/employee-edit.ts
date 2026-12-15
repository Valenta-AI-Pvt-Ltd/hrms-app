// Small helpers for editing an employee record. No database access here, so they are easy to test.

export type FieldValue = string | null

// An error whose message is safe and useful to show to the person
export class UserError extends Error {}

// The names of the fields whose value differs. A missing value counts as null.
export function diffFields(prev: Record<string, FieldValue>, next: Record<string, FieldValue>): string[] {
  return Object.keys(next).filter((k) => (prev[k] ?? null) !== (next[k] ?? null))
}

export type ParsedDay = { ok: true; date: Date | null; day: string | null } | { ok: false }

// "" means no date. Otherwise YYYY-MM-DD, a real calendar day, between 1900 and 2100.
export function parseDay(s: string): ParsedDay {
  const v = s.trim()
  if (!v) return { ok: true, date: null, day: null }
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v)
  if (!m) return { ok: false }
  const y = Number(m[1])
  const mo = Number(m[2])
  const d = Number(m[3])
  if (y < 1900 || y > 2100) return { ok: false }
  const date = new Date(Date.UTC(y, mo - 1, d))
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return { ok: false }
  return { ok: true, date, day: v }
}

export function validPhone(s: string): boolean {
  const digits = s.replace(/\D/g, "")
  return digits.length >= 7 && digits.length <= 15
}

export function validEmail(s: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)
}

// Would making newManagerId the manager of employeeId create a loop? Walks up the reporting line
// from the new manager. True when it meets the employee, or never reaches the top.
export async function managerChainHasEmployee(
  employeeId: string,
  newManagerId: string,
  managerOf: (id: string) => Promise<string | null>
): Promise<boolean> {
  let current: string | null = newManagerId
  for (let i = 0; i < 100 && current; i++) {
    if (current === employeeId) return true
    current = await managerOf(current)
  }
  return current !== null
}