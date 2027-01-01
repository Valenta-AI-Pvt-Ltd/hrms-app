import type { SalaryComponentKind } from "@prisma/client"
import { sum, text, ZERO, type Money } from "./money"

/** Accounts are ids. Null: the control account "salaries to pay" */
export type Mapping = { debit: string | null; credit: string | null; perDepartment: boolean }
export type PayLine = { code: string; name: string; kind: SalaryComponentKind; amount: Money; department: string | null }
export type Entry = { accountId: string; text: string; debit: Money; credit: Money }

/** Which side needs an account of its own. The other side is the control account, except for the employer's part. */
export const sides = (kind: SalaryComponentKind) => ({ debit: kind !== "DEDUCTION", credit: kind === "DEDUCTION" || kind === "EMPLOYER_CONTRIBUTION" })

/**
 * The journal of one payroll. Every line is booked on two accounts, so it always balances. What is left on the
 * control account is the net salary. An amount below zero, such as pay that is taken back, goes to the other side.
 */
export function journal(lines: PayLine[], mapping: Map<string, Mapping>, control: string): { entries: Entry[]; missing: string[] } {
  const missing = new Set<string>(), found = new Map<string, { accountId: string; text: string; amount: Money }>()
  let open = ZERO
  const book = (accountId: string | null, words: string, amount: Money) => {
    if (!accountId || accountId === control) { open = open.plus(amount); return }
    const key = `${accountId}|${words}`, e = found.get(key)
    found.set(key, { accountId, text: words, amount: amount.plus(e?.amount ?? ZERO) })
  }
  for (const l of lines) {
    const m = mapping.get(l.code), need = sides(l.kind)
    if (!m || (need.debit && !m.debit) || (need.credit && !m.credit)) { missing.add(l.code); continue }
    const words = m.perDepartment ? `${l.name}, ${l.department ?? "no department"}` : l.name
    book(need.debit ? m.debit : null, words, l.amount); book(need.credit ? m.credit : null, words, l.amount.negated())
  }
  const all = [...found.values(), { accountId: control, text: "Net salaries to pay", amount: open }].filter((e) => !e.amount.isZero())
  return { missing: [...missing].sort(), entries: all.map((e) => ({ accountId: e.accountId, text: e.text, debit: e.amount.gt(0) ? e.amount : ZERO, credit: e.amount.lt(0) ? e.amount.negated() : ZERO })) }
}
export const balanced = (e: Pick<Entry, "debit" | "credit">[]) => sum(e.map((x) => x.debit)).eq(sum(e.map((x) => x.credit)))

const xml = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/[<>&"']/g, (c) => `&#${{ "<": 60, ">": 62, "&": 38, '"': 34, "'": 39 }[c]};`)
/** A journal voucher for TallyPrime. The accounts must exist there with the same names. A debit is "deemed positive" and has a minus sign. */
export function tallyXml(j: { number: string; day: string; about: string; entries: { account: string; debit: Money; credit: Money }[] }) {
  const rows = j.entries.map((e) => {
    const debit = e.debit.gt(0)
    return `<ALLLEDGERENTRIES.LIST><LEDGERNAME>${xml(e.account)}</LEDGERNAME><ISDEEMEDPOSITIVE>${debit ? "Yes" : "No"}</ISDEEMEDPOSITIVE><AMOUNT>${text(debit ? e.debit.negated() : e.credit)}</AMOUNT></ALLLEDGERENTRIES.LIST>`
  })
  return `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Import</TALLYREQUEST><TYPE>Data</TYPE><ID>Vouchers</ID></HEADER><BODY><DESC></DESC><DATA><TALLYMESSAGE>
<VOUCHER VCHTYPE="Journal" ACTION="Create"><DATE>${j.day.replace(/-/g, "")}</DATE><VOUCHERTYPENAME>Journal</VOUCHERTYPENAME><VOUCHERNUMBER>${xml(j.number)}</VOUCHERNUMBER><NARRATION>${xml(j.about)}</NARRATION><PERSISTEDVIEW>Accounting Voucher View</PERSISTEDVIEW>
${rows.join("\n")}
</VOUCHER></TALLYMESSAGE></DATA></BODY></ENVELOPE>
`
}

/** Usual names, for a company that starts. The accountant can change each one. */
export const USUAL_CONTROL = "Salaries payable"
export const USUAL: Record<string, [debit: string, credit: string]> = {
  PF_EMPLOYEE: ["", "Provident Fund payable"], PF_EMPLOYER: ["Employer Provident Fund", "Provident Fund payable"], PENSION_EMPLOYER: ["Employer Provident Fund", "Provident Fund payable"],
  PF_INSURANCE: ["Employer Provident Fund", "Provident Fund payable"], PF_ADMIN: ["Employer Provident Fund", "Provident Fund payable"], ESI_EMPLOYEE: ["", "ESI payable"], ESI_EMPLOYER: ["Employer ESI", "ESI payable"],
  PROFESSIONAL_TAX: ["", "Professional Tax payable"], LWF_EMPLOYEE: ["", "Labour welfare fund payable"], LWF_EMPLOYER: ["Employer labour welfare fund", "Labour welfare fund payable"], INCOME_TAX: ["", "Income tax (TDS) payable"],
  ROUNDING: ["", "Rounding off"], LOAN_RECOVERY: ["", "Loans to employees"], ADVANCE_RECOVERY: ["", "Salary advances"], NOTICE_RECOVERY: ["", "Notice pay received"], GRATUITY: ["Gratuity", ""], TRAVEL_CLAIM: ["Travel costs", ""],
}
export const usualFor = (code: string, kind: SalaryComponentKind): [string, string] => USUAL[code] ??
  (kind === "EARNING" ? ["Salaries", ""] : kind === "REIMBURSEMENT" ? ["Staff costs paid back", ""] : kind === "DEDUCTION" ? ["", "Other salary deductions"] : ["Employer contributions", "Other contributions payable"])
