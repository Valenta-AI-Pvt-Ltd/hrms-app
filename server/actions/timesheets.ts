"use server"

import { z } from "zod"
import { run, valid, type RunResult } from "@/server/run"
import { decideTimesheet, MAX_LINES, saveBlock, saveDayNote, saveEntry, submitDay } from "@/server/timesheets"

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date").refine((v) => new Date(`${v}T00:00:00Z`).toJSON()?.startsWith(v), "Enter a valid date")
const id = z.string().min(1).max(100)
const seenVersion = z.string("Reload the page and check this timesheet again").min(1, "Reload the page and check this timesheet again").max(40)
const note = z.string().trim().max(500, "Use up to 500 characters")
const entry = z.object({
  client: z.string().trim().max(80, "The client can be up to 80 characters"),
  project: z.string().trim().max(80, "The project can be up to 80 characters"),
  task: z.string().trim().max(120, "The task can be up to 120 characters"),
  billable: z.boolean(),
  isBreak: z.boolean(),
  from: z.string().max(5),
  to: z.string().max(5),
})

/** Adds an entry to a day, or changes the one with `entryId`. */
export async function saveTimesheetEntry(orgSlug: string, date: string, input: unknown, entryId?: string): Promise<RunResult> {
  return run(orgSlug, "timesheet", async (actor) => {
    await saveEntry(actor, valid(day, date), valid(entry, input), valid(id.optional(), entryId))
    return "Saved"
  })
}

const block = z.object({
  from: z.string().max(5),
  to: z.string().max(5),
  lines: z
    .array(
      z.object({
        project: z.string().trim().max(80, "The project can be up to 80 characters"),
        task: z.string().trim().max(120, "The task can be up to 120 characters"),
        billable: z.boolean(),
        minutes: z.number().int().min(0).max(1440),
      })
    )
    .min(1, "Add at least one project")
    .max(MAX_LINES, `Add up to ${MAX_LINES} projects at once`),
})

/** One block of time shared by one or more projects. */
export async function saveTimesheetBlock(orgSlug: string, date: string, input: unknown): Promise<RunResult> {
  return run(orgSlug, "timesheet", async (actor) => {
    const v = valid(block, input)
    await saveBlock(actor, valid(day, date), v)
    return v.lines.length > 1 ? `${v.lines.length} projects added` : "Saved"
  })
}

export async function saveTimesheetDraft(orgSlug: string, date: string, text: string): Promise<RunResult> {
  return run(orgSlug, "timesheet", async (actor) => {
    await saveDayNote(actor, valid(day, date), valid(note, text))
    return "Draft saved"
  })
}

export async function submitTimesheet(orgSlug: string, date: string, text: string): Promise<RunResult> {
  return run(orgSlug, "timesheet", async (actor) => {
    const { approved } = await submitDay(actor, valid(day, date), valid(note, text))
    return approved ? "Submitted and approved: you have no approver" : "Submitted for approval"
  })
}

/** Approves or sends back. `seen` is the version on the approver's screen. */
export async function reviewTimesheet(orgSlug: string, timesheetId: string, approve: boolean, comment: string, seen: string): Promise<RunResult> {
  return run(orgSlug, "timesheet", async (actor) => {
    const yes = valid(z.boolean(), approve)
    await decideTimesheet(actor, valid(id, timesheetId), yes, valid(note, comment), valid(seenVersion, seen))
    return yes ? "Timesheet approved" : "Timesheet sent back to the employee"
  })
}
