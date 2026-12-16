import "server-only"
import type { Prisma } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { audit, AUDIT_ACTIONS } from "@/lib/audit"
import { UserError } from "@/lib/employee-edit"
import { getDisplay } from "@/lib/preferences"
import { unscopedPrisma } from "@/lib/prisma"
import { PROFILE_REVIEWERS } from "@/server/profile-requests"
import { me } from "@/server/run"

const GONE = "This post was deleted. Reload the page."
const isHr = (actor: Actor) => PROFILE_REVIEWERS.includes(actor.role)
const departmentOf = async (actor: Actor) =>
  actor.employeeId
    ? (await unscopedPrisma.employee.findFirst({ where: { id: actor.employeeId, orgId: actor.orgId }, select: { departmentId: true } }))?.departmentId ?? null
    : null

/** Posts for everyone, for the person's own department, and their own. HR sees all. */
async function visible(actor: Actor): Promise<Prisma.FeedPostWhereInput> {
  if (isHr(actor)) return { orgId: actor.orgId }
  const departmentId = await departmentOf(actor)
  return {
    orgId: actor.orgId,
    OR: [{ departmentId: null }, ...(departmentId ? [{ departmentId }] : []), ...(actor.employeeId ? [{ authorId: actor.employeeId }] : [])],
  }
}

type Writer = { id: string; name: string; image: string | null }
export type FeedRow = {
  id: string
  author: Writer
  text: string
  at: string
  department: string | null // null: for everyone
  likes: number
  liked: boolean
  canDelete: boolean
  comments: { id: string; author: Writer; text: string; at: string; canDelete: boolean }[]
}

const PERSON = { id: true, firstName: true, lastName: true, displayName: true, user: { select: { image: true } } } as const
const toWriter = (e: { id: string; firstName: string; lastName: string; displayName: string | null; user: { image: string | null } }): Writer => ({
  id: e.id,
  name: e.displayName || `${e.firstName} ${e.lastName}`.trim(),
  image: e.user.image,
})

export async function feedRows(actor: Actor, take: number): Promise<{ posts: FeedRow[]; more: boolean }> {
  const found = await unscopedPrisma.feedPost.findMany({
    where: await visible(actor),
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: take + 1,
    include: {
      author: { select: PERSON },
      comments: { orderBy: { createdAt: "asc" }, take: 100, include: { author: { select: PERSON } } },
      likes: { where: { employeeId: actor.employeeId ?? "none" }, select: { employeeId: true } },
      _count: { select: { likes: true } },
    },
  })
  const posts = found.slice(0, take)
  const departments = await unscopedPrisma.department.findMany({
    where: { orgId: actor.orgId, id: { in: posts.flatMap((p) => p.departmentId ?? []) } },
    select: { id: true, name: true },
  })
  const show = await getDisplay()
  const mine = (authorId: string) => isHr(actor) || authorId === actor.employeeId
  return {
    more: found.length > take,
    posts: posts.map((p) => ({
      id: p.id,
      author: toWriter(p.author),
      text: p.text,
      at: `${show.on(p.createdAt)}, ${show.time(p.createdAt)}`,
      department: p.departmentId && (departments.find((d) => d.id === p.departmentId)?.name ?? "One department"),
      likes: p._count.likes,
      liked: p.likes.length > 0,
      canDelete: mine(p.authorId),
      comments: p.comments.map((c) => ({ id: c.id, author: toWriter(c.author), text: c.text, at: show.at(c.createdAt), canDelete: mine(c.authorId) })),
    })),
  }
}

async function findPost(actor: Actor, id: string) {
  const post = await unscopedPrisma.feedPost.findFirst({ where: { AND: [await visible(actor), { id }] } })
  if (!post) throw new UserError(GONE)
  return post
}

export async function addPost(actor: Actor, text: string, onlyDepartment: boolean) {
  const departmentId = onlyDepartment ? await departmentOf(actor) : null
  if (onlyDepartment && !departmentId) throw new UserError("You have no department yet. Post to everyone instead.")
  await unscopedPrisma.feedPost.create({ data: { orgId: actor.orgId, authorId: me(actor), departmentId, text } })
}

/** Returns who wrote the post, so they can be told. */
export async function addComment(actor: Actor, postId: string, text: string) {
  const post = await findPost(actor, postId)
  await unscopedPrisma.feedComment.create({ data: { orgId: actor.orgId, postId: post.id, authorId: me(actor), text } })
  return post.authorId
}

export async function setLike(actor: Actor, postId: string, on: boolean) {
  const post = await findPost(actor, postId)
  const employeeId = me(actor)
  if (on) await unscopedPrisma.feedLike.createMany({ data: [{ orgId: actor.orgId, postId: post.id, employeeId }], skipDuplicates: true })
  else await unscopedPrisma.feedLike.deleteMany({ where: { orgId: actor.orgId, postId: post.id, employeeId } })
}

/** People remove what they wrote. HR may remove anything, which is written to the audit log. */
export async function removeFeed(actor: Actor, kind: "post" | "comment", id: string) {
  const where = { id, orgId: actor.orgId }
  const select = { authorId: true }
  await unscopedPrisma.$transaction(async (tx) => {
    const row = kind === "post" ? await tx.feedPost.findFirst({ where, select }) : await tx.feedComment.findFirst({ where, select })
    if (!row || (row.authorId !== actor.employeeId && !isHr(actor))) throw new UserError("This was already deleted. Reload the page.")
    if (kind === "post") await tx.feedPost.deleteMany({ where })
    else await tx.feedComment.deleteMany({ where })
    if (row.authorId !== actor.employeeId)
      await audit(tx, actor, { action: AUDIT_ACTIONS.feedRemoved, entity: "feed", entityId: id, after: { kind, author: row.authorId } })
  })
}
