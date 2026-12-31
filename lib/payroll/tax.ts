import { D, least, most, paisa, rupee, ZERO, type Money } from "./money"
import type { TaxRegimeRule } from "./rules"

function slabTax(income: Money, r: TaxRegimeRule): Money {
  let tax = ZERO, from = ZERO
  for (const s of r.slabs) {
    const to = s.upTo === null ? income : least(income, D(s.upTo))
    if (to.gt(from)) tax = tax.plus(to.minus(from).times(s.rate))
    if (s.upTo === null || income.lte(s.upTo)) break
    from = D(s.upTo)
  }
  return tax
}

/** Income tax of a whole year. Income is after the standard deduction and the exemptions. */
export function yearTax(income: Money, r: TaxRegimeRule, cessRate: string) {
  const slab = slabTax(income, r)
  let tax = slab
  if (income.lte(r.rebate.incomeUpTo)) tax = most(ZERO, slab.minus(r.rebate.most))
  else if (r.rebate.nearLimit) tax = least(slab, income.minus(r.rebate.incomeUpTo))

  // Just above a limit, tax and surcharge together grow by not more than the income above that limit
  let surcharge = ZERO
  const at = r.surcharge.findLastIndex((s) => income.gt(s.above))
  if (at >= 0) {
    const limit = D(r.surcharge[at].above), before = at > 0 ? r.surcharge[at - 1].rate : "0"
    const atLimit = slabTax(limit, r).times(D(1).plus(before))
    surcharge = most(ZERO, least(tax.times(r.surcharge[at].rate), atLimit.plus(income.minus(limit)).minus(tax)))
  }
  const cess = tax.plus(surcharge).times(cessRate)
  return { slab: paisa(slab), rebate: paisa(slab.minus(tax)), surcharge: paisa(surcharge), cess: paisa(cess), total: paisa(tax.plus(surcharge).plus(cess)) }
}

/** What is left of the year's tax, divided by the months left. Never below zero: too much is given back by the tax return. */
export const monthTax = (tax: Money, deducted: Money, monthsLeft: number): Money => most(ZERO, rupee(tax.minus(deducted).div(monthsLeft)))

/** Old regime: the lowest of three. rate is 50 or 40 percent of basic, by city. Used with declarations in phase 10. */
export const hraExemption = (received: Money, rent: Money, basic: Money, rate: string): Money =>
  most(ZERO, least(received, least(rent.minus(basic.times("0.1")), basic.times(rate))))
