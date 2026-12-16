import "server-only"
import type { Prisma } from "@prisma/client"
import { AuthError, type Actor } from "@/lib/access"
import { audit, AUDIT_ACTIONS } from "@/lib/audit"
import { isoDay } from "@/lib/dates"
import { UserError } from "@/lib/employee-edit"
import { unscopedPrisma } from "@/lib/prisma"
import { canApprove } from "@/server/employees-people"
import { colleagues } from "@/server/feedback"
import { PROFILE_REVIEWERS } from "@/server/profile-requests"

const isHr = (actor: Actor) => PROFILE_REVIEWERS.includes(actor.role)

/** HR sees every job. Others see the ones they are on or made; a manager also sees their team's. */
function visible(actor: Actor): Prisma.WorkJobWhereInput {
  if (isHr(actor)) return { orgId: actor.orgId }
  const id = actor.employeeId ?? "none"
  return {
    orgId: actor.orgId,
    OR: [
      { createdById: actor.userId },
      { members: { some: { employeeId: id } } },
      ...(canApprove(actor.role) ? [{ members: { some: { employee: { managerId: id } } } }] : []),
    ],
  }
}

/** Who this person may put on a job: HR everyone, a manager themselves and their own team. */
export async function assignable(actor: Actor) {
  if (!canApprove(actor.role)) return []
  return colleagues(actor, isHr(actor) ? undefined : (actor.employeeId ?? "none"))
}

export type JobRow = {
  id: string
  name: string
  description: string
  estimatedHours: number | null
  startDate: string
  endDate: string
  done: boolean
  members: { id: string; name: string }[]
  mine: boolean
  myMinutes: number
  allMinutes: number
  canEdit: boolean
}

export async function jobRows(actor: Actor): Promise<JobRow[]> {
  const jobs = await unscopedPrisma.workJob.findMany({
    where: visible(actor),
    orderBy: [{ done: "asc" }, { createdAt: "desc" }],
    take: 200,
    include: { members: { include: { employee: { select: { id: true, firstName: true, lastName: true } } } } },
  })
  const sums = await unscopedPrisma.timeLog.groupBy({
    by: ["jobId", "employeeId"],
    where: { orgId: actor.orgId, jobId: { in: jobs.map((j) => j.id) } },
    _sum: { minutes: true },
  })
  return jobs.map((j) => {
    const logged = sums.filter((s) => s.jobId === j.id)
    const total = (rows: typeof logged) => rows.reduce((a, s) => a + (s._sum.minutes ?? 0), 0)
    return {
      id: j.id,
      name: j.name,
      description: j.description ?? "",
      estimatedHours: j.estimatedHours,
      startDate: j.startDate ? isoDay(j.startDate) : "",
      endDate: j.endDate ? isoDay(j.endDate) : "",
      done: j.done,
      members: j.members.map((m) => ({ id: m.employeeId, name: `${m.employee.firstName} ${m.employee.lastName}`.trim() })),
      mine: j.members.some((m) => m.employeeId === actor.employeeId),
      myMinutes: total(logged.filter((s) => s.employeeId === actor.employeeId)),
      allMinutes: total(logged),
      canEdit: canEdit(actor, j),
    }
  })
}

const canEdit = (actor: Actor, job: { createdById: string }) => isHr(actor) || (canApprove(actor.role) && job.createdById === actor.userId)

async function find(tx: Prisma.TransactionClient, actor: Actor, id: string) {
  const job = await tx.workJob.findFirst({ where: { AND: [visible(actor), { id }] }, include: { members: true } })
  if (!job) throw new UserError("This job was deleted. Reload the page.")
  if (!canEdit(actor, job)) throw new AuthError("Not allowed")
  return job
}

export type JobInput = { name: string; description: string; estimatedHours: number | null; startDate: Date | null; endDate: Date | null; members: string[] }

/** Adds or changes a job. Returns who was newly added, so they can be told. */
export async function saveJob(actor: Actor, id: string | null, input: JobInput): Promise<string[]> {
  if (!canApprove(actor.role)) throw new AuthError("Not allowed")
  const { members: sent, ...data } = input
  const allowed = new Set((await assignable(actor)).map((p) => p.id))
  const { orgId } = actor
  return unscopedPrisma.$transaction(async (tx) => {
    const job = id ? await find(tx, actor, id) : null
    const before = job?.members.map((m) => m.employeeId) ?? []
    const members = [...new Set(sent)]
    const added = members.filter((m) => !before.includes(m))
    if (added.some((m) => !allowed.has(m))) throw new UserError("Choose people from the list")
    // People pick a job by its name when they log time, so open jobs cannot share one
    const same = await tx.workJob.findFirst({
      where: { orgId, done: false, name: { equals: data.name, mode: "insensitive" }, ...(job ? { id: { not: job.id } } : {}) },
      select: { id: true },
    })
    if (same && !job?.done) throw new UserError("There is already an open job with this name")

    const saved = job
      ? await tx.workJob.update({ where: { id: job.id }, data })
      : await tx.workJob.create({ data: { ...data, orgId, createdById: actor.userId } })
    await tx.workJobMember.deleteMany({ where: { orgId, jobId: saved.id, employeeId: { notIn: members } } })
    await tx.workJobMember.createMany({ data: added.map((employeeId) => ({ orgId, jobId: saved.id, employeeId })) })
    await audit(tx, actor, { action: job ? AUDIT_ACTIONS.jobUpdated : AUDIT_ACTIONS.jobCreated, entity: "job", entityId: saved.id, after: { name: saved.name, people: members.length } })
    return added.filter((m) => m !== actor.employeeId)
  })
}

export async function setJobDone(actor: Actor, id: string, done: boolean) {
  await unscopedPrisma.$transaction(async (tx) => {
    const job = await find(tx, actor, id)
    if (!done && (await tx.workJob.count({ where: { orgId: actor.orgId, done: false, id: { not: id }, name: { equals: job.name, mode: "insensitive" } } })))
      throw new UserError("There is already an open job with this name")
    await tx.workJob.update({ where: { id: job.id }, data: { done } })
    await audit(tx, actor, { action: AUDIT_ACTIONS.jobUpdated, entity: "job", entityId: job.id, after: { name: job.name, done } })
  })
}

export async function deleteJob(actor: Actor, id: string) {
  await unscopedPrisma.$transaction(async (tx) => {
    const job = await find(tx, actor, id)
    if (await tx.timeLog.count({ where: { jobId: job.id } })) throw new UserError("Time is logged on this job. Mark it as done instead.")
    await tx.workJob.delete({ where: { id: job.id } })
    await audit(tx, actor, { action: AUDIT_ACTIONS.jobDeleted, entity: "job", entityId: job.id, before: { name: job.name } })
  })
}
