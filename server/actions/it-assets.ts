"use server"

import { z } from "zod"
import { requireActor } from "@/lib/access"
import { UserError } from "@/lib/employee-edit"
import { MAX_REVIEW_ROWS } from "@/lib/it-assets"
import { unscopedPrisma } from "@/lib/prisma"
import { notInList, saveReview, todayOf, type CheckInput } from "@/server/it-assets"
import { PROFILE_REVIEWERS } from "@/server/profile-requests"
import { saveEntry } from "@/server/related-forms"
import { run, valid, type RunResult } from "@/server/run"

// Take-home passes are saved with saveRelatedForm() in related-forms.ts, like on the profile

const id = z.string().min(1).max(100)
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the review date").refine((v) => !Number.isNaN(Date.parse(v)), "Choose the review date")
const whole = (label: string, max: number) => z.number({ error: `${label}: enter a number` }).int(`${label} must be a whole number`).min(0, `${label} cannot be below 0`).max(max, `${label} can be at most ${max}`)
const check = z.object({
  employeeId: id,
  itemsChecked: whole("Items checked", 10000),
  issuesFound: whole("Issues found", 10000),
  score: whole("Security score", 100),
  daysSinceLogin: whole("Days since login", 10000).nullable(),
  actionDone: z.boolean(),
})

/** Adds an agreement as an "Asset" entry of the profile. The id is for the signed file, which is uploaded after it. */
export async function addAgreement(orgSlug: string, employeeId: string, input: Record<string, string>): Promise<RunResult & { id?: string }> {
  let entry: string | undefined
  const r = await run(orgSlug, "it-assets", async (actor) => {
    const person = valid(id, employeeId, "Choose the employee")
    const values = valid(z.record(z.string().max(60), z.string().max(5000)), input, "The form could not be read. Reload the page.")
    entry = (await unscopedPrisma.$transaction((tx) => saveEntry(tx, actor, { employeeId: person, form: "asset" }, { ...values, status: "In use" }))).id
    return `Agreement added.${await notInList(actor, [person])}`
  })
  return r.ok ? { ...r, id: entry } : r
}

export async function addReview(orgSlug: string, date: string, checks: CheckInput[]): Promise<RunResult> {
  return run(orgSlug, "it-assets", async () => {
    const actor = await requireActor(orgSlug, PROFILE_REVIEWERS)
    const on = valid(day, date)
    if (on > (await todayOf(actor.orgId))) throw new UserError("The review date cannot be in the future")
    const rows = valid(z.array(check).min(1, "Add at least one person").max(MAX_REVIEW_ROWS, `At most ${MAX_REVIEW_ROWS} people at a time`), checks)
    const { added, updated } = await unscopedPrisma.$transaction((tx) => saveReview(tx, actor, on, rows), { timeout: 20000 })
    const done = [added && `${added} added`, updated && `${updated} updated`].filter(Boolean).join(", ")
    return `Review saved: ${done}.${await notInList(actor, rows.map((r) => r.employeeId))}`
  })
}
