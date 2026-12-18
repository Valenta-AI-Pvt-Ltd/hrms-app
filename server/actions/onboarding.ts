"use server"

import { z } from "zod"
import { requireActor } from "@/lib/access"
import { KEYS, MAX_NOTE } from "@/lib/onboarding"
import { addJoiner, removeChecklist, saveChecklist } from "@/server/onboarding"
import { PROFILE_REVIEWERS } from "@/server/profile-requests"
import { run, valid, type RunResult } from "@/server/run"

const id = z.string().min(1).max(100)

/** Only HR. */
export async function addNewJoiner(orgSlug: string, employeeId: string): Promise<RunResult> {
  return run(orgSlug, "onboarding", async () => {
    const actor = await requireActor(orgSlug, PROFILE_REVIEWERS)
    const name = await addJoiner(actor, valid(id, employeeId, "Choose the employee from the list"))
    return `The checklist of ${name} is ready.`
  })
}

const edit = z.object({
  done: z.array(z.enum(KEYS, "This item is not on the checklist")).max(KEYS.length),
  note: z.string().max(MAX_NOTE, `Use up to ${MAX_NOTE} characters for the comment`),
  version: z.string().min(1).max(40),
})

/** The ticked items and the comment together. HR and the new joiner every item, the managers above only their two. */
export async function saveOnboarding(orgSlug: string, checklistId: string, input: z.input<typeof edit>): Promise<RunResult> {
  return run(orgSlug, "onboarding", async (actor) => {
    const changed = await saveChecklist(actor, valid(id, checklistId), valid(edit, input))
    return changed ? "Saved" : "Nothing was changed"
  })
}

/** Only HR. */
export async function removeOnboarding(orgSlug: string, checklistId: string): Promise<RunResult> {
  return run(orgSlug, "onboarding", async () => {
    const actor = await requireActor(orgSlug, PROFILE_REVIEWERS)
    await removeChecklist(actor, valid(id, checklistId))
    return "Removed"
  })
}
