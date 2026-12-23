"use server"

import { z } from "zod"
import { FIELD_TYPES } from "@/lib/form-templates"
import { addCandidateField, createDefaultTemplate, createTemplate, deleteTemplate, removeCandidateField, removeCandidateSection, saveTemplate } from "@/server/form-templates"
import { run, valid, type RunResult } from "@/server/run"

const id = z.string().min(1).max(100)

const metaInput = z.object({
  name: z.string().trim().min(1, "Give the template a name").max(120),
  country: z.string().trim().max(60).optional().default(""),
  description: z.string().trim().max(500).optional().default(""),
})

const fieldInput = z.object({
  id: z.string().max(100).optional(),
  key: z.string().max(60).optional(),
  label: z.string().trim().min(1, "Every field needs a label").max(120),
  type: z.enum(FIELD_TYPES as unknown as [string, ...string[]]),
  required: z.boolean().optional().default(false),
  options: z.array(z.string().trim().max(120)).max(30).optional().default([]),
  help: z.string().trim().max(300).optional().default(""),
  section: z.string().trim().max(120).optional().default(""),
})
const fieldsInput = z.array(fieldInput).max(60)

export async function createTemplateAction(orgSlug: string, input: z.input<typeof metaInput>): Promise<RunResult & { id?: string }> {
  let newId: string | undefined
  const res = await run(orgSlug, "form-template", async (actor) => {
    const r = await createTemplate(actor, valid(metaInput, input))
    newId = r.id
    return r.message
  })
  return { ...res, id: res.ok ? newId : undefined }
}

export async function createDefaultTemplateAction(orgSlug: string): Promise<RunResult & { id?: string }> {
  let newId: string | undefined
  const res = await run(orgSlug, "form-template", async (actor) => {
    const r = await createDefaultTemplate(actor)
    newId = r.id
    return r.message
  })
  return { ...res, id: res.ok ? newId : undefined }
}

export async function saveTemplateAction(orgSlug: string, templateId: string, meta: unknown, fields: unknown, isDefault: boolean): Promise<RunResult> {
  return run(orgSlug, "form-template", (actor) =>
    saveTemplate(actor, valid(id, templateId), valid(metaInput, meta), valid(fieldsInput, fields) as Parameters<typeof saveTemplate>[3], !!isDefault),
  )
}

export async function deleteTemplateAction(orgSlug: string, templateId: string): Promise<RunResult> {
  return run(orgSlug, "form-template", (actor) => deleteTemplate(actor, valid(id, templateId)))
}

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
