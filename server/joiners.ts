import "server-only"
import { hash } from "bcryptjs"
import type { EmploymentType, Prisma, Role } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { isoDay } from "@/lib/dates"
import { UserError } from "@/lib/employee-edit"
import { newToken } from "@/lib/joiner-auth"
import {
  ACCESS_MATRIX, DOC_SLOTS, NEXT_ACTION, ONBOARDING_STAGES, progressOf, requiredSlots, STAGE, STEP_KEYS, stepComplete, validateAdd,
  type AddJoinerInput, type OnboardingStage,
} from "@/lib/joiners"
import { sendMail, esc, mailIsOn } from "@/lib/mail"
import { notifyUser } from "@/lib/notify"
import { unscopedPrisma } from "@/lib/prisma"
import { getDisplay } from "@/lib/preferences"

/*
 * Pre-onboarding, HR side: the candidate pipeline, adding a candidate, sending the private link,
 * reviewing and verifying documents, and converting a candidate to an employee. The candidate's own
 * side (the form) is in server/joiner-form.ts.
 */

const HR: Role[] = ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"]
const HR_MANAGER: Role[] = ["SUPER_ADMIN", "HR_ADMIN"] // may see payslips, undo a conversion, delete
export const isHr = (actor: Actor) => HR.includes(actor.role)
export const isHrManager = (actor: Actor) => HR_MANAGER.includes(actor.role)
const mustHr = (actor: Actor) => {
  if (!isHr(actor)) throw new UserError("Only HR can do this")
}
const nameOf = (j: { firstName: string; lastName: string }) => `${j.firstName} ${j.lastName}`.trim()
const appUrl = () => process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ?? ""

type JoinerCounts = { docs: Set<string>; education: number; experience: number; dependents: number }
function countsOf(j: { documents: { slot: string; status: string }[]; education: unknown[]; experience: unknown[]; dependents: unknown[] }): JoinerCounts {
  return { docs: new Set(j.documents.map((d) => d.slot)), education: j.education.length, experience: j.experience.length, dependents: j.dependents.length }
}
const verifiedCount = (j: { documents: { slot: string; status: string }[]; isFresher: boolean }) => {
  const need = new Set(requiredSlots(j).map((d) => d.slot))
  return j.documents.filter((d) => need.has(d.slot) && d.status === "VERIFIED").length
}

/* ---------------- Pipeline (the candidates list) ---------------- */

export type JoinerFilters = { q: string; stage: OnboardingStage[]; from: string; to: string; page: number; size: number }

export type JoinerRow = {
  id: string
  name: string
  email: string
  designation: string | null
  location: string | null
  joining: string | null
  joiningText: string
  stage: OnboardingStage
  progress: number
  docsVerified: number
  docsRequired: number
  manager: string | null
  next: { label: string; action: string }
  added: string
}

const withChildren = { documents: { select: { slot: true, status: true } }, education: true, experience: true, dependents: true }

export async function joinerPipeline(actor: Actor, f: JoinerFilters) {
  mustHr(actor)
  const { orgId } = actor
  const show = await getDisplay()
  const all = await unscopedPrisma.joiner.findMany({ where: { orgId }, include: withChildren, orderBy: [{ createdAt: "desc" }] })

  const rows: JoinerRow[] = all.map((j) => {
    const c = countsOf(j)
    const shape = { ...j, skills: j.skills }
    const progress = progressOf(shape, c).percent
    const joining = j.joiningDate ? isoDay(j.joiningDate) : null
    return {
      id: j.id, name: nameOf(j), email: j.personalEmail, designation: j.designation, location: j.location,
      joining, joiningText: joining ? show.day(joining) : "—",
      stage: j.stage as OnboardingStage, progress,
      docsVerified: verifiedCount(j), docsRequired: requiredSlots(j).length,
      manager: j.reportingManagerName, next: NEXT_ACTION[j.stage as OnboardingStage],
      added: show.on(j.createdAt),
    }
  })

  const q = f.q.trim().toLowerCase()
  const shown = rows.filter((r) =>
    (!f.stage.length || f.stage.includes(r.stage)) &&
    (!f.from || (r.joining ?? "") >= f.from) &&
    (!f.to || (r.joining ?? "") <= f.to) &&
    (!q || [r.name, r.email, r.designation ?? ""].some((s) => s.toLowerCase().includes(q)))
  )
  const counts = Object.fromEntries(ONBOARDING_STAGES.map((s) => [s, rows.filter((r) => r.stage === s).length])) as Record<OnboardingStage, number>
  const pages = Math.max(1, Math.ceil(shown.length / f.size))
  const page = Math.min(f.page, pages)
  return { rows: shown.slice((page - 1) * f.size, page * f.size), total: shown.length, page, pages, counts }
}

/** The candidate list as CSV rows, for payroll/records. Same scope as the page. */
export async function joinersExport(actor: Actor) {
  const data = await joinerPipeline(actor, { q: "", stage: [], from: "", to: "", page: 1, size: 100000 })
  const head = ["Name", "Personal email", "Designation", "Location", "Joining date", "Stage", "Progress %", "Docs verified", "Docs required", "Reporting manager", "Added"]
  const rows = data.rows.map((r) => [r.name, r.email, r.designation ?? "", r.location ?? "", r.joining ?? "", STAGE[r.stage].label, String(r.progress), String(r.docsVerified), String(r.docsRequired), r.manager ?? "", r.added])
  return { head, rows }
}

/** Employees to choose as the reporting manager. */
export async function managerChoices(actor: Actor) {
  mustHr(actor)
  const team = await unscopedPrisma.employee.findMany({
    where: { orgId: actor.orgId, status: { not: "SEPARATED" } },
    select: { id: true, firstName: true, lastName: true, employeeCode: true },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }], take: 2000,
  })
  return team.map((e) => ({ id: e.id, name: nameOf(e), code: e.employeeCode }))
}

/* ---------------- Add a candidate ---------------- */

export type AddInput = AddJoinerInput & {
  serviceLine?: string | null; serviceRegion?: string | null; wfhCategory?: string | null; employeeType?: string | null
}

export async function addJoiner(actor: Actor, v: AddInput, sendLink: boolean): Promise<{ id: string }> {
  mustHr(actor)
  const checked = validateAdd(v)
  if ("problem" in checked) throw new UserError(checked.problem)
  const manager = await unscopedPrisma.employee.findFirst({ where: { id: v.reportingManagerId ?? "", orgId: actor.orgId }, select: { firstName: true, lastName: true } })
  if (!manager) throw new UserError("Choose the reporting manager from the list")

  const joiner = await unscopedPrisma.joiner.create({
    data: {
      orgId: actor.orgId, firstName: v.firstName.trim(), lastName: v.lastName.trim(), personalEmail: v.personalEmail.trim().toLowerCase(),
      mobile: v.mobile?.trim() || null, designation: v.designation?.trim() || null,
      joiningDate: v.joiningDate ? new Date(v.joiningDate) : null, location: v.location?.trim() || null,
      reportingManagerId: v.reportingManagerId, reportingManagerName: nameOf(manager),
      level: v.level?.trim() || null, employeeType: v.employeeType?.trim() || null,
      serviceLine: v.serviceLine?.trim() || null, serviceRegion: v.serviceRegion?.trim() || null, wfhCategory: v.wfhCategory?.trim() || null,
      stage: "INVITE_NOT_SENT", createdById: actor.userId,
    },
  })
  if (sendLink) await issueLink(actor, joiner.id, false)
  return { id: joiner.id }
}

/* ---------------- The private link ---------------- */

export async function issueLink(actor: Actor, id: string, resend: boolean): Promise<string> {
  mustHr(actor)
  const joiner = await unscopedPrisma.joiner.findFirst({ where: { id, orgId: actor.orgId } })
  if (!joiner) throw new UserError("This candidate was not found")
  if (joiner.stage === "CONVERTED") throw new UserError("This candidate is already an employee")
  const token = joiner.token && resend ? joiner.token : newToken()
  await unscopedPrisma.joiner.update({
    where: { id },
    data: { token, tokenExpiry: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), linkSentAt: new Date(), stage: joiner.stage === "INVITE_NOT_SENT" ? "INVITED" : joiner.stage },
  })
  await emailLink(joiner.personalEmail, nameOf(joiner), `${appUrl()}/onboard/${token}`)
  return resend ? "Link resent" : "Pre-onboarding link sent"
}

async function emailLink(to: string, name: string, link: string) {
  if (!mailIsOn()) return
  try {
    await sendMail({
      to, subject: "Your Valenta pre-onboarding",
      html: `<p>Hi ${esc(name.split(" ")[0] || name)},</p><p>Welcome aboard! Please complete your pre-onboarding here:</p><p><a href="${esc(link)}">${esc(link)}</a></p><p>Opening it asks for a one-time code sent to this email. The link is valid for 7 days.</p>`,
    })
  } catch (e) {
    console.error("[joiners] link email failed", e)
  }
}

export async function remind(actor: Actor, id: string): Promise<string> {
  mustHr(actor)
  const joiner = await unscopedPrisma.joiner.findFirst({ where: { id, orgId: actor.orgId } })
  if (!joiner || !joiner.token) throw new UserError("Send the link first")
  await emailLink(joiner.personalEmail, nameOf(joiner), `${appUrl()}/onboard/${joiner.token}`)
  return "Reminder sent"
}

/* ---------------- Review and verify ---------------- */

export async function reviewData(actor: Actor, id: string) {
  mustHr(actor)
  const seesPayslips = isHrManager(actor)
  const j = await unscopedPrisma.joiner.findFirst({ where: { id, orgId: actor.orgId }, include: { ...withChildren, documents: true } })
  if (!j) throw new UserError("This candidate was not found")
  const show = await getDisplay()
  const c = countsOf({ documents: j.documents, education: j.education, experience: j.experience, dependents: j.dependents })
  const bySlot = new Map(j.documents.map((d) => [d.slot, d]))
  const docs = DOC_SLOTS.filter((d) => !(d.hrManagerOnly && !seesPayslips)).map((d) => {
    const up = bySlot.get(d.slot)
    const needed = !d.optional && !(j.isFresher && d.skipIfFresher)
    return { slot: d.slot, label: d.label, category: d.category, optional: d.optional ?? false, hrManagerOnly: d.hrManagerOnly ?? false, needed, uploaded: !!up, name: up?.name ?? null, status: (up?.status ?? "PENDING") as string, rejectionNote: up?.rejectionNote ?? null }
  })
  const sections = STEP_KEYS.filter((k) => k !== "review").map((k) => ({ key: k, done: stepComplete({ ...j, skills: j.skills }, k, c) }))
  const required = requiredSlots(j)
  const allVerified = required.every((d) => bySlot.get(d.slot)?.status === "VERIFIED")
  return {
    id: j.id, name: nameOf(j), designation: j.designation, location: j.location, stage: j.stage as OnboardingStage,
    joining: j.joiningDate ? show.day(isoDay(j.joiningDate)) : "—", submitted: j.submittedAt ? show.on(j.submittedAt) : null,
    job: {
      designation: j.designation, joiningDate: j.joiningDate ? show.day(isoDay(j.joiningDate)) : "—", location: j.location,
      manager: j.reportingManagerName, level: j.level, employeeType: j.employeeType, serviceLine: j.serviceLine, serviceRegion: j.serviceRegion,
      wfhCategory: j.wfhCategory, officialEmail: j.officialEmail,
    },
    docs, sections, seesPayslips,
    before: {
      submitted: !!j.submittedAt, jobComplete: !!(j.designation && j.joiningDate && j.reportingManagerId), allVerified,
    },
    canConvert: !!j.submittedAt && allVerified,
  }
}

/** Opens a document for HR to view (returns its storage ref). */
export async function docRef(actor: Actor, joinerId: string, slot: string): Promise<{ fileUrl: string; contentType: string | null; name: string }> {
  mustHr(actor)
  const d = await unscopedPrisma.joinerDocument.findFirst({ where: { joinerId, orgId: actor.orgId, slot } })
  if (!d) throw new UserError("Document not found")
  const meta = DOC_SLOTS.find((s) => s.slot === slot)
  if (meta?.hrManagerOnly && !isHrManager(actor)) throw new UserError("Only the HR manager can open this")
  return { fileUrl: d.fileUrl, contentType: d.contentType, name: d.name }
}

export async function decideDoc(actor: Actor, id: string, slot: string, decision: "verify" | "reject", note: string): Promise<string> {
  mustHr(actor)
  const meta = DOC_SLOTS.find((s) => s.slot === slot)
  if (meta?.hrManagerOnly && !isHrManager(actor)) throw new UserError("Only the HR manager can verify this")
  await unscopedPrisma.$transaction(async (tx) => {
    const doc = await tx.joinerDocument.findFirst({ where: { joinerId: id, orgId: actor.orgId, slot } })
    if (!doc) throw new UserError("This document is not uploaded yet")
    await tx.joinerDocument.update({ where: { id: doc.id }, data: { status: decision === "verify" ? "VERIFIED" : "REJECTED", rejectionNote: decision === "reject" ? note.trim().slice(0, 500) || "Please re-upload this document" : null } })
    const j = await tx.joiner.findFirstOrThrow({ where: { id }, include: { documents: { select: { slot: true, status: true } } } })
    if (j.submittedAt) {
      const ready = requiredSlots(j).every((d) => j.documents.find((x) => x.slot === d.slot)?.status === "VERIFIED")
      await tx.joiner.update({ where: { id }, data: { stage: ready ? "READY" : "SUBMITTED" } })
    }
  })
  return decision === "verify" ? "Document verified" : "Change requested for this document"
}

export async function requestChanges(actor: Actor, id: string, note: string): Promise<string> {
  mustHr(actor)
  const j = await unscopedPrisma.joiner.findFirst({ where: { id, orgId: actor.orgId } })
  if (!j) throw new UserError("This candidate was not found")
  await unscopedPrisma.joiner.update({ where: { id }, data: { stage: "CHANGES_REQUESTED", changesNote: note.trim().slice(0, 1000) || null } })
  if (j.token) await emailLink(j.personalEmail, nameOf(j), `${appUrl()}/onboard/${j.token}`)
  return "Changes requested. The candidate can edit the form again."
}

/* ---------------- Convert to employee ---------------- */

const TYPE_MAP: Record<string, EmploymentType> = { Permanent: "FULL_TIME", Contract: "CONTRACT", Intern: "INTERN", Probation: "FULL_TIME" }

async function nextEmployeeCode(tx: Prisma.TransactionClient, orgId: string): Promise<string> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${orgId}:employee-code`}))`
  const rows = await tx.employee.findMany({ where: { orgId }, select: { employeeCode: true } })
  const max = rows.reduce((m, r) => Math.max(m, Number(r.employeeCode.replace(/\D/g, "")) || 0), 2000)
  return String(max + 1)
}

export async function convertJoiner(actor: Actor, id: string, scheduleAt: string | null): Promise<string> {
  mustHr(actor)
  const j = await unscopedPrisma.joiner.findFirst({ where: { id, orgId: actor.orgId }, include: { documents: { select: { slot: true, status: true } } } })
  if (!j) throw new UserError("This candidate was not found")
  if (j.stage === "CONVERTED") throw new UserError("This candidate is already an employee")
  if (!j.submittedAt) throw new UserError("The candidate has not submitted the form yet")
  const allVerified = requiredSlots(j).every((d) => j.documents.find((x) => x.slot === d.slot)?.status === "VERIFIED")
  if (!allVerified) throw new UserError("Verify every required document before converting")

  // Schedule for later: remember when, convert nearer the time
  if (scheduleAt) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(scheduleAt)) throw new UserError("Choose a valid date to convert on")
    await unscopedPrisma.joiner.update({ where: { id }, data: { scheduledConvertAt: new Date(scheduleAt) } })
    return `Conversion scheduled for ${scheduleAt}`
  }

  const tempPassword = newToken().slice(0, 10)
  const passwordHash = await hash(tempPassword, 12)

  const out = await unscopedPrisma.$transaction(async (tx) => {
    const clash = await tx.user.findFirst({ where: { orgId: actor.orgId, email: j.personalEmail }, select: { id: true } })
    if (clash) throw new UserError("Someone already uses this email in your company")
    const code = await nextEmployeeCode(tx, actor.orgId)
    const user = await tx.user.create({ data: { orgId: actor.orgId, email: j.personalEmail, name: nameOf(j), passwordHash, role: "EMPLOYEE", isActive: true } })
    const emp = await tx.employee.create({
      data: {
        orgId: actor.orgId, userId: user.id, employeeCode: code, firstName: j.firstName, lastName: j.lastName,
        phone: j.mobile, dateOfBirth: j.dateOfBirth, gender: j.gender, maritalStatus: j.maritalStatus, aboutMe: j.aboutMe,
        designation: j.designation, joinDate: j.joiningDate, managerId: j.reportingManagerId, grade: j.level,
        employmentType: TYPE_MAP[j.employeeType ?? ""] ?? "FULL_TIME", serviceLine: j.serviceLine, serviceRegion: j.serviceRegion,
        workMode: j.wfhCategory, workLocation: j.location, personalEmail: j.personalEmail, status: "ACTIVE",
      },
    })
    await tx.onboardingChecklist.createMany({ data: [{ orgId: actor.orgId, employeeId: emp.id, createdById: actor.userId }], skipDuplicates: true })
    await tx.joiner.update({ where: { id }, data: { stage: "CONVERTED", convertedEmployeeId: emp.id, convertedAt: new Date(), scheduledConvertAt: null } })
    return { employeeId: emp.id, userId: user.id, code }
  })

  // Best effort: temp sign-in email + notify the manager
  if (mailIsOn()) {
    try {
      await sendMail({ to: j.personalEmail, subject: "Your Valenta account is ready", html: `<p>Hi ${esc(j.firstName)}, welcome aboard!</p><p>Sign in at <a href="${esc(appUrl())}/login">${esc(appUrl())}/login</a></p><p>User ID: <b>${esc(j.personalEmail)}</b><br>Temporary password: <b>${esc(tempPassword)}</b></p><p>Please set your own password after you sign in.</p>` })
    } catch (e) {
      console.error("[joiners] welcome email failed", e)
    }
  }
  if (j.reportingManagerId) {
    const mgr = await unscopedPrisma.employee.findFirst({ where: { id: j.reportingManagerId, orgId: actor.orgId }, select: { userId: true } })
    if (mgr) await notifyUser({ orgId: actor.orgId, userId: mgr.userId, title: "New joiner starting", body: `${nameOf(j)} joins as ${j.designation ?? "a new team member"}. Plan their first week.`, type: "onboarding", link: `/${actor.orgSlug}/onboarding` }).catch(() => {})
  }
  return `${nameOf(j)} is now employee #${out.code}.`
}

export async function undoConvert(actor: Actor, id: string): Promise<string> {
  if (!isHrManager(actor)) throw new UserError("Only an HR manager or the super admin can undo a conversion")
  const j = await unscopedPrisma.joiner.findFirst({ where: { id, orgId: actor.orgId } })
  if (!j || j.stage !== "CONVERTED" || !j.convertedEmployeeId) throw new UserError("This candidate is not converted")
  await unscopedPrisma.$transaction(async (tx) => {
    const emp = await tx.employee.findFirst({ where: { id: j.convertedEmployeeId!, orgId: actor.orgId }, select: { userId: true } })
    if (emp) {
      await tx.employee.delete({ where: { id: j.convertedEmployeeId! } }) // cascades its rows
      await tx.user.delete({ where: { id: emp.userId } })
    }
    await tx.joiner.update({ where: { id }, data: { stage: "READY", convertedEmployeeId: null, convertedAt: null } })
  })
  return "Conversion undone. The employee record was removed."
}

export async function deleteJoiner(actor: Actor, id: string): Promise<string> {
  if (!isHrManager(actor)) throw new UserError("Only an HR manager or the super admin can delete a candidate")
  const j = await unscopedPrisma.joiner.findFirst({ where: { id, orgId: actor.orgId }, select: { stage: true } })
  if (!j) throw new UserError("This candidate was already removed")
  if (j.stage === "CONVERTED") throw new UserError("Undo the conversion before deleting")
  await unscopedPrisma.joiner.delete({ where: { id } })
  return "Candidate removed"
}

/* ---------------- Access & visibility ---------------- */

export async function getAccess(actor: Actor) {
  mustHr(actor)
  const saved = await unscopedPrisma.onboardingAccess.findUnique({ where: { orgId: actor.orgId } })
  const overrides = (saved?.policy as Record<string, Record<string, boolean>> | undefined) ?? {}
  return ACCESS_MATRIX.map((row) => ({
    ...row,
    cells: Object.fromEntries(Object.entries(row.cells).map(([role, cell]) => [role, { ...cell, on: overrides[row.action]?.[role] ?? cell.on }])),
  }))
}

export async function saveAccess(actor: Actor, policy: Record<string, Record<string, boolean>>): Promise<string> {
  if (actor.role !== "SUPER_ADMIN") throw new UserError("Only the super admin can change this table")
  await unscopedPrisma.onboardingAccess.upsert({
    where: { orgId: actor.orgId },
    create: { orgId: actor.orgId, policy, updatedBy: actor.userId },
    update: { policy, updatedBy: actor.userId },
  })
  return "Access saved"
}
