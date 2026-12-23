"use client"

import { useMemo, useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { AlertTriangle, Camera, CheckCircle, FileUp, Info, Paperclip, X } from "lucide-react"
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

const field = "h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
const label = "mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted"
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

  return (
    <form onSubmit={submit} className="grid grid-cols-1 items-start gap-5 xl:grid-cols-3">
      <div className="space-y-6 rounded-xl border border-line bg-white p-5 sm:p-6 xl:col-span-2">
        <p className="text-xs text-muted">Fields marked <span className="text-red-600">*</span> are required.</p>
        {help.draft && (
          <p className="flex flex-wrap items-center gap-2 rounded-lg bg-brand-tint px-3 py-2 text-sm text-brand-dark">
            Draft from {show.at(help.draft.savedAt)}.
            <button type="button" disabled={pending} onClick={() => start(async () => { await deleteLeaveDraft(orgSlug); setF({ ...EMPTY, leaveTypeId: types[0]?.id ?? "" }); router.refresh() })} className="font-semibold underline underline-offset-2">
              Delete draft
            </button>
          </p>
        )}

        <fieldset>
          <legend className={label}>Leave type<RequiredMark /></legend>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {types.map((t) => {
              const b = balances.find((x) => x.leaveType.id === t.id)
              const total = b ? entitled(b) : 0
              const avail = b ? daysLeft(b) : 0
              const unpaid = t.isPaid === false
              const on = t.id === type?.id
              return (
                <button key={t.id} type="button" aria-pressed={on} onClick={() => setF((p) => ({ ...p, leaveTypeId: t.id }))}
                  className={cn("rounded-xl border p-3 text-left transition-colors", on ? "border-brand bg-brand-tint ring-2 ring-brand/20" : "border-line bg-white hover:border-brand/40")}>
                  <span className="flex items-center justify-between gap-2">
                    <span className={cn("truncate text-sm font-semibold", on ? "text-brand" : "text-ink")}>{t.name}</span>
                    {on && <CheckCircle className="h-4 w-4 flex-shrink-0 text-brand" aria-hidden />}
                  </span>
                  {unpaid ? (
                    <span className="mt-0.5 block text-xs text-muted">Loss of pay, no limit</span>
                  ) : (
                    <span className="mt-0.5 block text-xs text-muted"><span className="font-semibold text-ink tabular-nums">{avail}</span> of {total} days left</span>
                  )}
                  <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-page" aria-hidden>
                    <span className={cn("block h-full rounded-full", unpaid ? "bg-amber-400" : "bg-brand")} style={{ width: `${unpaid ? 100 : total > 0 ? Math.max(0, Math.min(1, avail / total)) * 100 : 0}%` }} />
                  </span>
                </button>
              )
            })}
          </div>
        </fieldset>

        <fieldset>
          <legend className={label}>Dates</legend>
          <div className="grid grid-cols-1 gap-4 rounded-xl border border-line p-4 sm:grid-cols-2">
            <div className="space-y-2">
              <label htmlFor="leave-from" className="block text-sm font-semibold text-ink">From<RequiredMark /></label>
              <input id="leave-from" type="date" required value={f.fromDate} onChange={(e) => setF((p) => ({ ...p, fromDate: e.target.value, toDate: p.toDate && p.toDate >= e.target.value ? p.toDate : e.target.value }))} className={field} />
              {form.halfDays && (
                <select aria-label="Part of the first day" value={oneDay ? f.fromHalf : f.fromHalf === "first" ? "full" : f.fromHalf} onChange={set("fromHalf")} className={field}>
                  <option value="full">Full day</option>
                  {oneDay && <option value="first">First half</option>}
                  <option value="second">Second half</option>
                </select>
              )}
            </div>
            <div className="space-y-2">
              <label htmlFor="leave-to" className="block text-sm font-semibold text-ink">To<RequiredMark /></label>
              <input id="leave-to" type="date" required min={f.fromDate} value={f.toDate} onChange={set("toDate")} className={field} />
              {form.halfDays && !oneDay && (
                <select aria-label="Part of the last day" value={f.toHalf === "first" ? "first" : "full"} onChange={set("toHalf")} className={field}>
                  <option value="full">Full day</option>
                  <option value="first">First half</option>
                </select>
              )}
            </div>
            {span && (
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line pt-3 text-sm text-muted sm:col-span-2">
                <strong className="text-ink">{days} working {days === 1 ? "day" : "days"} of leave</strong>
                <span aria-hidden>|</span>
                <span>{show.day(f.fromDate, short)} · {PART_LABEL[partOf(f.fromDate)].toLowerCase()}{!oneDay && <> / {show.day(f.toDate, short)} · {PART_LABEL[partOf(f.toDate)].toLowerCase()}</>}</span>
                {back && <><span aria-hidden>|</span><span>Back at work {show.day(back, short)}{span.toHalf || (oneDay && span.fromHalf === "first") ? ", second half" : ""}</span></>}
              </p>
            )}
            {holidays.length > 0 && <p className="text-xs text-muted sm:col-span-2">Not counted: {holidays.join(", ")}.</p>}
          </div>
        </fieldset>

        {form.fields.length > 0 && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {form.fields.map((x) => (
              <div key={x.key}>
                <label htmlFor={`leave-${x.key}`} className={label}>{x.label}{x.required ? <RequiredMark /> : <> <span className="font-normal normal-case tracking-normal">(optional)</span></>}</label>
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
                {x.hint && <p className="mt-1 text-xs text-muted">{x.hint}</p>}
              </div>
            ))}
          </div>
        )}

        <div>
          <label htmlFor="leave-reason" className={label}>Reason{form.reason === "required" ? <RequiredMark /> : <> <span className="font-normal normal-case tracking-normal">(optional)</span></>}</label>
          <textarea id="leave-reason" rows={3} maxLength={500} required={form.reason === "required"} value={f.reason} onChange={set("reason")} placeholder={form.reasonHint}
            className="w-full resize-none rounded-lg border border-gray-300 px-3 py-2.5 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20" />
        </div>

        {need !== "none" && (
          <div>
            <p className={cn(label, "flex items-center gap-2")}>
              {kind === "sick" ? "Medical certificate" : "Certificate or letter"}
              <span className={cn("rounded px-1.5 py-0.5 text-[10px]", need === "required" ? "bg-amber-100 text-amber-900" : "bg-page text-muted")}>{need === "required" ? "Required" : "Optional"}</span>
            </p>
            {file ? (
              <p className="flex items-center gap-3 rounded-xl border border-line bg-page/60 px-4 py-3 text-sm">
                <Paperclip className="h-4 w-4 text-brand" aria-hidden />
                <span className="min-w-0 flex-1 truncate font-semibold text-ink">{file.name}</span>
                <span className="text-xs text-muted">{Math.max(1, Math.round(file.size / 1024))} KB</span>
                <button type="button" onClick={() => setFile(null)} aria-label="Remove the file" className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-white"><X className="h-4 w-4" /></button>
              </p>
            ) : (
              <div
                onDragOver={(e) => { e.preventDefault(); setOver(true) }}
                onDragLeave={() => setOver(false)}
                onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files[0]) }}
                className={cn("flex flex-col items-center rounded-xl border-2 border-dashed px-4 py-6 text-center", over ? "border-brand bg-brand-tint/40" : "border-gray-300")}
              >
                <FileUp className="h-7 w-7 text-brand" aria-hidden />
                <p className="mt-2 text-sm font-semibold text-ink">Drag your certificate here</p>
                <p className="text-xs text-muted">PDF, JPG or PNG · up to 5 MB · a clear photo from your phone works</p>
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  <button type="button" onClick={() => browse.current?.click()} className="h-9 rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold text-ink hover:bg-page">Browse files</button>
                  <button type="button" onClick={() => camera.current?.click()} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold text-ink hover:bg-page"><Camera className="h-4 w-4" aria-hidden /> Take a photo</button>
                </div>
                <input ref={browse} type="file" accept={CERTIFICATE_ACCEPT} hidden onChange={(e) => pick(e.target.files?.[0])} />
                <input ref={camera} type="file" accept="image/jpeg,image/png" capture="environment" hidden onChange={(e) => pick(e.target.files?.[0])} />
              </div>
            )}
            <p className="mt-1.5 text-xs text-muted">
              {need === "required" ? (kind === "sick" ? "Needed because this is sick leave of more than one day." : `Needed for ${type?.name.toLowerCase()}.`) : "Not needed, but it helps."} You can also add it later from My requests.
            </p>
          </div>
        )}

        {error && <p role="alert" className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-700"><AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden />{error}</p>}
        {note && !error && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800">{note}</p>}
        <div className="flex flex-wrap gap-2 border-t border-line pt-5">
          <button type="submit" disabled={pending || days === 0 || blocked} className="h-11 rounded-lg bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50">{pending ? "Sending…" : "Submit request"}</button>
          <button type="button" disabled={pending} onClick={draft} className="h-11 rounded-lg border border-gray-300 px-4 text-sm font-semibold text-ink hover:bg-page disabled:opacity-50">Save as draft</button>
          <button type="button" onClick={onCancel} className="h-11 rounded-lg px-4 text-sm font-semibold text-muted hover:bg-page hover:text-ink">Cancel</button>
        </div>
      </div>

      <aside className="space-y-4">
        <section aria-label="Request summary" className="rounded-xl bg-ink p-5 text-white sm:p-6">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-white/60">Request summary</h2>
          <p className="mt-2 text-2xl font-semibold">{days || "—"} {days === 1 ? "day" : "days"} <span className="text-base font-normal text-white/70">{type?.name.toLowerCase()}</span></p>
          <dl className="mt-4 space-y-2.5 text-sm">
            {noLimit ? (
              <Row label="Balance" value="No limit" />
            ) : (
              <>
                <Row label="Balance now" value={`${left} days`} />
                <Row label="Balance after" value={days ? `${Math.max(0, left - (days - lop))} days` : "—"} warn={blocked} />
              </>
            )}
            {(lop > 0 || (noLimit && days > 0)) && <Row label="Loss of pay" value={dayCount(noLimit ? days : lop)} warn />}
            <Row label="Approver" value={help.approver} />
            {need !== "none" && <Row label="Certificate" value={file ? "Added" : need === "required" ? "Missing" : "Not added"} warn={!file && need === "required"} />}
          </dl>
          {blocked && <p className="mt-3 rounded-lg bg-red-500/20 px-3 py-2 text-sm">Not enough days left. Pick fewer days or another leave type.</p>}
          {lop > 0 && <p className="mt-3 rounded-lg bg-amber-400/20 px-3 py-2 text-sm">{dayCount(lop)} {lop === 1 || lop === 0.5 ? "is" : "are"} beyond your balance, so {lop === 1 || lop === 0.5 ? "it is" : "they are"} loss of pay: cut from your salary.</p>}
          {noLimit && days > 0 && <p className="mt-3 rounded-lg bg-amber-400/20 px-3 py-2 text-sm">This leave is unpaid: these days are cut from your salary.</p>}
        </section>

        <section aria-label="Your team those days" className="rounded-xl border border-line bg-white p-5">
          <h2 className="text-[15px] font-semibold text-ink">Your team those days</h2>
          {!span ? (
            <p className="mt-2 text-sm text-muted">Choose the dates to see who is away.</p>
          ) : shownTeam.length === 0 ? (
            <p className="mt-2 text-sm text-muted">Nobody else is in your team.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {shownTeam.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3">
                  <span className="truncate text-ink">{t.name}</span>
                  <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", t.off ? "bg-amber-100 text-amber-900" : "bg-emerald-50 text-emerald-800")}>{t.off ? "On leave" : "Available"}</span>
                </li>
              ))}
            </ul>
          )}
          {nextHoliday && <p className="mt-3 border-t border-line pt-3 text-xs text-muted">Next holiday: <strong className="text-ink">{nextHoliday.name}</strong>, {show.day(nextHoliday.date, short)}</p>}
        </section>

        <section aria-label="Good to know" className="rounded-xl border border-line bg-white p-5">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink"><Info className="h-4 w-4 text-brand" aria-hidden /> Good to know</h2>
          <p className="mt-2 text-sm text-muted">{form.goodToKnow}</p>
          <p className="mt-2 text-xs text-muted">Weekends and holidays are not counted.</p>
        </section>
      </aside>
    </form>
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
