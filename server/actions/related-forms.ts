"use server"

import { z } from "zod"
import { requireActor } from "@/lib/access"
import { notifyEmployee, notifyHr } from "@/lib/notify"
import { unscopedPrisma } from "@/lib/prisma"
import { isFormName, RELATED_FORMS, type FormName } from "@/lib/related-forms"
import { PROFILE_REVIEWERS } from "@/server/profile-requests"
import { decideEntry, deleteEntry, saveEntry } from "@/server/related-forms"
import { run, valid } from "@/server/run"

export type FormResult = { ok: boolean; message?: string }
type Chosen = { id: string; version: string }

const id = z.string().min(1).max(100)
const version = z.string().max(40).refine((v) => !Number.isNaN(Date.parse(v)))
const target = z.object({ employeeId: id, form: z.string().refine(isFormName), id: id.optional(), version: version.optional() })
const values = z.record(z.string().max(60), z.string().max(5000))
const chosen = z.object({ id, version })
const why = z.string().trim().min(3, "Write a short reason").max(500, "The reason is too long")

const UNREADABLE = "This entry could not be read. Reload the page and try again."

export async function saveRelatedForm(
  orgSlug: string,
  where: { employeeId: string; form: FormName; id?: string; version?: string },
  input: Record<string, string>
): Promise<FormResult> {
  return run(orgSlug, "related-form", async (actor) => {
    const t = valid(target, where, UNREADABLE)
    const form = t.form as FormName
    const sent = valid(values, input, UNREADABLE)
    const { asked } = await unscopedPrisma.$transaction((tx) => saveEntry(tx, actor, { ...t, form }, sent))
    if (!asked) return "Saved"

    const person = await unscopedPrisma.employee.findFirst({ where: { id: t.employeeId, orgId: actor.orgId }, select: { firstName: true, lastName: true } })
    await notifyHr({
      orgId: actor.orgId,
      exceptUserId: actor.userId,
      title: `${RELATED_FORMS[form].title} to approve`,
      body: `${person?.firstName} ${person?.lastName} sent a ${RELATED_FORMS[form].one}.`,
      type: "profile",
      link: `/${actor.orgSlug}/people/approvals?type=Forms`,
    })
    return "Sent to HR for approval"
  })
}

export async function deleteRelatedForm(orgSlug: string, entry: Chosen): Promise<FormResult> {
  return run(orgSlug, "related-form", async (actor) => {
    const t = valid(chosen, entry, UNREADABLE)
    await deleteEntry(actor, t.id, t.version)
    return "Deleted"
  })
}

async function settle(orgSlug: string, entry: Chosen, reason: string | null): Promise<FormResult> {
  return run(orgSlug, "related-form", async () => {
    const actor = await requireActor(orgSlug, PROFILE_REVIEWERS)
    const t = valid(chosen, entry, UNREADABLE)
    const text = reason === null ? null : valid(why, reason)
    const done = await unscopedPrisma.$transaction((tx) => decideEntry(tx, actor, t.id, t.version, text))
    await notifyEmployee({
      orgId: actor.orgId,
      employeeId: done.employeeId,
      title: `${done.what} ${text === null ? "approved" : "rejected"}`,
      body: text === null ? "HR approved your request." : `HR did not approve your request. Reason: ${text}`,
      type: "profile",
      link: `/${actor.orgSlug}/people/${done.employeeId}`,
    })
    return text === null ? `${done.what} approved.` : `${done.what} rejected. The employee was told why.`
  })
}

export async function approveRelatedForm(orgSlug: string, entry: Chosen): Promise<FormResult> {
  return settle(orgSlug, entry, null)
}

export async function rejectRelatedForm(orgSlug: string, entry: Chosen, reason: string): Promise<FormResult> {
  return settle(orgSlug, entry, String(reason))
}
