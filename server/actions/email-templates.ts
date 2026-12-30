"use server"

import { isAuthError, requireActor, type Actor } from "@/lib/access"
import { UserError } from "@/lib/employee-edit"
import { allowCall } from "@/lib/rate-limit"
import {
  createDesign, deleteDesign, duplicateDesign, previewDesign, publishDesign, saveDraft, saveRecipients, sendTest, originalAgain, type Preview,
} from "@/server/email-templates"
import { run, type RunResult } from "@/server/run"

export type Outcome<T> = { ok: true; data: T } | { ok: false; message: string }

/** Like run(), but gives data back and does not refresh the pages: the builder saves often and keeps its own state. */
async function call<T>(orgSlug: string, work: (actor: Actor) => Promise<T>): Promise<Outcome<T>> {
  try {
    const actor = await requireActor(orgSlug)
    if (!allowCall(`email-builder:${actor.userId}`, 3000, 60 * 60 * 1000)) throw new UserError("Too many changes. Try again later.")
    return { ok: true, data: await work(actor) }
  } catch (e) {
    if (e instanceof UserError) return { ok: false, message: e.message }
    if (isAuthError(e)) return { ok: false, message: "You do not have permission to do this. Sign in again." }
    console.error("[email-builder]", e)
    return { ok: false, message: "Something went wrong. Please try again." }
  }
}

export const saveRecipientsAction = async (orgSlug: string, event: string, input: unknown): Promise<RunResult> => run(orgSlug, "email-templates", (a) => saveRecipients(a, event, input))
export const originalAgainAction = async (orgSlug: string, event: string): Promise<RunResult> => run(orgSlug, "email-templates", (a) => originalAgain(a, event))
export const deleteDesignAction = async (orgSlug: string, id: string): Promise<RunResult> => run(orgSlug, "email-templates", (a) => deleteDesign(a, id))
export const publishFromListAction = async (orgSlug: string, id: string): Promise<RunResult> => run(orgSlug, "email-templates", (a) => publishDesign(a, id))
export const duplicateDesignAction = async (orgSlug: string, id: string): Promise<RunResult> =>
  run(orgSlug, "email-templates", async (a) => {
    await duplicateDesign(a, id)
    return "Copied. The copy is a draft."
  })

export const createDesignAction = async (orgSlug: string, input: { event: string; name: string; description: string; from: string }): Promise<Outcome<string>> => call(orgSlug, (a) => createDesign(a, input))
export const saveDraftAction = async (orgSlug: string, id: string, input: { name: string; description: string; subject: string; design: unknown; rev: number }): Promise<Outcome<number>> => call(orgSlug, (a) => saveDraft(a, id, input))
export const publishDesignAction = async (orgSlug: string, id: string, rev: number): Promise<Outcome<string>> => call(orgSlug, (a) => publishDesign(a, id, rev))
export const previewAction = async (orgSlug: string, event: string, input?: { subject: string; design: unknown }): Promise<Outcome<Preview>> => call(orgSlug, (a) => previewDesign(a, event, input))
export const sendTestAction = async (orgSlug: string, event: string, input: { subject: string; design: unknown }): Promise<Outcome<string>> => call(orgSlug, (a) => sendTest(a, event, input))
