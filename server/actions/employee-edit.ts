"use server"

import { z } from "zod"
import { revalidatePath } from "next/cache"
import type { EmploymentType, Prisma, Role } from "@prisma/client"
import { unscopedPrisma } from "@/lib/prisma"
import { requireActor } from "@/lib/access"
import { allowCall } from "@/lib/rate-limit"
import { audit, AUDIT_ACTIONS, type AuditFields } from "@/lib/audit"
import {
  diffFields,
  managerChainHasEmployee,
  parseDay,
  validEmail,
  UserError,
  validPhone,
  type FieldValue,
} from "@/lib/employee-edit"
import { MAX_ROWS } from "@/lib/profile-fields"
import { saveDetails } from "@/server/profile-details"
import { sendRequest } from "@/server/profile-requests"
import { notifyEmployee, notifyHr } from "@/lib/notify"
import { savePayment } from "@/server/payment-details"

export type EditResult = { ok: boolean; message?: string }

const HR_ROLES: Role[] = ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"]
const TYPES: EmploymentType[] = ["FULL_TIME", "PART_TIME", "CONTRACT", "INTERN", "CONSULTANT"]
const ACTIVE = ["ACTIVE", "ON_LEAVE", "NOTICE_PERIOD"] as const

function failure(e: unknown): EditResult {
  if (e instanceof UserError) return { ok: false, message: e.message }
  if (e instanceof Error && ["Not signed in", "Not allowed", "Not found"].includes(e.message))
    return { ok: false, message: "You do not have permission to do this" }
  console.error("[employee-edit]", e) // the real error stays in the server log
  return { ok: false, message: "Something went wrong. Please try again." }
}

const text = (max: number) => z.string().max(max, "One of the values is too long")

// The extra details. Their own rules are in lib/profile-fields.ts; this only limits the size.
const texts = z.record(text(60), text(5000))
const list = z.object({ rows: z.array(texts).max(MAX_ROWS, `At most ${MAX_ROWS} rows`), removed: z.array(text(100)).max(MAX_ROWS) })
const profileSchema = texts.optional()
const listsSchema = z.object({ workExperience: list, education: list, dependents: list }).partial().optional()

const editSchema = z.object({
  profile: profileSchema,
  lists: listsSchema,
  payment: texts.optional(),
  firstName: text(80),
  lastName: text(80),
  employeeCode: text(40),
  designation: text(120),
  grade: text(40),
  employmentType: text(40),
  gender: text(20),
  departmentId: text(100),
  locationId: text(100),
  managerId: text(100),
  joinDate: text(10),
  dateOfBirth: text(10),
  phone: text(40),
  personalEmail: text(254),
  maritalStatus: text(40),
  employeeRole: text(80),
  companyName: text(120),
  workMode: text(40),
  workLocation: text(120),
  shiftTimings: text(60),
  serviceLine: text(120),
  serviceRegion: text(120),
  aboutMe: text(2000),
})

const myDetailsSchema = z.object({
  profile: profileSchema,
  // Only what the person touched; goes to HR for approval
  request: z.object({ fields: texts, lists: listsSchema, payment: texts.optional() }).optional(),
  phone: text(40),
  personalEmail: text(254),
  aboutMe: text(2000),
})

const t = (s: string) => s.trim()
const opt = (s: string): FieldValue => (t(s) ? t(s) : null)
const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null)

function checkPhone(s: string): FieldValue {
  const v = opt(s)
  if (v && !validPhone(v)) throw new UserError("Phone must have 7 to 15 digits")
  return v
}

function checkEmail(s: string): FieldValue {
  const v = t(s).toLowerCase()
  if (!v) return null
  if (!validEmail(v)) throw new UserError("Personal email is not valid")
  return v
}

// What the audit log keeps: only the changed fields. A missing value is written as an empty string.
function pickChanged(values: Record<string, FieldValue>, changed: string[]): AuditFields {
  const out: AuditFields = {}
  for (const k of changed) out[k] = values[k] ?? ""
  return out
}

// HR corrects an employee's record. Never their own: that goes through updateMyDetails, so somebody else approves it.
export async function updateEmployee(orgSlug: string, employeeId: string, input: unknown): Promise<EditResult> {
  try {
    const actor = await requireActor(orgSlug, HR_ROLES)
    if (!allowCall(`emp-edit:${actor.userId}`, 60, 60 * 60 * 1000))
      throw new UserError("Too many changes. Try again later.")

    const id = z.string().min(1).max(100).safeParse(employeeId)
    if (!id.success) throw new UserError("Employee not found")
    if (id.data === actor.employeeId) throw new UserError("You cannot change your own record here. Use Edit my details, and another HR person approves it.")
    const parsed = editSchema.safeParse(input)
    if (!parsed.success) throw new UserError(parsed.error.issues[0]?.message ?? "Check the form and try again")
    const d = parsed.data

    const firstName = t(d.firstName)
    const lastName = t(d.lastName)
    const code = t(d.employeeCode)
    if (!firstName || !lastName) throw new UserError("First name and last name are required")
    if (!code) throw new UserError("Employee ID is required")
    const type = t(d.employmentType)
    if (!TYPES.includes(type as EmploymentType)) throw new UserError("Choose an employment type")
    const join = parseDay(d.joinDate)
    if (!join.ok) throw new UserError("Join date must be a valid date")
    const dob = parseDay(d.dateOfBirth)
    if (!dob.ok) throw new UserError("Date of birth must be a valid date")

    const next: Record<string, FieldValue> = {
      firstName,
      lastName,
      employeeCode: code,
      designation: opt(d.designation),
      grade: opt(d.grade),
      employmentType: type,
      gender: opt(d.gender),
      departmentId: opt(d.departmentId),
      locationId: opt(d.locationId),
      managerId: opt(d.managerId),
      joinDate: join.day,
      dateOfBirth: dob.day,
      phone: checkPhone(d.phone),
      personalEmail: checkEmail(d.personalEmail),
      maritalStatus: opt(d.maritalStatus),
      employeeRole: opt(d.employeeRole),
      companyName: opt(d.companyName),
      workMode: opt(d.workMode),
      workLocation: opt(d.workLocation),
      shiftTimings: opt(d.shiftTimings),
      serviceLine: opt(d.serviceLine),
      serviceRegion: opt(d.serviceRegion),
      aboutMe: opt(d.aboutMe),
    }

    const orgId = actor.orgId

    let bank = false
    const saved = await unscopedPrisma.$transaction(async (tx) => {
      const emp = await tx.employee.findFirst({ where: { id: id.data, orgId } })
      if (!emp) throw new UserError("Employee not found")

      const prev: Record<string, FieldValue> = {
        firstName: emp.firstName,
        lastName: emp.lastName,
        employeeCode: emp.employeeCode,
        designation: emp.designation,
        grade: emp.grade,
        employmentType: emp.employmentType,
        gender: emp.gender,
        departmentId: emp.departmentId,
        locationId: emp.locationId,
        managerId: emp.managerId,
        joinDate: day(emp.joinDate),
        dateOfBirth: day(emp.dateOfBirth),
        phone: emp.phone,
        personalEmail: emp.personalEmail,
        maritalStatus: emp.maritalStatus,
        employeeRole: emp.employeeRole,
        companyName: emp.companyName,
        workMode: emp.workMode,
        workLocation: emp.workLocation,
        shiftTimings: emp.shiftTimings,
        serviceLine: emp.serviceLine,
        serviceRegion: emp.serviceRegion,
        aboutMe: emp.aboutMe,
      }
      const changed = diffFields(prev, next)
      const details = await saveDetails(tx, orgId, emp.id, d, "hr")
      const paid = await savePayment(tx, orgId, emp.id, d.payment ?? {})
      bank = paid.some((k) => k === "accountNumber" || k === "ifsc")
      if (paid.length)
        await audit(tx, actor, { action: AUDIT_ACTIONS.paymentUpdated, entity: "employee", entityId: emp.id, after: { details: paid } })
      if (changed.length === 0 && !details) return paid.length > 0

      if (changed.includes("employeeCode")) {
        const dup = await tx.employee.findFirst({
          where: { orgId, id: { not: emp.id }, employeeCode: { equals: code, mode: "insensitive" } },
          select: { id: true },
        })
        if (dup) throw new UserError(`Employee ID "${code}" is already used`)
      }
      if (next.departmentId && changed.includes("departmentId")) {
        const ok = await tx.department.findFirst({ where: { id: next.departmentId, orgId }, select: { id: true } })
        if (!ok) throw new UserError("Choose a department from the list")
      }
      if (next.locationId && changed.includes("locationId")) {
        const ok = await tx.location.findFirst({ where: { id: next.locationId, orgId }, select: { id: true } })
        if (!ok) throw new UserError("Choose a location from the list")
      }
      if (next.managerId && changed.includes("managerId")) {
        if (next.managerId === emp.id) throw new UserError("A person cannot be their own manager")
        const manager = await tx.employee.findFirst({
          where: { id: next.managerId, orgId, status: { in: [...ACTIVE] } },
          select: { id: true },
        })
        if (!manager) throw new UserError("Choose a manager from the list")
        const loop = await managerChainHasEmployee(emp.id, next.managerId, async (x) => {
          const row = await tx.employee.findFirst({ where: { id: x, orgId }, select: { managerId: true } })
          return row?.managerId ?? null
        })
        if (loop) throw new UserError("That would make a reporting loop: this person is already above that manager")
      }

      // Only the changed fields are written
      const data: Record<string, unknown> = {}
      for (const k of changed) {
        if (k === "joinDate") data.joinDate = join.date
        else if (k === "dateOfBirth") data.dateOfBirth = dob.date
        else if (k === "employmentType") {
          data.employmentType = type
          data.employeeTypeLabel = null // the old text label would no longer match
        } else data[k] = next[k]
      }
      if (changed.length) await tx.employee.update({ where: { id: emp.id }, data: data as Prisma.EmployeeUncheckedUpdateInput })

      if (changed.includes("firstName") || changed.includes("lastName")) {
        await tx.user.update({ where: { id: emp.userId }, data: { name: `${firstName} ${lastName}` } })
      }

      await audit(tx, actor, {
        action: AUDIT_ACTIONS.employeeUpdated,
        entity: "employee",
        entityId: emp.id,
        before: { ...pickChanged(prev, changed), ...details?.before },
        // "details" names every extra detail that changed; personal ones are never written with their values
        after: { ...pickChanged(next, changed), ...details?.after, ...(details && { details: details.changed }) },
      })
      return true
    })
    // The person notices at once when somebody sends their salary to another account
    if (bank) await notifyEmployee({ orgId, employeeId: id.data, type: "profile", title: "Your bank details were changed", body: "HR changed the account for your salary. If you did not ask for this, tell HR at once.", link: `/${actor.orgSlug}/people/${id.data}` })

    revalidatePath(`/${orgSlug}/people/${id.data}`)
    revalidatePath(`/${orgSlug}/people`, "layout")
    return { ok: true, message: saved ? "Saved" : "Nothing was changed" }
  } catch (e) {
    return failure(e)
  }
}

// A person updates their own phone, personal email, about me, skills, current address and
// emergency contact. Other changes become a request for HR. The record always comes from
// the session, so an id sent by the browser is never used.
export async function updateMyDetails(orgSlug: string, input: unknown): Promise<EditResult> {
  try {
    const actor = await requireActor(orgSlug)
    if (!actor.employeeId) throw new UserError("You do not have an employee record")
    if (!allowCall(`my-details:${actor.userId}`, 30, 60 * 60 * 1000))
      throw new UserError("Too many changes. Try again later.")

    const parsed = myDetailsSchema.safeParse(input)
    if (!parsed.success) throw new UserError(parsed.error.issues[0]?.message ?? "Check the form and try again")
    const d = parsed.data
    const next: Record<string, FieldValue> = {
      phone: checkPhone(d.phone),
      personalEmail: checkEmail(d.personalEmail),
      aboutMe: opt(d.aboutMe),
    }

    const employeeId = actor.employeeId
    const { saved, request } = await unscopedPrisma.$transaction(async (tx) => {
      const emp = await tx.employee.findFirst({ where: { id: employeeId, orgId: actor.orgId } })
      if (!emp) throw new UserError("Employee not found")

      const prev: Record<string, FieldValue> = {
        phone: emp.phone,
        personalEmail: emp.personalEmail,
        aboutMe: emp.aboutMe,
      }
      const changed = diffFields(prev, next)
      const details = await saveDetails(tx, actor.orgId, emp.id, { profile: d.profile }, "own")
      const request = d.request ? await sendRequest(tx, actor, emp.id, d.request) : null
      if (changed.length === 0 && !details) return { saved: false, request }

      const data: Record<string, unknown> = {}
      for (const k of changed) data[k] = next[k]
      if (changed.length) await tx.employee.update({ where: { id: emp.id }, data: data as Prisma.EmployeeUncheckedUpdateInput })

      // Personal details: record THAT they changed, never the values
      await audit(tx, actor, {
        action: AUDIT_ACTIONS.myDetailsUpdated,
        entity: "employee",
        entityId: emp.id,
        after: { changed: [...changed, ...(details?.changed ?? [])] },
      })
      return { saved: true, request }
    })

    if (request?.isNew) {
      const me = await unscopedPrisma.employee.findFirst({
        where: { id: employeeId, orgId: actor.orgId },
        select: { firstName: true, lastName: true },
      })
      await notifyHr({
        orgId: actor.orgId,
        exceptUserId: actor.userId,
        title: "Profile changes to approve",
        body: `${me?.firstName} ${me?.lastName} asked to change: ${request.labels.join(", ")}`,
        type: "profile",
        link: `/${orgSlug}/people/approvals?type=Profile`,
      })
    }

    revalidatePath(`/${orgSlug}/people/${employeeId}`)
    return { ok: true, message: request?.labels.length ? "Sent to HR" : saved || request ? "Saved" : "Nothing was changed" }
  } catch (e) {
    return failure(e)
  }
}