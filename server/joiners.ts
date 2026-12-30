import "server-only"
import { hash } from "bcryptjs"
import type { EmploymentType, Prisma, Role } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { isoDay } from "@/lib/dates"
import { groupBySection, REMOVED_SECTION } from "@/lib/form-templates"
import { UserError } from "@/lib/employee-edit"
import { newToken } from "@/lib/joiner-auth"
import {
  ACCESS_MATRIX, actionAllowed, DOC_SLOTS, NEXT_ACTION, ONBOARDING_STAGES, progressOf, requiredSlots, ROLE_TO_ACCESS, STAGE, STEP_KEYS, stepComplete, validateAdd,
  type AddJoinerInput, type OnboardingStage,
} from "@/lib/joiners"
import { audit, AUDIT_ACTIONS } from "@/lib/audit"
import { devLogOn } from "@/lib/mail"
import { orgMailIsOn } from "@/lib/org-mail"
import { notifyUser } from "@/lib/notify"
import { unscopedPrisma } from "@/lib/prisma"
import { getDisplay } from "@/lib/preferences"
import { rolesOf, rolesSummary } from "@/lib/work-roles"
import { pageUrl } from "@/lib/app-url"
import { queueEmail, sendEmail } from "@/server/emails"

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

/** Does the Access & visibility table allow this role this action? Honours the saved overrides. */
async function allowedTo(actor: Actor, action: string): Promise<boolean> {
  if (!isHr(actor)) return false
  const saved = await unscopedPrisma.onboardingAccess.findUnique({ where: { orgId: actor.orgId } })
  const overrides = (saved?.policy as Record<string, Record<string, boolean>> | undefined) ?? {}
  return actionAllowed(action, ROLE_TO_ACCESS[actor.role] ?? null, overrides)
}
/** Whether this person may add or remove fields on a candidate's form (the table's "Change form fields" row). */
export const canChangeForm = (actor: Actor) => allowedTo(actor, "Change form fields, emails and roles")
/** Enforce the Access & visibility table: the saved toggles decide what each HR role may do. */
async function ensureCan(actor: Actor, action: string) {
  mustHr(actor)
  if (!(await allowedTo(actor, action))) throw new UserError("Your role is not allowed to do this")
}
/** Refused because of the Access & visibility table: the document route answers 403 for it, not 404. */
export class NoAccess extends UserError {}
/** The access-table action that gates seeing a document slot, or null when any reviewer may see it. */
const docAction = (category: string): string | null =>
  category === "Last 3 payslips" ? "See previous payslips" : category === "ID documents" ? "See ID documents" : null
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

export async function addJoiner(actor: Actor, v: AddInput, sendLink: boolean): Promise<{ id: string; linkMessage: string | null }> {
  await ensureCan(actor, "Add a candidate")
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
  // issueLink's message carries the link itself when email is off, so pass it back for HR to copy.
  const linkMessage = sendLink ? await issueLink(actor, joiner.id, false) : null
  return { id: joiner.id, linkMessage }
}

/** HR edits a candidate's identity and job details from the review page. Not allowed once converted. */
export async function editJoiner(actor: Actor, id: string, v: AddInput & { officialEmail?: string | null }): Promise<{ id: string }> {
  await ensureCan(actor, "Add a candidate")
  const existing = await unscopedPrisma.joiner.findFirst({ where: { id, orgId: actor.orgId }, select: { id: true, stage: true } })
  if (!existing) throw new UserError("This candidate was not found")
  if (existing.stage === "CONVERTED") throw new UserError("This candidate is already an employee — edit the employee's profile instead")
  const checked = validateAdd(v)
  if ("problem" in checked) throw new UserError(checked.problem)
  const manager = await unscopedPrisma.employee.findFirst({ where: { id: v.reportingManagerId ?? "", orgId: actor.orgId }, select: { firstName: true, lastName: true } })
  if (!manager) throw new UserError("Choose the reporting manager from the list")

  await unscopedPrisma.joiner.update({
    where: { id },
    data: {
      firstName: v.firstName.trim(), lastName: v.lastName.trim(), personalEmail: v.personalEmail.trim().toLowerCase(),
      mobile: v.mobile?.trim() || null, designation: v.designation?.trim() || null,
      joiningDate: v.joiningDate ? new Date(v.joiningDate) : null, location: v.location?.trim() || null,
      reportingManagerId: v.reportingManagerId, reportingManagerName: nameOf(manager),
      level: v.level?.trim() || null, employeeType: v.employeeType?.trim() || null,
      serviceLine: v.serviceLine?.trim() || null, serviceRegion: v.serviceRegion?.trim() || null, wfhCategory: v.wfhCategory?.trim() || null,
      officialEmail: v.officialEmail?.trim().toLowerCase() || null,
    },
  })
  return { id }
}

/* ---------------- The private link ---------------- */

const LINK_DAYS_MS = 7 * 24 * 60 * 60 * 1000

/** When mail is off or the send failed, give HR the link to pass on; otherwise just confirm it was sent. */
const linkResult = (sent: boolean, link: string, okMsg: string) =>
  sent ? okMsg : `Email is not set up here, so copy this link and send it to the candidate yourself: ${link}`

export async function issueLink(actor: Actor, id: string, resend: boolean): Promise<string> {
  await ensureCan(actor, "Send or resend the pre-onboarding link")
  const joiner = await unscopedPrisma.joiner.findFirst({ where: { id, orgId: actor.orgId } })
  if (!joiner) throw new UserError("This candidate was not found")
  if (joiner.stage === "CONVERTED") throw new UserError("This candidate is already an employee")
  const token = joiner.token && resend ? joiner.token : newToken()
  await unscopedPrisma.joiner.update({
    where: { id },
    data: { token, tokenExpiry: new Date(Date.now() + LINK_DAYS_MS), linkSentAt: new Date(), stage: joiner.stage === "INVITE_NOT_SENT" ? "INVITED" : joiner.stage },
  })
  const link = `${appUrl()}/onboard/${token}`
  const sent = await emailLink(actor.orgId, joiner.personalEmail, nameOf(joiner), link, joiner.reportingManagerId)
  return linkResult(sent, link, resend ? "Link resent" : "Pre-onboarding link sent")
}

/** Sends the link email. Returns true only when it actually went out, so callers can tell HR otherwise. */
async function emailLink(orgId: string, to: string, name: string, link: string, managerId: string | null): Promise<boolean> {
  if (!(await orgMailIsOn(orgId))) {
    // No mailer here: a developer who opted in (ONBOARDING_DEV_LOG=1) gets the link in the server console.
    if (devLogOn()) console.log(`[onboarding] pre-onboarding link for ${name}: ${link}`)
    return false
  }
  try {
    return (await sendEmail(orgId, "candidate-link", { to: { email: to, firstName: name.split(" ")[0] || name }, vars: { link, days: "7" }, managerId })) !== "off"
  } catch (e) {
    console.error("[joiners] link email failed", e)
    return false
  }
}

export async function remind(actor: Actor, id: string): Promise<string> {
  await ensureCan(actor, "Send or resend the pre-onboarding link")
  const joiner = await unscopedPrisma.joiner.findFirst({ where: { id, orgId: actor.orgId } })
  if (!joiner || !joiner.token) throw new UserError("Send the link first")
  if (joiner.stage === "CONVERTED") throw new UserError("This candidate is already an employee")
  // Push the expiry out again so the reminder's link is not already dead.
  await unscopedPrisma.joiner.update({ where: { id }, data: { tokenExpiry: new Date(Date.now() + LINK_DAYS_MS), linkSentAt: new Date() } })
  const link = `${appUrl()}/onboard/${joiner.token}`
  const sent = await emailLink(actor.orgId, joiner.personalEmail, nameOf(joiner), link, joiner.reportingManagerId)
  return linkResult(sent, link, "Reminder sent")
}

/* ---------------- Review and verify ---------------- */

export async function reviewData(actor: Actor, id: string) {
  mustHr(actor)
  // What this reviewer may see and do comes from the Access & visibility table, not a hard-coded role.
  const [seesPayslips, seesIds, canManage] = await Promise.all([
    allowedTo(actor, "See previous payslips"),
    allowedTo(actor, "See ID documents"),
    allowedTo(actor, "Undo a conversion or delete a candidate"),
  ])
  const canSeeSlot = (category: string) => {
    const action = docAction(category)
    return action === "See previous payslips" ? seesPayslips : action === "See ID documents" ? seesIds : true
  }
  const j = await unscopedPrisma.joiner.findFirst({ where: { id, orgId: actor.orgId }, include: { ...withChildren, documents: true } })
  if (!j) throw new UserError("This candidate was not found")
  const show = await getDisplay()
  const c = countsOf({ documents: j.documents, education: j.education, experience: j.experience, dependents: j.dependents })
  const bySlot = new Map(j.documents.map((d) => [d.slot, d]))
  const docs = DOC_SLOTS.filter((d) => canSeeSlot(d.category)).map((d) => {
    const up = bySlot.get(d.slot)
    const needed = !d.optional && !(j.isFresher && d.skipIfFresher)
    return { slot: d.slot, label: d.label, category: d.category, optional: d.optional ?? false, hrManagerOnly: d.hrManagerOnly ?? false, needed, uploaded: !!up, name: up?.name ?? null, status: (up?.status ?? "PENDING") as string, rejectionNote: up?.rejectionNote ?? null }
  })
  const sections = STEP_KEYS.filter((k) => k !== "review").map((k) => ({ key: k, done: stepComplete({ ...j, skills: j.skills }, k, c) }))
  const required = requiredSlots(j)
  const allVerified = required.every((d) => bySlot.get(d.slot)?.status === "VERIFIED")

  // Extra fields HR added for this candidate, and the candidate's answers. Only the candidate's own form counts.
  const tmpl = j.templateId
    ? await unscopedPrisma.formTemplate.findFirst({ where: { id: j.templateId, orgId: actor.orgId, archived: false }, include: { fields: { where: { archived: false }, orderBy: { order: "asc" } } } })
    : null
  // Every answer, also those whose field was removed later: HR can still read them
  const responses = await unscopedPrisma.joinerFieldResponse.findMany({ where: { joinerId: j.id, orgId: actor.orgId }, orderBy: { updatedAt: "asc" } })
  const rByKey = new Map(responses.map((r) => [r.fieldKey, r]))
  const live = new Set(tmpl?.fields.map((f) => f.key) ?? [])
  const leftOver = responses.filter((r) => !live.has(r.fieldKey) && (r.value || r.fileUrl))
  const customSections = tmpl ? groupBySection(tmpl.fields).map((sec) => ({
    name: sec.name,
    removed: false,
    fields: sec.fields.map((f) => {
      const r = rByKey.get(f.key)
      return { key: f.key, label: f.label, type: f.type as string, options: f.options, value: f.type === "FILE" ? "" : (r?.value ?? ""), file: r?.fileUrl ? { name: r.value || "Uploaded file" } : null, removed: false }
    }),
  })) : []
  if (leftOver.length) {
    customSections.push({
      name: REMOVED_SECTION,
      removed: true,
      fields: leftOver.map((r) => ({ key: r.fieldKey, label: r.label, type: r.type as string, options: [], value: r.fileUrl ? "" : (r.value ?? ""), file: r.fileUrl ? { name: r.value || "Uploaded file" } : null, removed: true })),
    })
  }
  // HR admin / super admin can add a field for just this candidate (clone-on-edit), until they convert.
  const canAddFields = j.stage !== "CONVERTED" && (await canChangeForm(actor))
  const custom = {
    sectionNames: customSections.filter((s) => !s.removed).map((s) => s.name),
    canAddFields,
    sections: customSections,
  }

  return {
    id: j.id, name: nameOf(j), designation: j.designation, location: j.location, stage: j.stage as OnboardingStage,
    joining: j.joiningDate ? show.day(isoDay(j.joiningDate)) : "—", submitted: j.submittedAt ? show.on(j.submittedAt) : null,
    job: {
      designation: j.designation, joiningDate: j.joiningDate ? show.day(isoDay(j.joiningDate)) : "—", location: j.location,
      manager: j.reportingManagerName, level: j.level, employeeType: j.employeeType, serviceLine: j.serviceLine, serviceRegion: j.serviceRegion,
      wfhCategory: j.wfhCategory, officialEmail: j.officialEmail,
    },
    docs, sections, seesPayslips, canManage, custom,
    // Everything the candidate typed into the fixed sections, read-only, so HR can see it all.
    entered: {
      about: {
        dateOfBirth: j.dateOfBirth ? isoDay(j.dateOfBirth) : null, fatherName: j.fatherName, gender: j.gender, bloodGroup: j.bloodGroup,
        maritalStatus: j.maritalStatus, weddingDate: j.weddingDate ? isoDay(j.weddingDate) : null, mobile: j.mobile,
        emergencyName: j.emergencyName, emergencyNumber: j.emergencyNumber, aboutMe: j.aboutMe,
      },
      address: {
        current: [j.curStreet, j.curArea, j.curCity, j.curState, j.curPin, j.curCountry].map((s) => s?.trim()).filter(Boolean).join(", "),
        permSame: j.permSame,
        permanent: [j.permStreet, j.permCity, j.permState, j.permPin, j.permCountry].map((s) => s?.trim()).filter(Boolean).join(", "),
      },
      passport: { number: j.passportNumber, expiry: j.passportExpiry ? isoDay(j.passportExpiry) : null },
      skills: j.skills,
      isFresher: j.isFresher,
      education: j.education.map((e) => ({ school: e.school, degree: e.degree, field: e.field, completion: e.completion, interests: e.interests, notes: e.notes })),
      experience: j.experience.map((e) => ({ company: e.company, jobTitle: e.jobTitle, current: e.current === "current", fromDate: e.fromDate, toDate: e.toDate, description: e.description, roles: rolesOf(e) })),
      noDependents: j.noDependents,
      dependents: j.dependents.map((d) => ({ name: d.name, relationship: d.relationship, dateOfBirth: d.dateOfBirth })),
    },
    convertedEmployeeId: j.convertedEmployeeId,
    // Raw values so HR can edit identity + job details from the review page.
    edit: {
      firstName: j.firstName, lastName: j.lastName, personalEmail: j.personalEmail, mobile: j.mobile ?? "",
      designation: j.designation ?? "", joiningDate: j.joiningDate ? isoDay(j.joiningDate) : "", location: j.location ?? "",
      reportingManagerId: j.reportingManagerId ?? "", level: j.level ?? "", employeeType: j.employeeType ?? "",
      serviceLine: j.serviceLine ?? "", serviceRegion: j.serviceRegion ?? "", wfhCategory: j.wfhCategory ?? "", officialEmail: j.officialEmail ?? "",
    },
    before: {
      submitted: !!j.submittedAt, jobComplete: !!(j.designation && j.joiningDate && j.reportingManagerId), allVerified,
    },
    // Only a candidate who has submitted AND is fully verified (stage READY) may be converted.
    canConvert: j.stage === "READY" && !!j.submittedAt && allVerified,
  }
}

/** Opens a document for HR to view (returns its storage ref). */
export async function docRef(actor: Actor, joinerId: string, slot: string): Promise<{ fileUrl: string; contentType: string | null; name: string }> {
  mustHr(actor)
  const d = await unscopedPrisma.joinerDocument.findFirst({ where: { joinerId, orgId: actor.orgId, slot } })
  if (!d) throw new UserError("Document not found")
  const meta = DOC_SLOTS.find((s) => s.slot === slot)
  const action = meta ? docAction(meta.category) : null
  if (action && !(await allowedTo(actor, action))) throw new NoAccess("Your role is not allowed to open this document")
  return { fileUrl: d.fileUrl, contentType: d.contentType, name: d.name }
}

/**
 * Files uploaded to extra fields can hold the same personal data as the built-in slots, so they follow the
 * row of the access table chosen when the field was added. A file whose field can't be found (or an older
 * field) gets the stricter "See previous payslips".
 */
async function fileAction(orgId: string, templateId: string | null, key: string) {
  const f = templateId ? await unscopedPrisma.formField.findFirst({ where: { orgId, templateId, key }, select: { fileAccess: true } }) : null
  return f?.fileAccess === "ID" ? "See ID documents" : "See previous payslips"
}

/** Opens a candidate's uploaded file for a template FILE field (custom section). */
export async function responseFileRef(actor: Actor, joinerId: string, fieldKey: string): Promise<{ fileUrl: string; contentType: string | null; name: string }> {
  mustHr(actor)
  const r = await unscopedPrisma.joinerFieldResponse.findFirst({ where: { joinerId, orgId: actor.orgId, fieldKey, fileUrl: { not: null } } })
  if (!r || !r.fileUrl) throw new UserError("File not found")
  const j = await unscopedPrisma.joiner.findFirst({ where: { id: joinerId, orgId: actor.orgId }, select: { templateId: true } })
  if (!(await allowedTo(actor, await fileAction(actor.orgId, j?.templateId ?? null, fieldKey)))) throw new NoAccess("Your role is not allowed to open this document")
  return { fileUrl: r.fileUrl, contentType: r.contentType, name: r.value || "file" }
}

export async function decideDoc(actor: Actor, id: string, slot: string, decision: "verify" | "reject", note: string): Promise<string> {
  await ensureCan(actor, "Verify documents and request changes")
  const meta = DOC_SLOTS.find((s) => s.slot === slot)
  const seeAction = meta ? docAction(meta.category) : null
  if (seeAction && !(await allowedTo(actor, seeAction))) throw new UserError("Your role is not allowed to review this document")
  const sendTo = await unscopedPrisma.$transaction(async (tx) => {
    const doc = await tx.joinerDocument.findFirst({ where: { joinerId: id, orgId: actor.orgId, slot } })
    if (!doc) throw new UserError("This document is not uploaded yet")
    // Check the stage before touching the document: a converted candidate's documents are frozen.
    const before = await tx.joiner.findFirstOrThrow({ where: { id }, select: { stage: true } })
    if (before.stage === "CONVERTED") throw new UserError("This candidate is already an employee")
    await tx.joinerDocument.update({ where: { id: doc.id }, data: { status: decision === "verify" ? "VERIFIED" : "REJECTED", rejectionNote: decision === "reject" ? note.trim().slice(0, 500) || "Please re-upload this document" : null } })
    const j = await tx.joiner.findFirstOrThrow({ where: { id }, include: { documents: { select: { slot: true, status: true } } } })
    // Only move the stage while the candidate is under review. Never clobber CHANGES_REQUESTED.
    if (j.stage !== "SUBMITTED" && j.stage !== "READY") return null
    if (decision === "reject") {
      // Rejecting opens the form again so the candidate can re-upload, and the link needs to work.
      await tx.joiner.update({ where: { id }, data: { stage: "CHANGES_REQUESTED", tokenExpiry: j.token ? new Date(Date.now() + LINK_DAYS_MS) : j.tokenExpiry } })
      return j.token ? { email: j.personalEmail, name: nameOf(j), token: j.token, managerId: j.reportingManagerId } : null
    }
    const ready = requiredSlots(j).every((d) => j.documents.find((x) => x.slot === d.slot)?.status === "VERIFIED")
    await tx.joiner.update({ where: { id }, data: { stage: ready ? "READY" : "SUBMITTED" } })
    return null
  })
  if (decision === "verify") return "Document verified"
  if (!sendTo) return "Change requested. Send the candidate the pre-onboarding link so they can re-upload this document."
  const link = `${appUrl()}/onboard/${sendTo.token}`
  const sent = await emailLink(actor.orgId, sendTo.email, sendTo.name, link, sendTo.managerId)
  return linkResult(sent, link, "Change requested — the candidate can re-upload this document")
}

export async function requestChanges(actor: Actor, id: string, note: string): Promise<string> {
  await ensureCan(actor, "Verify documents and request changes")
  const j = await unscopedPrisma.joiner.findFirst({ where: { id, orgId: actor.orgId } })
  if (!j) throw new UserError("This candidate was not found")
  if (j.stage === "CONVERTED") throw new UserError("This candidate is already an employee")
  // Extend the link so the candidate can actually get back in to make the changes.
  await unscopedPrisma.joiner.update({ where: { id }, data: { stage: "CHANGES_REQUESTED", changesNote: note.trim().slice(0, 1000) || null, tokenExpiry: j.token ? new Date(Date.now() + LINK_DAYS_MS) : j.tokenExpiry } })
  if (!j.token) return "Changes requested. Send the candidate the pre-onboarding link so they can edit the form."
  const sent = await emailLink(actor.orgId, j.personalEmail, nameOf(j), `${appUrl()}/onboard/${j.token}`, j.reportingManagerId)
  return linkResult(sent, `${appUrl()}/onboard/${j.token}`, "Changes requested. The candidate can edit the form again.")
}

/* ---------------- Convert to employee ---------------- */

const TYPE_MAP: Record<string, EmploymentType> = { Permanent: "FULL_TIME", Contract: "CONTRACT", Intern: "INTERN", Probation: "FULL_TIME" }

async function nextEmployeeCode(tx: Prisma.TransactionClient, orgId: string): Promise<string> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${orgId}:employee-code`}))`
  const rows = await tx.employee.findMany({ where: { orgId }, select: { employeeCode: true } })
  // Keep the company's own format: take the code with the highest trailing number and bump that number,
  // preserving the prefix and zero-padding. So VAL-2024-015 becomes VAL-2024-016, not 2024016.
  const parsed = rows
    .map((r) => {
      const m = r.employeeCode.match(/^(.*?)(\d+)(\D*)$/)
      return m ? { prefix: m[1], num: Number(m[2]), width: m[2].length, suffix: m[3] } : null
    })
    .filter((x): x is { prefix: string; num: number; width: number; suffix: string } => x !== null)
  if (!parsed.length) return "2001"
  const top = parsed.reduce((a, b) => (b.num > a.num ? b : a))
  return `${top.prefix}${String(top.num + 1).padStart(top.width, "0")}${top.suffix}`
}

const convertInclude = {
  documents: true,
  education: { orderBy: { order: "asc" } },
  experience: { orderBy: { order: "asc" } },
  dependents: { orderBy: { order: "asc" } },
} satisfies Prisma.JoinerInclude
type JoinerToConvert = Prisma.JoinerGetPayload<{ include: typeof convertInclude }>

/** Joiner document slot → the employee document type it becomes (see lib/document-types.ts). */
const DOC_TYPE_MAP: Record<string, string> = {
  resume: "cv", offer: "offer_letter", relieving: "relieving_letter", degree: "education",
  aadhaar: "id_proof", pan: "pan_card", photo: "branded_photo", passport: "id_proof",
  payslip_1: "previous_payslip", payslip_2: "previous_payslip", payslip_3: "previous_payslip",
}

const yearToDate = (s: string | null) => (s && /^\d{4}$/.test(s.trim()) ? new Date(`${s.trim()}-01-01`) : null)
/**
 * A candidate's entry as profile work experience: each role starting on the first day of its month and
 * ending on the last, and the company's title and dates from them. An entry without roles keeps its one job.
 */
function profileRoles(e: Parameters<typeof rolesOf>[0]) {
  const roles = rolesOf(e).map((r) => ({ ...r, fromDate: monthToDay(r.fromDate), toDate: monthToDay(r.toDate, true) }))
  if (!roles.length) return { jobTitle: e.jobTitle, fromDate: monthToDate(e.fromDate), toDate: e.current === "current" ? null : monthToDate(e.toDate), description: e.description }
  const s = rolesSummary(roles)
  return { roles, jobTitle: s.jobTitle, fromDate: dayToDate(s.fromDate), toDate: dayToDate(s.toDate), description: null }
}
/** "2021-12" as "2021-12-01", or as "2021-12-31" for the end of a role. */
function monthToDay(s: string | null, end = false): string | null {
  const m = s && /^(\d{4})-(\d{2})$/.exec(s.trim())
  if (!m) return null
  const day = end ? new Date(Date.UTC(Number(m[1]), Number(m[2]), 0)).getUTCDate() : 1
  return `${m[1]}-${m[2]}-${String(day).padStart(2, "0")}`
}
const monthToDate = (s: string | null) => (s && /^\d{4}-\d{2}$/.test(s.trim()) ? new Date(`${s.trim()}-01`) : null)
const dayToDate = (s: string | null) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s.trim()) ? new Date(s.trim()) : null)
function joinAddress(parts: (string | null)[]): string | null {
  const s = parts.map((p) => p?.trim()).filter(Boolean).join(", ")
  return s || null
}

/**
 * Create the employee, user and all the records the candidate filled in. Used both by HR's Convert
 * button and by the scheduled run. Returns the new code and whether the welcome email went out.
 */
async function performConversion(j: JoinerToConvert, actingUserId: string, orgSlug: string): Promise<{ code: string; mailed: boolean; tempPassword: string }> {
  const tempPassword = newToken().slice(0, 10)
  const passwordHash = await hash(tempPassword, 12)

  const out = await unscopedPrisma.$transaction(async (tx) => {
    const clash = await tx.user.findFirst({ where: { orgId: j.orgId, email: j.personalEmail }, select: { id: true } })
    if (clash) throw new UserError("Someone already uses this email in your company")
    const code = await nextEmployeeCode(tx, j.orgId)
    const user = await tx.user.create({ data: { orgId: j.orgId, email: j.personalEmail, name: nameOf(j), passwordHash, role: "EMPLOYEE", isActive: true } })
    const emp = await tx.employee.create({
      data: {
        orgId: j.orgId, userId: user.id, employeeCode: code, firstName: j.firstName, lastName: j.lastName,
        phone: j.mobile, dateOfBirth: j.dateOfBirth, gender: j.gender, maritalStatus: j.maritalStatus, aboutMe: j.aboutMe,
        designation: j.designation, joinDate: j.joiningDate, managerId: j.reportingManagerId, grade: j.level,
        employmentType: TYPE_MAP[j.employeeType ?? ""] ?? "FULL_TIME", serviceLine: j.serviceLine, serviceRegion: j.serviceRegion,
        workMode: j.wfhCategory, workLocation: j.location, personalEmail: j.personalEmail, status: "ACTIVE",
      },
    })
    // The personal details that have no column on Employee live on the profile.
    await tx.employeeProfile.create({
      data: {
        orgId: j.orgId, employeeId: emp.id, fathersName: j.fatherName, bloodGroup: j.bloodGroup,
        emergencyContactName: j.emergencyName, emergencyContactPhone: j.emergencyNumber, weddingDay: j.weddingDate,
        passportNumber: j.passportNumber, passportExpiry: j.passportExpiry,
        currentAddress: joinAddress([j.curStreet, j.curArea, j.curCity, j.curState, j.curPin, j.curCountry]),
        permanentAddress: j.permSame
          ? joinAddress([j.curStreet, j.curArea, j.curCity, j.curState, j.curPin, j.curCountry])
          : joinAddress([j.permStreet, j.permCity, j.permState, j.permPin, j.permCountry]),
      },
    })
    const edu = j.education.filter((e) => e.school?.trim())
    if (edu.length) {
      await tx.employeeEducation.createMany({ data: edu.map((e) => ({ orgId: j.orgId, employeeId: emp.id, school: e.school!.trim(), degree: e.degree, fieldOfStudy: e.field, completionDate: yearToDate(e.completion), notes: e.notes, interests: e.interests })) })
    }
    const exp = j.experience.filter((e) => e.company?.trim())
    if (exp.length) {
      await tx.employeeWorkExperience.createMany({ data: exp.map((e) => ({ orgId: j.orgId, employeeId: emp.id, companyName: e.company!.trim(), ...profileRoles(e) })) })
    }
    const deps = j.dependents.filter((d) => d.name?.trim())
    if (deps.length) {
      await tx.employeeDependent.createMany({ data: deps.map((d) => ({ orgId: j.orgId, employeeId: emp.id, name: d.name!.trim(), relationship: d.relationship, dateOfBirth: dayToDate(d.dateOfBirth) })) })
    }
    if (j.documents.length) {
      await tx.employeeDocument.createMany({ data: j.documents.map((d) => ({ orgId: j.orgId, employeeId: emp.id, name: d.name, type: DOC_TYPE_MAP[d.slot] ?? "cv", fileUrl: d.fileUrl, contentType: d.contentType, fileSize: d.fileSize, isVerified: d.status === "VERIFIED", uploadedBy: actingUserId })) })
    }
    await tx.onboardingChecklist.createMany({ data: [{ orgId: j.orgId, employeeId: emp.id, createdById: actingUserId }], skipDuplicates: true })
    await tx.joiner.update({ where: { id: j.id }, data: { stage: "CONVERTED", convertedEmployeeId: emp.id, convertedAt: new Date(), scheduledConvertAt: null } })
    return { employeeId: emp.id, userId: user.id, code }
  })

  // Best effort: temp sign-in email + notify the manager
  let mailed = false
  if (await orgMailIsOn(j.orgId)) {
    try {
      mailed = (await sendEmail(j.orgId, "welcome", { to: { email: j.personalEmail, firstName: j.firstName }, vars: { link: `${appUrl()}/login`, user_id: j.personalEmail, password: tempPassword }, about: out.employeeId })) !== "off"
    } catch (e) {
      console.error("[joiners] welcome email failed", e)
    }
  }
  // No mailer: a developer who opted in (ONBOARDING_DEV_LOG=1) gets the temporary password in the server console.
  if (!mailed && devLogOn()) console.log(`[onboarding] temporary password for ${nameOf(j)}: ${tempPassword}`)
  if (j.reportingManagerId) {
    const mgr = await unscopedPrisma.employee.findFirst({ where: { id: j.reportingManagerId, orgId: j.orgId }, select: { userId: true } })
    if (mgr) await notifyUser({ orgId: j.orgId, userId: mgr.userId, title: "New joiner starting", body: `${nameOf(j)} joins as ${j.designation ?? "a new team member"}. Plan their first week.`, type: "onboarding", link: `/${orgSlug}/onboarding` }).catch(() => {})
    await queueEmail(j.orgId, "joiner-starting", { to: { employeeId: j.reportingManagerId }, about: out.employeeId, vars: { ...(j.designation ? {} : { employee_designation: "a new team member" }), link: pageUrl(`/${orgSlug}/onboarding`) } })
  }
  return { code: out.code, mailed, tempPassword }
}

export async function convertJoiner(actor: Actor, id: string, scheduleAt: string | null): Promise<string> {
  await ensureCan(actor, "Convert to employee")
  const j = await unscopedPrisma.joiner.findFirst({ where: { id, orgId: actor.orgId }, include: convertInclude })
  if (!j) throw new UserError("This candidate was not found")
  if (j.stage === "CONVERTED") throw new UserError("This candidate is already an employee")
  if (!j.submittedAt) throw new UserError("The candidate has not submitted the form yet")
  const allVerified = requiredSlots(j).every((d) => j.documents.find((x) => x.slot === d.slot)?.status === "VERIFIED")
  // Must be fully reviewed and verified (stage READY). Blocks converting while changes are outstanding.
  if (j.stage !== "READY" || !allVerified) throw new UserError("Verify every required document before converting")

  // Schedule for later: remember when, convert nearer the time (see runDueConversions)
  if (scheduleAt) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(scheduleAt)) throw new UserError("Choose a valid date to convert on")
    await unscopedPrisma.joiner.update({ where: { id }, data: { scheduledConvertAt: new Date(scheduleAt) } })
    return `Conversion scheduled for ${scheduleAt}`
  }

  const { code, mailed, tempPassword } = await performConversion(j, actor.userId, actor.orgSlug)
  const base = `${nameOf(j)} is now employee #${code}.`
  return mailed ? base : `${base} Email is not set up here, so give them this temporary password to sign in: ${tempPassword}`
}

/** Convert every candidate whose scheduled date has arrived. Call from the cron route. */
export async function runDueConversions(now: Date = new Date()): Promise<{ due: number; converted: number }> {
  const planned = { stage: "READY", scheduledConvertAt: { not: null, lte: now } } as const
  // Sandboxes are left out: nothing in them runs by itself. Only the companies with something due are looked up.
  const waiting = await unscopedPrisma.joiner.findMany({ where: planned, select: { orgId: true }, distinct: ["orgId"] })
  const real = await unscopedPrisma.organization.findMany({ where: { id: { in: waiting.map((w) => w.orgId) }, sandboxOfId: null }, select: { id: true } })
  const due = await unscopedPrisma.joiner.findMany({ where: { ...planned, orgId: { in: real.map((o) => o.id) } }, include: convertInclude })
  let converted = 0
  for (const j of due) {
    try {
      const allVerified = requiredSlots(j).every((d) => j.documents.find((x) => x.slot === d.slot)?.status === "VERIFIED")
      if (!j.submittedAt || !allVerified) continue
      const org = await unscopedPrisma.organization.findUnique({ where: { id: j.orgId }, select: { slug: true } })
      const { code, mailed, tempPassword } = await performConversion(j, j.createdById, org?.slug ?? "")
      // When email is off or failed, the temp password would otherwise be lost. Tell the HR who set up
      // the candidate, so they can pass the sign-in details on by hand.
      if (!mailed) {
        await notifyUser({
          orgId: j.orgId, userId: j.createdById, title: "Candidate converted — sign-in details inside",
          body: `${nameOf(j)} is now employee #${code}. Email is not set up, so give them this temporary password to sign in: ${tempPassword}`,
          type: "onboarding", link: `/${org?.slug ?? ""}/onboarding`,
        }).catch(() => {})
      }
      converted++
    } catch (e) {
      console.error("[joiners] scheduled conversion failed", e)
    }
  }
  return { due: due.length, converted }
}

export async function undoConvert(actor: Actor, id: string): Promise<string> {
  await ensureCan(actor, "Undo a conversion or delete a candidate")
  const j = await unscopedPrisma.joiner.findFirst({ where: { id, orgId: actor.orgId } })
  if (!j || j.stage !== "CONVERTED" || !j.convertedEmployeeId) throw new UserError("This candidate is not converted")
  await unscopedPrisma.$transaction(async (tx) => {
    const emp = await tx.employee.findFirst({ where: { id: j.convertedEmployeeId!, orgId: actor.orgId }, select: { userId: true } })
    if (emp) {
      // employee_documents has a RESTRICT foreign key, so clear those rows first or the delete fails.
      // The files themselves stay in storage — they are shared with the candidate's own documents.
      await tx.employeeDocument.deleteMany({ where: { employeeId: j.convertedEmployeeId! } })
      await tx.employee.delete({ where: { id: j.convertedEmployeeId! } }) // cascades its other rows
      await tx.user.delete({ where: { id: emp.userId } })
    }
    await tx.joiner.update({ where: { id }, data: { stage: "READY", convertedEmployeeId: null, convertedAt: null } })
  })
  return "Conversion undone. The employee record was removed."
}

export async function deleteJoiner(actor: Actor, id: string): Promise<string> {
  await ensureCan(actor, "Undo a conversion or delete a candidate")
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
  await unscopedPrisma.$transaction(async (tx) => {
    await tx.onboardingAccess.upsert({
      where: { orgId: actor.orgId },
      create: { orgId: actor.orgId, policy, updatedBy: actor.userId },
      update: { policy, updatedBy: actor.userId },
    })
    await audit(tx, actor, { action: AUDIT_ACTIONS.onboardingAccessChanged, entity: "onboarding_access", entityId: "policy" })
  })
  return "Access saved"
}
