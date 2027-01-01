import { D, sum, type Money } from "./money"

// Arrears: what a finished month would pay now, less what was already paid for it. Nothing here reads the database.
export type Amount = { code: string; amount: Money }
export type Difference = { code: string; old: Money; new: Money }

const totals = (list: Amount[]) => {
  const out = new Map<string, Money>()
  for (const l of list) out.set(l.code, (out.get(l.code) ?? D(0)).plus(l.amount))
  return out
}
/** `paid` also has the arrears of this month that are already in payroll, so nothing is paid twice. Below 0: it is taken back. */
export function differences(now: Amount[], paid: Amount[]): Difference[] {
  const n = totals(now), p = totals(paid)
  return [...new Set([...n.keys(), ...p.keys()])].map((code) => ({ code, old: p.get(code) ?? D(0), new: n.get(code) ?? D(0) })).filter((d) => !d.old.eq(d.new))
}
export const totalOf = (list: Difference[]) => sum(list.map((d) => d.new.minus(d.old)))
