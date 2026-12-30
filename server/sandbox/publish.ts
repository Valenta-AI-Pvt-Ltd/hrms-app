import "server-only"
import type { Prisma } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { audit, AUDIT_ACTIONS } from "@/lib/audit"
import { UserError } from "@/lib/employee-edit"
import { unscopedPrisma } from "@/lib/prisma"
import { NEW_PREFIX, REFS, SANDBOX_EVENTS, SANDBOX_NOTE_MAX, typeLabel, type ChangeKind, type Check, type Fields, type Item, type ItemType } from "@/lib/sandbox"
import { differing, hash, mapRefs, sameValue, writeOrder, type Change, type Mapping } from "@/lib/sandbox-compare"
import { countLevel, missingNeeds, validateChanges } from "@/lib/sandbox-validate"
import { loadConfig, type Db } from "@/server/sandbox/config"
import { findOpen, lockedChange, logEvent, mustManage, readMappings, type Tx } from "@/server/sandbox/core"
import { isLeaveTypeUsed, loadComparison, loadFacts, overAllowance, yearOf, type Loaded } from "@/server/sandbox/compare"
import { writeItem } from "@/server/sandbox/writer"

/*
 * Publishing chosen changes to production, and undoing a publish. Each is one transaction: every change goes
 * in or none does. What was reviewed is what is written: each change carries a value (rev) that differs as
 * soon as either side changes, and the publish is refused when it no longer matches.
 */

export type Chosen = { key: string; rev: string }
const STALE = "Something changed after you reviewed it. Compare again before publishing."
/** A message about the changes only, with nobody's name in it: safe to keep in the history. */
class PublishError extends UserError {}

function pick(l: Loaded, chosen: Chosen[]): Change[] {
  if (!chosen.length) throw new PublishError("Choose at least one change")
  return [...new Map(chosen.map((c) => [c.key, c])).values()].map(({ key, rev }) => {
    const c = l.cmp.changes.find((x) => x.key === key)
    if (!c || c.rev !== rev) throw new PublishError(STALE)
    return c
  })
}

async function checkChosen(db: Db, orgId: string, l: Loaded, chosen: Change[], applyAllowances: boolean): Promise<Check[]> {
  const checks = validateChanges(l.production, chosen, await loadFacts(db, orgId, l.production, chosen, applyAllowances))
  const missing = missingNeeds(chosen, l.cmp.changes)
  if (missing.length) checks.push({ title: "Links between records", level: "error", message: `These must be published together: ${missing.map((k) => l.cmp.changes.find((c) => c.key === k)!.name).join(", ")}.`, fix: "Choose them too.", keys: missing })
  return checks
}

const balances = (n: number) => `${n} balance${n === 1 ? "" : "s"}`
/** For the history, so without names. */
const keptNote = (n: number) => `${balances(n)} kept the earlier allowance, because more days were already used or asked for`
/** For the admin who did it, with names, as Settings > Leave policy does. */
const keptMessage = (kept: Map<string, string[]>) =>
  [...kept].map(([type, people]) => `. ${type}: ${balances(people.length)} kept the earlier allowance, because more days were already used or asked for: ${people.slice(0, 5).join(", ")}${people.length > 5 ? ` and ${people.length - 5} more` : ""}`).join("")

/** The last look before publishing: checks exactly the chosen changes. Writes nothing. */
export async function reviewPublish(actor: Actor, chosen: Chosen[], applyAllowances: boolean): Promise<Check[]> {
  mustManage(actor, true)
  const l = await loadComparison(unscopedPrisma, actor.orgId)
  return checkChosen(unscopedPrisma, actor.orgId, l, pick(l, chosen), applyAllowances)
}

/** After a write, a record that was in step with its base stays in step: the base follows production. */
async function moveBases(tx: Tx, sandboxId: string, mappings: Mapping[], before: Item[], after: Item[]) {
  const was = new Map(before.map((i) => [`${i.type}:${i.id}`, i.fields]))
  const now = new Map(after.map((i) => [`${i.type}:${i.id}`, i.fields]))
  for (const m of mappings) {
    const old = was.get(`${m.type}:${m.productionId}`)
    const next = now.get(`${m.type}:${m.productionId}`)
    if (!old || !next || differing(m.base, old).length || !differing(old, next).length) continue
    await tx.sandboxItem.update({ where: { sandboxId_type_productionId: { sandboxId, type: m.type, productionId: m.productionId } }, data: { base: next as Prisma.InputJsonValue } })
  }
}

const json = (f: Fields | null) => (f === null ? undefined : (f as Prisma.InputJsonValue))
/** For the history of a failed attempt: only messages known to hold no personal details. */
const safeMessage = (e: unknown) => (e instanceof PublishError ? e.message : (e as { code?: string })?.code === "P2034" ? "Production was being changed at the same moment" : "Production refused one of the changes")
function forPerson(e: unknown): unknown {
  const code = (e as { code?: string })?.code
  if (code === "P2002") return new UserError("Nothing was published: a name, code or date is already used in production. Compare again.")
  if (code === "P2034") return new UserError("Nothing was published: production was being changed at the same moment. Compare again and retry.")
  return e
}

export async function publish(actor: Actor, input: { chosen: Chosen[]; note: string; applyAllowances: boolean }): Promise<string> {
  mustManage(actor, true)
  const note = input.note.trim().slice(0, SANDBOX_NOTE_MAX) || null
  try {
    const kept = new Map<string, string[]>() // by the name of the leave type
    const n = await lockedChange(actor, true, async (tx) => {
      kept.clear() // the change may be tried twice
      const l = await loadComparison(tx, actor.orgId)
      const chosen = pick(l, input.chosen)
      const checks = await checkChosen(tx, actor.orgId, l, chosen, input.applyAllowances)
      if (countLevel(checks, "error")) throw new PublishError(`Not published: ${checks.find((c) => c.level === "error")!.message}`)

      const newIds = new Map<string, string>()
      const year = yearOf(l.production)
      const done: { c: Change; id: string; after: Fields | null }[] = []
      for (const c of writeOrder(chosen)) {
        const after = c.after && mapRefs(c.type, c.after, (ref, id) => (id.startsWith(NEW_PREFIX) ? newIds.get(`${ref}:${id}`) ?? id : id))
        const id = await writeItem(tx, actor, { type: c.type, kind: c.kind, id: c.productionId, name: c.name, fields: after }, { applyAllowances: input.applyAllowances, year, kept: (people) => kept.set(c.name, people) })
        if (c.kind === "CREATED") newIds.set(`${c.type}:${NEW_PREFIX}${c.sandboxItemId}`, id)
        done.push({ c, id, after })
      }

      // What is in production now, read back, not what was meant to be written
      const now = await loadConfig(tx, actor.orgId)
      const at = (type: ItemType, id: string) => now.find((i) => i.type === type && i.id === id)?.fields ?? null
      await moveBases(tx, l.box.id, l.mappings, l.production, now)
      for (const { c, id } of done) {
        if (c.kind === "CREATED") await tx.sandboxItem.create({ data: { sandboxId: l.box.id, type: c.type, productionId: id, sandboxItemId: c.sandboxItemId, base: at(c.type, id) as Prisma.InputJsonValue } })
        if (c.kind === "DELETED") await tx.sandboxItem.deleteMany({ where: { sandboxId: l.box.id, type: c.type, productionId: id } })
      }
      const some = (f: Fields | null, keys: string[]) => f && Object.fromEntries(keys.map((k) => [k, f[k] ?? null]))
      const dep = await tx.sandboxDeployment.create({
        data: {
          orgId: actor.orgId, sandboxId: l.box.id, copyOrgId: l.box.copyOrgId, kind: "PUBLISH", status: "SUCCEEDED", userId: actor.userId, note, applyAllowances: input.applyAllowances, changeCount: done.length,
          changes: { create: done.map(({ c, id }, position) => ({
            position, type: c.type, kind: c.kind, name: c.name, productionId: id, sandboxItemId: c.sandboxItemId, note: c.type === "leaveType" && kept.has(c.name) ? keptNote(kept.get(c.name)!.length) : null,
            before: json(c.kind === "MODIFIED" ? some(c.before, c.changed) : c.before),
            after: json(c.kind === "MODIFIED" ? some(at(c.type, id), c.changed) : c.kind === "CREATED" ? at(c.type, id) : null),
          })) },
        },
      })
      await tx.sandbox.update({ where: { id: l.box.id }, data: { publishCount: { increment: 1 }, lastPublishedAt: new Date(), testingSince: null } })
      await logEvent(tx, actor, l.box.id, SANDBOX_EVENTS.published, { message: `${done.length} change${done.length === 1 ? "" : "s"}`, after: { deploymentId: dep.id, changes: done.map(({ c }) => c.name.slice(0, 120)) } })
      await audit(tx, actor, { action: AUDIT_ACTIONS.sandboxPublished, entity: "sandbox", entityId: l.box.id, after: { deploymentId: dep.id, changes: done.length } })
      return done.length
    })
    return `${n} change${n === 1 ? "" : "s"} published to production${keptMessage(kept)}`
  } catch (e) {
    await recordFailure(actor, "PUBLISH", safeMessage(e), { note, changeCount: input.chosen.length })
    throw forPerson(e)
  }
}

/** The transaction is gone by now, so the failed attempt is written on its own. */
async function recordFailure(actor: Actor, kind: "PUBLISH" | "ROLLBACK", message: string, more: { note?: string | null; changeCount?: number; rollbackOfId?: string; sandboxId?: string }) {
  try {
    const { sandboxId: given, ...rest } = more
    const sandboxId = given ?? (await findOpen(unscopedPrisma, actor.orgId))?.id
    if (!sandboxId) return
    await unscopedPrisma.sandboxDeployment.create({ data: { orgId: actor.orgId, sandboxId, kind, status: "FAILED", userId: actor.userId, message, ...rest } })
    await logEvent(unscopedPrisma, actor, sandboxId, kind === "PUBLISH" ? SANDBOX_EVENTS.publishFailed : SANDBOX_EVENTS.rollbackFailed, { message, status: "FAILED" })
  } catch (e) {
    console.error("[sandbox] the failed attempt could not be recorded", e)
  }
}

/* ---------------- Undoing a publish ---------------- */

export type UndoStep = { position: number; type: ItemType; name: string; productionId: string; sandboxItemId: string | null; published: ChangeKind; can: boolean; note: string | null; people: string[]; write: { kind: ChangeKind; fields: Fields | null } | null } // people: whose balance cannot follow

const publishedHere = async (db: Db, orgId: string, id: string) => {
  const d = await db.sandboxDeployment.findFirst({ where: { id, orgId, kind: "PUBLISH", status: "SUCCEEDED" }, include: { changes: { orderBy: { position: "asc" } } } })
  if (!d) throw new PublishError("This publish was not found")
  if (await db.sandboxDeployment.count({ where: { orgId, rollbackOfId: id, kind: "ROLLBACK", status: "SUCCEEDED" } })) throw new PublishError("This publish was already undone")
  return d
}

/** What an undo would do to each change now. A change somebody has worked on since is left alone. */
async function planUndo(db: Db, orgId: string, d: Awaited<ReturnType<typeof publishedHere>>, production: Item[]): Promise<UndoStep[]> {
  const now = new Map(production.map((i) => [`${i.type}:${i.id}`, i.fields]))
  const comingBack = new Set(d.changes.filter((c) => c.kind === "DELETED").map((c) => `${c.type}:${c.productionId}`))
  const holidaysGoing = new Set(d.changes.filter((c) => c.type === "holiday" && c.kind === "CREATED").map((c) => c.productionId))
  const steps: UndoStep[] = []
  for (const c of d.changes) {
    const type = c.type as ItemType
    const cur = now.get(`${type}:${c.productionId}`) ?? null
    const before = c.before as Fields | null
    const after = c.after as Fields | null
    const step = (note: string | null, write: UndoStep["write"], people: string[] = []) => steps.push({ position: c.position, type, name: c.name, productionId: c.productionId, sandboxItemId: c.sandboxItemId, published: c.kind as ChangeKind, can: !!write, note, people, write })
    const missingRef = Object.entries(REFS[type] ?? {}).some(([f, ref]) => { const v = before?.[f]; return typeof v === "string" && v && !now.has(`${ref}:${v}`) && !comingBack.has(`${ref}:${v}`) })
    const touched = !!cur && !!after && Object.keys(after).some((k) => !sameValue(cur[k], after[k]))

    if (c.kind !== "DELETED" && !cur) { step("It is no longer in production", null); continue }
    if (c.kind !== "DELETED" && touched) { step("It was changed again in production after this publish", null); continue }
    if (missingRef) { step(`The ${typeLabel(Object.values(REFS[type]!)[0]).toLowerCase()} it used no longer exists`, null); continue }

    if (c.kind === "MODIFIED" && type === "leaveType") {
      const next = { ...cur!, ...before }
      const people = await overAllowance(db, orgId, c.productionId, yearOf(production), cur!, next, d.applyAllowances)
      // Days given in parts are worked out from the rule itself, so nobody can keep the published one
      if (people.length && next.accrual !== "YEARLY") step(`${balances(people.length)} already used or asked for more days than the earlier rule gives. Change their leave or give them extra days first`, null, people)
      else if (people.length) step(`${balances(people.length)} will keep the published allowance, because more days than the earlier one were already used or asked for`, { kind: "MODIFIED", fields: before }, people)
      else step(before && "daysAllowed" in before ? "Balances follow the same way they did when this was published" : null, { kind: "MODIFIED", fields: before })
    } else if (c.kind === "MODIFIED") step(null, { kind: "MODIFIED", fields: before })
    else if (c.kind === "DELETED") {
      const same = (f: string) => production.some((i) => i.type === type && String(i.fields[f] ?? "").toLowerCase() === String(before?.[f] ?? "").toLowerCase())
      const taken = type === "holiday" ? production.some((i) => i.type === type && i.fields.date === before?.date && i.fields.locationId === before?.locationId) : type === "helpdeskFaq" ? false : same("name") || (type === "department" && same("code"))
      if (cur || taken) step("Production already has a record like this", null)
      else step("It comes back as a new record", { kind: "CREATED", fields: before })
    } else if (type === "leaveType") {
      if (await isLeaveTypeUsed(db, c.productionId)) step(cur!.isActive ? "People already have balances or requests for it, so it is archived instead of removed" : "People already have balances for it. It is archived already", cur!.isActive ? { kind: "MODIFIED", fields: { isActive: false } } : null)
      else step(null, { kind: "DELETED", fields: null })
    } else if (type === "department" || type === "location") {
      const where = { orgId, ...(type === "department" ? { departmentId: c.productionId } : { locationId: c.productionId }) }
      const uses = type === "department"
        ? (await db.employee.count({ where })) + (await db.department.count({ where: { orgId, parentId: c.productionId } })) + (await db.jobPosting.count({ where: { orgId, departmentId: c.productionId } }))
        : (await db.employee.count({ where })) + production.filter((i) => i.type === "holiday" && i.fields.locationId === c.productionId && !holidaysGoing.has(i.id)).length
      if (uses) step("It is already in use in production", null)
      else step(null, { kind: "DELETED", fields: null })
    } else step(null, { kind: "DELETED", fields: null })
  }
  // A new location can only go when every holiday that uses it goes too
  for (const s of steps) if (s.type === "location" && s.write?.kind === "DELETED" && steps.some((h) => h.type === "holiday" && holidaysGoing.has(h.productionId) && !h.can && now.get(`holiday:${h.productionId}`)?.locationId === s.productionId)) {
    s.can = false; s.write = null; s.note = "It is already in use in production"
  }
  return steps
}
const planRev = (steps: UndoStep[]) => hash(steps.map((s) => [s.position, s.can, s.write, s.people]))

export async function previewUndo(actor: Actor, deploymentId: string) {
  mustManage(actor, true)
  const d = await publishedHere(unscopedPrisma, actor.orgId, deploymentId)
  const steps = await planUndo(unscopedPrisma, actor.orgId, d, await loadConfig(unscopedPrisma, actor.orgId))
  return { rev: planRev(steps), steps: steps.map((s) => ({ position: s.position, name: s.name, typeLabel: typeLabel(s.type), can: s.can, note: s.note, people: s.people })) }
}

/** Puts back what a publish changed, as a new entry in the history. Changes that cannot be undone are recorded as skipped. */
export async function undoPublish(actor: Actor, deploymentId: string, rev: string): Promise<string> {
  mustManage(actor, true)
  const known = await unscopedPrisma.sandboxDeployment.findFirst({ where: { id: deploymentId, orgId: actor.orgId }, select: { sandboxId: true } })
  if (!known) throw new UserError("This publish was not found")
  try {
    const kept = new Map<string, string[]>()
    const r = await lockedChange(actor, true, async (tx) => {
      kept.clear()
      const d = await publishedHere(tx, actor.orgId, deploymentId)
      const production = await loadConfig(tx, actor.orgId)
      const steps = await planUndo(tx, actor.orgId, d, production)
      if (planRev(steps) !== rev) throw new PublishError("Production changed after you reviewed this. Open it again.")
      const doing = steps.filter((s) => s.write)
      if (!doing.length) throw new PublishError("None of these changes can be undone any more")

      const back = new Map<string, string>()
      const ids = new Map<number, string>()
      for (const s of writeOrder(doing.map((x) => ({ ...x, kind: x.write!.kind })))) {
        const fields = s.write!.fields && mapRefs(s.type, s.write!.fields, (ref, id) => back.get(`${ref}:${id}`) ?? id)
        const id = await writeItem(tx, actor, { type: s.type, kind: s.write!.kind, id: s.write!.kind === "CREATED" ? null : s.productionId, name: s.name, fields }, { applyAllowances: d.applyAllowances, year: yearOf(production), kept: (people) => kept.set(s.name, people) })
        if (s.write!.kind === "CREATED") back.set(`${s.type}:${s.productionId}`, id)
        ids.set(s.position, id)
      }
      const now = await loadConfig(tx, actor.orgId)
      const at = (type: ItemType, id: string) => now.find((i) => i.type === type && i.id === id)?.fields ?? null

      // Same copy still open: the undone changes show up there again as waiting to be published
      const box = await findOpen(tx, actor.orgId)
      if (box?.copyOrgId && box.copyOrgId === d.copyOrgId) {
        await moveBases(tx, box.id, await readMappings(tx, box.id), production, now)
        for (const s of doing) {
          if (s.write!.kind === "DELETED") await tx.sandboxItem.deleteMany({ where: { sandboxId: box.id, type: s.type, productionId: s.productionId } })
          if (s.write!.kind === "CREATED" && s.sandboxItemId) await tx.sandboxItem.create({ data: { sandboxId: box.id, type: s.type, productionId: ids.get(s.position)!, sandboxItemId: s.sandboxItemId, base: at(s.type, ids.get(s.position)!) as Prisma.InputJsonValue } })
        }
      }
      const cut = (f: Fields | null | undefined, like: Fields | null) => (f && like ? Object.fromEntries(Object.keys(like).map((k) => [k, f[k] ?? null])) : f ?? null)
      const was = new Map(production.map((i) => [`${i.type}:${i.id}`, i.fields]))
      const dep = await tx.sandboxDeployment.create({
        data: {
          orgId: actor.orgId, sandboxId: d.sandboxId, copyOrgId: d.copyOrgId, kind: "ROLLBACK", status: "SUCCEEDED", userId: actor.userId, rollbackOfId: d.id, applyAllowances: d.applyAllowances, changeCount: doing.length,
          changes: { create: steps.map((s) => {
            const id = ids.get(s.position) ?? s.productionId
            const kind = s.write?.kind ?? "MODIFIED"
            return {
              position: s.position, type: s.type, kind, name: s.name, productionId: id, sandboxItemId: s.sandboxItemId, result: s.write ? "APPLIED" : "SKIPPED", note: s.write && s.type === "leaveType" && kept.has(s.name) ? keptNote(kept.get(s.name)!.length) : s.note,
              before: s.write && kind !== "CREATED" ? json(cut(was.get(`${s.type}:${s.productionId}`), s.write.fields)) : undefined,
              after: s.write && kind !== "DELETED" ? json(cut(at(s.type, id), s.write.fields)) : undefined,
            }
          }) },
        },
      })
      const skipped = steps.length - doing.length
      const message = `${doing.length} undone${skipped ? `, ${skipped} left as they are` : ""}`
      await logEvent(tx, actor, d.sandboxId, SANDBOX_EVENTS.rolledBack, { message, after: { deploymentId: dep.id, undone: d.id } })
      await audit(tx, actor, { action: AUDIT_ACTIONS.sandboxRolledBack, entity: "sandbox", entityId: d.sandboxId, after: { deploymentId: dep.id, undone: d.id, changes: doing.length } })
      return message
    })
    return `Publish undone: ${r}${keptMessage(kept)}`
  } catch (e) {
    await recordFailure(actor, "ROLLBACK", safeMessage(e), { rollbackOfId: deploymentId, sandboxId: known.sandboxId })
    throw forPerson(e)
  }
}
