// What each kind of leave asks for, and how half days count. Pure rules, shared by the form and the
// server, so both say the same thing. No database access here.
import { isWorkingDay, workingDays, type DayContext } from "@/lib/calendar"

export type LeaveKind = "sick" | "casual" | "annual" | "maternity" | "paternity" | "bereavement" | "marriage" | "compoff" | "unpaid" | "other"

/** The kind is read from the type's name and code, so HR does not have to set anything up. */
export function leaveKind(t: { name: string; code: string; madeByApp?: boolean }): LeaveKind {
  if (t.madeByApp) return "compoff"
  const s = `${t.name} ${t.code}`.toLowerCase()
  const has = (re: RegExp) => re.test(s)
  if (has(/comp(ensatory)?[ -]?off|\bco\b/)) return "compoff"
  if (has(/matern/)) return "maternity"
  if (has(/patern/)) return "paternity"
  if (has(/bereave|\bbl\b/)) return "bereavement"
  if (has(/marri|wedding/)) return "marriage"
  if (has(/unpaid|without pay|loss of pay|\blwp\b|\blop\b/)) return "unpaid"
  if (has(/sick|medical|\bsl\b/)) return "sick"
  if (has(/casual|\bcl\b/)) return "casual"
  // "Earned Leave" (EL) that older companies still have keeps the Annual form, so its phone field is not lost
  if (has(/earned|annual|privilege|vacation|\bel\b|\bpl\b|\bal\b/)) return "annual"
  return "other"
}

/* ---------------- The fields of each kind ---------------- */

export type DetailKey = "handover" | "contact" | "relation" | "eventDate"
export type Details = Partial<Record<DetailKey, string>>
export type Field = { key: DetailKey; label: string; hint?: string; required: boolean; type: "person" | "text" | "date" | "relation" }

export const RELATIONS = ["Parent", "Spouse", "Child", "Brother or sister", "Grandparent", "Parent-in-law", "Other family"] as const

export type LeaveForm = {
  reason: "optional" | "required"
  reasonHint: string
  fields: Field[]
  halfDays: boolean
  certificate: "none" | "optional" | "when-long" | "required" // when-long: more than one day
  goodToKnow: string
}

const handover: Field = { key: "handover", label: "Who covers your work", hint: "Optional. They are not told; tell them yourself.", required: false, type: "person" }
const contact: Field = { key: "contact", label: "Phone while you are away", hint: "Optional. Only for something urgent.", required: false, type: "text" }

export const LEAVE_FORMS: Record<LeaveKind, LeaveForm> = {
  sick: {
    reason: "optional", reasonHint: "A short note for your manager", fields: [], halfDays: true, certificate: "when-long",
    goodToKnow: "Sick leave of more than one day needs a medical certificate. You can also add it later from My requests within 3 working days.",
  },
  casual: {
    reason: "required", reasonHint: "What it is for, in a few words", fields: [handover], halfDays: true, certificate: "none",
    goodToKnow: "Casual leave is for short personal needs. Ask for it before the day when you can.",
  },
  annual: {
    reason: "optional", reasonHint: "A short note for your manager", fields: [handover, contact], halfDays: true, certificate: "none",
    goodToKnow: "Plan annual leave early, so your work can be covered. Say who covers it, so your manager knows.",
  },
  maternity: {
    reason: "optional", reasonHint: "Anything your manager should know", halfDays: false, certificate: "required",
    fields: [{ key: "eventDate", label: "Expected due date", required: true, type: "date" }, contact],
    goodToKnow: "Maternity leave needs a doctor's letter with the expected due date. HR will contact you about the rest.",
  },
  paternity: {
    reason: "optional", reasonHint: "Anything your manager should know", halfDays: false, certificate: "optional",
    fields: [{ key: "eventDate", label: "Child's date of birth, or the due date", required: true, type: "date" }, contact],
    goodToKnow: "A birth certificate or hospital letter helps, but you can add it later.",
  },
  bereavement: {
    reason: "optional", reasonHint: "Anything you want to share", halfDays: false, certificate: "none",
    fields: [{ key: "relation", label: "Relation to you", required: true, type: "relation" }],
    goodToKnow: "We are sorry for your loss. No document is needed.",
  },
  marriage: {
    reason: "optional", reasonHint: "Anything your manager should know", halfDays: false, certificate: "none",
    fields: [{ key: "eventDate", label: "Wedding date", required: true, type: "date" }, handover],
    goodToKnow: "Marriage leave is usually taken around the wedding date.",
  },
  compoff: {
    reason: "optional", reasonHint: "A short note for your manager", fields: [handover], halfDays: true, certificate: "none",
    goodToKnow: "Comp off days can only be used until their end date. The ones that end first are used first.",
  },
  unpaid: {
    reason: "required", reasonHint: "Why you need unpaid leave", fields: [handover, contact], halfDays: true, certificate: "none",
    goodToKnow: "Unpaid leave is cut from your pay for these days. Use it when your paid leave has run out.",
  },
  other: {
    reason: "optional", reasonHint: "A short note for your manager", fields: [handover], halfDays: true, certificate: "none",
    goodToKnow: "The person who approves it is told as soon as you submit.",
  },
}

export type CertificateNeed = "none" | "optional" | "required"
/** Whether this request needs a certificate. A request that needs one can still be sent without it and get it later. */
export function certificateNeed(kind: LeaveKind, days: number): CertificateNeed {
  const c = LEAVE_FORMS[kind].certificate
  if (c === "when-long") return days > 1 ? "required" : "optional"
  return c
}

export const CERTIFICATE_WORKING_DAYS = 3 // to add a missing certificate, counted from the request
export const MAX_CERTIFICATE_BYTES = 5 * 1024 * 1024
export const CERTIFICATE_ACCEPT = ".pdf,.jpg,.jpeg,.png"
export const CERTIFICATE_TYPES = ["application/pdf", "image/jpeg", "image/png"]

/** The day a missing certificate is due: the third working day after the request was made. */
export function certificateDue(ctx: DayContext, asked: Date): Date {
  let t = Date.UTC(asked.getUTCFullYear(), asked.getUTCMonth(), asked.getUTCDate())
  for (let n = 0; n < CERTIFICATE_WORKING_DAYS; ) {
    t += 86_400_000
    if (isWorkingDay(ctx, new Date(t))) n++
  }
  return new Date(t)
}

/**
 * Checks the extra fields. Returns the cleaned values or the first problem. `people`: the ids that may
 * cover the work, with their names; the name is kept, so the request still reads right later.
 */
export function readDetails(kind: LeaveKind, sent: Record<string, unknown>, people: Map<string, string>): { details: Details } | { problem: string } {
  const details: Details = {}
  for (const f of LEAVE_FORMS[kind].fields) {
    const raw = typeof sent[f.key] === "string" ? (sent[f.key] as string).trim() : ""
    if (!raw) {
      if (f.required) return { problem: `Enter the ${f.label.toLowerCase()}` }
      continue
    }
    if (f.type === "person") {
      const name = people.get(raw)
      if (!name) return { problem: "Choose who covers your work from the list" }
      details.handover = name
    } else if (f.type === "date") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || !new Date(`${raw}T00:00:00Z`).toJSON()?.startsWith(raw)) return { problem: `Enter a valid ${f.label.toLowerCase()}` }
      details[f.key] = raw
    } else if (f.type === "relation") {
      if (!(RELATIONS as readonly string[]).includes(raw)) return { problem: "Choose the relation from the list" }
      details.relation = raw
    } else {
      if (raw.length > 40 || !/^[+\d\s()-]{6,}$/.test(raw)) return { problem: "Enter the phone number with digits only, for example +91 98765 43210" }
      details[f.key] = raw
    }
  }
  return { details }
}

// Labels used when a stored detail is not in the type's current form, so a request keeps showing
// what it was saved with even after the leave type was renamed or re-coded (for example an old
// "Earned Leave" request that now reads as a plain type).
const DETAIL_LABEL: Record<DetailKey, string> = { handover: "Covers the work", contact: "Phone while you are away", relation: "Relation to you", eventDate: "Date" }
const DETAIL_ORDER: DetailKey[] = ["eventDate", "relation", "handover", "contact"]

/** The extra fields as lines for the person who approves, for example "Covers the work: Ravi Kumar". */
export function detailLines(kind: LeaveKind, d: Details | null | undefined): string[] {
  if (!d) return []
  // Prefer the labels of the current form, but print every stored detail so nothing saved is hidden.
  const formLabel = new Map(LEAVE_FORMS[kind].fields.map((f) => [f.key, f.key === "handover" ? "Covers the work" : f.label] as const))
  const out: string[] = []
  for (const key of DETAIL_ORDER) {
    const v = d[key]
    if (!v) continue
    const label = formLabel.get(key) ?? DETAIL_LABEL[key]
    out.push(`${label}: ${key === "eventDate" ? new Date(`${v}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : v}`)
  }
  return out
}

/* ---------------- Half days ---------------- */

export type Half = "first" | "second" // first half: the morning; second half: the afternoon
export type DayPart = "full" | Half
export const HALVES: Half[] = ["first", "second"]
export const PART_LABEL: Record<DayPart, string> = { full: "Full day", first: "First half", second: "Second half" }

export type Span = { fromDate: Date; toDate: Date; fromHalf?: string | null; toHalf?: string | null; isHalfDay?: boolean }

const asHalf = (v: string | null | undefined): Half | null => (v === "first" || v === "second" ? v : null)
const same = (a: Date, b: Date) => a.getTime() === b.getTime()

/**
 * Which part of a date a leave covers, or null when it does not cover the date. One day: the half
 * chosen. Longer leave: it can start in the second half and end after the first half. Old half-day
 * requests have only `isHalfDay`; they count as the first half.
 */
export function partOn(l: Span, day: Date): DayPart | null {
  if (day < l.fromDate || day > l.toDate) return null
  const from = asHalf(l.fromHalf)
  const to = asHalf(l.toHalf)
  if (same(l.fromDate, l.toDate)) return from ?? (l.isHalfDay ? "first" : "full")
  if (same(day, l.fromDate) && from === "second") return "second"
  if (same(day, l.toDate) && to === "first") return "first"
  return "full"
}

/** Whether two leaves share any time. Two halves of the same day do not. */
export function sharesTime(a: Span, b: Span): boolean {
  const from = Math.max(a.fromDate.getTime(), b.fromDate.getTime())
  const to = Math.min(a.toDate.getTime(), b.toDate.getTime())
  for (let t = from; t <= to; t += 86_400_000) {
    const [x, y] = [partOn(a, new Date(t)), partOn(b, new Date(t))]
    if (x && y && (x === "full" || y === "full" || x === y)) return true
  }
  return false
}

/**
 * Checks the halves for these dates. One day: its half, or none. Longer leave: the first day can be
 * the second half only, and the last day the first half only, so there is no gap in the middle.
 */
export function readHalves(from: Date, to: Date, fromHalf: string, toHalf: string): { fromHalf: Half | null; toHalf: Half | null } | { problem: string } {
  const f = fromHalf === "full" || !fromHalf ? null : asHalf(fromHalf)
  const t = toHalf === "full" || !toHalf ? null : asHalf(toHalf)
  if ((fromHalf && fromHalf !== "full" && !f) || (toHalf && toHalf !== "full" && !t)) return { problem: "Choose full day or a half from the list" }
  if (same(from, to)) return { fromHalf: f, toHalf: null }
  if (f === "first") return { problem: "Leave of more than one day can start in the second half only. Choose full day for the first day." }
  if (t === "second") return { problem: "Leave of more than one day can end after the first half only. Choose full day for the last day." }
  return { fromHalf: f, toHalf: t }
}

/** Days of leave: working days, minus half a day for each half that falls on a working day. */
export function leaveLength(ctx: DayContext, l: Span): number {
  let days = workingDays(ctx, l.fromDate, l.toDate)
  for (const d of [l.fromDate, ...(same(l.fromDate, l.toDate) ? [] : [l.toDate])]) {
    const part = partOn(l, d)
    if (part && part !== "full" && isWorkingDay(ctx, d)) days -= 0.5
  }
  return days
}

/** "from the second half", "until the first half", or "" for full days. Used next to the dates. */
export function halvesNote(l: Span): string {
  const f = asHalf(l.fromHalf)
  const t = asHalf(l.toHalf)
  if (same(l.fromDate, l.toDate)) return f ? PART_LABEL[f].toLowerCase() : l.isHalfDay ? "half day" : ""
  return [f && "from the second half", t && "until the first half"].filter(Boolean).join(", ")
}

/** The first working day after the leave: the day to be back at work. Null when none is near. */
export function backAt(ctx: DayContext, l: Span): Date | null {
  if (partOn(l, l.toDate) === "first") return l.toDate
  for (let t = l.toDate.getTime() + 86_400_000, n = 0; n < 60; t += 86_400_000, n++) if (isWorkingDay(ctx, new Date(t))) return new Date(t)
  return null
}
