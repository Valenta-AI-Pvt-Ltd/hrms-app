import "server-only"
import type { Prisma } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { audit, AUDIT_ACTIONS } from "@/lib/audit"
import { isoDay, orgToday } from "@/lib/dates"
import { UserError } from "@/lib/employee-edit"
import {
  agreementState, assetKind, endsSoon, everyoneUnder, inRange, inView, longInactive, matches, termPassed, timeLeft,
  type Filters,
} from "@/lib/it-assets"
import { getDisplay } from "@/lib/preferences"
import { unscopedPrisma } from "@/lib/prisma"
import type { Values } from "@/lib/profile-fields"
import { getOrgSettings } from "@/lib/settings"

const HR_ROLES = ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"]
export const isHr = (actor: Actor) => HR_ROLES.includes(actor.role)
export const todayOf = async (orgId: string) => isoDay(orgToday((await getOrgSettings(orgId)).timezone))

export type PersonLine = { id: string; name: string; code: string; email: string; image: string | null }
export type FilterLists = { companies: string[]; departments: string[]; locations: string[]; manager: { id: string; name: string } | null }

const unique = (list: (string | null | undefined)[]) => [...new Set(list.filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b))

export type PeopleFilters = Pick<Filters, "showing" | "employee" | "manager" | "status" | "company" | "department" | "location">

/** The people a page is about: the choice of "Showing" and every filter on the person, but not the search. */
export async function loadPeople(actor: Actor, mayShowAll: boolean, f: PeopleFilters) {
  const all = await unscopedPrisma.employee.findMany({
    where: { orgId: actor.orgId },
    select: {
      id: true, managerId: true, firstName: true, lastName: true, employeeCode: true, status: true, companyName: true,
      department: { select: { name: true } },
      location: { select: { name: true } },
      user: { select: { email: true, image: true } },
    },
  })
  // Reading the address already refuses "all" where it is not allowed; this is the second lock
  const allowed = inView(!mayShowAll && f.showing === "all" ? "team_me" : f.showing, actor.employeeId, all)
  const team = f.manager ? everyoneUnder(all, f.manager) : null
  const nameOf = (p: (typeof all)[number]) => `${p.firstName} ${p.lastName}`.trim()
  const people = new Map<string, PersonLine & { active: boolean }>()
  for (const p of all) {
    const active = p.status !== "SEPARATED"
    if (allowed && !allowed.has(p.id)) continue
    if (team && !team.has(p.id)) continue
    if (f.status !== "all" && active !== (f.status === "active")) continue
    if (f.company && p.companyName !== f.company) continue
    if (f.department && p.department?.name !== f.department) continue
    if (f.location && p.location?.name !== f.location) continue
    if (f.employee && !matches(f.employee, nameOf(p), p.employeeCode)) continue
    people.set(p.id, { id: p.id, name: nameOf(p), code: p.employeeCode, email: p.user.email, image: p.user.image, active })
  }
  const manager = all.find((p) => p.id === f.manager)
  const lists: FilterLists = {
    companies: unique(all.map((p) => p.companyName)),
    departments: unique(all.map((p) => p.department?.name)),
    locations: unique(all.map((p) => p.location?.name)),
    manager: manager ? { id: manager.id, name: nameOf(manager) } : null,
  }
  return { people, lists }
}

export async function userNames(orgId: string, ids: (string | null)[]) {
  const users = await unscopedPrisma.user.findMany({
    where: { orgId, id: { in: [...new Set(ids.filter((x) => x !== null))] } },
    select: { id: true, name: true, email: true },
  })
  const names = new Map(users.map((u) => [u.id, u.name ?? u.email]))
  return (id: string | null) => (id && names.get(id)) || "Unknown"
}

/* ---------------- Asset agreements ---------------- */

export async function agreementsPage(actor: Actor, f: Filters) {
  const { orgId } = actor
  const [{ people, lists }, today, show] = await Promise.all([loadPeople(actor, false, f), todayOf(orgId), getDisplay()])
  const forms = await unscopedPrisma.employeeForm.findMany({
    where: { orgId, form: "asset", employeeId: { in: [...people.keys()] } },
    orderBy: { createdAt: "desc" },
    include: { documents: { where: { type: "asset_agreement" }, select: { id: true, name: true, contentType: true }, orderBy: { createdAt: "desc" } } },
  })
  const by = await userNames(orgId, forms.map((r) => r.createdById))
  const all = forms.map((r) => {
    const v = r.values as Values
    const [start, end] = [v.agreementStartDate ?? null, v.returnDate ?? null]
    const state = agreementState(v.status, end, today)
    return {
      id: r.id,
      person: people.get(r.employeeId)!,
      asset: v.assetName ?? "",
      day: start,
      start: start && show.day(start),
      end: end && show.day(end),
      passed: start && end ? termPassed(start, end, today) : null,
      left: end && state === "Active" ? timeLeft(end, today) : null,
      state,
      soon: state === "Active" && endsSoon(end, today),
      files: r.documents,
      addedBy: by(r.createdById),
      updated: show.on(r.changedAt ?? r.createdAt),
      added: show.on(r.createdAt),
      extra: v.additionalRequirement ?? "",
    }
  })
  const rows = all.filter(
    (r) => inRange(r.day, f) && matches(f.q, r.person.name, r.person.code, r.person.email, r.asset, r.state, r.addedBy, r.extra, r.start, r.end, ...r.files.map((d) => d.name))
  )
  const active = rows.filter((r) => r.state === "Active")
  // Who has no agreement does not depend on the dates
  const covered = new Set(all.filter((r) => r.state === "Active").map((r) => r.person.id))
  const missing = [...people.values()].filter((p) => p.active && !covered.has(p.id) && matches(f.q, p.name, p.code, p.email))
  return {
    lists,
    rows: rows.slice(0, f.show),
    total: rows.length,
    figures: { active: active.length, ending: active.filter((r) => r.soon).length, signed: active.filter((r) => r.files.length).length, missing: missing.length },
  }
}

/* ---------------- Take-home passes ---------------- */

export async function takeHomePage(actor: Actor, f: Filters) {
  const { orgId } = actor
  const [{ people, lists }, show] = await Promise.all([loadPeople(actor, true, f), getDisplay()])
  const forms = await unscopedPrisma.employeeForm.findMany({
    // A request that HR refused or the person took back is not a pass
    where: { orgId, form: "assetTakeHome", employeeId: { in: [...people.keys()] }, OR: [{ status: null }, { status: { in: ["PENDING", "APPROVED"] } }] },
    orderBy: { createdAt: "desc" },
    include: { employee: { select: { userId: true } } },
  })
  const by = await userNames(orgId, forms.map((r) => r.createdById))
  const rows = forms
    .map((r) => {
      const v = r.values as Values
      return {
        id: r.id,
        person: people.get(r.employeeId)!,
        asset: v.assetName ?? "",
        kind: assetKind(v.assetName ?? ""),
        day: v.issueDate ?? null,
        on: v.issueDate ? show.day(v.issueDate) : null,
        purpose: v.purpose ?? "",
        waiting: r.status === "PENDING",
        raisedBy: r.createdById === r.employee.userId ? "Self" : by(r.createdById),
        logged: show.at(r.createdAt),
      }
    })
    .filter((r) => inRange(r.day, f) && matches(f.q, r.person.name, r.person.code, r.person.email, r.asset, r.on ?? "Date missing", r.purpose, r.raisedBy, r.logged))
  return {
    lists,
    rows: rows.slice(0, f.show),
    total: rows.length,
    figures: {
      total: rows.length,
      laptops: rows.filter((r) => r.kind === "Laptop").length,
      headphones: rows.filter((r) => r.kind === "Headphones" || r.kind === "Headset").length,
      noDate: rows.filter((r) => !r.day).length,
    },
  }
}

/* ---------------- Security hygiene ---------------- */

/**
 * Every result of the people in view, newest review first, each with its date and who ran it. The
 * figures count each person once, with their newest result.
 */
export async function securityPage(actor: Actor, f: Filters) {
  const { orgId } = actor
  const [{ people, lists }, show] = await Promise.all([loadPeople(actor, false, f), getDisplay()])
  const date = f.from || f.to ? { ...(f.from && { gte: new Date(f.from) }), ...(f.to && { lte: new Date(f.to) }) } : undefined
  const checks = await unscopedPrisma.securityCheck.findMany({
    where: { orgId, employeeId: { in: [...people.keys()] }, review: { date } },
    include: { review: { select: { date: true, runById: true } } },
    orderBy: [{ review: { date: "desc" } }, { issuesFound: "desc" }, { createdAt: "asc" }],
  })
  const by = await userNames(orgId, checks.map((c) => c.review.runById))
  const rows = checks
    .map(({ review, ...c }) => ({ ...c, person: people.get(c.employeeId)!, reviewDate: isoDay(review.date), reviewOn: show.day(review.date), reviewBy: by(review.runById) }))
    .filter((r) => matches(f.q, r.person.name, r.person.code, r.person.email, r.actionDone ? "Done" : "Pending", r.reviewOn, r.reviewBy))
  // The list is newest first, so the first row of a person is their newest
  const latest = rows.filter((r, i) => rows.findIndex((x) => x.employeeId === r.employeeId) === i)
  const sum = (of: (r: (typeof rows)[number]) => number) => latest.reduce((n, r) => n + of(r), 0)
  return {
    lists,
    rows: rows.slice(0, f.show),
    total: rows.length,
    figures: {
      people: latest.length,
      issues: sum((r) => r.issuesFound),
      average: latest.length ? Math.round(sum((r) => r.score) / latest.length) : null,
      inactive: latest.filter((r) => longInactive(r.daysSinceLogin)).length,
    },
  }
}

export type CheckInput = { employeeId: string; itemsChecked: number; issuesFound: number; score: number; daysSinceLogin: number | null; actionDone: boolean }

/** Saves the results of a review day. A person who is already in that review gets the new results. */
export async function saveReview(tx: Prisma.TransactionClient, actor: Actor, date: string, checks: CheckInput[]) {
  const { orgId } = actor
  const ids = checks.map((c) => c.employeeId)
  if (new Set(ids).size !== ids.length) throw new UserError("The same person is in the list twice")
  if ((await tx.employee.count({ where: { orgId, id: { in: ids } } })) !== ids.length) throw new UserError("Choose each person from the list")
  const key = { orgId, date: new Date(date) }
  // Two HR users can save the same new date at the same moment. Only one of them creates the review, and
  // the lock makes the other one wait here, so both keep their rows.
  await tx.securityReview.createMany({ data: [{ ...key, runById: actor.userId }], skipDuplicates: true })
  const review = await tx.securityReview.findUniqueOrThrow({ where: { orgId_date: key }, select: { id: true } })
  await tx.$queryRaw`SELECT "id" FROM "security_reviews" WHERE "id" = ${review.id} FOR UPDATE`
  const updated = await tx.securityCheck.count({ where: { reviewId: review.id, employeeId: { in: ids } } })
  for (const { employeeId, ...result } of checks)
    await tx.securityCheck.upsert({
      where: { reviewId_employeeId: { reviewId: review.id, employeeId } },
      create: { orgId, reviewId: review.id, employeeId, ...result },
      update: result,
    })
  await audit(tx, actor, { action: AUDIT_ACTIONS.securityReviewSaved, entity: "security_review", entityId: review.id, after: { date, added: ids.length - updated, updated } })
  return { added: ids.length - updated, updated }
}

/** HR can add data for anyone, but these lists only show their own line. Says so instead of letting it look lost. */
export async function notInList(actor: Actor, ids: string[]): Promise<string> {
  const people = await unscopedPrisma.employee.findMany({ where: { orgId: actor.orgId }, select: { id: true, managerId: true } })
  const mine = inView("team_me", actor.employeeId, people)!
  const hidden = ids.filter((id) => !mine.has(id)).length
  if (!hidden) return ""
  return ids.length === 1 ? " It is not in your list, because this person does not report to you." : ` ${hidden} of them are not in your list, because they do not report to you.`
}
