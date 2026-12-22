"use server"

import { z } from "zod"
import { addProject, closeProject, decideProject, withdrawProject } from "@/server/projects"
import { run, valid, type RunResult } from "@/server/run"

const id = z.string().min(1).max(100)
const input = z.object({
  name: z.string().trim().min(2, "Enter the project name (at least 2 characters)").max(80, "The name can be up to 80 characters").refine((v) => v.toLowerCase() !== "break", "Choose another name"),
  client: z.string().trim().max(80, "The client can be up to 80 characters"),
  note: z.string().trim().max(500, "Use up to 500 characters"),
})

/** Managers and HR add a project; anybody else asks for one. */
export async function addTimeProject(orgSlug: string, v: unknown): Promise<RunResult> {
  return run(orgSlug, "project", (actor) => addProject(actor, valid(input, v)))
}

export async function decideTimeProject(orgSlug: string, projectId: string, approve: boolean, reason: string): Promise<RunResult> {
  return run(orgSlug, "project", async (actor) => {
    const yes = valid(z.boolean(), approve)
    await decideProject(actor, valid(id, projectId), yes, valid(z.string().trim().max(500, "Use up to 500 characters"), reason))
    return yes ? "Project approved" : "Project rejected"
  })
}

export async function closeTimeProject(orgSlug: string, projectId: string, close: boolean): Promise<RunResult> {
  return run(orgSlug, "project", async (actor) => {
    const yes = valid(z.boolean(), close)
    await closeProject(actor, valid(id, projectId), yes)
    return yes ? "Project closed" : "Project opened again"
  })
}

export async function withdrawTimeProject(orgSlug: string, projectId: string): Promise<RunResult> {
  return run(orgSlug, "project", async (actor) => {
    await withdrawProject(actor, valid(id, projectId))
    return "Request withdrawn"
  })
}
