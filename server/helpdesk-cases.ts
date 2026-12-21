import "server-only"
import type { Role } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { UserError } from "@/lib/employee-edit"
import { asIcon, validateCategory, validateFaq, type CategoryInput, type FaqInput } from "@/lib/helpdesk-cases"
import { notifyUser } from "@/lib/notify"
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

async function nextOrder(table: "helpDeskCategory" | "helpDeskFaq", orgId: string) {
  const { _max } = table === "helpDeskCategory"
    ? await unscopedPrisma.helpDeskCategory.aggregate({ where: { orgId }, _max: { order: true } })
    : await unscopedPrisma.helpDeskFaq.aggregate({ where: { orgId }, _max: { order: true } })
  return (_max.order ?? 0) + 1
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
    await unscopedPrisma.helpDeskCategory.update({ where: { id }, data })
    return "Category saved"
  }
  await unscopedPrisma.helpDeskCategory.create({ data: { ...data, orgId: actor.orgId, createdById: actor.userId, order: await nextOrder("helpDeskCategory", actor.orgId) } })
  return "Category added"
}

export async function removeCategory(actor: Actor, id: string): Promise<string> {
  mustHr(actor)
  const found = await unscopedPrisma.helpDeskCategory.findFirst({ where: { id, orgId: actor.orgId }, select: { id: true } })
  if (!found) throw new UserError("This category was already removed")
  await unscopedPrisma.helpDeskCategory.delete({ where: { id } }) // tickets and FAQs keep their history; their link is cleared
  return "Category removed"
}

export async function moveCategory(actor: Actor, id: string, dir: "up" | "down"): Promise<string> {
  mustHr(actor)
  const all = await unscopedPrisma.helpDeskCategory.findMany({ where: { orgId: actor.orgId }, ...catOrder, select: { id: true } })
  const i = all.findIndex((c) => c.id === id)
  const j = dir === "up" ? i - 1 : i + 1
  if (i < 0 || j < 0 || j >= all.length) return "Nothing to move"
  await unscopedPrisma.$transaction([
    unscopedPrisma.helpDeskCategory.update({ where: { id: all[i].id }, data: { order: j } }),
    unscopedPrisma.helpDeskCategory.update({ where: { id: all[j].id }, data: { order: i } }),
  ])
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
    await unscopedPrisma.helpDeskFaq.update({ where: { id }, data })
    return "FAQ saved"
  }
  await unscopedPrisma.helpDeskFaq.create({ data: { ...data, orgId: actor.orgId, createdById: actor.userId, order: await nextOrder("helpDeskFaq", actor.orgId) } })
  return "FAQ added"
}

export async function removeFaq(actor: Actor, id: string): Promise<string> {
  mustHr(actor)
  const found = await unscopedPrisma.helpDeskFaq.findFirst({ where: { id, orgId: actor.orgId }, select: { id: true } })
  if (!found) throw new UserError("This FAQ was already removed")
  await unscopedPrisma.helpDeskFaq.delete({ where: { id } })
  return "FAQ removed"
}

export async function moveFaq(actor: Actor, id: string, dir: "up" | "down"): Promise<string> {
  mustHr(actor)
  const all = await unscopedPrisma.helpDeskFaq.findMany({ where: { orgId: actor.orgId }, orderBy: [{ order: "asc" }, { createdAt: "asc" }], select: { id: true } })
  const i = all.findIndex((f) => f.id === id)
  const j = dir === "up" ? i - 1 : i + 1
  if (i < 0 || j < 0 || j >= all.length) return "Nothing to move"
  await unscopedPrisma.$transaction([
    unscopedPrisma.helpDeskFaq.update({ where: { id: all[i].id }, data: { order: j } }),
    unscopedPrisma.helpDeskFaq.update({ where: { id: all[j].id }, data: { order: i } }),
  ])
  return "Order updated"
}

/* ---------------- Raising a request under a category ---------------- */

export async function raiseCase(actor: Actor, v: { categoryId: string; title: string; description: string }): Promise<{ id: string }> {
  const title = v.title?.trim() ?? ""
  const description = v.description?.trim() ?? ""
  if (title.length < 3 || title.length > 120) throw new UserError("Title must be 3 to 120 characters")
  if (description.length < 5 || description.length > 2000) throw new UserError("Description must be 5 to 2000 characters")
  const cat = await unscopedPrisma.helpDeskCategory.findFirst({ where: { id: v.categoryId, orgId: actor.orgId, active: true }, select: { id: true, name: true } })
  if (!cat) throw new UserError("Choose a category from Ask Us")
  const ticket = await unscopedPrisma.helpDeskTicket.create({
    data: { orgId: actor.orgId, title, description, category: cat.name, categoryId: cat.id, status: "OPEN", priority: "MEDIUM", createdById: actor.userId },
  })
  // Tell HR there is a new request (best effort)
  try {
    const hr = await unscopedPrisma.user.findMany({ where: { orgId: actor.orgId, role: { in: HR_ROLES }, isActive: true, id: { not: actor.userId } }, select: { id: true }, take: 25 })
    await Promise.all(hr.map((u) => notifyUser({ orgId: actor.orgId, userId: u.id, title: "New help desk request", body: `${cat.name}: ${title}`, type: "helpdesk", link: `/${actor.orgSlug}/helpdesk/${ticket.id}` })))
  } catch (e) {
    console.error("[helpdesk] HR was not told of the new request", e)
  }
  return { id: ticket.id }
}
