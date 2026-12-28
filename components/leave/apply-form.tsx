"use client"

import { useMemo, useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import {
  AlertTriangle, ArrowRight, Briefcase, CalendarArrowDown, CalendarArrowUp, CalendarDays, Camera, Check, CheckCircle, FileUp, Lightbulb, MessageSquareText,
  Paperclip, PartyPopper, Phone, Save, Send, Upload, UserRoundCheck, Users, X,
} from "lucide-react"
import { Avatar } from "@/components/ui/avatar"
import { toneAt, TypeIcon } from "@/components/leave/leave-look"
import { useDisplay } from "@/components/display-provider"
import { RequiredMark } from "@/components/ui/required-mark"
import { contextFor, dayOff, type CalendarData } from "@/lib/calendar"
import { available as daysLeft, entitled, type BalanceNumbers } from "@/lib/leave-math"
import {
  backAt, CERTIFICATE_ACCEPT, certificateNeed, LEAVE_FORMS, leaveKind, leaveLength, MAX_CERTIFICATE_BYTES, partOn, PART_LABEL, RELATIONS, sharesTime, type DayPart,
} from "@/lib/leave-fields"
import { dayCount, lopFor } from "@/lib/loss-of-pay"
import { cn } from "@/lib/utils"
import { applyLeave, deleteLeaveDraft, saveLeaveDraft } from "@/server/actions/leave"
import type { Teammate } from "@/server/leave-apply"

type Type = { id: string; name: string; code: string; madeByApp: boolean; isPaid?: boolean; lopWhenShort?: boolean }
type Balance = BalanceNumbers & { leaveType: { id: string } }
export type ApplyHelp = { team: Teammate[]; approver: string; draft: (Record<string, string> & { savedAt: string }) | null }

type Props = {
  orgSlug: string
  types: Type[]
  balances: Balance[]
  calendar: CalendarData
  locationId: string | null
  help: ApplyHelp
  onDone: (message: string) => void
  onCancel: () => void
}

const field = "h-11 w-full rounded-xl border border-line bg-white px-3.5 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
const label = "mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-ink"
const day = (iso: string) => new Date(`${iso}T00:00:00Z`)
const EMPTY = { leaveTypeId: "", fromDate: "", toDate: "", fromHalf: "full", toHalf: "full", reason: "", handover: "", contact: "", relation: "", eventDate: "" }
type Form = typeof EMPTY

async function sendFile(orgSlug: string, id: string, file: File): Promise<{ ok: boolean; message?: string }> {
  const form = new FormData()
  form.set("orgSlug", orgSlug)
  form.set("file", file)
  try {
    return await (await fetch(`/api/leave-requests/${id}`, { method: "POST", body: form })).json()
  } catch {
    return { ok: false, message: "Could not reach the server." }
  }
}

/** Apply for leave. Each kind of leave asks for its own fields; see lib/leave-fields.ts. */
export function ApplyForm({ orgSlug, types, balances, calendar, locationId, help, onDone, onCancel }: Props) {
  const show = useDisplay()
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [f, setF] = useState<Form>(() => ({ ...EMPTY, leaveTypeId: types[0]?.id ?? "", ...(help.draft ?? {}) }))
  const [file, setFile] = useState<File | null>(null)
  const [over, setOver] = useState(false)
  const browse = useRef<HTMLInputElement>(null)
  const camera = useRef<HTMLInputElement>(null)
  const set = (k: keyof Form) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }))

  const type = types.find((t) => t.id === f.leaveTypeId) ?? types[0]
  const kind = type ? leaveKind(type) : "other"
  const form = LEAVE_FORMS[kind]
  const balance = balances.find((b) => b.leaveType.id === type?.id)
  const left = balance ? daysLeft(balance) : 0
  const ctx = useMemo(() => contextFor(calendar, locationId), [calendar, locationId])

  const oneDay = !!f.fromDate && f.fromDate === f.toDate
  const valid = !!f.fromDate && !!f.toDate && f.toDate >= f.fromDate && Date.parse(f.toDate) - Date.parse(f.fromDate) <= 366 * 86400000
  const span = valid
    ? {
        fromDate: day(f.fromDate), toDate: day(f.toDate),
        fromHalf: form.halfDays && f.fromHalf !== "full" && (oneDay || f.fromHalf === "second") ? f.fromHalf : null,
        toHalf: form.halfDays && !oneDay && f.toHalf === "first" ? "first" : null,
      }
    : null
  const days = span ? leaveLength(ctx, span) : 0
  // Unpaid leave has no limit. Paid leave that allows it books the days beyond the balance as loss of pay.
  const noLimit = type?.isPaid === false
  const lop = type ? lopFor({ isPaid: type.isPaid ?? true, lopWhenShort: type.lopWhenShort ?? false }, days, left) : 0
  const blocked = !noLimit && days - lop > left
  const need = certificateNeed(kind, days || 1)
  const back = span && backAt(ctx, span)
  const holidays = span ? names(ctx, span.fromDate, span.toDate) : []
  const nextHoliday = calendar.holidays.filter((h) => (!h.locationId || h.locationId === locationId) && h.date >= (f.toDate || new Date().toISOString().slice(0, 10))).sort((a, b) => a.date.localeCompare(b.date))[0]
  const away = span ? help.team.map((t) => ({ ...t, off: t.away.some((a) => sharesTime({ ...a, fromDate: day(a.from), toDate: day(a.to) }, span)) })) : []
  const shownTeam = [...away].sort((a, b) => Number(b.off) - Number(a.off)).slice(0, 6)

  const short = { weekday: "short", day: "numeric", month: "short" } as const
  const partOf = (iso: string) => (span ? partOn(span, day(iso)) : "full") as DayPart
  const pick = (picked: File | undefined) => {
    setError(null)
    if (!picked) return
    if (picked.size > MAX_CERTIFICATE_BYTES) return setError("The file is larger than 5 MB")
    if (!/\.(pdf|jpe?g|png)$/i.test(picked.name)) return setError("Choose a PDF, JPG or PNG file")
    setFile(picked)
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    start(async () => {
      const r = await applyLeave({
        orgSlug, leaveTypeId: f.leaveTypeId, fromDate: f.fromDate, toDate: f.toDate, fromHalf: span?.fromHalf ?? "full", toHalf: span?.toHalf ?? "full", reason: f.reason,
        details: { handover: f.handover, contact: f.contact, relation: f.relation, eventDate: f.eventDate },
      })
      if (!r.ok || !r.id) return setError(r.message ?? "The request could not be sent")
      let text = r.approved
        ? `Leave of ${r.days} ${r.days === 1 ? "day" : "days"} approved. You have no approver, so it needs nobody's approval.`
        : `Leave applied for ${r.days} ${r.days === 1 ? "day" : "days"}. ${help.approver === "HR" ? "HR was" : `${help.approver} was`} told.`
      if (r.lopDays) text += ` ${dayCount(r.lopDays)} of it is loss of pay.`
      if (file) {
        const sent = await sendFile(orgSlug, r.id, file)
        text += sent.ok ? " The certificate is attached." : ` But the file was not saved: ${sent.message ?? ""} Add it from My requests.`
      } else if (need === "required") text += " Add the certificate from My requests within 3 working days."
      setF({ ...EMPTY, leaveTypeId: f.leaveTypeId })
      setFile(null)
      router.refresh()
      onDone(text)
    })
  }
  const draft = () =>
    start(async () => {
      const r = await saveLeaveDraft(orgSlug, f)
      setError(r.ok ? null : (r.message ?? "Not saved"))
      setNote(r.ok ? (r.message ?? "Draft saved") : null)
    })

  const typeIndex = (id: string | undefined) => balances.findIndex((b) => b.leaveType.id === id)
  const tone = toneAt(typeIndex(type?.id))
  const after = Math.max(0, left - (days - lop))
  const fromParts: DayPart[] = oneDay ? ["full", "first", "second"] : ["full", "second"]
  const fromValue = oneDay ? f.fromHalf : f.fromHalf === "first" ? "full" : f.fromHalf
  const PART_WORD: Record<string, string> = oneDay
    ? { full: "Full day", first: "First half", second: "Second half" }
    : { full: "Full day", second: "From 2nd half" }
  const awayCount = away.filter((t) => t.off).length
  let step = 0
  const nextStep = () => ++step

  return (
    <form onSubmit={submit} className="grid grid-cols-1 items-start gap-5 xl:grid-cols-3">
      <div className="space-y-4 xl:col-span-2">
        <p className="text-xs text-muted">Fields marked <span className="text-red-600">*</span> are required.</p>
        {help.draft && (
          <p className="flex flex-wrap items-center gap-2 rounded-2xl border border-brand-light/50 bg-brand-tint/60 px-4 py-3 text-sm text-brand-dark">
            <Save className="h-4 w-4" aria-hidden />
            Draft from {show.at(help.draft.savedAt)}.
            <button type="button" disabled={pending} onClick={() => start(async () => { await deleteLeaveDraft(orgSlug); setF({ ...EMPTY, leaveTypeId: types[0]?.id ?? "" }); router.refresh() })} className="font-semibold underline underline-offset-2">
              Delete draft
            </button>
          </p>
        )}

        {/* 1. Leave type */}
        <Step n={nextStep()} title="What kind of leave?" tag={<span className="-ml-2"><RequiredMark /></span>} hint="Pick a type. The bar shows how much of it is left.">
          <fieldset>
            <legend className="sr-only">Leave type</legend>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 3xl:grid-cols-4">
              {types.map((t) => {
                const b = balances.find((x) => x.leaveType.id === t.id)
                const total = b ? entitled(b) : 0
                const avail = b ? daysLeft(b) : 0
                const unpaid = t.isPaid === false
                const on = t.id === type?.id
                const tn = toneAt(typeIndex(t.id))
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setF((p) => ({ ...p, leaveTypeId: t.id }))}
                    style={on ? { borderColor: tn.bar, background: tn.soft } : undefined}
                    className={cn("relative flex items-start gap-3 rounded-xl border-2 p-3 text-left transition", on ? "shadow-sm" : "border-line bg-white hover:border-brand-light hover:bg-page/40")}
                  >
                    <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl" style={{ background: on ? "#fff" : tn.soft, color: tn.ink }} aria-hidden>
                      <TypeIcon code={t.code} name={t.name} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate pr-5 text-sm font-semibold text-ink">{t.name}</span>
                      {unpaid ? (
                        <span className="mt-0.5 block text-xs text-muted">No limit · loss of pay</span>
                      ) : (
                        <span className="mt-0.5 block text-xs text-muted"><span className="font-semibold tabular-nums text-ink">{avail}</span> of {total} left</span>
                      )}
                      <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-white ring-1 ring-inset ring-line" aria-hidden>
                        <span className="block h-full rounded-full" style={{ background: unpaid ? "#f5b544" : tn.bar, width: `${unpaid ? 100 : total > 0 ? Math.max(0, Math.min(1, avail / total)) * 100 : 0}%` }} />
                      </span>
                    </span>
                    <span
                      className={cn("absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-full border-2 transition", on ? "border-transparent text-white" : "border-line bg-white")}
                      style={on ? { background: tn.bar } : undefined}
                      aria-hidden
                    >
                      {on && <Check className="h-3 w-3" strokeWidth={3} />}
                    </span>
                  </button>
                )
              })}
            </div>
          </fieldset>
        </Step>

        {/* 2. Dates */}
        <Step n={nextStep()} title="When are you away?" hint="Weekends and holidays are not counted.">
          <fieldset>
            <legend className="sr-only">Dates</legend>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_auto_1fr] sm:items-start">
              <div className="space-y-2">
                <label htmlFor="leave-from" className="flex items-center gap-1.5 text-sm font-semibold text-ink"><CalendarArrowUp className="h-4 w-4 text-brand" aria-hidden /> First day<RequiredMark /></label>
                <input id="leave-from" type="date" required value={f.fromDate} onChange={(e) => setF((p) => ({ ...p, fromDate: e.target.value, toDate: p.toDate && p.toDate >= e.target.value ? p.toDate : e.target.value }))} className={field} />
                {form.halfDays && (
                  <Segments
                    label="Part of the first day"
                    value={fromValue}
                    options={fromParts.map((p) => ({ value: p, label: PART_WORD[p] }))}
                    onChange={(v) => setF((p) => ({ ...p, fromHalf: v }))}
                  />
                )}
              </div>
              <span className="hidden h-11 items-center pt-7 text-gray-300 sm:flex" aria-hidden><ArrowRight className="h-5 w-5" /></span>
              <div className="space-y-2">
                <label htmlFor="leave-to" className="flex items-center gap-1.5 text-sm font-semibold text-ink"><CalendarArrowDown className="h-4 w-4 text-brand" aria-hidden /> Last day<RequiredMark /></label>
                <input id="leave-to" type="date" required min={f.fromDate} value={f.toDate} onChange={set("toDate")} className={field} />
                {form.halfDays && !oneDay && (
                  <Segments
                    label="Part of the last day"
                    value={f.toHalf === "first" ? "first" : "full"}
                    options={[{ value: "full", label: "Full day" }, { value: "first", label: "Till 1st half" }]}
                    onChange={(v) => setF((p) => ({ ...p, toHalf: v }))}
                  />
                )}
              </div>
            </div>

            {span ? (
              <div className="mt-4 flex flex-col gap-3 rounded-xl p-3.5 sm:flex-row sm:items-center" style={{ background: tone.soft }}>
                <span className="flex items-baseline gap-1.5">
                  <span className="text-3xl font-semibold leading-none tabular-nums text-ink">{days}</span>
                  <span className="text-sm font-medium" style={{ color: tone.ink }}>working {days === 1 ? "day" : "days"}</span>
                </span>
                <span className="hidden h-8 w-px bg-ink/10 sm:block" aria-hidden />
                <ul className="flex flex-wrap gap-1.5 text-xs">
                  <li className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 font-medium text-ink ring-1 ring-inset ring-line">
                    <CalendarDays className="h-3.5 w-3.5 text-muted" aria-hidden />
                    {show.day(f.fromDate, short)}{PART_LABEL[partOf(f.fromDate)] !== "Full day" && `, ${PART_LABEL[partOf(f.fromDate)].toLowerCase()}`}
                    {!oneDay && <> – {show.day(f.toDate, short)}{PART_LABEL[partOf(f.toDate)] !== "Full day" && `, ${PART_LABEL[partOf(f.toDate)].toLowerCase()}`}</>}
                  </li>
                  {back && (
                    <li className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 font-medium text-ink ring-1 ring-inset ring-line">
                      <Briefcase className="h-3.5 w-3.5 text-muted" aria-hidden />
                      Back {show.day(back, short)}{span.toHalf || (oneDay && span.fromHalf === "first") ? ", 2nd half" : ""}
                    </li>
                  )}
                  {holidays.length > 0 && (
                    <li className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 font-medium text-ink ring-1 ring-inset ring-line">
                      <PartyPopper className="h-3.5 w-3.5 text-muted" aria-hidden />
                      Not counted: {holidays.join(", ")}
                    </li>
                  )}
                </ul>
              </div>
            ) : (
              <p className="mt-4 flex items-center gap-2 rounded-xl border border-dashed border-line px-3.5 py-3 text-sm text-muted">
                <CalendarDays className="h-4 w-4" aria-hidden /> Pick the first and last day to count your leave.
              </p>
            )}
          </fieldset>
        </Step>

        {/* 3. Details */}
        <Step n={nextStep()} title="A few details" hint={form.reason === "required" ? "The reason is needed for this type." : "All optional. They help your manager."}>
          <div className="space-y-4">
            {form.fields.length > 0 && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {form.fields.map((x) => (
                  <div key={x.key}>
                    <label htmlFor={`leave-${x.key}`} className={label}>
                      {x.type === "person" ? <UserRoundCheck className="h-4 w-4 text-brand" aria-hidden /> : x.type === "relation" ? <Users className="h-4 w-4 text-brand" aria-hidden /> : x.type === "date" ? <CalendarDays className="h-4 w-4 text-brand" aria-hidden /> : <Phone className="h-4 w-4 text-brand" aria-hidden />}
                      <span>{x.label}{x.required && <RequiredMark />}</span>
                      {!x.required && <span className="font-normal text-muted">(optional)</span>}
                    </label>
                    {x.type === "person" ? (
                      <select id={`leave-${x.key}`} value={f.handover} onChange={set("handover")} className={field}>
                        <option value="">Nobody chosen</option>
                        {help.team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                      </select>
                    ) : x.type === "relation" ? (
                      <select id={`leave-${x.key}`} required value={f.relation} onChange={set("relation")} className={field}>
                        <option value="">Choose</option>
                        {RELATIONS.map((r) => <option key={r}>{r}</option>)}
                      </select>
                    ) : x.type === "date" ? (
                      <input id={`leave-${x.key}`} type="date" required={x.required} value={f.eventDate} onChange={set("eventDate")} className={field} />
                    ) : (
                      <input id={`leave-${x.key}`} type="tel" maxLength={40} value={f.contact} onChange={set("contact")} placeholder="+91 98765 43210" className={field} />
                    )}
                    {x.hint && <p className="mt-1.5 text-xs text-muted">{x.hint}</p>}
                  </div>
                ))}
              </div>
            )}
            <div>
              <label htmlFor="leave-reason" className={label}>
                <MessageSquareText className="h-4 w-4 text-brand" aria-hidden /> <span>Reason{form.reason === "required" && <RequiredMark />}</span>
                {form.reason !== "required" && <span className="font-normal text-muted">(optional)</span>}
              </label>
              <div className="relative">
                <textarea
                  id="leave-reason" rows={3} maxLength={500} required={form.reason === "required"} value={f.reason} onChange={set("reason")} placeholder={form.reasonHint}
                  className="w-full resize-none rounded-xl border border-line bg-white px-3.5 py-3 pb-7 text-sm text-ink placeholder:text-gray-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
                />
                <span className="pointer-events-none absolute bottom-2.5 right-3 text-[11px] tabular-nums text-muted" aria-hidden>{f.reason.length}/500</span>
              </div>
            </div>
          </div>
        </Step>

        {/* 4. Certificate, only for the kinds that ask for one */}
        {need !== "none" && (
          <Step
            n={nextStep()}
            title={kind === "sick" ? "Medical certificate" : "Certificate or letter"}
            hint={need === "required" ? (kind === "sick" ? "Needed because this is sick leave of more than one day." : `Needed for ${type?.name.toLowerCase()}.`) : "Not needed, but it helps."}
            tag={<span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", need === "required" ? "bg-amber-100 text-amber-900" : "bg-page text-muted")}>{need === "required" ? "Required" : "Optional"}</span>}
          >
            {file ? (
              <p className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 text-sm">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-emerald-700 ring-1 ring-emerald-200" aria-hidden><Paperclip className="h-4 w-4" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-ink">{file.name}</span>
                  <span className="text-xs text-muted">{Math.max(1, Math.round(file.size / 1024))} KB · ready to send</span>
                </span>
                <button type="button" onClick={() => setFile(null)} aria-label="Remove the file" className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-white hover:text-red-700"><X className="h-4 w-4" /></button>
              </p>
            ) : (
              <div
                onDragOver={(e) => { e.preventDefault(); setOver(true) }}
                onDragLeave={() => setOver(false)}
                onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files[0]) }}
                className={cn("flex flex-col items-center rounded-xl border-2 border-dashed px-4 py-7 text-center transition-colors", over ? "border-brand bg-brand-tint/50" : "border-brand-light/60 bg-brand-tint/20")}
              >
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-brand shadow-sm" aria-hidden><FileUp className="h-6 w-6" /></span>
                <p className="mt-3 text-sm font-semibold text-ink">Drag your certificate here</p>
                <p className="mt-0.5 text-xs text-muted">PDF, JPG or PNG · up to 5 MB · a clear phone photo works</p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <button type="button" onClick={() => browse.current?.click()} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand px-3.5 text-sm font-semibold text-white hover:bg-brand-dark"><Upload className="h-4 w-4" aria-hidden /> Browse files</button>
                  <button type="button" onClick={() => camera.current?.click()} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white px-3.5 text-sm font-semibold text-brand ring-1 ring-brand-light/60 hover:bg-brand-tint"><Camera className="h-4 w-4" aria-hidden /> Take a photo</button>
                </div>
                <input ref={browse} type="file" accept={CERTIFICATE_ACCEPT} hidden onChange={(e) => pick(e.target.files?.[0])} />
                <input ref={camera} type="file" accept="image/jpeg,image/png" capture="environment" hidden onChange={(e) => pick(e.target.files?.[0])} />
              </div>
            )}
            <p className="mt-2 text-xs text-muted">You can also add it later from My requests.</p>
          </Step>
        )}

        {/* Actions */}
        <div className="rounded-2xl border border-brand-light/40 bg-white p-3 sm:p-4">
          {error && <p role="alert" className="mb-3 flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-700"><AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden />{error}</p>}
          {note && !error && <p role="status" className="mb-3 flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800"><CheckCircle className="h-4 w-4" aria-hidden />{note}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" disabled={pending || days === 0 || blocked} className="inline-flex h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-brand px-5 text-sm font-semibold text-white shadow-sm shadow-brand/30 transition hover:bg-brand-dark disabled:opacity-50 sm:flex-none">
              <Send className="h-4 w-4" aria-hidden />
              {pending ? "Sending…" : days ? `Send request · ${days} ${days === 1 ? "day" : "days"}` : "Send request"}
            </button>
            <button type="button" disabled={pending} onClick={draft} className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-brand-tint px-4 text-sm font-semibold text-brand ring-1 ring-brand-light/60 hover:bg-brand-light/30 disabled:opacity-50">
              <Save className="h-4 w-4" aria-hidden /> Save draft
            </button>
            <button type="button" onClick={onCancel} className="h-11 rounded-xl px-4 text-sm font-semibold text-muted hover:bg-page hover:text-ink">Cancel</button>
            {days === 0 && <span className="ml-auto hidden text-xs text-muted sm:block">Pick your dates to send</span>}
          </div>
        </div>
      </div>

      <aside className="space-y-4">
        <section aria-label="Request summary" className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-ink via-[#123446] to-brand p-5 text-white shadow-lg shadow-ink/10 sm:p-6">
          <span className="pointer-events-none absolute -right-10 -top-12 h-40 w-40 rounded-full bg-white/5" aria-hidden />
          <div className="relative flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15" aria-hidden>
              {type && <TypeIcon code={type.code} name={type.name} />}
            </span>
            <div className="min-w-0">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-brand-light">Your request</h2>
              <p className="truncate text-sm font-semibold">{type?.name}</p>
            </div>
          </div>
          <p className="relative mt-4 flex items-baseline gap-2">
            <span className="text-4xl font-semibold leading-none tabular-nums">{days || "0"}</span>
            <span className="text-sm text-white/70">{days === 1 ? "day" : "days"} of leave</span>
          </p>

          {!noLimit && (
            <div className="relative mt-4">
              {/* What is left now, and how much of it this request takes */}
              <div className="flex h-2.5 overflow-hidden rounded-full bg-white/10" aria-hidden>
                <span className="h-full" style={{ width: `${left > 0 ? (Math.min(after, left) / Math.max(left, 1)) * 100 : 0}%`, background: tone.bar === "#0a2735" ? "#9db8e0" : tone.bar }} />
                <span className="h-full bg-[repeating-linear-gradient(135deg,rgba(255,255,255,.55)_0_4px,rgba(255,255,255,.25)_4px_8px)]" style={{ width: `${left > 0 ? (Math.min(days - lop, left) / left) * 100 : 0}%` }} />
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                <div className="rounded-xl bg-white/10 px-3 py-2">
                  <p className="text-xs text-white/60">Balance now</p>
                  <p className="font-semibold tabular-nums">{left} days</p>
                </div>
                <div className={cn("rounded-xl px-3 py-2", blocked ? "bg-red-500/25" : "bg-white/10")}>
                  <p className="text-xs text-white/60">After this</p>
                  <p className={cn("font-semibold tabular-nums", blocked && "text-red-200")}>{days ? `${after} days` : "—"}</p>
                </div>
              </div>
            </div>
          )}

          <dl className="relative mt-4 space-y-2.5 border-t border-white/10 pt-4 text-sm">
            {noLimit && <Row label="Balance" value="No limit" />}
            {(lop > 0 || (noLimit && days > 0)) && <Row label="Loss of pay" value={dayCount(noLimit ? days : lop)} warn />}
            <Row label="Approver" value={help.approver} />
            {need !== "none" && <Row label="Certificate" value={file ? "Added" : need === "required" ? "Missing" : "Not added"} warn={!file && need === "required"} />}
          </dl>
          {blocked && <p className="relative mt-3 flex items-start gap-2 rounded-lg bg-red-500/20 px-3 py-2 text-sm"><AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden />Not enough days left. Pick fewer days or another leave type.</p>}
          {lop > 0 && <p className="relative mt-3 rounded-lg bg-amber-400/20 px-3 py-2 text-sm">{dayCount(lop)} {lop === 1 || lop === 0.5 ? "is" : "are"} beyond your balance, so {lop === 1 || lop === 0.5 ? "it is" : "they are"} loss of pay: cut from your salary.</p>}
          {noLimit && days > 0 && <p className="relative mt-3 rounded-lg bg-amber-400/20 px-3 py-2 text-sm">This leave is unpaid: these days are cut from your salary.</p>}
        </section>

        <section aria-label="Your team those days" className="overflow-hidden rounded-2xl border border-brand-light/40 bg-white">
          <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-3.5">
            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-tint text-brand" aria-hidden><Users className="h-4 w-4" /></span>
              Your team those days
            </h2>
            {span && shownTeam.length > 0 && (
              <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", awayCount ? "bg-amber-100 text-amber-900" : "bg-emerald-50 text-emerald-800")}>{awayCount ? `${awayCount} away` : "All in"}</span>
            )}
          </div>
          <div className="px-5 py-4">
            {!span ? (
              <p className="text-sm text-muted">Pick your dates to see who else is away.</p>
            ) : shownTeam.length === 0 ? (
              <p className="text-sm text-muted">Nobody else is in your team.</p>
            ) : (
              <ul className="space-y-2.5 text-sm">
                {shownTeam.map((t) => (
                  <li key={t.id} className="flex items-center gap-3">
                    <Avatar name={t.name} className="h-8 w-8 text-[11px]" />
                    <span className="min-w-0 flex-1 truncate font-medium text-ink">{t.name}</span>
                    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold", t.off ? "bg-amber-100 text-amber-900" : "bg-emerald-50 text-emerald-800")}>
                      <span className={cn("h-1.5 w-1.5 rounded-full", t.off ? "bg-amber-500" : "bg-emerald-500")} aria-hidden />
                      {t.off ? "On leave" : "Available"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {nextHoliday && (
              <p className="mt-4 flex items-center gap-2 rounded-xl bg-page px-3 py-2 text-xs text-muted">
                <PartyPopper className="h-3.5 w-3.5 text-brand" aria-hidden />
                Next holiday: <strong className="text-ink">{nextHoliday.name}</strong>, {show.day(nextHoliday.date, short)}
              </p>
            )}
          </div>
        </section>

        <section aria-label="Good to know" className="rounded-2xl border border-brand-light/40 bg-brand-tint/40 p-5">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink"><Lightbulb className="h-4 w-4 text-brand" aria-hidden /> Good to know</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink/80">{form.goodToKnow}</p>
        </section>
      </aside>
    </form>
  )
}

/** One numbered part of the form, as its own card. */
function Step({ n, title, hint, tag, children }: { n: number; title: string; hint?: string; tag?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-brand-light/40 bg-white p-4 sm:p-5">
      <header className="mb-4 flex items-start gap-3">
        <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-ink text-sm font-semibold text-white" aria-hidden>{n}</span>
        <div className="min-w-0 flex-1">
          <h3 className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-ink">{title}{tag}</h3>
          {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
        </div>
      </header>
      {children}
    </section>
  )
}

/** A small row of choices, one picked. */
function Segments({ label, value, options, onChange }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1 rounded-xl bg-page p-1">
      {options.map((o) => {
        const on = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={cn("h-9 flex-1 whitespace-nowrap rounded-lg px-2 text-xs font-semibold transition", on ? "bg-white text-ink shadow-sm ring-1 ring-line" : "text-muted hover:text-ink")}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

function Row({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-white/60">{label}</dt>
      <dd className={cn("font-semibold tabular-nums", warn && "text-amber-300")}>{value}</dd>
    </div>
  )
}

function names(ctx: ReturnType<typeof contextFor>, from: Date, to: Date): string[] {
  const out: string[] = []
  for (let t = from.getTime(); t <= to.getTime(); t += 86400000) {
    const off = dayOff(ctx, new Date(t))
    if (off?.kind === "holiday") out.push(off.name)
  }
  return out
}
