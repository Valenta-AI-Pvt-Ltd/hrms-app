import "server-only"
import type { Prisma } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { UserError } from "@/lib/employee-edit"
import { DEFAULT_SECTION, MAX_FIELDS, normalizeField, slugify, validateField, type FieldDraft } from "@/lib/form-templates"
import { unscopedPrisma } from "@/lib/prisma"
import { canChangeForm } from "@/server/joiners"

/*
 * Extra fields HR adds to a single candidate's onboarding form. They are stored as a form private to that
 * candidate (form_templates.joinerId). Candidates' answers (JoinerFieldResponse) hold no foreign key to a
 * form or field, so removing a field never removes submitted data.
 */

// Changing a candidate's form follows the access table's "Change form fields, emails and roles" row
async function mustAdmin(actor: Actor) {
  if (!(await canChangeForm(actor))) throw new UserError("Your role is not allowed to change a candidate's form")
}

// A converted candidate's form is closed: it can no longer be changed
function stillOpen(j: { stage: string }) {
  if (j.stage === "CONVERTED") throw new UserError("This candidate is already an employee, so their form can no longer change")
}

// Two adds for the same candidate at the same moment: the second hits a unique rule; say so plainly
async function once<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (e) {
    if (e && typeof e === "object" && "code" in e && e.code === "P2002") throw new UserError("Someone changed this form at the same moment. Please try again.")
    throw e
  }
}

/**
 * Give the candidate a template that is private to them, and return its id. If they already have a personal
 * copy we reuse it; otherwise we clone their current form (the one pinned on them, if any) so that other candidates sharing that template are never affected. Live (non-archived) fields only.
 */
async function ensurePersonalTemplate(tx: Prisma.TransactionClient, actor: Actor, joiner: { id: string; firstName: string; lastName: string; templateId: string | null }): Promise<string> {
  if (joiner.templateId) {
    const cur = await tx.formTemplate.findFirst({ where: { id: joiner.templateId, orgId: actor.orgId, archived: false }, select: { id: true, joinerId: true } })
    if (cur && cur.joinerId === joiner.id) return cur.id
  }
  const source = joiner.templateId
    ? await tx.formTemplate.findFirst({ where: { id: joiner.templateId, orgId: actor.orgId, archived: false }, include: { fields: { where: { archived: false }, orderBy: { order: "asc" } } } })
    : null
  const who = `${joiner.firstName} ${joiner.lastName}`.trim() || "candidate"
  const clone = await tx.formTemplate.create({
    data: {
      orgId: actor.orgId,
      name: source ? `${source.name} — ${who}` : `${who}'s form`,
      country: source?.country ?? null,
      description: source?.description ?? null,
      joinerId: joiner.id,
      createdById: actor.userId,
      fields: source ? { create: source.fields.map((f, i) => ({ orgId: actor.orgId, key: f.key, label: f.label, type: f.type, required: f.required, options: f.options, help: f.help, section: f.section, fileAccess: f.fileAccess, order: i })) } : undefined,
    },
    select: { id: true },
  })
  await tx.joiner.update({ where: { id: joiner.id }, data: { templateId: clone.id } })
  return clone.id
}

const joinerPick = { id: true, firstName: true, lastName: true, templateId: true, stage: true } as const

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
  await mustAdmin(actor)
  const v = validateField(draft)
  if (!v.ok) throw new UserError(v.error)

  await once(() => unscopedPrisma.$transaction(async (tx) => {
    const j = await tx.joiner.findFirst({ where: { id: joinerId, orgId: actor.orgId }, select: joinerPick })
    if (!j) throw new UserError("This candidate was not found")
    stillOpen(j)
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
  }))
  return "Field added for this candidate"
}

/** Remove one field from a single candidate's form (soft-delete, so the candidate's answer is kept). */
export async function removeCandidateField(actor: Actor, joinerId: string, fieldKey: string): Promise<string> {
  await mustAdmin(actor)
  await once(() => unscopedPrisma.$transaction(async (tx) => {
    const j = await tx.joiner.findFirst({ where: { id: joinerId, orgId: actor.orgId }, select: joinerPick })
    if (!j) throw new UserError("This candidate was not found")
    stillOpen(j)
    const templateId = await ensurePersonalTemplate(tx, actor, j)
    const n = await tx.formField.updateMany({ where: { templateId, key: fieldKey, archived: false }, data: { archived: true } })
    if (n.count === 0) throw new UserError("That field is no longer on this form")
  }))
  return "Field removed from this candidate's form"
}

/** Remove a whole section from a single candidate's form (soft-delete; submitted answers are kept). */
export async function removeCandidateSection(actor: Actor, joinerId: string, section: string): Promise<string> {
  await mustAdmin(actor)
  await once(() => unscopedPrisma.$transaction(async (tx) => {
    const j = await tx.joiner.findFirst({ where: { id: joinerId, orgId: actor.orgId }, select: joinerPick })
    if (!j) throw new UserError("This candidate was not found")
    stillOpen(j)
    const templateId = await ensurePersonalTemplate(tx, actor, j)
    const n = await tx.formField.updateMany({ where: { ...sectionWhere(templateId, section.trim() || DEFAULT_SECTION), archived: false }, data: { archived: true } })
    if (n.count === 0) throw new UserError("That section is no longer on this form")
  }))
  return "Section removed from this candidate's form"
}
