"use server"

import { z } from "zod"
import { requireActor } from "@/lib/access"
import { KEYS } from "@/lib/onboarding"
import { addJoiner, removeChecklist, setItem } from "@/server/onboarding"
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

/** HR and the new joiner every item, the managers above only their two. */
export async function setOnboardingItem(orgSlug: string, checklistId: string, item: string, done: boolean): Promise<RunResult> {
  return run(orgSlug, "onboarding", async (actor) => {
    await setItem(actor, valid(id, checklistId), valid(z.enum(KEYS), item, "This item is not on the checklist"), valid(z.boolean(), done))
    return "Saved"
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
