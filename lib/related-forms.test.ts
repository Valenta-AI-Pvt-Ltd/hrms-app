import { describe, expect, it } from "vitest"
import { documentType } from "@/lib/document-types"
import { entryCode, entryLines, FORM_NAMES, mayAdd, mayChange, parseEntry, RELATED_FORMS, statusAfterSave } from "@/lib/related-forms"

const expense = { title: "Client visit", expenseDate: "2026-12-01", category: "Hotel", amount: "12,500.5", currency: "INR" }
const message = (r: ReturnType<typeof parseEntry>) => (r.ok ? "" : r.message)

describe("related forms", () => {
  it("has a known file type for every form with a file", () => {
    for (const f of FORM_NAMES) if (RELATED_FORMS[f].file) expect(documentType(RELATED_FORMS[f].file!)?.form).toBe(f)
  })

  it("checks the values", () => {
    expect(parseEntry("travelExpense", { ...expense, hacker: "x" })).toEqual({
      ok: true,
      value: { title: "Client visit", travelId: null, expenseDate: "2026-12-01", category: "Hotel", amount: "12500.5", currency: "INR", notes: null },
    })
    expect(message(parseEntry("travelExpense", { ...expense, title: " " }))).toBe("What was it for is required")
    for (const amount of ["-5", "1e9", "12.345", "abc", "0"]) expect(parseEntry("travelExpense", { ...expense, amount }).ok, amount).toBe(false)
    expect(message(parseEntry("travelExpense", { ...expense, category: "Yacht" }))).toBe("Category: choose one from the list")
    expect(message(parseEntry("training", { title: "A", status: "Planned", cost: "10" }))).toBe("Choose the currency")
    expect(parseEntry("training", { title: "A", status: "Planned", days: "1.5" }).ok).toBe(false)
    expect(message(parseEntry("asset", { assetName: "Laptop", status: "In use", agreementStartDate: "2026-12-02", returnDate: "2026-12-01" }))).toBe(
      "Return date cannot be before the agreement start date"
    )
  })

  it("who may add and change", () => {
    const hr = { isHr: true, isSelf: false }
    const own = { isHr: false, isSelf: true }
    const hrOwn = { isHr: true, isSelf: true }
    const other = { isHr: false, isSelf: false }
    for (const f of FORM_NAMES) {
      const request = !!RELATED_FORMS[f].request
      expect(mayAdd(hr, f)).toBe(true)
      expect(mayAdd(own, f)).toBe(request)
      expect(mayAdd(other, f)).toBe(false)
      expect(mayChange(own, f, "PENDING")).toBe(request)
      expect(mayChange(own, f, "APPROVED")).toBe(false)
      expect(mayChange(hrOwn, f, "APPROVED")).toBe(!request) // HR cannot change their own approved request
      expect(mayChange(other, f, "PENDING")).toBe(false)
    }
    expect(statusAfterSave(own, "travelRequest", "REJECTED")).toBe("PENDING")
    expect(statusAfterSave(hrOwn, "travelRequest")).toBe("PENDING")
    expect(statusAfterSave(hr, "travelRequest")).toBe("APPROVED")
    expect(statusAfterSave(hr, "travelRequest", "PENDING")).toBe("PENDING")
    expect(statusAfterSave(hr, "asset")).toBeNull()
  })

  it("shows the values", () => {
    expect(entryCode("travelRequest", 12)).toBe("TR-12")
    expect(entryLines("travelExpense", { ...expense, amount: "12500.5", notes: null }).map((l) => l.value)).toEqual(["Client visit", "1 Dec 2026", "Hotel", "INR 12,500.50"])
  })
})
