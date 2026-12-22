"use server"

import { z } from "zod"
import { UserError } from "@/lib/employee-edit"
import { CATEGORY_DESC_MAX, CATEGORY_ICONS, CATEGORY_NAME_MAX, FAQ_ANSWER_MAX, FAQ_QUESTION_MAX, RAISE_PER_HOUR } from "@/lib/helpdesk-cases"
import { allowCall } from "@/lib/rate-limit"
import { run, valid, type RunResult } from "@/server/run"
import {
  moveCategory, moveFaq, raiseCase, removeCategory, removeFaq, saveCategory, saveFaq,
} from "@/server/helpdesk-cases"

const id = z.string().min(1).max(100)
const dir = z.enum(["up", "down"])

const category = z.object({
  name: z.string().trim().min(2, "Enter a category name").max(CATEGORY_NAME_MAX, `The name can be up to ${CATEGORY_NAME_MAX} characters`),
  description: z.string().trim().max(CATEGORY_DESC_MAX, `The description can be up to ${CATEGORY_DESC_MAX} characters`).default(""),
  icon: z.enum(CATEGORY_ICONS).default("HelpCircle"),
  active: z.boolean().default(true),
})

export async function saveCategoryAction(orgSlug: string, input: z.input<typeof category>, categoryId?: string): Promise<RunResult> {
  return run(orgSlug, "helpdesk-cat", (actor) => saveCategory(actor, valid(category, input), categoryId === undefined ? undefined : valid(id, categoryId)))
}
export async function removeCategoryAction(orgSlug: string, categoryId: string): Promise<RunResult> {
  return run(orgSlug, "helpdesk-cat", (actor) => removeCategory(actor, valid(id, categoryId)))
}
export async function moveCategoryAction(orgSlug: string, categoryId: string, where: "up" | "down"): Promise<RunResult> {
  return run(orgSlug, "helpdesk-cat", (actor) => moveCategory(actor, valid(id, categoryId), valid(dir, where)))
}

const faq = z.object({
  question: z.string().trim().min(5, "Enter the question").max(FAQ_QUESTION_MAX, `The question can be up to ${FAQ_QUESTION_MAX} characters`),
  answer: z.string().trim().min(5, "Enter the answer").max(FAQ_ANSWER_MAX, `The answer can be up to ${FAQ_ANSWER_MAX} characters`),
  categoryId: z.string().max(100).nullable().default(null),
  published: z.boolean().default(true),
})

export async function saveFaqAction(orgSlug: string, input: z.input<typeof faq>, faqId?: string): Promise<RunResult> {
  return run(orgSlug, "helpdesk-faq", (actor) => saveFaq(actor, valid(faq, input), faqId === undefined ? undefined : valid(id, faqId)))
}
export async function removeFaqAction(orgSlug: string, faqId: string): Promise<RunResult> {
  return run(orgSlug, "helpdesk-faq", (actor) => removeFaq(actor, valid(id, faqId)))
}
export async function moveFaqAction(orgSlug: string, faqId: string, where: "up" | "down"): Promise<RunResult> {
  return run(orgSlug, "helpdesk-faq", (actor) => moveFaq(actor, valid(id, faqId), valid(dir, where)))
}

const raise = z.object({
  categoryId: z.string().max(100), // empty: a general request, only while there are no categories
  title: z.string().trim().min(3, "Title must be 3 to 120 characters").max(120, "Title must be 3 to 120 characters"),
  description: z.string().trim().min(5, "Description must be 5 to 2000 characters").max(2000, "Description must be 5 to 2000 characters"),
})

export async function raiseCaseAction(orgSlug: string, input: z.input<typeof raise>): Promise<RunResult & { id?: string }> {
  let newId: string | undefined
  const r = await run(orgSlug, "helpdesk-raise", async (actor) => {
    // Shares the old ticket form's key, so the two together allow 10 an hour
    if (!allowCall(`ticket:${actor.userId}`, RAISE_PER_HOUR, 60 * 60 * 1000)) throw new UserError("Too many requests in the last hour. Try again later.")
    const out = await raiseCase(actor, valid(raise, input))
    newId = out.id
    return "Your request has been raised"
  })
  return { ...r, id: newId }
}
