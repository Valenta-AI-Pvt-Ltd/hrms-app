import { describe, expect, it } from "vitest"
import { applyPayment, describePayment, maskPayment, paymentChanges } from "./payment-fields"

describe("payment fields", () => {
  it("cleans numbers and keeps only differences", () => {
    expect(paymentChanges({ uan: "100200300400" }, { aadhaar: "2345 6789 0123", ifsc: "hdfc0001234", uan: "100200300400", junk: "x" })).toEqual({
      ok: true,
      value: { ifsc: "HDFC0001234", aadhaar: "234567890123" },
    })
  })
  it("refuses wrong numbers without repeating them", () => {
    const wrong: Record<string, string>[] = [{ aadhaar: "1234" }, { ifsc: "HDFC1001234" }, { accountNumber: "12-34" }, { uan: "1".repeat(13) }, { esiNumber: "123456789" }]
    for (const bad of wrong) {
      const r = paymentChanges({}, bad)
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.message).not.toContain(Object.values(bad)[0])
    }
  })
  it("removes with an empty value", () => {
    const r = paymentChanges({ pan: "ABCDE1234F", bankName: "A" }, { pan: "" })
    expect(r).toEqual({ ok: true, value: { pan: "" } })
    expect(applyPayment({ pan: "ABCDE1234F", bankName: "A" }, { pan: "" })).toEqual({ bankName: "A" })
  })
  it("hides all but the last 4", () => {
    expect(maskPayment({ bankName: "HDFC", accountNumber: "50100012345678" })).toEqual({ bankName: "HDFC", accountNumber: "••••5678" })
    expect(maskPayment({ pan: "AB123", accountNumber: "123456" })).toEqual({ pan: "••••3", accountNumber: "••••6" })
    expect(describePayment({}, { pan: "ABCDE1234F" })).toEqual([{ label: "PAN / tax number", from: "", to: "••••234F" }])
    expect(describePayment({}, { pan: "ABCDE1234F" }, true)[0].to).toBe("ABCDE1234F")
  })
})
