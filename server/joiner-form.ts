import "server-only"
import { Prisma } from "@prisma/client"
import { UserError } from "@/lib/employee-edit"
import { parseRoles, rolesOf, rolesSummary } from "@/lib/work-roles"
import {
  hashOtp, joinerFromCookie, newOtp, otpExpiry, otpOk, signInJoiner, signOutJoiner,
} from "@/lib/joiner-auth"
import { contentTypeOf, WRONG_FILE } from "@/lib/document-types"
import { checkAnswer, groupBySection } from "@/lib/form-templates"
import { canSubmit, DOC_SLOTS, requiredSlots, STEP_KEYS, stepComplete, type OnboardingStage, type StepKey } from "@/lib/joiners"
import { devLogOn } from "@/lib/mail"
import { orgMailIsOn } from "@/lib/org-mail"
import { notifyUser } from "@/lib/notify"
import { unscopedPrisma } from "@/lib/prisma"
import { saveFile } from "@/lib/storage"
import { pageUrl } from "@/lib/app-url"
import { queueEmail, sendEmail } from "@/server/emails"

/*
 * The candidate's own side of pre-onboarding: no account, reached by a private link and a one-time
 * code sent to the same email. Everything here works off the joiner cookie set after the code checks out.
 */

const include = { documents: true, education: { orderBy: { order: "asc" } }, experience: { orderBy: { order: "asc" } }, dependents: { orderBy: { order: "asc" } } } satisfies Prisma.JoinerInclude
type FullJoiner = Prisma.JoinerGetPayload<{ include: typeof include }>

const firstNameOf = (j: { firstName: string }) => j.firstName
const linkLive = (j: { tokenExpiry: Date | null }) => !!j.tokenExpiry && j.tokenExpiry.getTime() > Date.now()

/** The stages in which the candidate may still change the form. After they submit, it is locked. */
const EDITABLE: OnboardingStage[] = ["INVITED", "FILLING_IN", "CHANGES_REQUESTED"]
const isEditable = (stage: OnboardingStage) => EDITABLE.includes(stage)
const MAX_OTP_TRIES = 5 // wrong codes before the code is dropped and a new one must be sent

/* ---------------- Reaching the form ---------------- */

/** The link page, before the code is entered: just enough to greet them and send a code. */
export async function joinerByToken(token: string) {
  const j = await unscopedPrisma.joiner.findUnique({ where: { token }, select: { id: true, firstName: true, personalEmail: true, stage: true, tokenExpiry: true } })
  if (!j) return { state: "unknown" as const }
  if (j.stage === "CONVERTED") return { state: "done" as const, name: j.firstName }
  if (!linkLive(j)) return { state: "expired" as const, name: j.firstName }
  const masked = j.personalEmail.replace(/^(.)(.*)(@.*)$/, (_, a, b, c) => a + "•".repeat(Math.max(1, b.length)) + c)
  return { state: "ready" as const, name: j.firstName, email: masked }
}

export async function startOtp(token: string): Promise<string> {
  const j = await unscopedPrisma.joiner.findUnique({ where: { token }, select: { id: true, orgId: true, firstName: true, personalEmail: true, stage: true, tokenExpiry: true } })
  if (!j || j.stage === "CONVERTED" || !linkLive(j)) throw new UserError("This link is no longer valid. Ask HR for a new one.")
  const code = newOtp()
  await unscopedPrisma.joiner.update({ where: { id: j.id }, data: { otpHash: hashOtp(code), otpExpiry: otpExpiry(), otpAttempts: 0 } })
  if (await orgMailIsOn(j.orgId)) {
    try {
      await sendEmail(j.orgId, "candidate-code", { to: { email: j.personalEmail, firstName: firstNameOf(j) }, vars: { code, minutes: "15" } })
    } catch (e) {
      console.error("[joiner-form] otp email failed", e)
    }
    return "A code was sent to your email"
  }
  // Only for a developer who opted in (ONBOARDING_DEV_LOG=1) on a non-production build with no mailer do we
  // surface the code, so the flow can be tested. Anywhere else, without email the code stays secret.
  if (devLogOn()) {
    console.log(`[onboarding] one-time code for ${firstNameOf(j)}: ${code}`)
    return `Dev: your code is ${code}`
  }
  console.error("[joiner-form] no mailer configured; one-time code could not be delivered")
  return "A code was sent to your email"
}

export async function verifyOtp(token: string, code: string): Promise<string> {
  const j = await unscopedPrisma.joiner.findUnique({ where: { token }, select: { id: true, otpHash: true, otpExpiry: true, otpAttempts: true, stage: true, tokenExpiry: true } })
  if (!j || j.stage === "CONVERTED" || !linkLive(j)) throw new UserError("This link is no longer valid. Ask HR for a new one.")
  if (!otpOk(j.otpHash, j.otpExpiry, code)) {
    // Count the miss atomically, so parallel guesses can't race past the limit on the same code.
    const after = await unscopedPrisma.joiner.update({ where: { id: j.id }, data: { otpAttempts: { increment: 1 } }, select: { otpAttempts: true } })
    if (after.otpAttempts >= MAX_OTP_TRIES) {
      await unscopedPrisma.joiner.update({ where: { id: j.id }, data: { otpHash: null, otpExpiry: null, otpAttempts: 0 } })
      throw new UserError("Too many wrong codes. Send a new code and try again.")
    }
    throw new UserError("That code is wrong or has expired. Send a new one.")
  }
  await unscopedPrisma.joiner.update({ where: { id: j.id }, data: { otpHash: null, otpExpiry: null, otpAttempts: 0, stage: j.stage === "INVITED" ? "FILLING_IN" : j.stage } })
  await signInJoiner(j.id)
  return "Verified"
}

export async function signOutForm() {
  await signOutJoiner()
}

/* ---------------- The signed-in candidate ---------------- */

async function current(): Promise<FullJoiner> {
  const id = await joinerFromCookie()
  if (!id) throw new UserError("Please enter the code sent to your email")
  const j = await unscopedPrisma.joiner.findUnique({ where: { id }, include })
  if (!j) throw new UserError("Please enter the code sent to your email")
  if (j.stage === "CONVERTED") throw new UserError("Your onboarding is complete. Please sign in to the app.")
  return j
}

/** The signed-in candidate, but only while the form is still open to changes. Blocks edits after submit. */
async function currentEditable(): Promise<FullJoiner> {
  const j = await current()
  if (!isEditable(j.stage)) throw new UserError("Your details are already submitted. Ask HR if you need to change anything.")
  return j
}

const countsOf = (j: FullJoiner) => ({ docs: new Set(j.documents.map((d) => d.slot)), education: j.education.length, experience: j.experience.length, dependents: j.dependents.length })

type TemplateField = { key: string; label: string; type: string; required: boolean; options: string[]; help: string | null; section: string | null }

/** The extra fields this candidate fills: the form pinned on them (HR's per-candidate fields). Null if none. */
async function templateFor(j: { templateId: string | null; orgId: string }): Promise<{ id: string; name: string; fields: TemplateField[] } | null> {
  if (!j.templateId) return null
  const where = { id: j.templateId, orgId: j.orgId, archived: false }
  const t = await unscopedPrisma.formTemplate.findFirst({ where, include: { fields: { where: { archived: false }, orderBy: { order: "asc" } } } })
  if (!t) return null
  return { id: t.id, name: t.name, fields: t.fields.map((f) => ({ key: f.key, label: f.label, type: f.type as string, required: f.required, options: f.options, help: f.help, section: f.section })) }
}

async function viewOf(j: FullJoiner) {
  const c = countsOf(j)
  // Template-driven custom sections (HR-built). Answers live in JoinerFieldResponse, keyed by field slug.
  const tmpl = await templateFor(j)
  const responses = tmpl ? await unscopedPrisma.joinerFieldResponse.findMany({ where: { joinerId: j.id } }) : []
  const rByKey = new Map(responses.map((r) => [r.fieldKey, r]))
  const custom = {
    templateId: tmpl?.id ?? null,
    templateName: tmpl?.name ?? null,
    sections: tmpl ? groupBySection(tmpl.fields).map((sec) => ({
      name: sec.name,
      fields: sec.fields.map((f) => {
        const r = rByKey.get(f.key)
        return { key: f.key, label: f.label, type: f.type, required: f.required, options: f.options, help: f.help ?? "", value: r?.value ?? "", fileName: r?.fileUrl ? (r.value || "Uploaded file") : null }
      }),
    })) : [],
  }
  const sectionsDone = STEP_KEYS.filter((k) => k !== "review" && stepComplete({ ...j }, k, c))
  const req = requiredSlots(j)
  return {
    id: j.id, firstName: j.firstName, lastName: j.lastName, email: j.personalEmail, stage: j.stage,
    changesNote: j.changesNote, submittedAt: j.submittedAt?.toISOString() ?? null, declaredAt: j.declaredAt?.toISOString() ?? null,
    isFresher: j.isFresher, noDependents: j.noDependents, permSame: j.permSame,
    fields: {
      dateOfBirth: iso(j.dateOfBirth), fatherName: j.fatherName, gender: j.gender, bloodGroup: j.bloodGroup, maritalStatus: j.maritalStatus,
      weddingDate: iso(j.weddingDate), emergencyName: j.emergencyName, emergencyNumber: j.emergencyNumber, aboutMe: j.aboutMe, mobile: j.mobile,
      curStreet: j.curStreet, curArea: j.curArea, curCity: j.curCity, curState: j.curState, curPin: j.curPin, curCountry: j.curCountry,
      permStreet: j.permStreet, permCity: j.permCity, permState: j.permState, permPin: j.permPin, permCountry: j.permCountry,
      passportNumber: j.passportNumber, passportExpiry: iso(j.passportExpiry),
    },
    skills: j.skills,
    education: j.education.map((e) => ({ id: e.id, school: e.school, degree: e.degree, field: e.field, completion: e.completion, interests: e.interests, notes: e.notes })),
    experience: j.experience.map((e) => ({ id: e.id, company: e.company, jobTitle: e.jobTitle, current: e.current === "current", fromDate: e.fromDate, toDate: e.toDate, description: e.description, roles: rolesOf(e) })),
    dependents: j.dependents.map((d) => ({ id: d.id, name: d.name, relationship: d.relationship, dateOfBirth: d.dateOfBirth })),
    docs: DOC_SLOTS.filter((d) => !(j.isFresher && d.skipIfFresher)).map((d) => {
      const up = j.documents.find((x) => x.slot === d.slot)
      return { slot: d.slot, label: d.label, category: d.category, optional: d.optional ?? false, uploaded: !!up, name: up?.name ?? null, status: up?.status ?? "PENDING", rejectionNote: up?.rejectionNote ?? null }
    }),
    required: req.map((d) => d.slot),
    sectionsDone, canSubmit: canSubmit({ ...j }, c),
    custom,
  }
}

const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null)

export async function loadForm() {
  return viewOf(await current())
}

/** The form for this link, but only if the signed-in cookie belongs to the same candidate. */
export async function formForToken(token: string) {
  const id = await joinerFromCookie()
  if (!id) return null
  const j = await unscopedPrisma.joiner.findFirst({ where: { id, token }, include })
  if (!j || j.stage === "CONVERTED") return null
  return viewOf(j)
}
export type FormView = Awaited<ReturnType<typeof viewOf>>

/* ---------------- Saving a step ---------------- */

const toDate = (s: unknown) => (typeof s === "string" && s ? new Date(s) : null)
const text = (s: unknown, max = 2000) => (typeof s === "string" ? s.trim().slice(0, max) : null)

type Patch = Record<string, unknown>

/** The fields each step is allowed to write, so the client can only touch its own section. */
const STEP_FIELDS: Partial<Record<StepKey, (p: Patch) => Prisma.JoinerUpdateInput>> = {
  about: (p) => ({
    dateOfBirth: toDate(p.dateOfBirth), fatherName: text(p.fatherName, 120), gender: text(p.gender, 30), bloodGroup: text(p.bloodGroup, 10),
    maritalStatus: text(p.maritalStatus, 30), weddingDate: toDate(p.weddingDate), emergencyName: text(p.emergencyName, 120),
    emergencyNumber: text(p.emergencyNumber, 30), aboutMe: text(p.aboutMe, 1000), mobile: text(p.mobile, 30),
  }),
  address: (p) => ({
    curStreet: text(p.curStreet, 300), curArea: text(p.curArea, 150), curCity: text(p.curCity, 100), curState: text(p.curState, 100),
    curPin: text(p.curPin, 20), curCountry: text(p.curCountry, 100), permSame: !!p.permSame,
    permStreet: p.permSame ? text(p.curStreet, 300) : text(p.permStreet, 300), permCity: p.permSame ? text(p.curCity, 100) : text(p.permCity, 100),
    permState: p.permSame ? text(p.curState, 100) : text(p.permState, 100), permPin: p.permSame ? text(p.curPin, 20) : text(p.permPin, 20),
    permCountry: p.permSame ? text(p.curCountry, 100) : text(p.permCountry, 100),
  }),
  experience: (p) => ({ isFresher: !!p.isFresher, skills: Array.isArray(p.skills) ? p.skills.map((s) => String(s).trim().slice(0, 40)).filter(Boolean).slice(0, 30) : undefined }),
  id: (p) => ({ passportNumber: text(p.passportNumber, 40), passportExpiry: toDate(p.passportExpiry) }),
  dependents: (p) => ({ noDependents: !!p.noDependents }),
}

export async function saveStep(step: StepKey, patch: Patch): Promise<void> {
  const j = await currentEditable()
  const build = STEP_FIELDS[step]
  if (!build) return // steps whose data lives in child rows or files are saved by their own actions
  const data = build(patch)
  for (const k of Object.keys(data)) if ((data as Patch)[k] === undefined) delete (data as Patch)[k]
  await unscopedPrisma.joiner.update({ where: { id: j.id }, data })
}

export async function saveSkills(skills: string[]): Promise<void> {
  const j = await currentEditable()
  await unscopedPrisma.joiner.update({ where: { id: j.id }, data: { skills: skills.map((s) => s.trim().slice(0, 40)).filter(Boolean).slice(0, 30) } })
}

/* ---------------- Child rows ---------------- */

type N = string | null | undefined
export async function saveEducation(rows: { id?: N; school: N; degree?: N; field?: N; completion?: N; interests?: N; notes?: N }[]): Promise<void> {
  const j = await currentEditable()
  const clean = rows.filter((r) => r.school?.trim()).slice(0, 15)
  await unscopedPrisma.$transaction(async (tx) => {
    await tx.joinerEducation.deleteMany({ where: { joinerId: j.id } })
    await tx.joinerEducation.createMany({ data: clean.map((r, i) => ({ joinerId: j.id, school: (r.school ?? "").trim().slice(0, 200), degree: text(r.degree, 120), field: text(r.field, 120), completion: text(r.completion, 20), interests: text(r.interests, 300), notes: text(r.notes, 500), order: i })) })
  })
}

export async function saveExperience(rows: { id?: N; company: N; roles?: unknown[] }[]): Promise<void> {
  const j = await currentEditable()
  const clean = rows.filter((r) => r.company?.trim()).slice(0, 15)
  const data = clean.map((r, i) => {
    const company = (r.company ?? "").trim().slice(0, 200)
    const parsed = parseRoles(r.roles ?? [], "month")
    if (!parsed.ok) throw new UserError(`${company}: ${parsed.message}`)
    // The company's own title and dates follow from its roles, for the lists and the conversion
    const s = rolesSummary(parsed.value)
    return {
      joinerId: j.id, company, order: i,
      roles: parsed.value.length ? parsed.value : Prisma.DbNull,
      jobTitle: s.jobTitle, current: s.current ? "current" : null, fromDate: s.fromDate, toDate: s.toDate, description: null,
    }
  })
  await unscopedPrisma.$transaction(async (tx) => {
    await tx.joinerExperience.deleteMany({ where: { joinerId: j.id } })
    await tx.joinerExperience.createMany({ data })
  })
}

export async function saveDependents(rows: { id?: N; name: N; relationship?: N; dateOfBirth?: N }[]): Promise<void> {
  const j = await currentEditable()
  const clean = rows.filter((r) => r.name?.trim()).slice(0, 15)
  await unscopedPrisma.$transaction(async (tx) => {
    await tx.joinerDependent.deleteMany({ where: { joinerId: j.id } })
    await tx.joinerDependent.createMany({ data: clean.map((r, i) => ({ joinerId: j.id, name: (r.name ?? "").trim().slice(0, 120), relationship: text(r.relationship, 40), dateOfBirth: text(r.dateOfBirth, 20), order: i })) })
  })
}

/* ---------------- Documents ---------------- */

export async function uploadJoinerDoc(slot: string, file: { name: string; data: Uint8Array; contentType: string }): Promise<void> {
  const j = await currentEditable()
  const meta = DOC_SLOTS.find((d) => d.slot === slot)
  if (!meta) throw new UserError("Unknown document")
  if (!file.data.length) throw new UserError("Choose a file")
  // Decide the type from the name AND the bytes, and refuse anything else. This stops a candidate
  // uploading an .svg, .html or program that HR's browser would run when they click View.
  const contentType = contentTypeOf(file.name, file.data)
  if (!contentType) throw new UserError(WRONG_FILE)
  const key = `joiners/${j.id}/${slot}-${Date.now()}-${file.name.replace(/[^\w.-]/g, "_").slice(0, 80)}`
  const ref = await saveFile(key, file.data, contentType)
  await unscopedPrisma.joinerDocument.upsert({
    where: { joinerId_slot: { joinerId: j.id, slot } },
    create: { orgId: j.orgId, joinerId: j.id, slot, name: file.name.slice(0, 200), fileUrl: ref, contentType, fileSize: file.data.length, status: "PENDING" },
    update: { name: file.name.slice(0, 200), fileUrl: ref, contentType, fileSize: file.data.length, status: "PENDING", rejectionNote: null },
  })
  // A re-upload simply replaces the stored ref; the old blob is left to storage cleanup.
}

/* ---------------- Template responses (custom sections) ---------------- */

/** Save text/choice answers to the candidate's template fields. Unknown or FILE keys are ignored. */
export async function saveResponses(values: { key: string; value: string }[]): Promise<void> {
  const j = await currentEditable()
  const tmpl = await templateFor(j)
  if (!tmpl) return
  const byKey = new Map(tmpl.fields.map((f) => [f.key, f]))
  // Check every answer first, so a bad one saves nothing
  const checked = values.flatMap(({ key, value }) => {
    const f = byKey.get(key)
    if (!f || f.type === "FILE") return [] // files are saved by their own upload
    const r = checkAnswer(f, value)
    if (!r.ok) throw new UserError(r.error)
    return [{ key, f, v: r.value }]
  })
  for (const { key, f, v } of checked) {
    await unscopedPrisma.joinerFieldResponse.upsert({
      where: { joinerId_fieldKey: { joinerId: j.id, fieldKey: key } },
      create: { orgId: j.orgId, joinerId: j.id, fieldKey: key, label: f.label, type: f.type, value: v || null },
      update: { label: f.label, type: f.type, value: v || null },
    })
  }
}

/** Upload a file for a template FILE field. The original name is kept in `value`. */
export async function uploadResponseFile(fieldKey: string, file: { name: string; data: Uint8Array; contentType: string }): Promise<void> {
  const j = await currentEditable()
  const tmpl = await templateFor(j)
  const f = tmpl?.fields.find((x) => x.key === fieldKey && x.type === "FILE")
  if (!f) throw new UserError("Unknown field")
  if (!file.data.length) throw new UserError("Choose a file")
  const contentType = contentTypeOf(file.name, file.data)
  if (!contentType) throw new UserError(WRONG_FILE)
  const key = `joiners/${j.id}/custom/${fieldKey}-${Date.now()}-${file.name.replace(/[^\w.-]/g, "_").slice(0, 80)}`
  const ref = await saveFile(key, file.data, contentType)
  await unscopedPrisma.joinerFieldResponse.upsert({
    where: { joinerId_fieldKey: { joinerId: j.id, fieldKey } },
    create: { orgId: j.orgId, joinerId: j.id, fieldKey, label: f.label, type: f.type, value: file.name.slice(0, 200), fileUrl: ref, contentType, fileSize: file.data.length },
    update: { label: f.label, type: f.type, value: file.name.slice(0, 200), fileUrl: ref, contentType, fileSize: file.data.length },
  })
}

/** Required template fields that the candidate has not answered yet, by label. */
async function missingRequiredResponses(j: FullJoiner): Promise<string | null> {
  const tmpl = await templateFor(j)
  const required = tmpl?.fields.filter((f) => f.required) ?? []
  if (!required.length) return null
  const responses = await unscopedPrisma.joinerFieldResponse.findMany({ where: { joinerId: j.id }, select: { fieldKey: true, value: true, fileUrl: true } })
  const byKey = new Map(responses.map((r) => [r.fieldKey, r]))
  const miss = required.find((f) => {
    const r = byKey.get(f.key)
    return f.type === "FILE" ? !r?.fileUrl : !(r?.value && r.value.trim())
  })
  return miss ? miss.label : null
}

/* ---------------- Submit ---------------- */

export async function submitForm(): Promise<string> {
  const j = await currentEditable()
  const c = countsOf(j)
  if (!canSubmit({ ...j }, c)) throw new UserError("Please finish every required section before you submit")
  const missing = await missingRequiredResponses(j)
  if (missing) throw new UserError(`Please complete "${missing}" in the additional details before you submit`)
  // If HR already verified every required document (e.g. this is a re-submit after changes), go straight
  // to READY so the candidate isn't stuck waiting for a re-review that has nothing left to check.
  const ready = requiredSlots(j).every((d) => j.documents.find((x) => x.slot === d.slot)?.status === "VERIFIED")
  await unscopedPrisma.joiner.update({ where: { id: j.id }, data: { stage: ready ? "READY" : "SUBMITTED", submittedAt: new Date(), declaredAt: new Date(), sectionsDone: STEP_KEYS.filter((k) => k !== "review") } })
  // Tell HR (the person who added them) that the form is in. The link needs the workspace in its path.
  if (j.createdById) {
    const org = await unscopedPrisma.organization.findUnique({ where: { id: j.orgId }, select: { slug: true } })
    const link = org ? `/${org.slug}/onboarding` : "/onboarding"
    await notifyUser({ orgId: j.orgId, userId: j.createdById, title: "Pre-onboarding submitted", body: `${j.firstName} ${j.lastName} has submitted their pre-onboarding. Review and verify their documents.`, type: "onboarding", link }).catch(() => {})
    await queueEmail(j.orgId, "form-submitted", { to: { userId: j.createdById }, vars: { candidate_name: `${j.firstName} ${j.lastName}`, link: org ? pageUrl(link) : "" }, managerId: j.reportingManagerId })
  }
  return "Submitted. HR will review your details."
}
