import "server-only"
import { after } from "next/server"
import type { Role } from "@prisma/client"
import { designSchema, type Design } from "@/lib/email-builder/design"
import { checkDesign } from "@/lib/email-builder/check"
import { originalDesign } from "@/lib/email-builder/original"
import { eventOf, type EmailEvent } from "@/lib/email-templates"
import type { MailResult } from "@/lib/mail"
import { sendOrgMail } from "@/lib/org-mail"
import { unscopedPrisma } from "@/lib/prisma"
import { buildEmail } from "@/server/email-html"

/*
 * Sends the emails of lib/email-templates.ts with the company's own design and extra people.
 * A sandbox uses the real company's design but never its extra people; its emails are kept, not sent.
 */

const HR: Role[] = ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"]

/** Who gets it: an address, an employee, a user, or everyone in HR except the one who did it. */
type Receiver = { email: string; firstName: string } | { employeeId: string } | { userId: string } | { hrExcept: string }
type Send = {
  to: Receiver
  vars: Record<string, string>
  /** The employee it is about: gives their name, and their manager for "Reporting manager" in To or CC. */
  about?: string
  managerId?: string | null
}

async function receivers(orgId: string, to: Receiver): Promise<{ emails: string[]; firstName: string }> {
  if ("email" in to) return { emails: [to.email], firstName: to.firstName }
  const users = await unscopedPrisma.user.findMany({
    where: {
      orgId, isActive: true,
      ...("employeeId" in to ? { employee: { is: { id: to.employeeId } } } : "userId" in to ? { id: to.userId } : { role: { in: HR }, id: { not: to.hrExcept } }),
    },
    select: { email: true, name: true, employee: { select: { firstName: true } } },
  })
  const one = users.length === 1 ? users[0] : null
  return { emails: users.map((u) => u.email), firstName: one?.employee?.firstName || one?.name?.split(" ")[0] || "there" }
}

/** The addresses behind the stored entries. People who left, or whose account is off, are skipped. */
async function addresses(orgId: string, list: string[], managerId: string | null): Promise<string[]> {
  if (!list.length) return []
  const ids = list.filter((p) => p.startsWith("user:")).map((p) => p.slice(5))
  const users = await unscopedPrisma.user.findMany({
    where: {
      orgId, isActive: true,
      OR: [{ id: { in: ids } }, ...(list.includes("hr") ? [{ role: { in: HR } }] : []), ...(managerId && list.includes("manager") ? [{ employee: { is: { id: managerId } } }] : [])],
    },
    select: { email: true },
  })
  return [...users.map((u) => u.email), ...list.filter((p) => p.startsWith("email:")).map((p) => p.slice(6))]
}

/** Each address once, whatever its capitals, and none that is in `not`. */
function once(list: string[], not: string[] = []) {
  const seen = new Set(not.map((a) => a.toLowerCase()))
  return list.filter((a) => !seen.has(a.toLowerCase()) && seen.add(a.toLowerCase()))
}

const NAMES = { firstName: true, lastName: true, displayName: true } as const
const ABOUT = { ...NAMES, managerId: true, employeeCode: true, designation: true, joinDate: true, user: { select: { email: true } }, department: { select: { name: true } }, manager: { select: NAMES } } as const
type Names = { firstName: string; lastName: string; displayName: string | null }
const nameOf = (e: Names) => e.displayName ?? `${e.firstName} ${e.lastName}`.trim()
type About = Names & { employeeCode: string; designation: string | null; joinDate: Date | null; user: { email: string }; department: { name: string } | null; manager: Names | null }

const employeeVars = (e: About) => ({
  employee_name: nameOf(e), employee_email: e.user.email, employee_id: e.employeeCode, employee_department: e.department?.name ?? "", employee_designation: e.designation ?? "",
  manager_name: e.manager ? nameOf(e.manager) : "", joining_date: e.joinDate?.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) ?? "",
})

/**
 * The published design, or the original. A saved design that cannot be read, or no longer follows the rules
 * (such as a code inside a link), never stops an email and is never sent.
 */
function inUse(event: EmailEvent, saved?: { publishedSubject: string | null; publishedDesign: unknown } | null): { subject: string; design: Design } {
  if (saved?.publishedDesign && saved.publishedSubject) {
    const r = designSchema.safeParse(saved.publishedDesign)
    const problem = r.success ? checkDesign(event, saved.publishedSubject, r.data).errors[0]?.text : "it could not be read"
    if (r.success && !problem) return { subject: saved.publishedSubject, design: r.data }
    console.error(`[emails] the original of ${event.key} is sent instead of the published design: ${problem}`)
  }
  return { subject: event.subject, design: originalDesign(event) }
}

/** Sends one email. "off" when it is switched off, nobody can get it, or no mail service is set up. Throws when sending fails. */
export async function sendEmail(orgId: string, key: string, s: Send): Promise<MailResult> {
  const event = eventOf(key)
  if (!event) throw new Error(`Unknown email: ${key}`)
  const org = await unscopedPrisma.organization.findUniqueOrThrow({ where: { id: orgId }, select: { name: true, sandboxOfId: true } })
  const saved = await unscopedPrisma.emailTemplate.findUnique({ where: { orgId_event: { orgId: org.sandboxOfId ?? orgId, event: key } }, include: { design: { select: { publishedSubject: true, publishedDesign: true } } } })
  if (!event.always && !(saved?.enabled ?? !!event.startsOn)) return "off"

  const main = await receivers(orgId, s.to)
  if (!main.emails.length) return "off"
  const extra = !!saved && !event.private && !org.sandboxOfId
  const about = s.about ? await unscopedPrisma.employee.findFirst({ where: { id: s.about, orgId }, select: ABOUT }) : null
  const managerId = s.managerId ?? about?.managerId ?? null
  const [toMore, ccMore] = extra ? await Promise.all([addresses(orgId, saved.toPeople, managerId), addresses(orgId, saved.ccPeople, managerId)]) : [[], []]
  const to = once([...main.emails, ...toMore])
  const cc = once(ccMore, to)

  const { subject, design } = inUse(event, saved?.design)
  const mail = buildEmail(event, subject, design, { first_name: main.firstName, company_name: org.name, ...(about && employeeVars(about)), ...s.vars })
  return sendOrgMail(orgId, { to: to.length === 1 ? to[0] : to, ...(cc.length ? { cc } : {}), ...mail })
}

/** Sends after the answer went out. For emails nobody waits for: a failure is only logged. */
export async function queueEmail(orgId: string, key: string, s: Send): Promise<void> {
  const job = async () => {
    try {
      await sendEmail(orgId, key, s)
    } catch (e) {
      console.error(`[emails] ${key} was not sent`, e)
    }
  }
  try {
    after(job)
  } catch {
    await job() // outside a request, for example in a script
  }
}
