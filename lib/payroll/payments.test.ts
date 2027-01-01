import { describe, expect, it } from "vitest"
import { BANK_FORMATS } from "./bank-files"
import { balanced, journal, tallyXml, type Mapping, type PayLine } from "./journal"
import { D, text } from "./money"
import { dueDate, pfFile, pfName } from "./returns"

const line = (code: string, kind: PayLine["kind"], amount: string, department = "Sales"): PayLine => ({ code, name: code, kind, amount: D(amount), department })
const map = (rows: Record<string, [string | null, string | null, boolean?]>) => new Map<string, Mapping>(Object.entries(rows).map(([k, [debit, credit, perDepartment = false]]) => [k, { debit, credit, perDepartment }]))
const show = (r: ReturnType<typeof journal>) => r.entries.map((e) => `${e.accountId}: ${e.text} ${text(e.debit)} ${text(e.credit)}`)

describe("journal", () => {
  const m = map({ BASIC: ["pay", null], PF: [null, "pf"], PFER: ["cost", "pf"], ROUNDING: [null, "round"], CLAIM: ["claims", null] })
  it("leaves the net salary on the control account and balances", () => {
    const r = journal([line("BASIC", "EARNING", "50000"), line("BASIC", "EARNING", "30000.40"), line("PF", "DEDUCTION", "3600"), line("PFER", "EMPLOYER_CONTRIBUTION", "3600"), line("CLAIM", "REIMBURSEMENT", "500"), line("ROUNDING", "DEDUCTION", "0.40")], m, "net")
    expect(show(r)).toEqual(["pay: BASIC 80000.40 0.00", "pf: PF 0.00 3600.00", "cost: PFER 3600.00 0.00", "pf: PFER 0.00 3600.00", "claims: CLAIM 500.00 0.00", "round: ROUNDING 0.00 0.40", "net: Net salaries to pay 0.00 76900.00"])
    expect(balanced(r.entries)).toBe(true)
  })
  it("books an amount below zero on the other side", () => {
    const r = journal([line("BASIC", "EARNING", "-1000"), line("ROUNDING", "DEDUCTION", "-0.30")], m, "net")
    expect(show(r)).toEqual(["pay: BASIC 0.00 1000.00", "round: ROUNDING 0.30 0.00", "net: Net salaries to pay 999.70 0.00"])
  })
  it("splits by department only where it is wanted", () => {
    const r = journal([line("BASIC", "EARNING", "10"), line("BASIC", "EARNING", "20", "IT")], map({ BASIC: ["pay", null, true] }), "net")
    expect(show(r).slice(0, 2)).toEqual(["pay: BASIC, Sales 10.00 0.00", "pay: BASIC, IT 20.00 0.00"])
  })
  it("names every line without its accounts", () => {
    expect(journal([line("PFER", "EMPLOYER_CONTRIBUTION", "1"), line("NEW", "EARNING", "1")], map({ PFER: ["cost", null] }), "net").missing).toEqual(["NEW", "PFER"])
  })
  it("writes a voucher for Tally with a minus for debits, and no broken XML", () => {
    const x = tallyXml({ number: "P1", day: "2027-04-30", about: "April", entries: [{ account: "Pay <R&D>", debit: D(10), credit: D(0) }, { account: "Net", debit: D(0), credit: D(10) }] })
    expect(x).toContain("<DATE>20270430</DATE>")
    expect(x).toContain("<LEDGERNAME>Pay &#60;R&#38;D&#62;</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><AMOUNT>-10.00</AMOUNT>")
    expect(x).toContain("<LEDGERNAME>Net</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>10.00</AMOUNT>")
  })
})

describe("returns", () => {
  it("knows the last days", () => {
    expect([dueDate("PF", "2027-04"), dueDate("ESI", "2027-12"), dueDate("PT-MH", "2027-02"), dueDate("TAX", "2027-04"), dueDate("TAX", "2027-03"), dueDate("LWF-MH", "2027-06")]).toEqual(["2027-05-15", "2028-01-15", "2027-03-15", "2027-05-07", "2027-04-30", "2027-07-15"])
    expect(["2027-06", "2027-09", "2027-12", "2028-03"].map((m) => dueDate("TAX_QUARTER", m))).toEqual(["2027-07-31", "2027-10-31", "2028-01-31", "2028-05-31"])
  })
  it("writes 11 fields for the PF portal, without paise", () => {
    const n = (v: string) => D(v)
    expect(pfFile([{ uan: "100200300400", name: "Zoë  O'Neil-Rao", gross: n("61999.50"), epf: n("25000"), eps: n("25000"), edli: n("25000"), employee: n("3000"), pension: n("2083"), employer: n("917"), unpaidDays: n("1.5") }]))
      .toBe("100200300400#~#ZOE ONEILRAO#~#62000#~#25000#~#25000#~#25000#~#3000#~#2083#~#917#~#2#~#0\r\n")
    expect(pfName("  A. B. Singh ")).toBe("A. B. SINGH")
  })
})

it("writes the general bank file, and a name cannot become a formula", () => {
  const file = BANK_FORMATS.CSV.make({ from: { holder: "Acme", accountNumber: "999", ifsc: "HDFC0001234" }, payDate: "2027-05-01", reference: "Salary 2027-04", rows: [{ code: "E1", name: "=HYPERLINK(1)", accountNumber: "0012345678", ifsc: "SBIN0000001", amount: D("50000") }] })
  expect(file.split("\r\n")[1]).toBe("'=HYPERLINK(1),0012345678,SBIN0000001,50000.00,2027-05-01,Salary 2027-04 E1,999")
})
