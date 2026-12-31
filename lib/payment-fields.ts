// Bank, tax and government numbers. Pure rules, no database access and no encryption here.
import type { Parsed } from "@/lib/profile-fields"

export type PaymentField = {
  key: string
  label: string
  max: number
  hidden?: boolean // shown as its last 4 characters until somebody asks for all of it
  pattern?: RegExp
  hint?: string
}

export const PAYMENT_FIELDS: PaymentField[] = [
  { key: "bankName", label: "Bank name", max: 120 },
  { key: "bankBranch", label: "Bank branch", max: 120 },
  { key: "ifsc", label: "Bank IFSC code (India only)", max: 11, pattern: /^[A-Z]{4}0[A-Z0-9]{6}$/, hint: "must be 11 characters, like HDFC0001234" },
  { key: "accountNumber", label: "Bank account number", max: 34, hidden: true, pattern: /^[A-Z0-9]{6,34}$/, hint: "must be 6 to 34 letters and digits" },
  { key: "accountHolder", label: "Full name of account holder", max: 120 },
  { key: "pan", label: "PAN / tax number", max: 20, hidden: true, pattern: /^[A-Z0-9/-]{5,20}$/, hint: "must be 5 to 20 letters and digits" },
  { key: "aadhaar", label: "Aadhaar number", max: 12, hidden: true, pattern: /^[2-9]\d{11}$/, hint: "must be 12 digits" },
  { key: "uan", label: "UAN number", max: 12, hidden: true, pattern: /^\d{12}$/, hint: "must be 12 digits" },
  { key: "pfNumber", label: "PF number (India only)", max: 30, hidden: true, pattern: /^[A-Z0-9/-]{5,30}$/, hint: "must be 5 to 30 letters and digits" },
  { key: "esiNumber", label: "ESI number (India only)", max: 10, hidden: true, pattern: /^\d{10}$/, hint: "must be 10 digits" },
]

/** Only filled-in details are kept. */
export type Payment = Record<string, string>

/** The last 4 characters. Of a short number only the last one, because 4 would be nearly all of it. */
export const mask = (v: string) => (v ? "••••" + v.slice(v.length < 9 ? -1 : -4) : "")
export const maskPayment = (p: Payment): Payment =>
  Object.fromEntries(PAYMENT_FIELDS.filter((f) => p[f.key]).map((f) => [f.key, f.hidden ? mask(p[f.key]) : p[f.key]]))

/**
 * Checks what was sent and returns only real differences. "" means remove. Codes and numbers are
 * stored without spaces, in capitals. Messages never repeat the value.
 */
export function paymentChanges(current: Payment, sent: Payment): Parsed<Payment> {
  const value: Payment = {}
  for (const f of PAYMENT_FIELDS) {
    if (!(f.key in sent)) continue
    const v = f.pattern ? sent[f.key].replace(/\s/g, "").toUpperCase() : sent[f.key].trim()
    if (v.length > f.max || (v && f.pattern && !f.pattern.test(v))) return { ok: false, message: `${f.label} ${f.hint ?? "is too long"}` }
    if (v !== (current[f.key] ?? "")) value[f.key] = v
  }
  return { ok: true, value }
}

export const applyPayment = (current: Payment, changes: Payment): Payment =>
  Object.fromEntries(Object.entries({ ...current, ...changes }).filter(([, v]) => v))

/** Old and new next to each other. full: the whole numbers instead of the last 4. */
export const describePayment = (current: Payment, changes: Payment, full = false) =>
  PAYMENT_FIELDS.filter((f) => f.key in changes).map((f) => {
    const show = (v = "") => (f.hidden && !full ? mask(v) : v)
    return { label: f.label, from: show(current[f.key]), to: show(changes[f.key]) }
  })
