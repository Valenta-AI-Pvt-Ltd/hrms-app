// Extra leave days: granted by a manager, or comp off for working on a day off. Pure rules, no database.

export const COMP_OFF_CODE = "COMPOFF" // the leave type the app makes for comp off; letters and numbers only, as in Settings
export const MAX_GRANT_DAYS = 10
export const MAX_GRANT_MONTHS = 12
export const COMP_OFF_ASK_DAYS = 60 // how long after the worked day it can be asked for
export const COMP_OFF_VALID_DAYS = 90 // counted from the worked day

export type Credit = { id: string; employeeId: string; leaveTypeId: string; days: number; startsOn: Date; validUntil: Date }
export type TakenLeave = { employeeId: string; leaveTypeId: string; fromDate: Date; days: number }
export type CreditState<C extends Credit> = C & {
  taken: number
  takenIn: Map<number, number> // per year of the leave
  left: number // 0 after the last day
}

/** Whether leave that starts on this day can use the extra days. */
export const coversDay = (c: Pick<Credit, "startsOn" | "validUntil">, day: Date) => c.startsOn <= day && day <= c.validUntil

/**
 * Works out which leave used which extra days. Leave takes the extra days that end first and only
 * then the normal balance, so as little as possible is lost. Leave is everything approved or waiting.
 */
export function shareCredits<C extends Credit>(credits: C[], leaves: TakenLeave[], today: Date): CreditState<C>[] {
  const states = credits.map((c): CreditState<C> => ({ ...c, taken: 0, takenIn: new Map(), left: c.days }))
  const byEnd = [...states].sort((a, b) => a.validUntil.getTime() - b.validUntil.getTime())
  for (const l of [...leaves].sort((a, b) => a.fromDate.getTime() - b.fromDate.getTime())) {
    let need = l.days
    for (const c of byEnd) {
      if (need <= 0) break
      if (c.employeeId !== l.employeeId || c.leaveTypeId !== l.leaveTypeId || !coversDay(c, l.fromDate)) continue
      const n = Math.min(need, c.left)
      if (n <= 0) continue
      const year = l.fromDate.getUTCFullYear()
      c.left -= n
      c.taken += n
      c.takenIn.set(year, (c.takenIn.get(year) ?? 0) + n)
      need -= n
    }
  }
  for (const c of states) if (c.validUntil < today) c.left = 0
  return states
}
