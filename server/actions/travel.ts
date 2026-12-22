"use server"

import { z } from "zod"
import { isDay } from "@/lib/hr-desk"
import { PER_DIEM_BANDS } from "@/lib/travel"
import { run, valid, type RunResult } from "@/server/run"
import {
  decideTravelExpense, decideTravelRequest, markPaidExpense, removeTravelExpense, removeTravelRequest,
  saveTravelAccess, saveTravelExpense, saveTravelRequest, type Decision,
} from "@/server/travel"

const id = z.string().min(1).max(100)
const day = (what: string) => z.string().refine(isDay, `Enter the ${what}`)
const money = (what: string) => z.number({ error: `${what}: enter a number` }).min(0, `${what} cannot be below 0`).max(1e9, `${what} is too large`)

const request = z.object({
  employeeId: z.string().min(1, "Choose the employee").max(100),
  fromCity: z.string().trim().min(1, "Enter the city you travel from").max(80, "The city can be up to 80 characters"),
  toCity: z.string().trim().min(1, "Enter the city you travel to").max(80, "The city can be up to 80 characters"),
  departureDate: day("departure date"),
  returnDate: day("return date"),
  purpose: z.string().trim().min(1, "Enter the purpose of the visit").max(2000, "The purpose can be up to 2000 characters"),
  billable: z.boolean(),
  customerName: z.string().trim().max(120, "The customer name can be up to 120 characters").optional().default(""),
  perDiem: z.enum(PER_DIEM_BANDS).nullable().default(null),
  visaAgreed: z.boolean().default(false),
  draft: z.boolean(),
})

/** The person for themselves, a manager for their team, HR for anyone. Submitting sends it for approval. */
export async function saveTravelRequestAction(orgSlug: string, input: z.input<typeof request>, requestId?: string): Promise<RunResult> {
  return run(orgSlug, "travel", (actor) => saveTravelRequest(actor, valid(request, input), requestId === undefined ? undefined : valid(id, requestId)))
}

const expense = z.object({
  employeeId: z.string().min(1, "Choose the employee").max(100),
  requestId: z.string().max(100).nullable().default(null),
  placeOfVisit: z.string().trim().min(1, "Enter the place of visit").max(120, "The place can be up to 120 characters"),
  tripStartDate: day("trip start date"),
  tripEndDate: day("trip end date"),
  purpose: z.string().trim().min(1, "Enter the purpose of the visit").max(2000, "The purpose can be up to 2000 characters"),
  totalAmount: money("Total amount"),
  tickets: money("Tickets").default(0),
  lodging: money("Lodging").default(0),
  incidentals: money("Incidentals").default(0),
  localConveyance: money("Local conveyance").default(0),
  misc: money("Misc").default(0),
  draft: z.boolean(),
})

export async function saveTravelExpenseAction(orgSlug: string, input: z.input<typeof expense>, expenseId?: string): Promise<RunResult> {
  return run(orgSlug, "travel", (actor) => saveTravelExpense(actor, valid(expense, input), expenseId === undefined ? undefined : valid(id, expenseId)))
}

const decision = z.enum(["approve", "reject", "cancel"])
const note = z.string().max(500).optional().default("")

export async function decideTravelRequestAction(orgSlug: string, requestId: string, what: Decision, text?: string): Promise<RunResult> {
  return run(orgSlug, "travel", (actor) => decideTravelRequest(actor, valid(id, requestId), valid(decision, what), valid(note, text)))
}

export async function decideTravelExpenseAction(orgSlug: string, expenseId: string, what: Decision, text?: string): Promise<RunResult> {
  return run(orgSlug, "travel", (actor) => decideTravelExpense(actor, valid(id, expenseId), valid(decision, what), valid(note, text)))
}

export async function removeTravelRequestAction(orgSlug: string, requestId: string): Promise<RunResult> {
  return run(orgSlug, "travel", (actor) => removeTravelRequest(actor, valid(id, requestId)))
}

export async function markPaidExpenseAction(orgSlug: string, expenseId: string): Promise<RunResult> {
  return run(orgSlug, "travel", (actor) => markPaidExpense(actor, valid(id, expenseId)))
}

const rolePatch = z.object({ employee: z.boolean(), manager: z.boolean(), finance_admin: z.boolean(), hr_admin: z.boolean() }).partial()
const accessPolicy = z.record(z.string().max(60), rolePatch)
export async function saveTravelAccessAction(orgSlug: string, input: unknown): Promise<RunResult> {
  return run(orgSlug, "travel-access", (actor) => saveTravelAccess(actor, valid(accessPolicy, input)))
}

export async function removeTravelExpenseAction(orgSlug: string, expenseId: string): Promise<RunResult> {
  return run(orgSlug, "travel", (actor) => removeTravelExpense(actor, valid(id, expenseId)))
}
