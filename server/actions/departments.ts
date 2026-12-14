"use server"

import { revalidatePath } from "next/cache"
import type { Role } from "@prisma/client"
import { unscopedPrisma } from "@/lib/prisma"
import { requireActor } from "@/lib/access"
import { allowCall } from "@/lib/rate-limit"
import { audit, AUDIT_ACTIONS, changedFields } from "@/lib/audit"
import { makeCode, parseDepartment, structureFailure, UserError, type StructureResult } from "@/lib/org-structure"

const ADMINS: Role[] = ["SUPER_ADMIN", "HR_ADMIN"]

function guard(userId: string) {
  if (!allowCall(`structure:${userId}`, 60, 60 * 60 * 1000)) throw new UserError("Too many changes. Try again later.")
}

function checkId(id: string) {
  if (!id || id.length > 100) throw new UserError("Department not found")
}

export async function createDepartment(orgSlug: string, input: unknown): Promise<StructureResult> {
  try {
    const actor = await requireActor(orgSlug, ADMINS)
    guard(actor.userId)
    const p = parseDepartment(input)
    if (!p.ok) throw new UserError(p.message)
    const v = p.value
    const orgId = actor.orgId

    await unscopedPrisma.$transaction(async (tx) => {
      const dup = await tx.department.findFirst({
        where: { orgId, name: { equals: v.name, mode: "insensitive" } },
        select: { id: true },
      })
      if (dup) throw new UserError(`A department called "${v.name}" already exists`)

      let code: string
      if (v.code) {
        code = v.code
        const taken = await tx.department.findFirst({ where: { orgId, code }, select: { id: true } })
        if (taken) throw new UserError(`The code ${code} is already used`)
      } else {
        const base = makeCode(v.name)
        code = base
        for (let i = 2; i < 50; i++) {
          const taken = await tx.department.findFirst({ where: { orgId, code }, select: { id: true } })
          if (!taken) break
          code = `${base}${i}`
        }
      }

      const dept = await tx.department.create({ data: { orgId, name: v.name, code } })
      await audit(tx, actor, {
        action: AUDIT_ACTIONS.departmentCreated,
        entity: "department",
        entityId: dept.id,
        after: { name: v.name, code },
      })
    })

    revalidatePath(`/${orgSlug}/settings/structure`)
    return { ok: true, message: "Department added" }
  } catch (e) {
    return structureFailure(e)
  }
}

export async function updateDepartment(orgSlug: string, departmentId: string, input: unknown): Promise<StructureResult> {
  try {
    const actor = await requireActor(orgSlug, ADMINS)
    guard(actor.userId)
    checkId(departmentId)
    const p = parseDepartment(input)
    if (!p.ok) throw new UserError(p.message)
    const v = p.value
    const orgId = actor.orgId

    await unscopedPrisma.$transaction(async (tx) => {
      const dept = await tx.department.findFirst({ where: { id: departmentId, orgId } })
      if (!dept) throw new UserError("Department not found")

      const dup = await tx.department.findFirst({
        where: { orgId, id: { not: dept.id }, name: { equals: v.name, mode: "insensitive" } },
        select: { id: true },
      })
      if (dup) throw new UserError(`A department called "${v.name}" already exists`)

      // An empty code keeps the current one
      const code = v.code ?? dept.code
      if (code !== dept.code) {
        const taken = await tx.department.findFirst({ where: { orgId, id: { not: dept.id }, code }, select: { id: true } })
        if (taken) throw new UserError(`The code ${code} is already used`)
      }

      const diff = changedFields({ name: dept.name, code: dept.code }, { name: v.name, code })
      if (!diff) return // nothing changed: no write, no audit entry

      await tx.department.update({ where: { id: dept.id }, data: { name: v.name, code } })
      await audit(tx, actor, {
        action: AUDIT_ACTIONS.departmentUpdated,
        entity: "department",
        entityId: dept.id,
        before: diff.before,
        after: diff.after,
      })
    })

    revalidatePath(`/${orgSlug}/settings/structure`)
    return { ok: true, message: "Saved" }
  } catch (e) {
    return structureFailure(e)
  }
}

export async function deleteDepartment(orgSlug: string, departmentId: string): Promise<StructureResult> {
  try {
    const actor = await requireActor(orgSlug, ADMINS)
    guard(actor.userId)
    checkId(departmentId)
    const orgId = actor.orgId

    await unscopedPrisma.$transaction(async (tx) => {
      const dept = await tx.department.findFirst({
        where: { id: departmentId, orgId },
        include: { _count: { select: { employees: true, children: true, jobPostings: true } } },
      })
      if (!dept) throw new UserError("Department not found")

      const { employees, children, jobPostings } = dept._count
      if (employees + children + jobPostings > 0) {
        const parts: string[] = []
        if (employees) parts.push(`${employees} ${employees === 1 ? "person" : "people"}`)
        if (children) parts.push(`${children} sub-department${children === 1 ? "" : "s"}`)
        if (jobPostings) parts.push(`${jobPostings} job posting${jobPostings === 1 ? "" : "s"}`)
        throw new UserError(`${dept.name} cannot be deleted while it has ${parts.join(", ")}. Move them first.`)
      }

      await tx.department.delete({ where: { id: dept.id } })
      await audit(tx, actor, {
        action: AUDIT_ACTIONS.departmentDeleted,
        entity: "department",
        entityId: dept.id,
        before: { name: dept.name, code: dept.code },
      })
    })

    revalidatePath(`/${orgSlug}/settings/structure`)
    return { ok: true, message: "Department deleted" }
  } catch (e) {
    return structureFailure(e)
  }
}