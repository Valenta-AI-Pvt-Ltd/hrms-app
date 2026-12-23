import "server-only"
import type { Prisma } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { UserError } from "@/lib/employee-edit"
import {
  DEFAULT_SECTION, DEFAULT_TEMPLATE, MAX_FIELDS, normalizeField, slugify, validateField, validateFields, validateTemplateMeta,
  type FieldDraft, type FieldType, type TemplateDetail, type TemplateMeta,
} from "@/lib/form-templates"
import { unscopedPrisma } from "@/lib/prisma"
import { isHr } from "@/server/it-assets"

/*
 * HR-built onboarding form templates. They add extra document requirements and custom fields on top of
 * the fixed candidate form, and can be made country-specific. Candidates' answers (JoinerFieldResponse)
 * hold no foreign key to a template or field, so deleting a template never removes submitted data.
 */

function mustHr(actor: Actor) {
  if (!isHr(actor)) throw new UserError("Only HR can manage onboarding form templates")
}

export type TemplateSummary = { id: string; name: string; country: string | null; description: string | null; isDefault: boolean; fieldCount: number; updatedAt: Date }

export async function listTemplates(actor: Actor): Promise<TemplateSummary[]> {
  mustHr(actor)
  const rows = await unscopedPrisma.formTemplate.findMany({
    where: { orgId: actor.orgId, archived: false, joinerId: null },
    include: { fields: { where: { archived: false }, select: { id: true } } },
    orderBy: [{ isDefault: "desc" }, { name: "asc" }],
  })
  return rows.map((t) => ({ id: t.id, name: t.name, country: t.country, description: t.description, isDefault: t.isDefault, fieldCount: t.fields.length, updatedAt: t.updatedAt }))
}

const toDetail = (t: { id: string; name: string; country: string | null; description: string | null; isDefault: boolean; fields: { id: string; key: string; label: string; type: string; required: boolean; options: string[]; help: string | null; section: string | null }[] }): TemplateDetail => ({
  id: t.id, name: t.name, country: t.country ?? "", description: t.description ?? "", isDefault: t.isDefault,
  fields: t.fields.map((f) => ({ id: f.id, key: f.key, label: f.label, type: f.type as FieldType, required: f.required, options: f.options, help: f.help ?? "", section: f.section ?? "" })),
})

/** Every live template with its fields, for the HR editor. */
export async function listTemplateDetails(actor: Actor): Promise<TemplateDetail[]> {
  mustHr(actor)
  const rows = await unscopedPrisma.formTemplate.findMany({
    where: { orgId: actor.orgId, archived: false, joinerId: null },
    include: { fields: { where: { archived: false }, orderBy: { order: "asc" } } },
    orderBy: [{ isDefault: "desc" }, { name: "asc" }],
  })
  return rows.map(toDetail)
}

export async function getTemplate(actor: Actor, id: string): Promise<TemplateDetail> {
  mustHr(actor)
  const t = await unscopedPrisma.formTemplate.findFirst({
    where: { id, orgId: actor.orgId, archived: false, joinerId: null },
    include: { fields: { where: { archived: false }, orderBy: { order: "asc" } } },
  })
  if (!t) throw new UserError("This template was not found")
  return toDetail(t)
}

export async function createTemplate(actor: Actor, meta: TemplateMeta): Promise<{ id: string; message: string }> {
  mustHr(actor)
  const v = validateTemplateMeta(meta)
  if (!v.ok) throw new UserError(v.error)
  const t = await unscopedPrisma.formTemplate.create({
    data: { orgId: actor.orgId, name: meta.name.trim(), country: meta.country.trim() || null, description: meta.description.trim() || null, createdById: actor.userId },
  })
  return { id: t.id, message: "Template created" }
}

/** Create the built-in starter template, fields and all, as an ordinary template HR can then edit. */
export async function createDefaultTemplate(actor: Actor): Promise<{ id: string; message: string }> {
  mustHr(actor)
  const d = DEFAULT_TEMPLATE
  const hasDefault = await unscopedPrisma.formTemplate.count({ where: { orgId: actor.orgId, isDefault: true, archived: false } })
  const t = await unscopedPrisma.formTemplate.create({
    data: {
      orgId: actor.orgId, name: d.name, country: d.country || null, description: d.description || null,
      isDefault: hasDefault === 0, createdById: actor.userId,
      fields: { create: d.fields.map((f, i) => ({ orgId: actor.orgId, ...normalizeField(f, i) })) },
    },
  })
  return { id: t.id, message: "Default template created — edit it to fit your process" }
}

/** Save a template's details and its full field list in one go. Replaces the field set. */
export async function saveTemplate(actor: Actor, id: string, meta: TemplateMeta, fields: FieldDraft[], isDefault: boolean): Promise<string> {
  mustHr(actor)
  const vm = validateTemplateMeta(meta)
  if (!vm.ok) throw new UserError(vm.error)
  const vf = validateFields(fields)
  if (!vf.ok) throw new UserError(vf.error)

  await unscopedPrisma.$transaction(async (tx) => {
    const owned = await tx.formTemplate.findFirst({ where: { id, orgId: actor.orgId, archived: false }, select: { id: true } })
    if (!owned) throw new UserError("This template was not found")
    if (isDefault) await tx.formTemplate.updateMany({ where: { orgId: actor.orgId, id: { not: id } }, data: { isDefault: false } })
    await tx.formTemplate.update({ where: { id }, data: { name: meta.name.trim(), country: meta.country.trim() || null, description: meta.description.trim() || null, isDefault } })
    // Replace the whole field set. Fields carry no responses (those key off the stable slug), so this
    // is safe: rewriting the list keeps every candidate's submitted answers intact.
    await tx.formField.deleteMany({ where: { templateId: id } })
    if (fields.length) {
      await tx.formField.createMany({
        data: fields.map((f, i) => ({ orgId: actor.orgId, templateId: id, ...normalizeField(f, i) })),
      })
    }
  })
  return "Template saved"
}

// Changing a single candidate's form is an admin action: super admin or HR admin only.
function mustAdmin(actor: Actor) {
  if (actor.role !== "SUPER_ADMIN" && actor.role !== "HR_ADMIN") throw new UserError("Only the super admin or an HR admin can change a candidate's form")
}

/**
 * Give the candidate a template that is private to them, and return its id. If they already have a personal
 * copy we reuse it; otherwise we clone their current form (pinned template, else the org default; may be
 * none) so that other candidates sharing that template are never affected. Live (non-archived) fields only.
 */
async function ensurePersonalTemplate(tx: Prisma.TransactionClient, actor: Actor, joiner: { id: string; firstName: string; lastName: string; templateId: string | null }): Promise<string> {
  if (joiner.templateId) {
    const cur = await tx.formTemplate.findFirst({ where: { id: joiner.templateId, orgId: actor.orgId, archived: false }, select: { id: true, joinerId: true } })
    if (cur && cur.joinerId === joiner.id) return cur.id
  }
  const source = joiner.templateId
    ? await tx.formTemplate.findFirst({ where: { id: joiner.templateId, orgId: actor.orgId, archived: false }, include: { fields: { where: { archived: false }, orderBy: { order: "asc" } } } })
    : await tx.formTemplate.findFirst({ where: { orgId: actor.orgId, isDefault: true, archived: false }, include: { fields: { where: { archived: false }, orderBy: { order: "asc" } } } })
  const who = `${joiner.firstName} ${joiner.lastName}`.trim() || "candidate"
  const clone = await tx.formTemplate.create({
    data: {
      orgId: actor.orgId,
      name: source ? `${source.name} — ${who}` : `${who}'s form`,
      country: source?.country ?? null,
      description: source?.description ?? null,
      joinerId: joiner.id,
      createdById: actor.userId,
      fields: source ? { create: source.fields.map((f, i) => ({ orgId: actor.orgId, key: f.key, label: f.label, type: f.type, required: f.required, options: f.options, help: f.help, section: f.section, order: i })) } : undefined,
    },
    select: { id: true },
  })
  await tx.joiner.update({ where: { id: joiner.id }, data: { templateId: clone.id } })
  return clone.id
}

const joinerPick = { id: true, firstName: true, lastName: true, templateId: true } as const

// Fields whose section matches the heading shown in the UI. "General" also covers fields with no section.
const sectionWhere = (templateId: string, section: string): Prisma.FormFieldWhereInput =>
  section === DEFAULT_SECTION
    ? { templateId, OR: [{ section: null }, { section: "" }, { section: DEFAULT_SECTION }] }
    : { templateId, section }

/**
 * Add one field to a single candidate's onboarding form. If the candidate shares a template (or uses the
 * org default), we first give them a private copy of it, then append the new field. The section may be an
 * existing heading or a new one. Answers already submitted are untouched.
 */
export async function addCandidateField(actor: Actor, joinerId: string, draft: FieldDraft): Promise<string> {
  mustAdmin(actor)
  const v = validateField(draft)
  if (!v.ok) throw new UserError(v.error)

  await unscopedPrisma.$transaction(async (tx) => {
    const j = await tx.joiner.findFirst({ where: { id: joinerId, orgId: actor.orgId }, select: joinerPick })
    if (!j) throw new UserError("This candidate was not found")
    const templateId = await ensurePersonalTemplate(tx, actor, j)

    // Append the new field with a key unique within this candidate's form (archived keys count, so re-adding
    // a removed field never clashes on the unique [templateId, key]).
    const existing = await tx.formField.findMany({ where: { templateId }, select: { key: true, order: true, archived: true } })
    if (existing.filter((f) => !f.archived).length >= MAX_FIELDS) throw new UserError(`A form can have at most ${MAX_FIELDS} fields`)
    const used = new Set(existing.map((f) => f.key))
    const base = draft.key?.trim() ? draft.key.trim() : slugify(draft.label)
    let key = base
    for (let n = 2; used.has(key); n++) key = `${base}_${n}`
    const order = existing.reduce((m, f) => Math.max(m, f.order), -1) + 1
    await tx.formField.create({ data: { orgId: actor.orgId, templateId, ...normalizeField({ ...draft, key }, order) } })
  })
  return "Field added for this candidate"
}

/** Remove one field from a single candidate's form (soft-delete, so the candidate's answer is kept). */
export async function removeCandidateField(actor: Actor, joinerId: string, fieldKey: string): Promise<string> {
  mustAdmin(actor)
  await unscopedPrisma.$transaction(async (tx) => {
    const j = await tx.joiner.findFirst({ where: { id: joinerId, orgId: actor.orgId }, select: joinerPick })
    if (!j) throw new UserError("This candidate was not found")
    const templateId = await ensurePersonalTemplate(tx, actor, j)
    const n = await tx.formField.updateMany({ where: { templateId, key: fieldKey, archived: false }, data: { archived: true } })
    if (n.count === 0) throw new UserError("That field is no longer on this form")
  })
  return "Field removed from this candidate's form"
}

/** Remove a whole section from a single candidate's form (soft-delete; submitted answers are kept). */
export async function removeCandidateSection(actor: Actor, joinerId: string, section: string): Promise<string> {
  mustAdmin(actor)
  await unscopedPrisma.$transaction(async (tx) => {
    const j = await tx.joiner.findFirst({ where: { id: joinerId, orgId: actor.orgId }, select: joinerPick })
    if (!j) throw new UserError("This candidate was not found")
    const templateId = await ensurePersonalTemplate(tx, actor, j)
    const n = await tx.formField.updateMany({ where: { ...sectionWhere(templateId, section.trim() || DEFAULT_SECTION), archived: false }, data: { archived: true } })
    if (n.count === 0) throw new UserError("That section is no longer on this form")
  })
  return "Section removed from this candidate's form"
}

export async function deleteTemplate(actor: Actor, id: string): Promise<string> {
  mustHr(actor)
  const t = await unscopedPrisma.formTemplate.findFirst({ where: { id, orgId: actor.orgId }, select: { id: true } })
  if (!t) throw new UserError("This template was already removed")
  // Deleting the template cascades its fields only. Candidates' submitted answers are kept, because
  // JoinerFieldResponse has no foreign key to the template or its fields.
  await unscopedPrisma.formTemplate.delete({ where: { id } })
  return "Template deleted. Any answers candidates already submitted are kept."
}
