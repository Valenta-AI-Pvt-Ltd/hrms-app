import "server-only"
import { z } from "zod"
import type { EmailDesign, Prisma, Role } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { audit, AUDIT_ACTIONS } from "@/lib/audit"
import { appUrl } from "@/lib/app-url"
import { checkDesign, type Problem } from "@/lib/email-builder/check"
import { blankDesign, designSchema, MAX_DESIGN_CHARS, type Design } from "@/lib/email-builder/design"
import { originalDesign } from "@/lib/email-builder/original"
import { EMAIL_EVENTS, eventOf, GROUPS, MAX_SUBJECT, peopleProblem, sampleVars, type EmailEvent } from "@/lib/email-templates"
import { UserError } from "@/lib/employee-edit"
import { mailIsOn } from "@/lib/mail"
import { sendOrgMail } from "@/lib/org-mail"
import { unscopedPrisma } from "@/lib/prisma"
import { allowCall } from "@/lib/rate-limit"
import { buildEmail } from "@/server/email-html"
import { valid } from "@/server/run"

/*
 * Settings > Email templates. Each email of the app (an event) has who else gets it and whether it is
 * on, and any number of designs. One design can be in use; without one the original is sent.
 */

const ADMINS: Role[] = ["SUPER_ADMIN", "HR_ADMIN"]
const MAX_DESIGNS = 200
const NOT_FOUND = "This template was not found. It may have been deleted."
const CHANGED = "Someone else changed this template. Reload the page to get their version."

export function mustManage(actor: Actor) {
  if (!ADMINS.includes(actor.role)) throw new UserError("Only a Super Admin or HR Admin can change email templates")
  if (actor.sandbox) throw new UserError("Email templates cannot be changed in a sandbox")
}
const eventFor = (key: unknown): EmailEvent => {
  const e = typeof key === "string" ? eventOf(key) : undefined
  if (!e) throw new UserError("This email was not found")
  return e
}
const lockOrg = (tx: Prisma.TransactionClient, actor: Actor) => tx.$queryRaw`SELECT id FROM organizations WHERE id = ${actor.orgId} FOR UPDATE`
const log = (tx: Prisma.TransactionClient, actor: Actor, id: string, before: Record<string, string | boolean> | null, after: Record<string, string | boolean> | null) =>
  audit(tx, actor, { action: AUDIT_ACTIONS.emailTemplateChanged, entity: "email_template", entityId: id, before, after })

/* ---------------- Lists ---------------- */

export type Person = { id: string; name: string; email: string }
export type DesignRow = { id: string; name: string; description: string; subject: string; status: "used" | "changed" | "published" | "draft"; updatedAt: string; updatedBy: string }
export type EventRow = { key: string; enabled: boolean; to: string[]; cc: string[]; designs: DesignRow[] }

const statusOf = (d: { id: string; rev: number; publishedRev: number | null }, used: string | null | undefined): DesignRow["status"] =>
  d.id === used ? (d.rev === d.publishedRev ? "used" : "changed") : d.publishedRev ? "published" : "draft"

const peopleOf = (orgId: string, where: Prisma.UserWhereInput = {}) =>
  unscopedPrisma.user.findMany({ where: { ...where, orgId }, select: { id: true, name: true, email: true }, orderBy: [{ name: "asc" }, { email: "asc" }] })
    .then((l): Person[] => l.map((u) => ({ id: u.id, name: u.name ?? u.email, email: u.email })))

/** Every email with its designs, or one of them. */
export async function listEvents(actor: Actor, only?: string): Promise<EventRow[]> {
  mustManage(actor)
  const where = { orgId: actor.orgId, ...(only && { event: only }) }
  const [saved, designs] = await Promise.all([
    unscopedPrisma.emailTemplate.findMany({ where }),
    unscopedPrisma.emailDesign.findMany({ where, omit: { design: true, publishedDesign: true }, orderBy: { updatedAt: "desc" } }),
  ])
  const ids = [...saved.flatMap((s) => [...s.toPeople, ...s.ccPeople]).filter((p) => p.startsWith("user:")).map((p) => p.slice(5)), ...designs.map((d) => d.updatedById)]
  const names = new Map((ids.length ? await peopleOf(actor.orgId, { id: { in: [...new Set(ids)] } }) : []).map((p) => [p.id, p.name]))
  const shown = (p: string) => (p === "manager" || p === "hr" ? GROUPS[p] : p.startsWith("email:") ? p.slice(6) : names.get(p.slice(5)) ?? "Someone who left")
  return EMAIL_EVENTS.filter((e) => !only || e.key === only).map((e) => {
    const s = saved.find((x) => x.event === e.key)
    return {
      key: e.key, enabled: !!e.always || (s?.enabled ?? !!e.startsOn), to: (e.private ? [] : s?.toPeople ?? []).map(shown), cc: (e.private ? [] : s?.ccPeople ?? []).map(shown),
      designs: designs.filter((d) => d.event === e.key).map((d) => ({ id: d.id, name: d.name, description: d.description, subject: d.subject, status: statusOf(d, s?.designId), updatedAt: d.updatedAt.toISOString(), updatedBy: names.get(d.updatedById) ?? "Someone who left" })),
    }
  })
}

/* ---------------- Who gets it ---------------- */

export type RecipientsView = { enabled: boolean; to: string[]; cc: string[]; seen: string }

export async function eventPage(actor: Actor, key: string) {
  const event = eventFor(key)
  const [[row], saved, people] = await Promise.all([
    listEvents(actor, event.key),
    unscopedPrisma.emailTemplate.findUnique({ where: { orgId_event: { orgId: actor.orgId, event: event.key } } }),
    peopleOf(actor.orgId, { isActive: true }),
  ])
  // Someone whose account was switched off cannot get the email, so they are not shown or saved again
  // And nobody can be added to a private email, whatever was saved before
  const usable = (list: string[] = []) => (event.private ? [] : list.filter((p) => !p.startsWith("user:") || people.some((u) => `user:${u.id}` === p)))
  const view: RecipientsView = { enabled: row.enabled, to: usable(saved?.toPeople), cc: usable(saved?.ccPeople), seen: saved?.updatedAt.toISOString() ?? "" }
  return { row, people, view }
}

const list = z.array(z.string().max(300)).max(50)
const recipients = z.object({ enabled: z.boolean(), to: list, cc: list, seen: z.string().max(40) })

export async function saveRecipients(actor: Actor, key: string, raw: unknown): Promise<string> {
  mustManage(actor)
  const event = eventFor(key)
  const input = valid(recipients, raw, "Something is missing. Reload the page and try again.")
  const problem = peopleProblem(event, input.to, "To") ?? peopleProblem(event, input.cc, "CC")
  if (problem) throw new UserError(problem)
  if (input.to.some((p) => input.cc.includes(p))) throw new UserError("Someone is in both To and CC. Keep them in one of the two.")
  if (event.always && !input.enabled) throw new UserError("This email cannot be switched off")

  await unscopedPrisma.$transaction(async (tx) => {
    await lockOrg(tx, actor) // one save at a time
    const ids = [...new Set([...input.to, ...input.cc].filter((p) => p.startsWith("user:")).map((p) => p.slice(5)))]
    if (ids.length && (await tx.user.count({ where: { orgId: actor.orgId, isActive: true, id: { in: ids } } })) !== ids.length)
      throw new UserError("Someone you added is no longer an active user of your company. Reload the page and try again.")
    const where = { orgId_event: { orgId: actor.orgId, event: event.key } }
    const before = await tx.emailTemplate.findUnique({ where })
    if ((before?.updatedAt.toISOString() ?? "") !== input.seen) throw new UserError("Someone else changed this email. Reload the page and check it again.")
    const data = { enabled: event.always ? null : input.enabled, toPeople: input.to, ccPeople: input.cc, updatedById: actor.userId }
    await tx.emailTemplate.upsert({ where, create: { ...data, orgId: actor.orgId, event: event.key }, update: data })
    const shown = (on: boolean, to: string[] = [], cc: string[] = []) => ({ enabled: on, to: to.join(", "), cc: cc.join(", ") })
    await log(tx, actor, event.key, shown(!!event.always || (before?.enabled ?? !!event.startsOn), before?.toPeople, before?.ccPeople), shown(input.enabled, input.to, input.cc))
  })
  return "Saved. The next email uses it."
}

/* ---------------- Designs ---------------- */

const title = z.string().trim().min(1, "Give the template a name").max(100, "The name is too long (100 characters at most)")
const about = z.string().trim().max(300, "The description is too long (300 characters at most)")
const newInput = z.object({ event: z.string(), name: title, description: about, from: z.string().max(100) }) // from: "original", "blank" or the id of a design

const own = async (actor: Actor, id: unknown): Promise<EmailDesign> => {
  mustManage(actor)
  const d = typeof id === "string" ? await unscopedPrisma.emailDesign.findFirst({ where: { id, orgId: actor.orgId } }) : null
  if (!d) throw new UserError(NOT_FOUND)
  return d
}

function readDesign(raw: unknown): Design {
  if (JSON.stringify(raw ?? null).length > MAX_DESIGN_CHARS) throw new UserError("The template is too large. Remove some content.")
  const r = designSchema.safeParse(raw)
  if (!r.success) throw new UserError(`This design cannot be used: ${r.error.issues[0].message}`)
  return r.data
}
const json = (d: Design) => d as unknown as Prisma.InputJsonValue

export async function createDesign(actor: Actor, raw: unknown): Promise<string> {
  mustManage(actor)
  const input = valid(newInput, raw)
  const event = eventFor(input.event)
  const copy = ["original", "blank"].includes(input.from) ? null : await own(actor, input.from)
  if (copy && copy.event !== event.key) throw new UserError("Copy a template of the same email. Other emails have other variables.")
  return unscopedPrisma.$transaction(async (tx) => {
    await lockOrg(tx, actor)
    if ((await tx.emailDesign.count({ where: { orgId: actor.orgId } })) >= MAX_DESIGNS) throw new UserError(`You have ${MAX_DESIGNS} templates. Delete one you do not use.`)
    const design = input.from === "blank" ? blankDesign() : copy ? readDesign(copy.design) : originalDesign(event)
    const d = await tx.emailDesign.create({
      data: { orgId: actor.orgId, event: event.key, name: input.name, description: input.description, subject: copy?.subject ?? event.subject, design: json(design), createdById: actor.userId, updatedById: actor.userId },
      select: { id: true },
    })
    await log(tx, actor, d.id, null, { event: event.key, template: input.name, status: "created" })
    return d.id
  })
}

export async function duplicateDesign(actor: Actor, id: string): Promise<string> {
  const d = await own(actor, id)
  return createDesign(actor, { event: d.event, name: `Copy of ${d.name}`.slice(0, 100), description: d.description, from: d.id })
}

export async function openDesign(actor: Actor, id: string) {
  const d = await own(actor, id)
  const event = eventFor(d.event)
  const [saved, org, me] = await Promise.all([
    unscopedPrisma.emailTemplate.findUnique({ where: { orgId_event: { orgId: actor.orgId, event: d.event } }, select: { designId: true, enabled: true } }),
    unscopedPrisma.organization.findUniqueOrThrow({ where: { id: actor.orgId }, select: { name: true } }),
    unscopedPrisma.user.findUniqueOrThrow({ where: { id: actor.userId }, select: { email: true } }),
  ])
  return {
    id: d.id, event: event.key, name: d.name, description: d.description, subject: d.subject, design: readDesign(d.design), rev: d.rev, status: statusOf(d, saved?.designId), updatedAt: d.updatedAt.toISOString(),
    enabled: !!event.always || (saved?.enabled ?? !!event.startsOn), company: org.name, myEmail: me.email, mailOn: mailIsOn(),
  }
}
export type OpenDesign = Awaited<ReturnType<typeof openDesign>>

const draft = z.object({ name: title, description: about, subject: z.string().max(MAX_SUBJECT * 2), design: z.unknown(), rev: z.number().int() })

/** Saves the draft. What is sent stays as it was published. A draft may still be incomplete. */
export async function saveDraft(actor: Actor, id: string, raw: unknown): Promise<number> {
  const d = await own(actor, id)
  const { rev, design, ...input } = valid(draft, raw)
  const { count } = await unscopedPrisma.emailDesign.updateMany({ where: { id: d.id, orgId: actor.orgId, rev }, data: { ...input, design: json(readDesign(design)), rev: { increment: 1 }, updatedById: actor.userId } })
  if (!count) throw new UserError(CHANGED)
  return rev + 1
}

/** Makes the saved draft the email that is sent for its event. */
export async function publishDesign(actor: Actor, id: string, rev?: number): Promise<string> {
  const d = await own(actor, id)
  const event = eventFor(d.event)
  if (rev !== undefined && d.rev !== rev) throw new UserError(CHANGED)
  const design = readDesign(d.design)
  const { errors } = checkDesign(event, d.subject, design)
  if (errors.length) throw new UserError(`${d.name} is not ready: ${errors[0].text}`)
  const { html } = buildEmail(event, d.subject, design, sampleVars(event, "Company"))
  if (Buffer.byteLength(html) > 300_000) throw new UserError("The email is too large to send. Remove some content.")
  await unscopedPrisma.$transaction(async (tx) => {
    await lockOrg(tx, actor)
    const { count } = await tx.emailDesign.updateMany({ where: { id: d.id, rev: d.rev }, data: { publishedRev: d.rev, publishedSubject: d.subject.trim(), publishedDesign: json(design), publishedAt: new Date(), updatedAt: d.updatedAt } })
    if (!count) throw new UserError(CHANGED)
    await setInUse(tx, actor, event, d.id)
    await log(tx, actor, d.id, null, { event: event.key, template: d.name, status: "published" })
  })
  return "Published. The next email uses this template."
}

async function setInUse(tx: Prisma.TransactionClient, actor: Actor, event: EmailEvent, designId: string | null) {
  const where = { orgId_event: { orgId: actor.orgId, event: event.key } }
  await tx.emailTemplate.upsert({ where, create: { orgId: actor.orgId, event: event.key, designId, updatedById: actor.userId }, update: { designId, updatedById: actor.userId } })
}

/** Sends the app's own version again. The designs stay. */
export async function originalAgain(actor: Actor, key: string): Promise<string> {
  mustManage(actor)
  const event = eventFor(key)
  await unscopedPrisma.$transaction(async (tx) => {
    await lockOrg(tx, actor)
    await setInUse(tx, actor, event, null)
    await log(tx, actor, event.key, null, { event: event.key, template: "Original", status: "in use" })
  })
  return "The original email is in use again"
}

export async function deleteDesign(actor: Actor, id: string): Promise<string> {
  const d = await own(actor, id)
  await unscopedPrisma.$transaction(async (tx) => {
    await lockOrg(tx, actor)
    // If it was in use, the original is sent from now on
    await tx.emailDesign.deleteMany({ where: { id: d.id, orgId: actor.orgId } })
    await log(tx, actor, d.id, { event: d.event, template: d.name, status: "saved" }, { event: d.event, template: d.name, status: "deleted" })
  })
  return `${d.name} is deleted`
}

/* ---------------- Preview and test ---------------- */

const shown = z.object({ subject: z.string().max(MAX_SUBJECT * 2), design: z.unknown() })
export type Preview = { subject: string; html: string; errors: Problem[]; warnings: Problem[] }

/** The real email with example values. The original when no design is given. */
export async function previewDesign(actor: Actor, key: string, raw?: unknown): Promise<Preview> {
  mustManage(actor)
  const event = eventFor(key)
  const input = raw === undefined ? null : valid(shown, raw)
  const subject = input?.subject ?? event.subject
  const design = input ? readDesign(input.design) : originalDesign(event)
  const org = await unscopedPrisma.organization.findUniqueOrThrow({ where: { id: actor.orgId }, select: { name: true } })
  const mail = buildEmail(event, subject, design, sampleVars(event, org.name))
  const { errors, warnings } = checkDesign(event, subject, design)
  const kb = Math.round(Buffer.byteLength(mail.html) / 1024)
  if (kb > 100) warnings.push({ text: `The email is ${kb} KB. Gmail cuts off emails above 102 KB.` })
  if (/src="(https?:\/\/(localhost|127\.)|\/)/.test(mail.html)) warnings.push({ text: "Pictures only show in real inboxes once the app runs on a public address (NEXT_PUBLIC_APP_URL)." })
  return { ...mail, errors, warnings }
}

export type Picture = { id: string; subject: string; html: string }

/**
 * The original and every template of one email, made with example values, for the pictures on its page.
 * A template shows its latest saved version, as the builder does. One that no longer reads is left blank.
 */
export async function templatePictures(actor: Actor, key: string): Promise<Picture[]> {
  mustManage(actor)
  const event = eventFor(key)
  const [org, designs] = await Promise.all([
    unscopedPrisma.organization.findUniqueOrThrow({ where: { id: actor.orgId }, select: { name: true } }),
    unscopedPrisma.emailDesign.findMany({ where: { orgId: actor.orgId, event: event.key }, select: { id: true, subject: true, design: true } }),
  ])
  const vars = sampleVars(event, org.name)
  const make = (id: string, subject: string, design: () => Design): Picture => {
    try { return { id, ...buildEmail(event, subject, design(), vars) } } catch { return { id, subject, html: "" } }
  }
  return [make("original", event.subject, () => originalDesign(event)), ...designs.map((d) => make(d.id, d.subject, () => readDesign(d.design)))]
}

/** Sends what is on the screen, with example values, to the admin only. */
export async function sendTest(actor: Actor, key: string, raw: unknown): Promise<string> {
  mustManage(actor)
  if (!mailIsOn()) throw new UserError("Email is not set up yet, so a test cannot be sent")
  if (!appUrl()) throw new UserError("Set NEXT_PUBLIC_APP_URL first, so that links and pictures work")
  if (!allowCall(`email-test:${actor.userId}`, 10, 15 * 60 * 1000)) throw new UserError("Too many test emails. Try again in a few minutes.")
  const [mail, me] = await Promise.all([previewDesign(actor, key, raw), unscopedPrisma.user.findUniqueOrThrow({ where: { id: actor.userId }, select: { email: true } })])
  try {
    await sendOrgMail(actor.orgId, { to: me.email, subject: `[Test] ${mail.subject}`, html: mail.html })
  } catch (e) {
    console.error("[email-templates] the test was not sent", e)
    throw new UserError("The mail service refused the test. Check the mail settings of the server.")
  }
  return `Test sent to ${me.email}, with example values`
}
