import { parseCompany } from "@/lib/company-profile"
import { validateCategory, validateFaq } from "@/lib/helpdesk-cases"
import { ACCESS_MATRIX } from "@/lib/joiners"
import { leaveTypeSchema } from "@/lib/leave-type-schema"
import { parseDepartment, parseLocation } from "@/lib/org-structure"
import { accessField, isNewRef, itemName, typeLabel, type Check, type Item, type ItemType, type Json } from "@/lib/sandbox"
import { afterChanges, needsOf, type Change } from "@/lib/sandbox-compare"
import { settingsPatchSchema, withDefaults, storedSettings } from "@/lib/settings-schema"

/*
 * Checks a set of changes before they may be published. It looks at production as it would be afterwards,
 * so it finds problems between a change and what is already there. Errors stop publishing, warnings do not.
 * Pure: the numbers it needs from production are passed in as facts. Messages hold counts, never names of people.
 */

export type Facts = {
  thisYear: number
  /** production id -> how many people are in it */
  peopleIn: Record<string, number>
  /** department id -> sub-departments and job postings */
  otherUses: Record<string, number>
  /** leave type id -> requests waiting for an answer */
  waiting: Record<string, number>
  /** leave type id -> people who would have used more than the new rule gives */
  overused: Record<string, number>
  /** leave type id -> the app's own types, which do not show in Settings */
  reservedLeaveCodes: string[]
  ticketsIn: Record<string, number>
  hrApprovers: number
  peopleWithoutManager: number
}

type Problem = { level: "warning" | "error"; message: string; fix?: string; keys: string[] }
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const str = (v: Json | undefined) => (typeof v === "string" ? v : "")
const orUndef = (v: Json | undefined) => v ?? undefined

/** The first thing wrong with a record on its own, by the same rules its own screen uses. */
export function fieldProblem(i: Item): string | null {
  const f = i.fields
  if (i.type === "leaveType") {
    const r = leaveTypeSchema.safeParse({ ...f, description: orUndef(f.description) })
    return r.success ? null : r.error.issues[0]?.message ?? "Not valid"
  }
  if (i.type === "department") { const r = parseDepartment({ name: f.name, code: str(f.code) }); return r.ok ? null : r.message }
  if (i.type === "location") { const r = parseLocation({ ...f, latitude: orUndef(f.latitude), longitude: orUndef(f.longitude), radiusM: orUndef(f.radiusM) }); return r.ok ? null : r.message }
  if (i.type === "helpdeskCategory") { const r = validateCategory({ name: str(f.name), description: str(f.description), icon: str(f.icon), active: !!f.active }); return "problem" in r ? r.problem : null }
  if (i.type === "helpdeskFaq") { const r = validateFaq({ question: str(f.question), answer: str(f.answer), categoryId: null, published: !!f.published }); return "problem" in r ? r.problem : null }
  if (i.type === "holiday") {
    if (!str(f.name).trim() || str(f.name).length > 80) return "A holiday needs a name of up to 80 characters"
    return /^\d{4}-\d{2}-\d{2}$/.test(str(f.date)) ? null : "A holiday needs a date"
  }
  if (i.type === "setting") {
    const r = settingsPatchSchema.safeParse({ [i.id]: i.id === "ai" ? f : f.value })
    return r.success ? null : r.error.issues[0]?.message ?? "Not valid"
  }
  return null
}

export function validateChanges(production: Item[], changes: Change[], facts: Facts): Check[] {
  const after = afterChanges(production, changes)
  const of = (t: ItemType) => after.filter((i) => i.type === t)
  const has = new Set(after.map((i) => `${i.type}:${i.id}`))
  const changeOf = new Map(changes.map((c) => [`${c.type}:${c.productionId ?? `new:${c.sandboxItemId}`}`, c]))
  const keysFor = (...items: Item[]) => items.map((i) => changeOf.get(`${i.type}:${i.id}`)?.key).filter((k): k is string => !!k)
  const touched = after.filter((i) => changeOf.has(`${i.type}:${i.id}`))
  const settings = withDefaults(storedSettings(Object.fromEntries(of("setting").map((i) => [i.id, i.id === "ai" ? i.fields : i.fields.value]))))
  const settingKey = (id: string) => changes.filter((c) => c.type === "setting" && c.productionId === id).map((c) => c.key)

  const checks: Check[] = []
  const check = (title: string, ok: string, problems: Problem[]) => {
    if (!problems.length) checks.push({ title, level: "pass", message: ok, keys: [] })
    for (const p of problems) checks.push({ title, ...p })
  }

  /* Production moved on */
  check("Newer production changes", "Nothing you changed was also changed in production.", changes.filter((c) => c.conflict).map((c) => ({
    level: "error", message: `${c.name}: ${c.conflict!.charAt(0).toLowerCase()}${c.conflict!.slice(1)}.`, fix: "Open the change and choose which version to keep.", keys: [c.key],
  })))

  /* Each record on its own */
  const fieldProblems: Problem[] = touched.flatMap((i) => {
    const m = fieldProblem(i)
    return m ? [{ level: "error" as const, message: `${itemName(i.type, i.id, i.fields)}: ${m}.`, fix: `Correct the ${typeLabel(i.type).toLowerCase()} in the sandbox.`, keys: keysFor(i) }] : []
  })
  const company = Object.fromEntries(of("company").map((i) => [i.id, i.fields.value]))
  const companyChanged = changes.filter((c) => c.type === "company").map((c) => c.key)
  if (companyChanged.length) {
    const r = parseCompany({ ...company, domain: company.domain ?? "", dateFormat: settings.dateFormat })
    if (!r.ok) fieldProblems.push({ level: "error", message: `Company: ${r.message}.`, fix: "Correct it in Settings > Company in the sandbox.", keys: companyChanged })
  }
  for (const i of of("holiday").filter((h) => changeOf.has(`holiday:${h.id}`))) {
    const y = Number(str(i.fields.date).slice(0, 4))
    if (y < facts.thisYear - 1 || y > facts.thisYear + 2) fieldProblems.push({ level: "error", message: `${itemName("holiday", i.id, i.fields)}: holidays can be added for ${facts.thisYear - 1} to ${facts.thisYear + 2}.`, fix: "Remove the holiday or change its year.", keys: keysFor(i) })
  }
  check("Required and valid values", "Every changed record is complete and valid.", fieldProblems)

  /* Doubles */
  const doubles: Problem[] = []
  const unique = (type: ItemType, value: (i: Item) => string, what: string) => {
    const seen = new Map<string, Item[]>()
    for (const i of of(type)) { const v = value(i); if (v) seen.set(v, [...(seen.get(v) ?? []), i]) }
    for (const same of seen.values()) {
      const keys = keysFor(...same)
      if (same.length > 1 && keys.length) doubles.push({ level: "error", message: `${plural(same.length, typeLabel(type).toLowerCase())} would have the same ${what}: ${itemName(type, same[0].id, same[0].fields)}.`, fix: `Change the ${what} of one of them, or leave this change out.`, keys })
    }
  }
  const lower = (f: string) => (i: Item) => str(i.fields[f]).trim().toLowerCase()
  unique("department", lower("name"), "name")
  unique("department", lower("code"), "code")
  unique("location", lower("name"), "name")
  unique("leaveType", lower("code"), "code")
  unique("helpdeskCategory", (i) => str(i.fields.name).trim(), "name")
  unique("holiday", (i) => `${str(i.fields.date)}|${str(i.fields.locationId)}`, "date and location")
  for (const i of touched.filter((t) => t.type === "leaveType" && facts.reservedLeaveCodes.includes(str(t.fields.code))))
    doubles.push({ level: "error", message: `${itemName("leaveType", i.id, i.fields)}: production already uses the code ${str(i.fields.code)} for comp off.`, fix: "Choose another code.", keys: keysFor(i) })
  check("Duplicates", "No name, code or date would be used twice.", doubles)

  /* Links between records */
  const links: Problem[] = []
  for (const [type, field, ref] of [["holiday", "locationId", "location"], ["helpdeskFaq", "categoryId", "helpdeskCategory"]] as const) {
    for (const i of of(type)) {
      const v = str(i.fields[field])
      if (!v || has.has(`${ref}:${v}`)) continue
      const keys = [...keysFor(i), ...changes.filter((c) => c.type === ref && c.kind === "DELETED" && c.productionId === v).map((c) => c.key)]
      // Deleting a category clears it from its FAQs by itself
      if (type === "helpdeskFaq" && !keysFor(i).length) continue
      links.push({ level: "error", message: `${itemName(type, i.id, i.fields)} uses a ${typeLabel(ref).toLowerCase()} that ${isNewRef(v) ? "is not part of this publish" : "would not exist"}.`, fix: isNewRef(v) ? `Publish the ${typeLabel(ref).toLowerCase()} together with it.` : `Point it at another ${typeLabel(ref).toLowerCase()} first.`, keys })
    }
  }
  check("Links between records", "Every record points at something that exists.", links)

  /* Removing things in use */
  const inUse: Problem[] = []
  for (const c of changes) {
    if (c.kind !== "DELETED" || !c.productionId) continue
    const people = facts.peopleIn[c.productionId] ?? 0
    const other = facts.otherUses[c.productionId] ?? 0
    if ((c.type === "department" || c.type === "location") && people + other > 0)
      inUse.push({ level: "error", message: `${c.name} cannot be deleted: production still has ${[people ? plural(people, "person", "people") : "", other ? plural(other, "sub-department or job posting", "sub-departments or job postings") : ""].filter(Boolean).join(" and ")} in it.`, fix: "Move them in production first, or leave this change out.", keys: [c.key] })
    if (c.type === "helpdeskCategory" && facts.ticketsIn[c.productionId])
      inUse.push({ level: "warning", message: `${c.name} is deleted. ${plural(facts.ticketsIn[c.productionId], "help desk request")} will keep the name but lose the link to it.`, keys: [c.key] })
  }
  check("Records in use", "Nothing that is still in use would be deleted.", inUse)

  /* Leave */
  const leave: Problem[] = []
  for (const c of changes.filter((x) => x.type === "leaveType")) {
    const now = after.find((i) => i.type === "leaveType" && i.id === (c.productionId ?? `new:${c.sandboxItemId}`))
    if (!now) continue
    const f = now.fields
    if (c.productionId && facts.overused[c.productionId]) {
      const n = facts.overused[c.productionId]
      if (f.accrual !== "YEARLY") leave.push({ level: "error", message: `${c.name}: ${plural(n, "balance")} would give fewer days than are already used or asked for.`, fix: "Raise the days, or give those people extra days in production first.", keys: [c.key] })
      else leave.push({ level: "warning", message: `${c.name}: ${plural(n, "balance")} already used more than the new allowance and would keep the old one.`, keys: [c.key] })
    }
    if (c.productionId && c.after?.isActive === false && facts.waiting[c.productionId])
      leave.push({ level: "warning", message: `${c.name} is archived while ${plural(facts.waiting[c.productionId], "request")} for it ${facts.waiting[c.productionId] === 1 ? "is" : "are"} waiting. They can still be approved.`, keys: [c.key] })
    if (f.carryForward && typeof f.maxCarry === "number" && typeof f.daysAllowed === "number" && f.maxCarry > f.daysAllowed)
      leave.push({ level: "warning", message: `${c.name}: more days can be carried (${f.maxCarry}) than a year gives (${f.daysAllowed}).`, fix: "Check the most days carried.", keys: [c.key] })
    if (f.isActive && f.daysAllowed === 0) leave.push({ level: "warning", message: `${c.name} gives 0 days a year.`, fix: "Check the days a year.", keys: [c.key] })
  }
  const leaveKeys = changes.filter((c) => c.type === "leaveType").map((c) => c.key)
  if (leaveKeys.length && !of("leaveType").some((i) => i.fields.isActive)) leave.push({ level: "error", message: "No active leave type would be left, so nobody could ask for leave.", fix: "Keep at least one leave type active.", keys: leaveKeys })
  check("Leave policy", "Leave types and balances fit the new rules.", leave)

  /* Who approves */
  const approve: Problem[] = []
  const approverKeys = [...settingKey("leaveApprover"), ...settingKey("timesheetApprover")]
  if (approverKeys.length) {
    if (facts.hrApprovers === 0) approve.push({ level: "error", message: "No active HR user can approve requests in production.", fix: "Give somebody an HR role first.", keys: approverKeys })
    if ((settings.leaveApprover === "manager" || settings.timesheetApprover === "manager") && facts.peopleWithoutManager > 0)
      approve.push({ level: "warning", message: `${plural(facts.peopleWithoutManager, "person has", "people have")} no manager in production, so HR approves for them.`, fix: "Set their reporting manager.", keys: approverKeys })
    approve.push({ level: "warning", message: "Requests already waiting move to the new approver at once.", keys: approverKeys })
  }
  check("Approvals", "Every request would have someone to approve it.", approve)

  /* Access table: one step that nobody can do blocks the ones after it */
  const access: Problem[] = []
  const policy = after.find((i) => i.type === "onboardingAccess")
  const accessKeys = changes.filter((c) => c.type === "onboardingAccess").map((c) => c.key)
  if (policy && accessKeys.length) {
    const HR = ["super_admin", "hr_manager", "hr_executive"]
    const may = (action: string, role: string) => policy.fields[accessField(action, role)] === true
    for (const row of ACCESS_MATRIX) {
      if (HR.some((r) => row.cells[r as keyof typeof row.cells].on) && !HR.some((r) => may(row.action, r)))
        access.push({ level: "error", message: `Nobody in HR could do this step: ${row.action}.`, fix: "Allow at least one HR role.", keys: accessKeys })
    }
    for (const r of HR) if (may("Convert to employee", r) && !may("Verify documents and request changes", r))
      access.push({ level: "warning", message: "A role could convert candidates without being able to verify their documents. Somebody else must verify them first.", fix: "Allow both steps, or neither.", keys: accessKeys })
  }
  check("Permissions", "No step is left without somebody who can do it.", access)

  /* Everything else worth knowing first */
  const effect: Problem[] = []
  if (settings.geofence !== "off" && changes.some((c) => c.type === "location" || c.productionId === "geofence") && !of("location").some((i) => i.fields.latitude !== null && i.fields.latitude !== undefined))
    effect.push({ level: "warning", message: "The check-in location rule is on, but no location has a position on the map, so it has no effect.", fix: "Add latitude and longitude to a location.", keys: settingKey("geofence") })
  for (const [id, text] of [["timezone", "Changing the time zone moves the start of the day for attendance and leave."], ["currency", "Changing the currency changes how amounts are shown. It does not convert them."]] as const) {
    const keys = changes.filter((c) => c.type === "company" && c.productionId === id).map((c) => c.key)
    if (keys.length) effect.push({ level: "warning", message: text, keys })
  }
  const calendar = changes.filter((c) => c.type === "holiday" || (c.type === "setting" && c.productionId === "weekendDays")).map((c) => c.key)
  if (calendar.length) effect.push({ level: "warning", message: "Leave already asked for keeps the days it was counted with.", fix: "Adjust balances by hand where needed.", keys: calendar })
  check("Effect on daily work", "Nothing else needs attention.", effect)

  return checks
}

/** What each chosen change still needs in the same publish. */
export const missingNeeds = (chosen: Change[], all: Change[]) => [...new Set(chosen.flatMap((c) => needsOf(c, all)))].filter((k) => !chosen.some((c) => c.key === k))
export const countLevel = (checks: Check[], level: "warning" | "error") => checks.filter((c) => c.level === level).length
