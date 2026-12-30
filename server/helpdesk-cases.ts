import "server-only"
import type { Prisma, Role } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { audit, AUDIT_ACTIONS } from "@/lib/audit"
import { UserError } from "@/lib/employee-edit"
import { asIcon, movedOrder, validateCategory, validateFaq, type CategoryInput, type FaqInput } from "@/lib/helpdesk-cases"
import { safeLink } from "@/lib/notify"
import { unscopedPrisma } from "@/lib/prisma"

/*
 * Help desk "Ask Us" and FAQ. HR keeps the Ask Us categories (the cards people raise a request from)
 * and the FAQ answers. Everyone else sees the active categories, raises a request under one, and
 * reads the published FAQs. Tickets themselves live in the existing help desk ticket tables.
 */

const HR_ROLES: Role[] = ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"]
export const isHrRole = (role: Role) => HR_ROLES.includes(role)
const mustHr = (actor: Actor) => {
  if (!isHrRole(actor.role)) throw new UserError("Only HR can change the help desk content")
}

export type CategoryCard = { id: string; name: string; description: string; icon: string; active: boolean; order: number; tickets: number }
export type FaqItem = { id: string; question: string; answer: string; categoryId: string | null; category: string | null; published: boolean; order: number }

const catOrder = { orderBy: [{ order: "asc" as const }, { createdAt: "asc" as const }] }

/** The active Ask Us cards, in order. */
export async function askUsCategories(actor: Actor): Promise<CategoryCard[]> {
  const rows = await unscopedPrisma.helpDeskCategory.findMany({ where: { orgId: actor.orgId, active: true }, ...catOrder })
  return rows.map((c) => ({ id: c.id, name: c.name, description: c.description, icon: asIcon(c.icon), active: c.active, order: c.order, tickets: 0 }))
}

/** Every published FAQ with its category name, newest-ordered; the page filters by the search box. */
export async function faqList(actor: Actor): Promise<FaqItem[]> {
  const rows = await unscopedPrisma.helpDeskFaq.findMany({ where: { orgId: actor.orgId, published: true }, include: { category: { select: { name: true } } }, orderBy: [{ order: "asc" }, { createdAt: "asc" }] })
  return rows.map((f) => ({ id: f.id, question: f.question, answer: f.answer, categoryId: f.categoryId, category: f.category?.name ?? null, published: f.published, order: f.order }))
}

/** Everything HR manages: all categories (with ticket counts) and all FAQs, published or not. */
export async function manageData(actor: Actor): Promise<{ categories: CategoryCard[]; faqs: FaqItem[] }> {
  mustHr(actor)
  const { orgId } = actor
  const [cats, counts, faqs] = await Promise.all([
    unscopedPrisma.helpDeskCategory.findMany({ where: { orgId }, ...catOrder }),
    unscopedPrisma.helpDeskTicket.groupBy({ by: ["categoryId"], where: { orgId, categoryId: { not: null } }, _count: { _all: true } }),
    unscopedPrisma.helpDeskFaq.findMany({ where: { orgId }, include: { category: { select: { name: true } } }, orderBy: [{ order: "asc" }, { createdAt: "asc" }] }),
  ])
  const byCat = new Map(counts.map((c) => [c.categoryId, c._count._all]))
  return {
    categories: cats.map((c) => ({ id: c.id, name: c.name, description: c.description, icon: asIcon(c.icon), active: c.active, order: c.order, tickets: byCat.get(c.id) ?? 0 })),
    faqs: faqs.map((f) => ({ id: f.id, question: f.question, answer: f.answer, categoryId: f.categoryId, category: f.category?.name ?? null, published: f.published, order: f.order })),
  }
}

/** For the My Requests tab: the signed-in person's own tickets. */
export async function myRequests(actor: Actor) {
  const rows = await unscopedPrisma.helpDeskTicket.findMany({
    where: { orgId: actor.orgId, createdById: actor.userId },
    include: { assignedTo: { select: { name: true, email: true } }, categoryRef: { select: { name: true } }, _count: { select: { replies: true } } },
    orderBy: { createdAt: "desc" },
    take: 200,
  })
  return rows.map((t) => ({
    id: t.id, title: t.title, category: t.categoryRef?.name ?? t.category, status: t.status, priority: t.priority,
    createdAt: t.createdAt.toISOString(), updatedAt: t.updatedAt.toISOString(),
    assignee: t.assignedTo ? t.assignedTo.name ?? t.assignedTo.email : null, replies: t._count.replies,
  }))
}

/* ---------------- HR changes: categories ---------------- */

/** One audit entry for a change to the Ask Us categories or the FAQs, written together with the change. */
const log = (tx: Prisma.TransactionClient, actor: Actor, what: "category" | "faq", entityId: string, after: Record<string, string | boolean | number | null>) =>
  audit(tx, actor, { action: what === "category" ? AUDIT_ACTIONS.helpdeskCategoryChanged : AUDIT_ACTIONS.helpdeskFaqChanged, entity: `helpdesk_${what}`, entityId, after })

/** The position after the last item; 0 for the first one, the same as the starter items. */
async function nextOrder(table: "helpDeskCategory" | "helpDeskFaq", orgId: string) {
  const { _max } = table === "helpDeskCategory"
    ? await unscopedPrisma.helpDeskCategory.aggregate({ where: { orgId }, _max: { order: true } })
    : await unscopedPrisma.helpDeskFaq.aggregate({ where: { orgId }, _max: { order: true } })
  return _max.order === null ? 0 : _max.order + 1
}

export async function saveCategory(actor: Actor, v: CategoryInput, id?: string): Promise<string> {
  mustHr(actor)
  const checked = validateCategory(v)
  if ("problem" in checked) throw new UserError(checked.problem)
  const name = v.name.trim()
  const clash = await unscopedPrisma.helpDeskCategory.findFirst({ where: { orgId: actor.orgId, name, ...(id ? { id: { not: id } } : {}) }, select: { id: true } })
  if (clash) throw new UserError("A category with this name already exists")
  const data = { name, description: v.description.trim(), icon: asIcon(v.icon), active: v.active }
  if (id) {
    const found = await unscopedPrisma.helpDeskCategory.findFirst({ where: { id, orgId: actor.orgId }, select: { id: true } })
    if (!found) throw new UserError("This category was not found. Reload the page.")
    await unscopedPrisma.$transaction(async (tx) => {
      await tx.helpDeskCategory.update({ where: { id }, data })
      await log(tx, actor, "category", id, data)
    })
    return "Category saved"
  }
  const order = await nextOrder("helpDeskCategory", actor.orgId)
  await unscopedPrisma.$transaction(async (tx) => {
    const made = await tx.helpDeskCategory.create({ data: { ...data, orgId: actor.orgId, createdById: actor.userId, order } })
    await log(tx, actor, "category", made.id, { ...data, order })
  })
  return "Category added"
}

export async function removeCategory(actor: Actor, id: string): Promise<string> {
  mustHr(actor)
  const found = await unscopedPrisma.helpDeskCategory.findFirst({ where: { id, orgId: actor.orgId }, select: { id: true } })
  if (!found) throw new UserError("This category was already removed")
  await unscopedPrisma.$transaction(async (tx) => {
    await tx.helpDeskCategory.delete({ where: { id } }) // tickets and FAQs keep their history; their link is cleared
    await log(tx, actor, "category", id, { removed: true })
  })
  return "Category removed"
}

export async function moveCategory(actor: Actor, id: string, dir: "up" | "down"): Promise<string> {
  mustHr(actor)
  const all = await unscopedPrisma.helpDeskCategory.findMany({ where: { orgId: actor.orgId }, ...catOrder, select: { id: true } })
  const next = movedOrder(all.map((c) => c.id), id, dir)
  if (!next) return "Nothing to move"
  await unscopedPrisma.$transaction(async (tx) => {
    for (const [order, cid] of next.entries()) await tx.helpDeskCategory.update({ where: { id: cid }, data: { order } })
    await log(tx, actor, "category", id, { moved: dir })
  })
  return "Order updated"
}

/* ---------------- HR changes: FAQs ---------------- */

export async function saveFaq(actor: Actor, v: FaqInput, id?: string): Promise<string> {
  mustHr(actor)
  const checked = validateFaq(v)
  if ("problem" in checked) throw new UserError(checked.problem)
  let categoryId: string | null = null
  if (v.categoryId) {
    const cat = await unscopedPrisma.helpDeskCategory.findFirst({ where: { id: v.categoryId, orgId: actor.orgId }, select: { id: true } })
    if (!cat) throw new UserError("Choose a category from the list")
    categoryId = cat.id
  }
  const data = { question: v.question.trim(), answer: v.answer.trim(), categoryId, published: v.published }
  if (id) {
    const found = await unscopedPrisma.helpDeskFaq.findFirst({ where: { id, orgId: actor.orgId }, select: { id: true } })
    if (!found) throw new UserError("This FAQ was not found. Reload the page.")
    await unscopedPrisma.$transaction(async (tx) => {
      await tx.helpDeskFaq.update({ where: { id }, data })
      await log(tx, actor, "faq", id, data)
    })
    return "FAQ saved"
  }
  const order = await nextOrder("helpDeskFaq", actor.orgId)
  await unscopedPrisma.$transaction(async (tx) => {
    const made = await tx.helpDeskFaq.create({ data: { ...data, orgId: actor.orgId, createdById: actor.userId, order } })
    await log(tx, actor, "faq", made.id, { ...data, order })
  })
  return "FAQ added"
}

export async function removeFaq(actor: Actor, id: string): Promise<string> {
  mustHr(actor)
  const found = await unscopedPrisma.helpDeskFaq.findFirst({ where: { id, orgId: actor.orgId }, select: { id: true } })
  if (!found) throw new UserError("This FAQ was already removed")
  await unscopedPrisma.$transaction(async (tx) => {
    await tx.helpDeskFaq.delete({ where: { id } })
    await log(tx, actor, "faq", id, { removed: true })
  })
  return "FAQ removed"
}

export async function moveFaq(actor: Actor, id: string, dir: "up" | "down"): Promise<string> {
  mustHr(actor)
  const all = await unscopedPrisma.helpDeskFaq.findMany({ where: { orgId: actor.orgId }, orderBy: [{ order: "asc" }, { createdAt: "asc" }], select: { id: true } })
  const next = movedOrder(all.map((f) => f.id), id, dir)
  if (!next) return "Nothing to move"
  await unscopedPrisma.$transaction(async (tx) => {
    for (const [order, fid] of next.entries()) await tx.helpDeskFaq.update({ where: { id: fid }, data: { order } })
    await log(tx, actor, "faq", id, { moved: dir })
  })
  return "Order updated"
}

/* ---------------- Raising a request under a category ---------------- */

/** The category of a request raised while the company has no active Ask Us categories. */
export const GENERAL_CATEGORY = "General"

/**
 * Raises a request under an Ask Us category. With no category (an empty id), it is a general
 * request, which is only allowed while the company has no active categories, so nobody is ever
 * left without a way to ask.
 */
export async function raiseCase(actor: Actor, v: { categoryId: string; title: string; description: string }): Promise<{ id: string }> {
  const title = v.title?.trim() ?? ""
  const description = v.description?.trim() ?? ""
  if (title.length < 3 || title.length > 120) throw new UserError("Title must be 3 to 120 characters")
  if (description.length < 5 || description.length > 2000) throw new UserError("Description must be 5 to 2000 characters")
  let cat: { id: string | null; name: string }
  if (v.categoryId) {
    const found = await unscopedPrisma.helpDeskCategory.findFirst({ where: { id: v.categoryId, orgId: actor.orgId, active: true }, select: { id: true, name: true } })
    if (!found) throw new UserError("Choose a category from Ask Us")
    cat = found
  } else {
    const any = await unscopedPrisma.helpDeskCategory.count({ where: { orgId: actor.orgId, active: true } })
    if (any > 0) throw new UserError("Choose a category from Ask Us")
    cat = { id: null, name: GENERAL_CATEGORY }
  }
  const ticket = await unscopedPrisma.helpDeskTicket.create({
    data: { orgId: actor.orgId, title, description, category: cat.name, categoryId: cat.id, status: "OPEN", priority: "MEDIUM", createdById: actor.userId },
  })
  await tellHr(actor, { title: "New help desk request", body: `${cat.name}: ${title}`, link: `/${actor.orgSlug}/helpdesk/${ticket.id}` })
  return { id: ticket.id }
}

/** Tells every active HR user, except the one who raised it and those who muted help desk notices. Best effort. */
async function tellHr(actor: Actor, n: { title: string; body: string; link: string }) {
  try {
    const hr = await unscopedPrisma.user.findMany({
      where: { orgId: actor.orgId, role: { in: HR_ROLES }, isActive: true, id: { not: actor.userId }, OR: [{ preference: { is: null } }, { preference: { is: { NOT: { muted: { has: "helpdesk" } } } } }] },
      select: { id: true },
    })
    if (hr.length === 0) return
    await unscopedPrisma.notification.createMany({
      data: hr.map((u) => ({ orgId: actor.orgId, userId: u.id, title: n.title.slice(0, 120), body: n.body.slice(0, 500), type: "helpdesk", link: safeLink(n.link) })),
    })
  } catch (e) {
    console.error("[helpdesk] HR was not told of the new request", e)
  }
}
