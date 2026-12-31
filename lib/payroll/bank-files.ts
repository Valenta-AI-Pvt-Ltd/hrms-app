import { toCsv } from "@/lib/csv"
import { text, type Money } from "./money"

/** One payment. Account numbers are in full, so this never goes to a page or a log. */
export type BankRow = { code: string; name: string; accountNumber: string; ifsc: string; amount: Money }
export type BankFile = { from: { holder: string; accountNumber: string; ifsc: string }; payDate: string; reference: string; rows: BankRow[] }
type Format = { label: string; extension: string; type: string; make: (f: BankFile) => string }

/** Each bank wants its own file. Add the format of a bank here, and choose it when the account is added. */
export const BANK_FORMATS: Record<string, Format> = {
  CSV: {
    label: "General CSV", extension: "csv", type: "text/csv; charset=utf-8",
    make: (f) => toCsv(["Name", "Account number", "IFSC", "Amount", "Date", "Reference", "From account"], f.rows.map((r) => [r.name, r.accountNumber, r.ifsc, text(r.amount), f.payDate, `${f.reference} ${r.code}`, f.from.accountNumber])),
  },
}
