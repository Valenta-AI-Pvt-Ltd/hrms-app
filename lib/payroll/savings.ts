import { lastDay, monthOf, taxYearOf } from "./dates"
import { D, least, most, paisa, sum, text, ZERO, type Money } from "./money"
import type { RuleValue } from "./rules"
import { isHealth, SECTIONS, type Section } from "./sections"

/** What the calculation needs from a declaration. Amounts are of the whole tax year, rent is per month */
export type Claims = { section: Exclude<Section, "RENT">; amount: string; senior?: boolean }[]
export type Rent = { month: string; rent: string; metro: boolean }
export type Savings = {
  claims: Claims
  rent: Rent[]
  /** Basic, HRA and own PF of the months before this one */
  earlier: { month: string; basic: string; hra: string; pf: string }[]
  /** Own PF at an earlier employer */
  otherPf: string
}

export type DeclaredItem = { section: string; declared: Money; accepted: Money | null; status: "DECLARED" | "PROOF_SENT" | "ACCEPTED" | "REJECTED"; details: { senior?: boolean; from?: string; to?: string; city?: string } }

/** From the month with the last day for proofs, only what HR accepted counts. A last day of another tax year says nothing. */
export const onlyAccepted = (month: string, proofCloses: string | null) => !!proofCloses && taxYearOf(monthOf(proofCloses)) === taxYearOf(month) && lastDay(month) >= proofCloses

export const amountOf = (i: Pick<DeclaredItem, "declared" | "accepted" | "status">, accepted: boolean): Money =>
  i.status === "REJECTED" ? ZERO : i.status === "ACCEPTED" ? i.accepted ?? ZERO : accepted ? ZERO : i.declared

export const metroCity = (city: string, rule: RuleValue<"SAVINGS">) => rule.hra.cities.some((c) => c.toLowerCase() === city.trim().toLowerCase())

/** Turns the entries of a person into claims. The rent of an entry is the same in each of its months. */
export function claimsOf(items: DeclaredItem[], accepted: boolean, metro: (city: string) => boolean, monthsFrom: (from: string, to: string) => string[]): Pick<Savings, "claims" | "rent"> {
  const claims: Claims = [], rent: Rent[] = []
  for (const i of items) {
    const amount = amountOf(i, accepted)
    if (amount.isZero() || !(i.section in SECTIONS)) continue
    const section = i.section as Section
    if (section !== "RENT") { claims.push({ section, amount: text(amount), ...(isHealth(section) ? { senior: !!i.details.senior } : {}) }); continue }
    const months = monthsFrom(i.details.from ?? "", i.details.to ?? "")
    for (const month of months) rent.push({ month, rent: text(paisa(amount.div(months.length))), metro: metro(i.details.city ?? "") })
  }
  return { claims, rent }
}

/** The lowest of three. rate is 50 or 40 percent of basic, by city */
export const hraExemption = (received: Money, rent: Money, basic: Money, rate: string, rentAbove: string): Money =>
  most(ZERO, least(received, least(rent.minus(basic.times(rentAbove)), basic.times(rate))))

/** What a person may take off the income of a year in the old regime. months: basic, HRA and own PF of every month of the year. */
export function exemptions(s: Pick<Savings, "claims" | "rent" | "otherPf">, months: { month: string; basic: Money; hra: Money; pf: Money }[], rule: RuleValue<"SAVINGS">) {
  const of = (section: Section) => sum(s.claims.filter((c) => c.section === section).map((c) => D(c.amount)))
  const health = (section: "HEALTH_SELF" | "HEALTH_PARENTS") => least(of(section), D(s.claims.some((c) => c.section === section && c.senior) ? rule.healthSenior : rule.health))
  const pf = sum(months.map((m) => m.pf)).plus(s.otherPf)
  const parts: Record<Section, Money> = {
    INVESTMENT: least(of("INVESTMENT").plus(pf), D(rule.investments)), NPS: least(of("NPS"), D(rule.nps)),
    HEALTH_SELF: health("HEALTH_SELF"), HEALTH_PARENTS: health("HEALTH_PARENTS"), HOME_LOAN: least(of("HOME_LOAN"), D(rule.homeLoan)),
    RENT: paisa(sum(s.rent.map((r) => {
      const m = months.find((x) => x.month === r.month)
      return m ? hraExemption(m.hra, D(r.rent), m.basic, r.metro ? rule.hra.rateCities : rule.hra.rateOther, rule.hra.rentAbove) : ZERO
    }))),
  }
  return { parts, ownPf: pf, total: sum(Object.values(parts)) }
}
