import { unscopedPrisma } from "@/lib/prisma"
import type { Prisma } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { goalAccess, GOAL_HR_ROLES } from "@/lib/goals"

export type GoalRow = {
  id: string
  title: string
  description: string | null
  targetValue: number | null
  currentValue: number
  unit: string | null
  dueDate: string | null // YYYY-MM-DD
  status: string
  ownerName: string | null
  ownerImage: string | null
}

type GoalRecord = {
  id: string
  title: string
  description: string | null
  targetValue: number | null
  currentValue: number | null
  unit: string | null
  dueDate: Date | null
  status: string
}

const nameOf = (e: { firstName: string; lastName: string; displayName: string | null }) =>
  e.displayName ?? `${e.firstName} ${e.lastName}`.trim()

function toRow(g: GoalRecord, ownerName: string | null = null, ownerImage: string | null = null): GoalRow {
  return {
    id: g.id,
    title: g.title,
    description: g.description,
    targetValue: g.targetValue,
    currentValue: g.currentValue ?? 0,
    unit: g.unit,
    dueDate: g.dueDate ? g.dueDate.toISOString().slice(0, 10) : null,
    status: g.status,
    ownerName,
    ownerImage,
  }
}

// The signed-in person's own goals.
export async function getMyGoals(actor: Actor): Promise<GoalRow[]> {
  if (!actor.employeeId) return []
  const goals = await unscopedPrisma.goal.findMany({
    where: { orgId: actor.orgId, employeeId: actor.employeeId },
    orderBy: { createdAt: "desc" },
    take: 100,
  })
  return goals.map((g) => toRow(g))
}

// Goals of the people the viewer may see: HR roles see everybody, a manager sees direct reports.
// "show" is false for a person with nobody to look after, so the page leaves the section out.
export async function getTeamGoals(actor: Actor) {
  const isHr = GOAL_HR_ROLES.includes(actor.role)
  const self = actor.employeeId ?? null
  let where: Prisma.GoalWhereInput

  if (isHr) {
    where = { orgId: actor.orgId, ...(self ? { NOT: { employeeId: self } } : {}) }
  } else {
    if (!self) return { show: false, goals: [] as GoalRow[], capped: false }
    const reports = await unscopedPrisma.employee.count({
      where: { orgId: actor.orgId, managerId: self },
    })
    if (reports === 0) return { show: false, goals: [] as GoalRow[], capped: false }
    where = { orgId: actor.orgId, employee: { managerId: self } }
  }

  const goals = await unscopedPrisma.goal.findMany({
    where,
    include: { employee: { select: { firstName: true, lastName: true, displayName: true, user: { select: { image: true } } } } },
    orderBy: { createdAt: "desc" },
    take: 201,
  })
  return {
    show: true,
    goals: goals.slice(0, 200).map((g) => toRow(g, nameOf(g.employee), g.employee.user.image)),
    capped: goals.length > 200,
  }
}

// One goal with its updates, or null. Null is returned for a goal that does not exist AND for a
// goal the viewer may not see, so nobody can find out which ids exist.
export async function getGoalDetail(actor: Actor, goalId: string) {
  const goal = await unscopedPrisma.goal.findFirst({
    where: { id: goalId, orgId: actor.orgId },
    include: {
      employee: { select: { firstName: true, lastName: true, displayName: true, managerId: true } },
      updates: { orderBy: { createdAt: "desc" }, take: 50 },
    },
  })
  if (!goal) return null

  const access = goalAccess(
    { role: actor.role, employeeId: actor.employeeId ?? null },
    { employeeId: goal.employeeId, managerId: goal.employee.managerId }
  )
  if (!access.canView) return null

  const authorIds = [...new Set(goal.updates.map((u) => u.authorId))]
  const authors =
    authorIds.length > 0
      ? await unscopedPrisma.user.findMany({
          where: { orgId: actor.orgId, id: { in: authorIds } },
          select: { id: true, name: true },
        })
      : []
  const nameById = new Map(authors.map((a) => [a.id, a.name ?? "Someone"] as const))

  return {
    goal: toRow(goal, nameOf(goal.employee)),
    access,
    updates: goal.updates.map((u) => ({
      id: u.id,
      authorName: nameById.get(u.authorId) ?? "Someone",
      progress: u.progress,
      note: u.note,
      createdAt: u.createdAt.toISOString(),
    })),
  }
}