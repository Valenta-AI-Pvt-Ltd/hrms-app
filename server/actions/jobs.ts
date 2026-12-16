"use server"

import { z } from "zod"
import { notifyEmployee } from "@/lib/notify"
import { deleteJob, saveJob, setJobDone } from "@/server/jobs"
import { run, valid, type RunResult } from "@/server/run"

const id = z.string().min(1).max(100)
const day = z
  .string()
  .regex(/^(20\d{2}-\d{2}-\d{2})?$/, "Enter a valid date")
  .refine((v) => !v || new Date(`${v}T00:00:00Z`).toJSON()?.startsWith(v), "Enter a valid date")
  .transform((v) => (v ? new Date(`${v}T00:00:00Z`) : null))
const job = z
  .object({
    name: z.string().trim().min(2, "Give the job a name").max(80, "The name can be up to 80 characters"),
    description: z.string().trim().max(1000, "The description can be up to 1,000 characters"),
    estimatedHours: z.number("Estimated hours must be a number").positive("Estimated hours must be above 0").max(100_000, "That is too many hours").nullable(),
    startDate: day,
    endDate: day,
    members: z.array(id).min(1, "Choose at least one person").max(500),
  })
  .refine((j) => !j.startDate || !j.endDate || j.endDate >= j.startDate, "The end date cannot be before the start date")

export async function saveWorkJob(orgSlug: string, jobId: string | null, input: unknown): Promise<RunResult> {
  return run(orgSlug, "job", async (actor) => {
    const data = valid(job, input)
    const added = await saveJob(actor, jobId === null ? null : valid(id, jobId), data)
    await Promise.all(
      added.map((employeeId) =>
        notifyEmployee({ orgId: actor.orgId, employeeId, title: "You were added to a job", body: data.name, type: "job", link: `/${actor.orgSlug}?tab=jobs` })
      )
    )
    return "Saved"
  })
}

export async function markJobDone(orgSlug: string, jobId: string, done: boolean): Promise<RunResult> {
  return run(orgSlug, "job", async (actor) => {
    await setJobDone(actor, valid(id, jobId), done === true)
    return done ? "Marked as done" : "Opened again"
  })
}

export async function deleteWorkJob(orgSlug: string, jobId: string): Promise<RunResult> {
  return run(orgSlug, "job", async (actor) => {
    await deleteJob(actor, valid(id, jobId))
    return "Deleted"
  })
}
