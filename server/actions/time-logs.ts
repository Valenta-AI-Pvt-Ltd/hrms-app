"use server"

import { z } from "zod"
import { addTime, deleteTime, startTimer, stopTimer } from "@/server/time-logs"
import { run, valid, type RunResult } from "@/server/run"

const what = z.object({
  client: z.string().trim().max(80, "The client can be up to 80 characters").default(""),
  project: z.string().trim().min(1, "Choose a project first").max(80, "The project can be up to 80 characters"),
  task: z.string().trim().max(120, "Use up to 120 characters"),
  billable: z.boolean(),
})
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date").refine((v) => new Date(`${v}T00:00:00Z`).toJSON()?.startsWith(v), "Enter a valid date")
const hours = z.number("Enter hours between 0.25 and 24").min(0.25, "Enter hours between 0.25 and 24").max(24, "Enter hours between 0.25 and 24")
const read = (input: unknown) => {
  const w = valid(what, input)
  return { ...w, client: w.client || null, task: w.task || null }
}

const others = z.array(z.string().trim().min(1).max(80)).max(5, "Choose up to 6 projects").default([])

/** A timer on one project, or shared by several: `also` are the other projects. */
export async function startTimeLog(orgSlug: string, input: unknown, also?: unknown): Promise<RunResult> {
  return run(orgSlug, "time-log", async (actor) => {
    return startTimer(actor, read(input), valid(others, also ?? []))
  })
}

export async function stopTimeLog(orgSlug: string): Promise<RunResult> {
  return run(orgSlug, "time-log", async (actor) => {
    return stopTimer(actor)
  })
}

export async function addTimeLog(orgSlug: string, date: string, time: number, input: unknown): Promise<RunResult> {
  return run(orgSlug, "time-log", async (actor) => {
    await addTime(actor, valid(day, date), [{ minutes: Math.round(valid(hours, time) * 60), w: read(input) }])
    return "Saved"
  })
}

const several = z
  .array(z.object({ project: z.string(), hours: z.number() }))
  .min(1, "Choose a project first")
  .max(6, "Choose up to 6 projects")
  .refine((l) => new Set(l.map((x) => x.project.trim().toLowerCase())).size === l.length, "Each project can be chosen once")

/** The same work item and type on several projects, each with its own hours. */
export async function addTimeLogs(orgSlug: string, date: string, items: unknown, input: unknown): Promise<RunResult> {
  return run(orgSlug, "time-log", async (actor) => {
    const common = valid(what.omit({ project: true }), input)
    const list = valid(several, items).map((i) => ({
      minutes: Math.round(valid(hours, i.hours) * 60),
      w: read({ ...common, project: i.project }),
    }))
    await addTime(actor, valid(day, date), list)
    return list.length > 1 ? `Saved on ${list.length} projects` : "Saved"
  })
}

export async function deleteTimeLog(orgSlug: string, id: string): Promise<RunResult> {
  return run(orgSlug, "time-log", async (actor) => {
    await deleteTime(actor, valid(z.string().min(1).max(100), id))
    return "Deleted"
  })
}
