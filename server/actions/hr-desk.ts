"use server"

import { z } from "zod"
import { requireActor } from "@/lib/access"
import { MAX_TEXT, STATUSES } from "@/lib/hr-desk"
import { answerRequest, rateRequest } from "@/server/hr-desk"
import { PROFILE_REVIEWERS } from "@/server/profile-requests"
import { me, run, valid, type RunResult } from "@/server/run"

// A new request is sent to /api/hr-requests, because it can have a file

const id = z.string().min(1).max(100)
const answer = z.object({
  status: z.enum(STATUSES, { error: "Choose a status" }),
  resolution: z.string().trim().max(MAX_TEXT, `The answer can be up to ${MAX_TEXT} characters`),
  seen: z.iso.datetime({ error: "Reload the page and check this request again" }),
})

/** Only HR. */
export async function answerHrRequest(orgSlug: string, requestId: string, input: { status: string; resolution: string; seen: string }): Promise<RunResult> {
  return run(orgSlug, "hr-desk", async () => {
    const actor = await requireActor(orgSlug, PROFILE_REVIEWERS)
    await answerRequest(actor, valid(id, requestId), valid(answer as z.ZodType<z.output<typeof answer>>, input))
    return "Saved"
  })
}

export async function rateHrRequest(orgSlug: string, requestId: string, rating: number): Promise<RunResult> {
  return run(orgSlug, "hr-desk", async (actor) => {
    me(actor)
    await rateRequest(actor, valid(id, requestId), valid(z.number().int().min(1).max(5), rating, "Choose 1 to 5 stars"))
    return "Thank you for your rating"
  })
}
