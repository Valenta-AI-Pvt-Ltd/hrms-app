import "server-only"
import type { Prisma, ProjectStatus } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { isHrApprover } from "@/lib/approval-routing"
import { audit, AUDIT_ACTIONS } from "@/lib/audit"
import { DAY_MS, mondayOf, orgToday } from "@/lib/dates"
import { UserError } from "@/lib/employee-edit"
import { notifyEmployee, notifyHr } from "@/lib/notify"
import { getDisplay } from "@/lib/preferences"
import { unscopedPrisma } from "@/lib/prisma"
import { getOrgSettings } from "@/lib/settings"
import { BREAK, WEEKS_BACK } from "@/lib/time-log"
import { approverFor, canAct, canSeeApprovals, loadRouting, needsNoApproval } from "@/server/approvals"
import { me } from "@/server/run"

/*
 * Projects are what time is logged on. Managers and HR add them. Anybody else asks for one, and it
 * shows in everybody's list once their manager (the timesheet approver) or HR approves it. While it
 * waits, the person who asked can already log time on it; the entries say the project is not
 * approved yet. Open jobs the person is on can be chosen too, as before.
 */

type Tx = Prisma.TransactionClient
const nameOf = (e: { firstName: string; lastName: string; displayName: string | null }) => e.displayName ?? `${e.firstName} ${e.lastName}`.trim()
const person = { firstName: true, lastName: true, displayName: true } as const

/** Managers (the role, or anyone with people reporting to them) and HR add projects straight away. */
export async function canAddProjects(actor: Actor): Promise<boolean> {
  if (isHrApprover(actor.role) || actor.role === "MANAGER") return true
  return canSeeApprovals(await loadRouting(unscopedPrisma, actor.orgId), actor)
}

/** Who approves this person's project requests (their timesheet approver): a name, "HR" or null when nobody needs to. */
export async function projectApprover(orgId: string, employeeId: string | null): Promise<string | null> {
  if (!employeeId) return "HR"
  const routing = await loadRouting(unscopedPrisma, orgId)
  const to = approverFor(routing, "timesheet", employeeId)
  const who = to && (await unscopedPrisma.employee.findFirst({ where: { id: to, orgId }, select: person }))
  return who ? nameOf(who) : needsNoApproval(routing, employeeId) ? null : "HR"
}

/** What the person who asked can log time on while it waits: the approved list and their own requests. */
const usable = (employeeId: string | null) =>
  employeeId ? { OR: [{ status: "APPROVED" as const }, { status: "PENDING" as const, requestedById: employeeId }] } : { status: "APPROVED" as const }

/** The names a person can log time on: approved projects, their own requests that wait, and their open jobs, A to Z. */
export async function projectChoices(actor: Actor): Promise<{ name: string; client: string | null; waiting: boolean }[]> {
  const [projects, jobs] = await Promise.all([
    unscopedPrisma.project.findMany({ where: { orgId: actor.orgId, ...usable(actor.employeeId) }, select: { name: true, client: true, status: true } }),
    actor.employeeId
      ? unscopedPrisma.workJob.findMany({ where: { orgId: actor.orgId, done: false, members: { some: { employeeId: actor.employeeId } } }, select: { name: true } })
      : [],
  ])
  const all = new Map<string, { name: string; client: string | null; waiting: boolean }>()
  const rows = [...projects.map((p) => ({ name: p.name, client: p.client, waiting: p.status === "PENDING" })), ...jobs.map((j) => ({ name: j.name, client: null, waiting: false }))]
  for (const p of rows) if (!all.has(p.name.toLowerCase())) all.set(p.name.toLowerCase(), p)
  return [...all.values()].sort((a, b) => a.name.localeCompare(b.name))
}

/**
 * The project a new piece of work is logged on, as it is written in the list, with its client. A
 * name the person already used on this entry is kept, so old entries can still be changed.
 */
export async function chosenProject(tx: Tx, orgId: string, employeeId: string, name: string, keep?: string | null) {
  const project = await tx.project.findFirst({ where: { orgId, ...usable(employeeId), name: { equals: name, mode: "insensitive" } }, select: { name: true, client: true } })
  if (project) return project
  const job = await tx.workJob.findFirst({ where: { orgId, done: false, name: { equals: name, mode: "insensitive" }, members: { some: { employeeId } } }, select: { name: true } })
  if (job) return { name: job.name, client: null }
  if (keep && keep.toLowerCase() === name.toLowerCase()) return { name: keep, client: null }
  throw new UserError(`${name} is not in the project list. Choose a project from the list, or ask for a new one in Projects.`)
}

/* ---------------- Who added a project, and whether it is approved ---------------- */

export type ProjectNote = { state: "approved" | "waiting" | "rejected" | "closed"; text: string }

/**
 * For the projects time was logged on: who added or asked for each one, who approved it, or who it
 * waits for. Keyed by the name in lower case. Jobs and names without a project have no note.
 */
export async function projectNotes(orgId: string, names: string[]): Promise<Map<string, ProjectNote>> {
  const wanted = [...new Set(names.filter((n) => n && n !== BREAK))]
  const notes = new Map<string, ProjectNote>()
  if (!wanted.length) return notes
  const rows = await unscopedPrisma.project.findMany({
    where: { orgId, OR: wanted.map((n) => ({ name: { equals: n, mode: "insensitive" as const } })) },
    include: { requestedBy: { select: { id: true, ...person } } },
    orderBy: { createdAt: "asc" },
  })
  if (!rows.length) return notes
  const users = [...new Set(rows.flatMap((p) => [p.createdById, p.decidedById]).filter((x): x is string => !!x))]
  const [people, routing] = await Promise.all([
    unscopedPrisma.employee.findMany({ where: { orgId, userId: { in: users } }, select: { userId: true, ...person } }),
    rows.some((p) => p.status === "PENDING") ? loadRouting(unscopedPrisma, orgId) : null,
  ])
  const byUser = new Map(people.map((e) => [e.userId, nameOf(e)]))
  const waitingFor = new Map<string, string>()
  for (const id of new Set(rows.filter((p) => p.status === "PENDING" && p.requestedById).map((p) => p.requestedById!))) {
    const to = approverFor(routing!, "timesheet", id)
    const who = to && (await unscopedPrisma.employee.findFirst({ where: { id: to, orgId }, select: person }))
    waitingFor.set(id, who ? nameOf(who) : "HR")
  }
  for (const p of rows) {
    const key = p.name.toLowerCase()
    // A rejected request gives way to a project of the same name that was added later
    if (notes.has(key) && p.status === "REJECTED") continue
    const asked = p.requestedBy ? nameOf(p.requestedBy) : null
    const decider = p.decidedById ? byUser.get(p.decidedById) ?? "HR" : null
    const text =
      p.status === "PENDING" ? `Asked by ${asked ?? "someone"} · waiting for ${waitingFor.get(p.requestedById ?? "") ?? "HR"} to approve`
      : p.status === "REJECTED" ? `Asked by ${asked ?? "someone"} · not approved by ${decider ?? "HR"}`
      : asked ? `Asked by ${asked} · approved by ${decider ?? "HR"}`
      : p.createdById ? `Added by ${byUser.get(p.createdById) ?? "HR"}`
      : ""
    const state = p.status === "PENDING" ? "waiting" : p.status === "REJECTED" ? "rejected" : p.status === "CLOSED" ? "closed" : "approved"
    notes.set(key, { state, text: state === "closed" ? [text, "closed"].filter(Boolean).join(" · ") : text })
  }
  return notes
}

/* ---------------- The Projects tab ---------------- */

export type ProjectRow = {
  id: string
  name: string
  client: string
  status: ProjectStatus
  note: string
  askedBy: string | null
  added: string // "17 Dec 2026 by Manav Shah"
  myMinutes: number // the last 12 weeks
  allMinutes: number
  canDecide: boolean
  canClose: boolean
  mine: boolean // this person asked for it
}

export async function projectsPage(actor: Actor) {
  const { orgId } = actor
  const [adds, routing, { timezone }, show] = await Promise.all([canAddProjects(actor), loadRouting(unscopedPrisma, orgId), getOrgSettings(orgId), getDisplay()])
  const hr = isHrApprover(actor.role)
  const rows = await unscopedPrisma.project.findMany({
    where: { orgId },
    include: { requestedBy: { select: { id: true, ...person } } },
    orderBy: [{ status: "asc" }, { name: "asc" }],
    take: 500,
  })
  // Everybody sees the list; a request only the one who asked, whoever decides it, and HR
  const shown = rows.filter(
    (p) =>
      p.status === "APPROVED" || p.status === "CLOSED" || hr || p.requestedById === actor.employeeId ||
      (p.status === "PENDING" && !!p.requestedById && canAct(routing, actor, "timesheet", p.requestedById))
  )
  const since = new Date(mondayOf(orgToday(timezone)).getTime() - WEEKS_BACK * 7 * DAY_MS)
  const sums = await unscopedPrisma.timeLog.groupBy({
    by: ["project", "employeeId"],
    where: { orgId, date: { gte: since }, project: { in: shown.map((p) => p.name), not: BREAK } },
    _sum: { minutes: true },
  })
  const users = [...new Set(shown.flatMap((p) => [p.createdById, p.decidedById]).filter((x): x is string => !!x))]
  const names = new Map(
    (await unscopedPrisma.employee.findMany({ where: { orgId, userId: { in: users } }, select: { userId: true, ...person } })).map((e) => [e.userId, nameOf(e)])
  )
  return {
    canAdd: adds,
    approver: adds ? null : await projectApprover(orgId, actor.employeeId),
    rows: shown.map((p): ProjectRow => {
      const of = sums.filter((s) => s.project.toLowerCase() === p.name.toLowerCase())
      const by = p.status === "PENDING" ? null : p.decidedById ?? p.createdById
      return {
        id: p.id,
        name: p.name,
        client: p.client ?? "",
        status: p.status,
        note: p.note ?? "",
        askedBy: p.requestedBy ? nameOf(p.requestedBy) : null,
        added: show.on(p.decidedAt ?? p.createdAt) + (by ? ` by ${names.get(by) ?? "HR"}` : ""),
        myMinutes: of.filter((s) => s.employeeId === actor.employeeId).reduce((n, s) => n + (s._sum.minutes ?? 0), 0),
        allMinutes: of.reduce((n, s) => n + (s._sum.minutes ?? 0), 0),
        canDecide: p.status === "PENDING" && !!p.requestedById && p.requestedById !== actor.employeeId && canAct(routing, actor, "timesheet", p.requestedById),
        canClose: (p.status === "APPROVED" || p.status === "CLOSED") && adds,
        mine: !!actor.employeeId && p.requestedById === actor.employeeId,
      }
    }),
  }
}

/* ---------------- Changes ---------------- */

// Two people adding the same name at the same moment wait for each other here, so no name is there twice
async function lockNames(tx: Tx, orgId: string, name: string, except = "") {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${orgId}:project`}))`
  const same = await tx.project.findFirst({ where: { orgId, id: { not: except }, status: { not: "REJECTED" }, name: { equals: name, mode: "insensitive" } }, select: { status: true } })
  if (same) throw new UserError(same.status === "PENDING" ? "Somebody already asked for a project with this name" : "There is already a project with this name")
}

export type ProjectInput = { name: string; client: string; note: string }

/** A manager or HR adds a project; anybody else asks for one. Returns what happened. */
export async function addProject(actor: Actor, v: ProjectInput): Promise<string> {
  const { orgId, orgSlug } = actor
  const direct = await canAddProjects(actor)
  const requester = direct ? null : me(actor)
  const id = await unscopedPrisma.$transaction(async (tx) => {
    await lockNames(tx, orgId, v.name)
    const p = await tx.project.create({
      data: {
        orgId, name: v.name, client: v.client || null, note: v.note || null, createdById: actor.userId,
        status: direct ? "APPROVED" : "PENDING", requestedById: requester, ...(direct ? { decidedById: actor.userId, decidedAt: new Date() } : {}),
      },
    })
    await audit(tx, actor, { action: direct ? AUDIT_ACTIONS.projectAdded : AUDIT_ACTIONS.projectRequested, entity: "project", entityId: p.id, after: { name: p.name } })
    return p.id
  })
  if (direct) return "Project added. Everybody can log time on it now."
  // Best effort: the request is saved already
  try {
    const [routing, who] = await Promise.all([
      loadRouting(unscopedPrisma, orgId),
      unscopedPrisma.employee.findFirstOrThrow({ where: { id: requester!, orgId }, select: person }),
    ])
    const notice = { orgId, title: "New project to approve", body: `${nameOf(who)} asked for the project ${v.name}.`, type: "approval", link: `/${orgSlug}/timesheets?tab=projects&open=${id}` }
    const to = approverFor(routing, "timesheet", requester!)
    if (to) await notifyEmployee({ ...notice, employeeId: to })
    else await notifyHr({ ...notice, exceptUserId: actor.userId })
  } catch (e) {
    console.error("[projects] the approver was not told", e)
  }
  const approver = await projectApprover(orgId, requester).catch(() => null)
  return `Request sent to ${approver ?? "your manager"}. You can log time on it now; it shows in everybody's list once it is approved.`
}

/** The manager or HR approves or rejects a request. A rejection needs a reason. */
export async function decideProject(actor: Actor, id: string, approve: boolean, reason: string) {
  const { orgId, orgSlug } = actor
  if (!approve && reason.length < 3) throw new UserError("Please give a reason (at least 3 characters)")
  const p = await unscopedPrisma.$transaction(async (tx) => {
    const found = await tx.project.findFirst({ where: { id, orgId, status: "PENDING" } })
    if (!found?.requestedById) throw new UserError("This request was already handled. Reload the page.")
    if (found.requestedById === actor.employeeId) throw new UserError("You cannot decide your own request")
    if (!canAct(await loadRouting(tx, orgId), actor, "timesheet", found.requestedById)) throw new UserError("This request is not waiting for you")
    const { count } = await tx.project.updateMany({
      where: { id, orgId, status: "PENDING" },
      data: { status: approve ? "APPROVED" : "REJECTED", decidedById: actor.userId, decidedAt: new Date(), ...(approve ? {} : { note: reason }) },
    })
    if (!count) throw new UserError("This request was already handled. Reload the page.")
    await audit(tx, actor, { action: approve ? AUDIT_ACTIONS.projectApproved : AUDIT_ACTIONS.projectRejected, entity: "project", entityId: id, after: { name: found.name } })
    return found
  })
  await notifyEmployee({
    orgId, employeeId: p.requestedById!, type: "approval",
    title: approve ? "Project approved" : "Project not approved",
    body: approve ? `${p.name} is in the project list now. You can log time on it.` : `${p.name} was not approved. Reason: ${reason}`,
    link: `/${orgSlug}/timesheets?tab=projects`,
  })
}

/** Closed projects stay in the hours, but no new time can be logged on them. */
export async function closeProject(actor: Actor, id: string, close: boolean) {
  if (!(await canAddProjects(actor))) throw new UserError("Only managers and HR can close projects")
  await unscopedPrisma.$transaction(async (tx) => {
    const p = await tx.project.findFirst({ where: { id, orgId: actor.orgId, status: close ? "APPROVED" : "CLOSED" } })
    if (!p) throw new UserError("This project was just changed. Reload the page.")
    if (!close) await lockNames(tx, actor.orgId, p.name, id)
    await tx.project.update({ where: { id }, data: { status: close ? "CLOSED" : "APPROVED" } })
    await audit(tx, actor, { action: close ? AUDIT_ACTIONS.projectClosed : AUDIT_ACTIONS.projectReopened, entity: "project", entityId: id, after: { name: p.name } })
  })
}

/** The person takes back a request that waits. */
export async function withdrawProject(actor: Actor, id: string) {
  const employeeId = me(actor)
  await unscopedPrisma.$transaction(async (tx) => {
    const p = await tx.project.findFirst({ where: { id, orgId: actor.orgId, status: "PENDING", requestedById: employeeId }, select: { name: true } })
    if (!p) throw new UserError("This request was already handled. Reload the page.")
    const used = await tx.timeLog.count({ where: { orgId: actor.orgId, employeeId, project: { equals: p.name, mode: "insensitive" } } })
    if (used) throw new UserError(`You logged time on ${p.name}. Delete or change those entries first, or wait for the answer.`)
    await tx.project.delete({ where: { id } })
  })
}
