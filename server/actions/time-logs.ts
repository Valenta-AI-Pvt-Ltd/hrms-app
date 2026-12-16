"use server"

import { z } from "zod"
import { addTime, addToTimesheet, deleteTime, startTimer, stopTimer } from "@/server/time-logs"
import { run, valid, type RunResult } from "@/server/run"

const what = z.object({
  project: z.string().trim().min(1, "Pick or type a project first").max(80, "The project can be up to 80 characters"),
  task: z.string().trim().max(120, "Use up to 120 characters"),
  billable: z.boolean(),
})
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date").refine((v) => new Date(`${v}T00:00:00Z`).toJSON()?.startsWith(v), "Enter a valid date")
const hours = z.number("Enter hours between 0.25 and 24").min(0.25, "Enter hours between 0.25 and 24").max(24, "Enter hours between 0.25 and 24")
const read = (input: unknown) => {
  const w = valid(what, input)
  return { ...w, task: w.task || null }
}

export async function startTimeLog(orgSlug: string, input: unknown): Promise<RunResult> {
  return run(orgSlug, "time-log", async (actor) => {
    await startTimer(actor, read(input))
    return "Timer started"
  })
}

export async function stopTimeLog(orgSlug: string): Promise<RunResult> {
  return run(orgSlug, "time-log", async (actor) => {
    await stopTimer(actor)
    return "Saved"
  })
}

export async function addTimeLog(orgSlug: string, date: string, time: number, input: unknown): Promise<RunResult> {
  return run(orgSlug, "time-log", async (actor) => {
    await addTime(actor, valid(day, date), Math.round(valid(hours, time) * 60), read(input))
    return "Saved"
  })
}

export async function deleteTimeLog(orgSlug: string, id: string): Promise<RunResult> {
  return run(orgSlug, "time-log", async (actor) => {
    await deleteTime(actor, valid(z.string().min(1).max(100), id))
    return "Deleted"
  })
}

export async function logsToTimesheet(orgSlug: string, date: string): Promise<RunResult> {
  return run(orgSlug, "time-log", async (actor) => {
    await addToTimesheet(actor, valid(day, date))
    return "Added to the timesheet of this week"
  })
}
