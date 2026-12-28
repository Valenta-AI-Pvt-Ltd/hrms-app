import { describe, expect, it } from "vitest"
import {
  checkAnswer,
  normalizeField,
  slugify,
  validateField,
  type FieldDraft,
} from "./form-templates"

const field = (over: Partial<FieldDraft> = {}): FieldDraft => ({ label: "Full name", type: "TEXT", required: false, options: [], help: "", ...over })

describe("slugify", () => {
  it("makes a stable, safe key from a label", () => {
    expect(slugify("3-Month Salary Slip")).toBe("3_month_salary_slip")
    expect(slugify("  12th Grade Mark Sheet  ")).toBe("12th_grade_mark_sheet")
  })
  it("never returns an empty key", () => {
    expect(slugify("!!!")).toBe("field")
    expect(slugify("")).toBe("field")
  })
})

describe("validateField", () => {
  it("needs a label", () => {
    expect(validateField(field({ label: "" })).ok).toBe(false)
  })
  it("requires options for choice types", () => {
    expect(validateField(field({ type: "DROPDOWN", options: [] })).ok).toBe(false)
    expect(validateField(field({ type: "DROPDOWN", options: ["Yes", "No"] })).ok).toBe(true)
  })
  it("rejects duplicate options", () => {
    expect(validateField(field({ type: "RADIO", options: ["A", "a"] })).ok).toBe(false)
  })
  it("does not require options for non-choice types", () => {
    expect(validateField(field({ type: "FILE", options: [] })).ok).toBe(true)
  })
})

describe("normalizeField", () => {
  it("keeps options only for choice types and generates a key from the label", () => {
    const n = normalizeField(field({ label: "Blood group", type: "TEXT", options: ["A", "B"] }), 2)
    expect(n.key).toBe("blood_group")
    expect(n.options).toEqual([])
    expect(n.order).toBe(2)
  })
  it("keeps a given key and trims options for choice types", () => {
    const n = normalizeField(field({ key: "shift", label: "Shift", type: "DROPDOWN", options: [" Day ", "", "Night"] }), 0)
    expect(n.key).toBe("shift")
    expect(n.options).toEqual(["Day", "Night"])
  })
})

describe("checkAnswer", () => {
  const f = (type: string, options: string[] = []) => ({ label: "Q", type, options })

  it("lets an empty answer through", () => {
    expect(checkAnswer(f("NUMBER"), "  ")).toEqual({ ok: true, value: "" })
    expect(checkAnswer(f("CHECKBOX", ["A"]), "")).toEqual({ ok: true, value: "" })
  })

  it("checks numbers, emails and dates", () => {
    expect(checkAnswer(f("NUMBER"), "12.5")).toEqual({ ok: true, value: "12.5" })
    expect(checkAnswer(f("NUMBER"), "abc").ok).toBe(false)
    expect(checkAnswer(f("EMAIL"), "A@B.co")).toEqual({ ok: true, value: "a@b.co" })
    expect(checkAnswer(f("EMAIL"), "not-mail").ok).toBe(false)
    expect(checkAnswer(f("DATE"), "2026-02-28")).toEqual({ ok: true, value: "2026-02-28" })
    expect(checkAnswer(f("DATE"), "2026-02-30").ok).toBe(false)
  })

  it("only takes listed choices", () => {
    expect(checkAnswer(f("DROPDOWN", ["Yes", "No"]), "No")).toEqual({ ok: true, value: "No" })
    expect(checkAnswer(f("RADIO", ["Yes", "No"]), "Maybe").ok).toBe(false)
    expect(checkAnswer(f("CHECKBOX", ["A", "B", "C"]), '["C","A","A"]')).toEqual({ ok: true, value: '["A","C"]' })
    expect(checkAnswer(f("CHECKBOX", ["A"]), '["Z"]').ok).toBe(false)
    expect(checkAnswer(f("CHECKBOX", ["A"]), "not json").ok).toBe(false)
  })

  it("limits text length", () => {
    expect(checkAnswer(f("TEXT"), "x".repeat(500)).ok).toBe(true)
    expect(checkAnswer(f("TEXT"), "x".repeat(501))).toEqual({ ok: false, error: "Q: keep it under 500 characters" })
    expect(checkAnswer(f("TEXTAREA"), "x".repeat(5000)).ok).toBe(true)
  })
})

describe("file access and reserved section", () => {
  const base = { label: "Pay stubs", type: "FILE" as const, required: false, options: [], help: "" }

  it("protects files as pay data unless ID is chosen", () => {
    expect(normalizeField(base, 0).fileAccess).toBe("PAY")
    expect(normalizeField({ ...base, fileAccess: "ID" }, 0).fileAccess).toBe("ID")
    expect(normalizeField({ ...base, type: "TEXT", fileAccess: "ID" }, 0).fileAccess).toBe("PAY")
  })

  it("does not let a section use the name kept for removed answers", () => {
    expect(validateField({ ...base, section: "answers to removed fields " }).ok).toBe(false)
    expect(validateField({ ...base, section: "Payslips" }).ok).toBe(true)
  })
})
