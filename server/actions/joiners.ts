"use server"

import { z } from "zod"
import {
  addJoiner, convertJoiner, decideDoc, deleteJoiner, editJoiner, issueLink, remind, requestChanges, saveAccess, undoConvert,
} from "@/server/joiners"
import { run, valid, type RunResult } from "@/server/run"

const id = z.string().min(1).max(100)
const str = (max: number) => z.string().trim().max(max)

const addInput = z.object({
  firstName: z.string().trim().min(1, "Enter the first name").max(80),
  lastName: z.string().trim().min(1, "Enter the last name").max(80),
  personalEmail: z.string().trim().email("Enter a valid personal email").max(160),
  mobile: str(30).optional().default(""),
  designation: str(120).optional().default(""),
  joiningDate: z.string().trim().max(20).optional().default(""),
  location: str(120).optional().default(""),
  reportingManagerId: z.string().trim().min(1, "Choose the reporting manager").max(100),
  level: str(60).optional().default(""),
  employeeType: str(60).optional().default(""),
  serviceLine: str(120).optional().default(""),
  serviceRegion: str(120).optional().default(""),
  wfhCategory: str(60).optional().default(""),
  templateId: z.string().trim().max(100).optional().default(""),
})

const editInput = addInput.extend({
  officialEmail: z.union([z.literal(""), z.string().trim().email("Enter a valid official email").max(160)]).optional().default(""),
})

export async function addJoinerAction(orgSlug: string, input: z.input<typeof addInput>, sendLink: boolean): Promise<RunResult & { id?: string }> {
  let newId: string | undefined
  const res = await run(orgSlug, "joiner", async (actor) => {
    const v = valid(addInput, input)
    const r = await addJoiner(actor, { ...v, joiningDate: v.joiningDate || null, mobile: v.mobile || null, designation: v.designation || null, location: v.location || null, level: v.level || null, employeeType: v.employeeType || null, serviceLine: v.serviceLine || null, serviceRegion: v.serviceRegion || null, wfhCategory: v.wfhCategory || null, templateId: v.templateId || null }, !!sendLink)
    newId = r.id
    return sendLink ? (r.linkMessage ?? "Candidate added and the link sent") : "Candidate added"
  })
  return { ...res, id: res.ok ? newId : undefined }
}

export async function editJoinerAction(orgSlug: string, joinerId: string, input: z.input<typeof editInput>): Promise<RunResult> {
  return run(orgSlug, "joiner", async (actor) => {
    const v = valid(editInput, input)
    await editJoiner(actor, valid(id, joinerId), { ...v, joiningDate: v.joiningDate || null, mobile: v.mobile || null, designation: v.designation || null, location: v.location || null, level: v.level || null, employeeType: v.employeeType || null, serviceLine: v.serviceLine || null, serviceRegion: v.serviceRegion || null, wfhCategory: v.wfhCategory || null, officialEmail: v.officialEmail || null })
    return "Candidate details updated"
  })
}

export async function sendLinkAction(orgSlug: string, joinerId: string): Promise<RunResult> {
  return run(orgSlug, "joiner", (actor) => issueLink(actor, valid(id, joinerId), false))
}
export async function resendLinkAction(orgSlug: string, joinerId: string): Promise<RunResult> {
  return run(orgSlug, "joiner", (actor) => issueLink(actor, valid(id, joinerId), true))
}
export async function remindAction(orgSlug: string, joinerId: string): Promise<RunResult> {
  return run(orgSlug, "joiner", (actor) => remind(actor, valid(id, joinerId)))
}

export async function decideDocAction(orgSlug: string, joinerId: string, slot: string, decision: "verify" | "reject", note: string): Promise<RunResult> {
  return run(orgSlug, "joiner-doc", (actor) => decideDoc(actor, valid(id, joinerId), valid(str(60), slot), valid(z.enum(["verify", "reject"]), decision), valid(str(500), note ?? "")))
}

export async function requestChangesAction(orgSlug: string, joinerId: string, note: string): Promise<RunResult> {
  return run(orgSlug, "joiner", (actor) => requestChanges(actor, valid(id, joinerId), valid(str(1000), note ?? "")))
}

export async function convertAction(orgSlug: string, joinerId: string, scheduleAt: string | null): Promise<RunResult> {
  return run(orgSlug, "joiner-convert", (actor) => convertJoiner(actor, valid(id, joinerId), scheduleAt ? valid(str(20), scheduleAt) : null))
}
export async function undoConvertAction(orgSlug: string, joinerId: string): Promise<RunResult> {
  return run(orgSlug, "joiner-convert", (actor) => undoConvert(actor, valid(id, joinerId)))
}
export async function deleteJoinerAction(orgSlug: string, joinerId: string): Promise<RunResult> {
  return run(orgSlug, "joiner", (actor) => deleteJoiner(actor, valid(id, joinerId)))
}

const policy = z.record(z.string().max(60), z.record(z.string().max(40), z.boolean()))
export async function saveAccessAction(orgSlug: string, input: unknown): Promise<RunResult> {
  return run(orgSlug, "joiner-access", (actor) => saveAccess(actor, valid(policy, input)))
}
