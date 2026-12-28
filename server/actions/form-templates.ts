"use server"

import { z } from "zod"
import { FIELD_TYPES, FILE_ACCESS } from "@/lib/form-templates"
import { addCandidateField, removeCandidateField, removeCandidateSection } from "@/server/form-templates"
import { run, valid, type RunResult } from "@/server/run"

const id = z.string().min(1).max(100)

const fieldInput = z.object({
  id: z.string().max(100).optional(),
  key: z.string().max(60).optional(),
  label: z.string().trim().min(1, "Every field needs a label").max(120),
  type: z.enum(FIELD_TYPES as unknown as [string, ...string[]]),
  required: z.boolean().optional().default(false),
  options: z.array(z.string().trim().max(120)).max(30).optional().default([]),
  help: z.string().trim().max(300).optional().default(""),
  section: z.string().trim().max(120).optional().default(""),
  fileAccess: z.enum(FILE_ACCESS).optional().default("PAY"),
})
export async function addCandidateFieldAction(orgSlug: string, joinerId: string, field: unknown): Promise<RunResult> {
  return run(orgSlug, "form-template", (actor) =>
    addCandidateField(actor, valid(id, joinerId), valid(fieldInput, field) as Parameters<typeof addCandidateField>[2]),
  )
}

const fieldKey = z.string().trim().min(1).max(60)
const sectionName = z.string().trim().min(1).max(120)

export async function removeCandidateFieldAction(orgSlug: string, joinerId: string, key: string): Promise<RunResult> {
  return run(orgSlug, "form-template", (actor) => removeCandidateField(actor, valid(id, joinerId), valid(fieldKey, key)))
}

export async function removeCandidateSectionAction(orgSlug: string, joinerId: string, section: string): Promise<RunResult> {
  return run(orgSlug, "form-template", (actor) => removeCandidateSection(actor, valid(id, joinerId), valid(sectionName, section)))
}
