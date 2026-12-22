// Help desk "Ask Us" and FAQ rules: validation, icons, search and the starter content a new
// company gets. Pure, no database access, so the forms and the server agree and it can be tested.

export const CATEGORY_NAME_MAX = 60
export const CATEGORY_DESC_MAX = 200
export const FAQ_QUESTION_MAX = 200
export const FAQ_ANSWER_MAX = 4000
/** Requests a person may raise in an hour. Each one notifies every HR user. The same as the old ticket form. */
export const RAISE_PER_HOUR = 10

/** Icons HR can pick for an Ask Us card. The keys match lucide icon names used on the page. */
export const CATEGORY_ICONS = ["HelpCircle", "Laptop", "Wallet", "FileText", "Receipt", "CalendarClock", "Users", "Plane", "Building2", "ShieldCheck"] as const
export type CategoryIcon = (typeof CATEGORY_ICONS)[number]
export const DEFAULT_ICON: CategoryIcon = "HelpCircle"
export const asIcon = (v: string | null | undefined): CategoryIcon => (CATEGORY_ICONS as readonly string[]).includes(v ?? "") ? (v as CategoryIcon) : DEFAULT_ICON

export type CategoryInput = { name: string; description: string; icon: string; active: boolean }

export function validateCategory(v: CategoryInput): { ok: true } | { problem: string } {
  const name = v.name?.trim() ?? ""
  if (name.length < 2) return { problem: "Enter a category name" }
  if (name.length > CATEGORY_NAME_MAX) return { problem: `The name can be up to ${CATEGORY_NAME_MAX} characters` }
  if ((v.description?.length ?? 0) > CATEGORY_DESC_MAX) return { problem: `The description can be up to ${CATEGORY_DESC_MAX} characters` }
  return { ok: true }
}

export type FaqInput = { question: string; answer: string; categoryId: string | null; published: boolean }

export function validateFaq(v: FaqInput): { ok: true } | { problem: string } {
  const q = v.question?.trim() ?? ""
  const a = v.answer?.trim() ?? ""
  if (q.length < 5) return { problem: "Enter the question" }
  if (q.length > FAQ_QUESTION_MAX) return { problem: `The question can be up to ${FAQ_QUESTION_MAX} characters` }
  if (a.length < 5) return { problem: "Enter the answer" }
  if (a.length > FAQ_ANSWER_MAX) return { problem: `The answer can be up to ${FAQ_ANSWER_MAX} characters` }
  return { ok: true }
}

/** Does a FAQ match the search box? Matches the question, the answer or the category name. */
export const faqMatches = (q: string, faq: { question: string; answer: string; category: string | null }) => {
  const needle = q.trim().toLowerCase()
  if (!needle) return true
  return [faq.question, faq.answer, faq.category ?? ""].some((s) => s.toLowerCase().includes(needle))
}

/**
 * The ids in their new order after moving one item up or down, or null when it cannot move.
 * The whole list is then saved as 0, 1, 2…, so gaps left by deleted items never misplace a move.
 */
export function movedOrder(ids: string[], id: string, dir: "up" | "down"): string[] | null {
  const i = ids.indexOf(id)
  const j = dir === "up" ? i - 1 : i + 1
  if (i < 0 || j < 0 || j >= ids.length) return null
  const next = [...ids]
  ;[next[i], next[j]] = [next[j], next[i]]
  return next
}

/**
 * The categories to filter by: the company's Ask Us categories in their order, then any other
 * category the tickets carry (from the old form, a general request, or a category renamed since).
 */
export function categoryOptions(askUs: string[], tickets: { category: string }[]): string[] {
  const seen = new Set(askUs)
  const others = [...new Set(tickets.map((t) => t.category))].filter((c) => c && !seen.has(c)).sort((a, b) => a.localeCompare(b))
  return [...askUs, ...others]
}

/**
 * The categories and FAQs a brand-new company starts with, so Ask Us is not empty on day one.
 * Companies that existed before Ask Us got the same set from the migration
 * 20261231100000_helpdesk_default_content: keep the two in step when this list changes.
 */
export const DEFAULT_CATEGORIES: { name: string; description: string; icon: CategoryIcon }[] = [
  { name: "General Queries", description: "Ask us anything about your workplace", icon: "HelpCircle" },
  { name: "Attendance Rectification", description: "Request manual rectification of attendance", icon: "CalendarClock" },
  { name: "IT Support", description: "Hardware, software and access requests", icon: "Laptop" },
  { name: "Finance & Payroll", description: "Salary, reimbursements and tax queries", icon: "Wallet" },
  { name: "Letter Request", description: "Experience, address and other letters", icon: "FileText" },
]

export const DEFAULT_FAQS: { question: string; answer: string; category: string }[] = [
  {
    question: "How can I check my attendance for a particular date?",
    answer: 'Open the Attendance page from the left menu. In the list view you can see your check-in and check-out for any day, and open a day for its full log.',
    category: "Attendance Rectification",
  },
  {
    question: "How many times can attendance correction be requested?",
    answer: "Attendance correction is available up to twice per employee in a calendar year. Please check your daily check-in and check-out logs before raising a request.",
    category: "Attendance Rectification",
  },
  {
    question: "How do I request an experience or address letter?",
    answer: 'Raise a request under "Letter Request" from the Ask Us tab. Mention the letter you need and the address it should be sent to, and HR will share it with you.',
    category: "Letter Request",
  },
]
