import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { asIcon, CATEGORY_NAME_MAX, categoryOptions, DEFAULT_CATEGORIES, DEFAULT_FAQS, faqMatches, FAQ_ANSWER_MAX, movedOrder, validateCategory, validateFaq } from "./helpdesk-cases"

describe("validateCategory", () => {
  const ok = { name: "IT Support", description: "Hardware and access", icon: "Laptop", active: true }
  it("accepts a good category", () => {
    expect(validateCategory(ok)).toEqual({ ok: true })
  })
  it("needs a name of at least two characters", () => {
    expect(validateCategory({ ...ok, name: " " })).toEqual({ problem: "Enter a category name" })
    expect(validateCategory({ ...ok, name: "A" })).toEqual({ problem: "Enter a category name" })
  })
  it("limits the name and description length", () => {
    expect(validateCategory({ ...ok, name: "x".repeat(CATEGORY_NAME_MAX + 1) })).toMatchObject({ problem: expect.stringContaining("name can be up to") })
    expect(validateCategory({ ...ok, description: "x".repeat(201) })).toMatchObject({ problem: expect.stringContaining("description can be up to") })
  })
})

describe("validateFaq", () => {
  const ok = { question: "How do I apply for leave?", answer: "Open the Leave page and click Apply.", categoryId: null, published: true }
  it("accepts a good FAQ", () => {
    expect(validateFaq(ok)).toEqual({ ok: true })
  })
  it("needs a question and an answer", () => {
    expect(validateFaq({ ...ok, question: "Hi" })).toEqual({ problem: "Enter the question" })
    expect(validateFaq({ ...ok, answer: "no" })).toEqual({ problem: "Enter the answer" })
  })
  it("limits the answer length", () => {
    expect(validateFaq({ ...ok, answer: "x".repeat(FAQ_ANSWER_MAX + 1) })).toMatchObject({ problem: expect.stringContaining("answer can be up to") })
  })
})

describe("faqMatches", () => {
  const faq = { question: "How do I check attendance?", answer: "Open the Attendance page.", category: "Attendance Rectification" }
  it("matches an empty query", () => {
    expect(faqMatches("", faq)).toBe(true)
    expect(faqMatches("   ", faq)).toBe(true)
  })
  it("matches the question, answer or category, ignoring case", () => {
    expect(faqMatches("ATTENDANCE", faq)).toBe(true)
    expect(faqMatches("open the", faq)).toBe(true)
    expect(faqMatches("rectification", faq)).toBe(true)
  })
  it("does not match unrelated words", () => {
    expect(faqMatches("payroll", faq)).toBe(false)
  })
})

describe("asIcon", () => {
  it("keeps a known icon and falls back otherwise", () => {
    expect(asIcon("Laptop")).toBe("Laptop")
    expect(asIcon("NotAnIcon")).toBe("HelpCircle")
    expect(asIcon(null)).toBe("HelpCircle")
  })
})

describe("defaults", () => {
  it("ship starter content for a new company", () => {
    expect(DEFAULT_CATEGORIES.length).toBeGreaterThan(0)
    expect(DEFAULT_CATEGORIES.map((c) => c.name)).toContain("Attendance Rectification")
    // Every default FAQ names a category that exists in the default categories
    const names = new Set(DEFAULT_CATEGORIES.map((c) => c.name))
    for (const f of DEFAULT_FAQS) expect(names.has(f.category)).toBe(true)
  })
  it("match what the migration gave companies that existed before Ask Us", () => {
    const sql = readFileSync("prisma/migrations/20261231100000_helpdesk_default_content/migration.sql", "utf8")
    const q = (v: string) => `'${v.replace(/'/g, "''")}'`
    DEFAULT_CATEGORIES.forEach((c, i) => expect(sql).toContain(`(${q(c.name)}, ${q(c.description)}, ${q(c.icon)}, ${i})`))
    for (const f of DEFAULT_FAQS) {
      expect(sql).toContain(q(f.question))
      expect(sql).toContain(q(f.answer))
    }
  })
})

describe("movedOrder", () => {
  const ids = ["a", "b", "c", "d"]
  it("swaps an item with its neighbour", () => {
    expect(movedOrder(ids, "c", "up")).toEqual(["a", "c", "b", "d"])
    expect(movedOrder(ids, "a", "down")).toEqual(["b", "a", "c", "d"])
  })
  it("cannot move past either end, or an unknown item", () => {
    expect(movedOrder(ids, "a", "up")).toBeNull()
    expect(movedOrder(ids, "d", "down")).toBeNull()
    expect(movedOrder(ids, "x", "up")).toBeNull()
  })
  it("does not change the list it was given", () => {
    movedOrder(ids, "b", "up")
    expect(ids).toEqual(["a", "b", "c", "d"])
  })
})

describe("categoryOptions", () => {
  it("lists the Ask Us categories first, in their order", () => {
    expect(categoryOptions(["Letter Request", "IT Support"], [])).toEqual(["Letter Request", "IT Support"])
  })
  it("adds other categories the tickets carry, once each, sorted", () => {
    const tickets = [{ category: "IT" }, { category: "General" }, { category: "IT Support" }, { category: "IT" }]
    expect(categoryOptions(["IT Support"], tickets)).toEqual(["IT Support", "General", "IT"])
  })
})
