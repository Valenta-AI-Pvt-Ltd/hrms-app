import { addMonths } from "./dates"
import { D, least, most, paisa, rupee, sum, ZERO, type Money } from "./money"

/**
 * Loans and advances that are taken back from the salary. Nothing here reads the database.
 * Interest is on the balance that is left, for each month. A part that the salary could not cover stays on its
 * own instalment and is taken first in the next month, without more interest.
 */
export const LOAN_CODE = "LOAN_RECOVERY", ADVANCE_CODE = "ADVANCE_RECOVERY"
export const MAX_INSTALMENTS = 60

export type Instalment = { month: string; principal: Money; interest: Money }
export type Saved = Instalment & { recovered: Money }

const total = (i: Instalment) => i.principal.plus(i.interest)
/** What is still to pay of one instalment */
export const openPart = (i: Saved) => total(i).minus(i.recovered)
/** A payment covers the interest first */
const paidPrincipal = (i: Saved) => most(ZERO, i.recovered.minus(i.interest))
/** The loan that is left, without interest */
export const balanceOf = (list: Saved[]) => sum(list.map((i) => i.principal.minus(paidPrincipal(i))))

/** Equal instalments in whole rupees. The last one takes the difference, so the principal is always exact. */
export function schedule(principal: Money, rateYear: Money, count: number, start: string): Instalment[] {
  if (principal.lte(0) || rateYear.lt(0) || count < 1 || count > MAX_INSTALMENTS) throw new Error("Not a loan")
  const rate = rateYear.div(12), exact = rate.isZero() ? principal.div(count) : principal.times(rate).div(D(1).minus(D(1).plus(rate).pow(-count)))
  // Rounding a small instalment to the rupee could finish the loan too early
  const each = exact.gte(100) ? rupee(exact) : paisa(exact)
  const list: Instalment[] = []
  let left = principal
  for (let n = 0; n < count; n++) {
    const interest = paisa(left.times(rate)), part = n === count - 1 ? left : least(left, most(ZERO, each.minus(interest)))
    list.push({ month: addMonths(start, n), principal: part, interest })
    left = left.minus(part)
  }
  return list
}

/** Everything that is due up to a month, the oldest first */
export const dueIn = <T extends Saved>(list: T[], month: string): T[] =>
  list.filter((i) => i.month <= month && openPart(i).gt(0)).sort((a, b) => (a.month < b.month ? -1 : 1))

export type Terms = { rateYear: Money; count: number; start: string }
/**
 * A new plan for what is left. `start` is after every month that is already finished.
 * Months before it keep only what was paid, and their open rest goes into the new plan.
 * repaid: money that the person paid back outside the salary. It covers open interest first.
 */
export function replan(list: Saved[], terms: Terms, repaid: Money = ZERO): { past: Saved[]; next: Instalment[]; left: Money } {
  const before = list.filter((i) => i.month < terms.start)
  const openInterest = sum(before.map((i) => most(ZERO, i.interest.minus(i.recovered)))), balance = balanceOf(list)
  if (repaid.gt(balance.plus(openInterest))) throw new Error("More than the loan")
  const interestLeft = most(ZERO, openInterest.minus(repaid)), left = balance.minus(most(ZERO, repaid.minus(openInterest)))
  const past = before.map((i) => ({ ...i, principal: paidPrincipal(i), interest: least(i.interest, i.recovered) }))
  const next = left.gt(0) ? schedule(left, terms.rateYear, terms.count, terms.start) : interestLeft.gt(0) ? [{ month: terms.start, principal: ZERO, interest: ZERO }] : []
  if (next.length) next[0] = { ...next[0], interest: next[0].interest.plus(interestLeft) }
  return { past, next, left }
}
/** What must be paid today to finish the loan. Interest of coming months is not part of it. */
export const owedNow = (list: Saved[], start: string) => balanceOf(list).plus(sum(list.filter((i) => i.month < start).map((i) => most(ZERO, i.interest.minus(i.recovered)))))
