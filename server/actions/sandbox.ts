"use server"

import { z } from "zod"
import { closedSandbox, type Actor } from "@/lib/access"
import { signIn } from "@/lib/auth"
import { UserError } from "@/lib/employee-edit"
import type { Check } from "@/lib/sandbox"
import { SANDBOX_NAME_MAX, SANDBOX_NOTE_MAX } from "@/lib/sandbox"
import { run, valid, type RunResult } from "@/server/run"
import { resolveConflict, updateFromProduction, validateSandbox } from "@/server/sandbox/compare"
import { archiveSandbox, createSandbox, resetSandbox, setTesting } from "@/server/sandbox/core"
import { actAs, enterSandbox, leaveClosed, leaveSandbox, type Move } from "@/server/sandbox/pages"
import { previewUndo, publish, reviewPublish, undoPublish } from "@/server/sandbox/publish"

/* Thin entry points. Who may do what is decided in server/sandbox, not here. */

const id = z.string().min(1).max(100)
const key = z.string().min(3).max(200)
const chosen = z.array(z.object({ key, rev: z.string().min(1).max(64) })).min(1, "Choose at least one change").max(2000)
const create = z.object({ name: z.string().max(SANDBOX_NAME_MAX), description: z.string().max(300).default("") })

export const createSandboxAction = async (orgSlug: string, input: z.input<typeof create>): Promise<RunResult> =>
  run(orgSlug, "sandbox", (actor) => createSandbox(actor, valid(create, input)))
export const resetSandboxAction = async (orgSlug: string, sandboxId: string): Promise<RunResult> =>
  run(orgSlug, "sandbox", (actor) => resetSandbox(actor, valid(id, sandboxId)))
export const archiveSandboxAction = async (orgSlug: string, sandboxId: string): Promise<RunResult> =>
  run(orgSlug, "sandbox", (actor) => archiveSandbox(actor, valid(id, sandboxId)))
export const setTestingAction = async (orgSlug: string, on: boolean): Promise<RunResult> =>
  run(orgSlug, "sandbox", (actor) => setTesting(actor, valid(z.boolean(), on)))
export const updateFromProductionAction = async (orgSlug: string): Promise<RunResult> =>
  run(orgSlug, "sandbox", updateFromProduction)
export const resolveConflictAction = async (orgSlug: string, changeKey: string, rev: string, keep: "production" | "sandbox"): Promise<RunResult> =>
  run(orgSlug, "sandbox", (actor) => resolveConflict(actor, valid(key, changeKey), valid(z.string().max(64), rev), valid(z.enum(["production", "sandbox"]), keep)))

/** Runs something that also returns data, with the same checks and messages as every other change. */
async function runWith<T>(orgSlug: string, work: (actor: Actor) => Promise<{ message: string; data: T }>): Promise<RunResult & { data?: T }> {
  let data: T | undefined
  const r = await run(orgSlug, "sandbox", async (actor) => {
    const out = await work(actor)
    data = out.data
    return out.message
  })
  return { ...r, data }
}

export const validateSandboxAction = async (orgSlug: string): Promise<RunResult & { data?: Check[] }> =>
  runWith(orgSlug, async (actor) => { const r = await validateSandbox(actor); return { message: r.message, data: r.checks } })
export const reviewPublishAction = async (orgSlug: string, list: z.input<typeof chosen>, applyAllowances: boolean): Promise<RunResult & { data?: Check[] }> =>
  runWith(orgSlug, async (actor) => ({ message: "Checked", data: await reviewPublish(actor, valid(chosen, list), applyAllowances === true) }))
export const publishAction = async (orgSlug: string, input: { chosen: z.input<typeof chosen>; note: string; applyAllowances: boolean }): Promise<RunResult> =>
  run(orgSlug, "sandbox", (actor) => publish(actor, { chosen: valid(chosen, input?.chosen), note: valid(z.string().max(SANDBOX_NOTE_MAX), input.note), applyAllowances: input.applyAllowances === true }))
export const previewUndoAction = async (orgSlug: string, deploymentId: string): Promise<RunResult & { data?: Awaited<ReturnType<typeof previewUndo>> }> =>
  runWith(orgSlug, async (actor) => ({ message: "Checked", data: await previewUndo(actor, valid(id, deploymentId)) }))
export const undoPublishAction = async (orgSlug: string, deploymentId: string, rev: string): Promise<RunResult> =>
  run(orgSlug, "sandbox", (actor) => undoPublish(actor, valid(id, deploymentId), valid(z.string().max(64), rev)))

/* Changing who the session is. The ticket never leaves the server; the browser only gets the new address. */
async function become({ ticket, path }: Move) {
  try {
    await signIn("sandbox", { ticket, redirect: false })
  } catch (e) {
    console.error("[sandbox] switch failed", e)
    throw new UserError("Could not switch. Please try again.")
  }
  return { message: "Opening…", data: path }
}
async function move(orgSlug: string, plan: (actor: Actor) => Promise<Move>): Promise<RunResult & { data?: string }> {
  // Wherever they wanted to go: a sandbox that was closed has only the way out
  const out = await leaveClosedSandboxAction()
  return out.ok ? out : runWith(orgSlug, async (actor) => become(await plan(actor)))
}
/** Whether the sandbox this session is in was archived or reset. */
export const sandboxClosedAction = async (): Promise<boolean> => !!(await closedSandbox())
/** Takes the admin back to their own account after somebody else archived or reset the sandbox they were in. */
export async function leaveClosedSandboxAction(): Promise<RunResult & { data?: string }> {
  try {
    const real = await closedSandbox()
    if (!real) return { ok: false, message: "This sandbox is not closed, or your session ended. Please sign in again." }
    return { ok: true, ...(await become(await leaveClosed(real))) }
  } catch (e) {
    if (!(e instanceof UserError)) console.error("[sandbox] leaving a closed sandbox failed", e)
    return { ok: false, message: e instanceof UserError ? e.message : "Something went wrong. Please try again." }
  }
}
export const enterSandboxAction = async (orgSlug: string) => move(orgSlug, enterSandbox)
export const actAsAction = async (orgSlug: string, userId: string) => move(orgSlug, (actor) => actAs(actor, valid(id, userId)))
export const leaveSandboxAction = async (orgSlug: string, to: "dashboard" | "changes" = "dashboard") => move(orgSlug, (actor) => leaveSandbox(actor, to === "changes" ? "changes" : "dashboard"))
