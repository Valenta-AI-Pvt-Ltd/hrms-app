import { describe, expect, it } from "vitest"
import {
  normalizeField,
  slugify,
  validateField,
  validateFields,
  validateTemplateMeta,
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

describe("validateTemplateMeta", () => {
  it("needs a name", () => {
    expect(validateTemplateMeta({ name: " ", country: "", description: "" }).ok).toBe(false)
  })
  it("accepts a blank country (any country) and a known country", () => {
    expect(validateTemplateMeta({ name: "India joiners", country: "", description: "" }).ok).toBe(true)
    expect(validateTemplateMeta({ name: "UK joiners", country: "United Kingdom", description: "" }).ok).toBe(true)
  })
  it("rejects an unknown country", () => {
    expect(validateTemplateMeta({ name: "X", country: "Narnia", description: "" }).ok).toBe(false)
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

describe("validateFields", () => {
  it("rejects two fields that resolve to the same key", () => {
    const res = validateFields([field({ label: "Pan Card" }), field({ label: "PAN card" })])
    expect(res.ok).toBe(false)
  })
  it("accepts distinct fields", () => {
    expect(validateFields([field({ label: "PAN" }), field({ label: "Aadhaar" })]).ok).toBe(true)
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
