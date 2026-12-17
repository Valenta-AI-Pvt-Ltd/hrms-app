"use server"

import { z } from "zod"
import { requireActor } from "@/lib/access"
import { CHOSEN, ITEM_STATUSES, MAX_ITEMS, MAX_REMARKS, MAX_SIGNERS, STEP_KEYS } from "@/lib/clearance"
import { isDay } from "@/lib/hr-desk"
import { changeRelieving, removeClearance, reopenStep, saveStep, setSigners, startClearance } from "@/server/clearance"
import { PROFILE_REVIEWERS } from "@/server/profile-requests"
import { run, valid, type RunResult } from "@/server/run"

const id = z.string().min(1).max(100)
const day = z.string().refine(isDay, "Choose the relieving date")
const step = z.enum(STEP_KEYS)
const item = z.object({
  name: z.string().trim().max(80, "The name of an item can have 80 characters"),
  status: z.enum(ITEM_STATUSES),
  date: z.string().max(10),
  remarks: z.string().trim().max(MAX_REMARKS, `Remarks can have ${MAX_REMARKS} characters`),
  extra: z.boolean(),
})
const form = z.object({
  items: z.array(item).max(MAX_ITEMS, `A team can have ${MAX_ITEMS} items`),
  sign: z.boolean(),
  seen: z.string().max(40),
})

/** The changes only HR may make. */
const asHr = (orgSlug: string, change: (actor: Awaited<ReturnType<typeof requireActor>>) => Promise<string>): Promise<RunResult> =>
  run(orgSlug, "clearance", async () => change(await requireActor(orgSlug, PROFILE_REVIEWERS)))

export async function startExit(orgSlug: string, employeeId: string, relieving: string): Promise<RunResult> {
  return asHr(orgSlug, async (actor) => {
    const name = await startClearance(actor, valid(id, employeeId, "Choose the employee from the list"), valid(day, relieving))
    return `The clearance of ${name} has started.`
  })
}

/** The team of the step, and HR. */
export async function saveClearanceStep(orgSlug: string, clearanceId: string, key: string, v: z.input<typeof form>): Promise<RunResult> {
  return run(orgSlug, "clearance", (actor) => saveStep(actor, valid(id, clearanceId), valid(step, key), valid(form, v)))
}

export async function reopenClearanceStep(orgSlug: string, clearanceId: string, key: string): Promise<RunResult> {
  return asHr(orgSlug, async (actor) => {
    await reopenStep(actor, valid(id, clearanceId), valid(step, key))
    return "Opened again"
  })
}

export async function changeRelievingDate(orgSlug: string, clearanceId: string, relieving: string): Promise<RunResult> {
  return asHr(orgSlug, async (actor) => {
    await changeRelieving(actor, valid(id, clearanceId), valid(day, relieving))
    return "Saved"
  })
}

export async function removeExit(orgSlug: string, clearanceId: string): Promise<RunResult> {
  return asHr(orgSlug, async (actor) => {
    await removeClearance(actor, valid(id, clearanceId))
    return "Removed"
  })
}

export async function saveSigners(orgSlug: string, key: string, employeeIds: string[]): Promise<RunResult> {
  return asHr(orgSlug, async (actor) => {
    await setSigners(actor, valid(z.enum(CHOSEN), key), valid(z.array(id).max(MAX_SIGNERS, `Choose up to ${MAX_SIGNERS} people`), employeeIds))
    return "Saved"
  })
}
