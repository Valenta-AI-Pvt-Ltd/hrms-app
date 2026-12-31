import { INDIA_STATES } from "@/lib/india-states"
import { addMonths, dayIn, monthNumber } from "./dates"
import { rupee, type Money } from "./money"

/** What the company must send after a month: PF, ESI, TAX, TAX_QUARTER, and PT or LWF with the state, such as PT-MH */
export function returnName(kind: string) {
  const [k, state] = kind.split("-"), place = state ? `, ${INDIA_STATES[state] ?? state}` : ""
  return ({ PF: "Provident Fund (ECR)", ESI: "State insurance (ESI)", PT: "Professional Tax", LWF: "Labour welfare fund", TAX: "Income tax, monthly payment", TAX_QUARTER: "Income tax, quarterly statement (Form 138)" }[k] ?? k) + place
}
/** Income tax quarters end in June, September, December and March */
export const endsQuarter = (month: string) => ["03", "06", "09", "12"].includes(month.slice(5))

/** The last day. month is the salary month, for a quarter its last month. The adviser must check these days (docs/payroll-adviser-check.md). */
export function dueDate(kind: string, month: string) {
  const next = addMonths(month, 1), march = monthNumber(month) === 3
  if (kind === "TAX") return dayIn(next, march ? 30 : 7)
  if (kind === "TAX_QUARTER") return march ? dayIn(addMonths(month, 2), 31) : dayIn(next, 31)
  return dayIn(next, 15)
}

export type PfRow = { uan: string; name: string; gross: Money; epf: Money; eps: Money; edli: Money; employee: Money; pension: Money; employer: Money; unpaidDays: Money }
/** Names on the PF portal have only letters, spaces and dots */
export const pfName = (name: string) => name.normalize("NFKD").replace(/[^A-Za-z. ]/g, "").replace(/\s+/g, " ").trim().toUpperCase()
/** The text file for the PF portal (ECR 2.0): one line for each person, 11 fields, whole rupees and whole days, no title line */
export const pfFile = (rows: PfRow[]) => rows.map((r) =>
  [r.uan, pfName(r.name), ...[r.gross, r.epf, r.eps, r.edli, r.employee, r.pension, r.employer, r.unpaidDays].map((v) => rupee(v).toFixed(0)), "0"].join("#~#")).join("\r\n") + "\r\n"
