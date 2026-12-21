"use server"

import { z } from "zod"
import { ALLOCATION_STATUSES, MAX_ANSWER, MAX_REASON_OTHER, MAX_REGION, REASON_KEYS, REJOIN_KEYS } from "@/lib/general"
import { isDay } from "@/lib/hr-desk"
import { importAllocations, removeAllocation, saveAllocation, type ImportResult } from "@/server/allocations"
import { importExits, removeExit, saveExit } from "@/server/exit-interviews"
import { run, valid, type RunResult } from "@/server/run"

const id = z.string().min(1).max(100)
const day = (what: string) => z.string().refine(isDay, `Enter the ${what}`)

const allocation = z.object({
  employeeId: z.string().min(1, "Choose the employee").max(100),
  status: z.enum(ALLOCATION_STATUSES, "Choose the status"),
  region: z.string().trim().min(1, "Choose the service region").max(MAX_REGION, `The service region can be up to ${MAX_REGION} characters`).refine((v) => !v.includes(","), "The service region cannot have a comma"),
  line: z.string().trim().min(1, "Choose the service line").max(80, "The service line can be up to 80 characters"),
  place: z.string().trim().max(80, "The location can be up to 80 characters"),
  start: day("start date"),
  end: z.union([z.literal(""), day("end date as a date")]),
  draft: z.boolean(),
})

/** HR for anybody, a manager for the people under them. `allocationId` to change one. */
export async function saveAllocationLog(orgSlug: string, input: unknown, allocationId?: string): Promise<RunResult> {
  return run(orgSlug, "allocation", (actor) => saveAllocation(actor, valid(allocation, input), allocationId === undefined ? undefined : valid(id, allocationId)))
}

export async function removeAllocationLog(orgSlug: string, allocationId: string): Promise<RunResult> {
  return run(orgSlug, "allocation", async (actor) => {
    await removeAllocation(actor, valid(id, allocationId))
    return "Allocation removed"
  })
}

const exit = z.object({
  employeeId: z.string().min(1, "Choose the employee").max(100),
  separation: day("separation date"),
  reason: z.enum(REASON_KEYS, "Choose a reason for leaving"),
  reasonOther: z.string().max(MAX_REASON_OTHER, `Write the other reason in up to ${MAX_REASON_OTHER} characters`).optional().default(""),
  rejoin: z.enum(REJOIN_KEYS).nullable(),
  liked: z.string().max(MAX_ANSWER, `Use up to ${MAX_ANSWER} characters`),
  shared: z.string().max(MAX_ANSWER, `Use up to ${MAX_ANSWER} characters`),
  draft: z.boolean(),
  version: z.string().max(40),
})

/** The person for themselves, HR for anybody. Submitting starts the clearance. */
export async function saveExitInterview(orgSlug: string, input: z.input<typeof exit>, interviewId?: string): Promise<RunResult> {
  return run(orgSlug, "exit-interview", (actor) => saveExit(actor, valid(exit, input), interviewId === undefined ? undefined : valid(id, interviewId)))
}

export async function removeExitInterview(orgSlug: string, interviewId: string): Promise<RunResult> {
  return run(orgSlug, "exit-interview", async (actor) => {
    await removeExit(actor, valid(id, interviewId))
    return "Exit interview removed"
  })
}

// Long column headers (Zoho exports have whole questions as headers) are allowed; columns the import does not use are ignored.
const rows = z.array(z.record(z.string().max(500), z.string().max(MAX_ANSWER))).min(1, "The file has no rows").max(1000, "Import up to 1000 rows at a time")
const said = (r: ImportResult, what: string) =>
  `${r.added} ${what}${r.added === 1 ? "" : "s"} imported${r.errors.length ? `, ${r.errors.length} row${r.errors.length === 1 ? "" : "s"} skipped` : ""}`

/** HR only. The rows are the file's lines, keyed by the column name in lower case without spaces. */
export async function importGeneral(orgSlug: string, list: "allocations" | "exits", input: unknown): Promise<RunResult & { errors?: ImportResult["errors"] }> {
  let errors: ImportResult["errors"] = []
  const r = await run(orgSlug, "general-import", async (actor) => {
    const data = valid(rows, input)
    const result = list === "allocations" ? await importAllocations(actor, data) : await importExits(actor, data)
    errors = result.errors
    return said(result, list === "allocations" ? "allocation" : "exit interview")
  })
  return { ...r, errors }
}
