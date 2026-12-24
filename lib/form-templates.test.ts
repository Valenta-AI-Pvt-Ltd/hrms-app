import { describe, expect, it } from "vitest"
import {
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
