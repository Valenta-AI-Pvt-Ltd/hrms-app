import "server-only"
import { cache } from "react"
import { AuthError, requireActor } from "@/lib/access"
import { audit, AUDIT_ACTIONS } from "@/lib/audit"
import { documentType } from "@/lib/document-types"
import { PAYMENT_FIELDS } from "@/lib/payment-fields"
import { getDisplay } from "@/lib/preferences"
import { fieldsOf, PROFILE_FIELDS, PROFILE_LISTS, type ListName, type ProfileSection } from "@/lib/profile-fields"
import { unscopedPrisma } from "@/lib/prisma"
import { readRoles } from "@/lib/work-roles"
import { FORM_NAMES, RELATED_FORMS, type Line } from "@/lib/related-forms"
import { documentRows } from "@/server/documents"
import { maskedPayment } from "@/server/payment-details"
import { listRows, profileValues } from "@/server/profile-details"
import { PROFILE_REVIEWERS } from "@/server/profile-requests"
import { entryRows } from "@/server/related-forms"

export type PrintSection = { key: string; title: string; lines: Line[]; entries: { title: string; lines: Line[] }[] }

const FORM_STATUS = { PENDING: "Waiting for HR", APPROVED: "Approved", REJECTED: "Rejected", WITHDRAWN: "Withdrawn" }
const pretty = (s: string) => s.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase())

/**
 * The profile as it is printed: only what is filled in, and only the last 4 digits of numbers.
 * For HR and the person. Throws AuthError for everybody else. Read once per request.
 */
export const loadPrintProfile = cache(async (orgSlug: string, employeeId: string) => {
  const actor = await requireActor(orgSlug)
  const { orgId } = actor
  if (!PROFILE_REVIEWERS.includes(actor.role) && actor.employeeId !== employeeId) throw new AuthError("Not allowed")
  const e = await unscopedPrisma.employee.findFirst({
    where: { id: employeeId, orgId },
    include: {
      user: { select: { email: true, image: true } },
      org: { select: { name: true } },
      department: { select: { name: true } },
      location: { select: { name: true } },
      manager: { select: { firstName: true, lastName: true } },
    },
  })
  if (!e) throw new AuthError("Not found")

  const list = (name: ListName) => listRows(unscopedPrisma, orgId, employeeId, name)
  const [show, details, jobs, education, dependents, payment, documents, forms, printer] = await Promise.all([
    getDisplay(),
    profileValues(unscopedPrisma, orgId, employeeId, PROFILE_FIELDS.map((f) => f.key)),
    list("workExperience"),
    list("education"),
    list("dependents"),
    maskedPayment(unscopedPrisma, orgId, employeeId),
    documentRows(orgId, employeeId),
    entryRows(orgId, employeeId),
    unscopedPrisma.user.findUnique({ where: { id: actor.userId }, select: { name: true, email: true } }),
  ])
  const buddy = details.buddyId
    ? await unscopedPrisma.employee.findFirst({ where: { id: details.buddyId, orgId }, select: { firstName: true, lastName: true } })
    : null

  const lines = (pairs: [string, string | null | undefined][]): Line[] => pairs.flatMap(([label, value]) => (value ? { label, value, wide: false } : []))
  const day = (d: Date | null) => d && show.day(d)
  const extra = (section: ProfileSection): Line[] =>
    fieldsOf(section).flatMap((f) => {
      const raw = details[f.key]
      if (!raw) return []
      const value = f.type === "date" ? show.day(raw) : f.type === "employee" ? (buddy ? `${buddy.firstName} ${buddy.lastName}` : "") : raw
      return value ? { label: f.label, value, wide: f.type === "long" } : []
    })
  const span = (from: string | null, to: string | null) => (from || to ? `${from ? show.day(from) : "?"} – ${to ? show.day(to) : "Present"}` : "")
  const entriesOf = (name: ListName, rows: Record<string, string>[]) =>
    rows.map((r) => {
      const [first, ...rest] = PROFILE_LISTS[name].fields
      const roles = readRoles(r.roles)
      return {
        title: r[first.key],
        lines: rest.flatMap((f): Line[] => {
          // With roles, each role is a line of its own and the company's summary fields are left out
          if (f.type === "roles")
            return roles.flatMap((role) => [
              { label: role.jobTitle ?? "Role", value: span(role.fromDate, role.toDate) || "–", wide: false },
              ...(role.description ? [{ label: "Responsibilities", value: role.description, wide: true }] : []),
            ])
          if (f.derived && roles.length) return []
          return r[f.key] ? [{ label: f.label, value: f.type === "date" ? show.day(r[f.key]) : r[f.key], wide: f.type === "long" }] : []
        }),
      }
    })

  const section = (key: string, title: string, own: Line[], entries: PrintSection["entries"] = []): PrintSection => ({ key, title, lines: own, entries })
  const sections = [
    section("basic", "Basic info", lines([["Employee ID", e.employeeCode], ["Employee status", pretty(e.status)], ["Work email", e.user.email], ["Phone", e.phone], ["About me", e.aboutMe]])),
    section("skills", "Skill matrix", extra("skills")),
    section("work", "Work", [
      ...lines([
        ["Designation", e.designation],
        ["Role", e.employeeRole],
        ["Department", e.department?.name],
        ["Reports to", e.manager && `${e.manager.firstName} ${e.manager.lastName}`],
        ["Employment type", e.employeeTypeLabel ?? pretty(e.employmentType)],
        ["Date of joining", day(e.joinDate)],
        ["Location", e.location?.name],
        ["Work location", e.workLocation],
        ["Company", e.companyName],
        ["Work mode", e.workMode],
        ["Shift timings", e.shiftTimings],
        ["Service line", e.serviceLine],
        ["Service region", e.serviceRegion],
        ["Level", e.grade],
      ]),
      ...extra("work"),
    ]),
    section("dates", "Employment dates", extra("dates")),
    section("personal", "Personal", [
      ...lines([["Personal email", e.personalEmail], ["Date of birth", day(e.dateOfBirth)], ["Gender", e.gender], ["Marital status", e.maritalStatus]]),
      ...extra("personal"),
    ]),
    section("summary", "Summary", extra("summary")),
    section("workExperience", PROFILE_LISTS.workExperience.title, [], entriesOf("workExperience", jobs)),
    section("education", PROFILE_LISTS.education.title, [], entriesOf("education", education)),
    section("dependents", PROFILE_LISTS.dependents.title, [], entriesOf("dependents", dependents)),
    section("payment", "Payment details", lines(PAYMENT_FIELDS.map((f) => [f.label, payment.values[f.key]]))),
    section(
      "documents",
      "Documents",
      documents.filter((d) => !d.formId).map((d) => ({ label: documentType(d.type)?.label ?? d.type, value: `${d.name}, added ${d.addedOn}`, wide: false }))
    ),
    ...FORM_NAMES.map((form) =>
      section(
        form,
        RELATED_FORMS[form].title,
        [],
        forms
          .filter((r) => r.form === form)
          .map((r) => ({
            title: [r.code, r.lines[0]?.value].filter(Boolean).join(" · "),
            lines: [...r.lines.slice(1), ...lines([["Approval", r.status && FORM_STATUS[r.status]]])],
          }))
      )
    ),
  ].filter((s) => s.lines.length + s.entries.length > 0)

  return {
    actor,
    employeeId,
    name: `${e.firstName} ${e.lastName}`,
    code: e.employeeCode,
    image: e.user.image,
    role: [e.designation, e.department?.name].filter(Boolean).join(" · "),
    company: e.org.name,
    printedBy: printer?.name ?? printer?.email ?? "Unknown",
    printedAt: `${show.on(new Date())}, ${show.time(new Date())}`,
    sections,
  }
})

/** Every opening of the print page is recorded. */
export async function recordPrint(p: Awaited<ReturnType<typeof loadPrintProfile>>) {
  await audit(unscopedPrisma, p.actor, { action: AUDIT_ACTIONS.profilePrinted, entity: "employee", entityId: p.employeeId })
}
