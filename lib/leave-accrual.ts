// How a leave type's yearly allowance is given out through the year. Pure rules, no database access.
//
//  YEARLY       all of it on 1 January (how leave always worked)
//  HALF_YEARLY  half on 1 January and half on 1 July. With lapseEachPeriod, what is left of the first
//               half's days ends on 30 June, so from 1 July only the new half (plus carried and HR's
//               extra days) can be used.
//  MONTHLY      a twelfth on the 1st of each month, adding up through the year (1 in January, 2 by
//               February ... 12 by December for 12 a year)
//
// Someone who joins part-way gets the full part they join in: joining on 10 March gives the January
// half and March's month in full. Nothing is given for parts that ended before they joined.

export const ACCRUALS = ["YEARLY", "HALF_YEARLY", "MONTHLY"] as const
export type Accrual = (typeof ACCRUALS)[number]

export const ACCRUAL_TEXT: Record<Accrual, { label: string; per: string }> = {
  YEARLY: { label: "Once a year", per: "on 1 January" },
  HALF_YEARLY: { label: "Every 6 months", per: "on 1 January and 1 July" },
  MONTHLY: { label: "Every month", per: "on the 1st of each month" },
}

export const isAccrual = (v: unknown): v is Accrual => typeof v === "string" && (ACCRUALS as readonly string[]).includes(v)
export const asAccrual = (v: unknown): Accrual => (isAccrual(v) ? v : "YEARLY")

/** How many parts a year is given in. */
export const partsOf = (a: Accrual) => (a === "MONTHLY" ? 12 : a === "HALF_YEARLY" ? 2 : 1)

const round = (n: number) => Math.round(n * 100) / 100

/** The days given each time: 18 a year every 6 months is 9. */
export const perPart = (type: { accrual: Accrual; daysAllowed: number }) => round(type.daysAllowed / partsOf(type.accrual))

/** "9 days every 6 months", "1 day every month" or "18 days a year". */
export function accrualSummary(type: { accrual: Accrual; daysAllowed: number; lapseEachPeriod?: boolean }): string {
  const per = perPart(type)
  const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`
  if (type.accrual === "YEARLY") return `${days(type.daysAllowed)} a year`
  const each = type.accrual === "MONTHLY" ? "every month" : "every 6 months"
  return `${days(per)} ${each}${type.accrual === "HALF_YEARLY" && type.lapseEachPeriod ? ", unused days end on 30 June" : ""}`
}

/** Whether a range of dates crosses from the first half of the year into the second. */
export const crossesHalf = (from: Date, to: Date) =>
  from.getUTCFullYear() === to.getUTCFullYear() && from.getUTCMonth() < 6 && to.getUTCMonth() >= 6

export type AccrualFacts = {
  year: number // the balance's year
  today: Date // today in the workspace's time zone (a UTC date)
  joined: Date | null // the person's joining date
  takenFirstHalf?: number // HALF_YEARLY with lapse: paid days of this type booked from 1 January to 30 June
  // HALF_YEARLY with lapse: days of the row that are not the year's own allowance (carried from last year,
  // HR's extra days, extra days taken). First-half leave is paid from these first, so only what is left
  // over counts as used from the first half's own days.
  notOwn?: number
}

/**
 * The days given so far in `year`: the whole allowance for a past year, the first part for a year to
 * come (so January leave can be booked in December), and for this year the parts that have started.
 */
export function allocatedSoFar(type: { accrual: Accrual; daysAllowed: number; lapseEachPeriod: boolean }, f: AccrualFacts): number {
  if (type.accrual === "YEARLY") return type.daysAllowed
  const thisYear = f.today.getUTCFullYear()
  // Parts (0-based months, or halves) that have started by today
  const parts = partsOf(type.accrual)
  const monthsStarted = f.year < thisYear ? 12 : f.year > thisYear ? 1 : f.today.getUTCMonth() + 1
  const started = type.accrual === "MONTHLY" ? monthsStarted : monthsStarted > 6 ? 2 : 1
  // The first part they get: the one they joined in
  const joinedPart = !f.joined || f.joined.getUTCFullYear() < f.year ? 0
    : f.joined.getUTCFullYear() > f.year ? parts
      : type.accrual === "MONTHLY" ? f.joined.getUTCMonth() : f.joined.getUTCMonth() < 6 ? 0 : 1
  const given = Math.max(0, started - joinedPart)
  // Not a rounded part times the parts: 10 a year every month is 10 by December, not 9.96
  const per = type.daysAllowed / parts

  if (type.accrual === "HALF_YEARLY" && type.lapseEachPeriod && started === 2 && given > 0) {
    // From 1 July: the new half, plus the first half's own days that were used (they stay counted against
    // the year's row), so the unused rest of the first half is gone
    const ownTaken = Math.max(0, (f.takenFirstHalf ?? 0) - Math.max(0, f.notOwn ?? 0))
    const firstHalf = given === 2 ? Math.min(ownTaken, per) : 0
    return round(per + firstHalf)
  }
  return round((type.daysAllowed * given) / parts)
}
