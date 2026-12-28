"use client"

import { useState } from "react"
import { ArrowRight, CalendarCheck2, CheckCircle2, Clock, House, Info, Laptop, Send, Wifi, X, XCircle, type LucideIcon } from "lucide-react"
import { RequiredMark } from "@/components/ui/required-mark"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { cn } from "@/lib/utils"
import { requestWfh, withdrawWfh } from "@/server/actions/leave-extra"
import type { MyWfhRow } from "@/server/wfh"

const input = "h-11 w-full rounded-xl border border-line bg-white px-3.5 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"

const STATUS: Record<string, { label: string; cls: string; icon: LucideIcon }> = {
  PENDING: { label: "Awaiting approval", cls: "bg-amber-50 text-amber-800 ring-amber-200", icon: Clock },
  APPROVED: { label: "Approved", cls: "bg-emerald-50 text-emerald-800 ring-emerald-200", icon: CheckCircle2 },
  AUTO_APPROVED: { label: "Approved", cls: "bg-emerald-50 text-emerald-800 ring-emerald-200", icon: CheckCircle2 },
  REJECTED: { label: "Rejected", cls: "bg-red-50 text-red-700 ring-red-200", icon: XCircle },
  CANCELLED: { label: "Cancelled", cls: "bg-page text-muted ring-line", icon: XCircle },
}

// Common reasons: a tap fills the box, which can still be changed
const REASONS = ["Internet or repair at home", "A delivery at home", "Not feeling well, can still work", "Family at home needs me"]

const iso = (d: Date) => d.toISOString().slice(0, 10)
const addDays = (day: string, n: number) => iso(new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000))
const MONTH = new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" })
const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", timeZone: "UTC" })
const WEEKDAY = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" })
const at = (day: string) => new Date(`${day}T00:00:00Z`)

export function MyWfh({ rows, today, orgSlug }: { rows: MyWfhRow[]; today: string; orgSlug: string }) {
  const blank = { from: "", to: "", reason: "" }
  const [form, setForm] = useState(blank)
  const { pending, message, run } = useRun()

  // Quick picks: today, tomorrow and the coming Monday
  const dow = at(today).getUTCDay()
  const monday = addDays(today, ((8 - dow) % 7) || 7)
  const picks = [
    { label: "Today", day: today },
    { label: "Tomorrow", day: addDays(today, 1) },
    { label: "Next Monday", day: monday },
  ]
  const pickDay = (day: string) => setForm((f) => ({ ...f, from: day, to: day }))

  const approved = rows.filter((r) => (r.status === "APPROVED" || r.status === "AUTO_APPROVED") && r.to >= today)
  const waiting = rows.filter((r) => r.status === "PENDING")
  const thisYear = rows.filter((r) => (r.status === "APPROVED" || r.status === "AUTO_APPROVED") && r.from.slice(0, 4) === today.slice(0, 4))
  const sum = (list: MyWfhRow[]) => list.reduce((n, r) => n + r.dayCount, 0)
  const stats = [
    { label: "Coming up", value: sum(approved), unit: sum(approved) === 1 ? "day" : "days", icon: House, tile: "bg-ink text-white" },
    { label: "Waiting", value: waiting.length, unit: waiting.length === 1 ? "request" : "requests", icon: Clock, tile: "bg-amber-50 text-amber-700" },
    { label: "This year", value: sum(thisYear), unit: sum(thisYear) === 1 ? "day" : "days", icon: CalendarCheck2, tile: "bg-brand-tint text-brand" },
  ]

  return (
    <div className="space-y-5">
      <section aria-label="Work from home summary" className="grid grid-cols-3 gap-3">
        {stats.map((s) => (
          <div key={s.label} className="flex flex-col gap-3 rounded-2xl border border-brand-light/40 bg-white p-3.5 sm:flex-row sm:items-center sm:p-4">
            <span className={cn("flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl", s.tile)} aria-hidden>
              <s.icon className="h-[18px] w-[18px]" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-muted sm:text-sm">{s.label}</p>
              <p className="flex flex-wrap items-baseline gap-x-1">
                <span className="text-2xl font-semibold leading-tight tabular-nums text-ink">{s.value}</span>
                <span className="text-xs text-muted">{s.unit}</span>
              </p>
            </div>
          </div>
        ))}
      </section>

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <form
          className="overflow-hidden rounded-2xl border border-brand-light/40 bg-white"
          onSubmit={(e) => {
            e.preventDefault()
            run(() => requestWfh(orgSlug, form), () => setForm(blank))
          }}
        >
          <div className="flex items-start gap-3 border-b border-line px-5 py-4">
            <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-brand-tint text-brand" aria-hidden><Laptop className="h-5 w-5" /></span>
            <div>
              <h2 className="text-[15px] font-semibold text-ink">Ask to work from home</h2>
              <p className="mt-0.5 text-xs text-muted">The person who approves your leave decides.</p>
              <p className="mt-1 text-xs text-muted">Fields marked <span className="text-red-600">*</span> are required.</p>
            </div>
          </div>

          <div className="space-y-4 p-5">
            <div>
              <span className="mb-1.5 block text-sm font-semibold text-ink">Quick pick</span>
              <div className="flex flex-wrap gap-2">
                {picks.map((p) => {
                  const on = form.from === p.day && form.to === p.day
                  return (
                    <button key={p.label} type="button" aria-pressed={on} onClick={() => pickDay(p.day)}
                      className={cn("inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold transition-colors", on ? "border-ink bg-ink text-white" : "border-line bg-white text-ink hover:border-brand-light hover:bg-brand-tint/40")}>
                      {p.label}
                      <span className={cn("text-xs font-medium", on ? "text-white/70" : "text-muted")}>{WEEKDAY.format(at(p.day))} {DAY.format(at(p.day))}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-end sm:gap-2">
              <div>
                <label htmlFor="wfh-from" className="mb-1.5 block text-sm font-semibold text-ink">First day<RequiredMark /></label>
                <input id="wfh-from" type="date" required min={today} value={form.from} onChange={(e) => setForm((f) => ({ ...f, from: e.target.value, to: f.to && f.to >= e.target.value ? f.to : e.target.value }))} className={input} />
              </div>
              <span className="hidden h-11 items-center text-gray-300 sm:flex" aria-hidden><ArrowRight className="h-4 w-4" /></span>
              <div>
                <label htmlFor="wfh-to" className="mb-1.5 block text-sm font-semibold text-ink">Last day<RequiredMark /></label>
                <input id="wfh-to" type="date" required min={form.from || today} value={form.to} onChange={(e) => setForm((f) => ({ ...f, to: e.target.value }))} className={input} />
              </div>
            </div>
            <p className="-mt-1 flex items-center gap-1.5 text-xs text-muted"><Info className="h-3.5 w-3.5" aria-hidden /> Weekends and holidays are not counted.</p>

            <div>
              <label htmlFor="wfh-reason" className="mb-1.5 block text-sm font-semibold text-ink">Reason<RequiredMark /></label>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {REASONS.map((r) => (
                  <button key={r} type="button" onClick={() => setForm((f) => ({ ...f, reason: r }))}
                    className={cn("rounded-full px-2.5 py-1 text-xs font-semibold transition-colors", form.reason === r ? "bg-brand text-white" : "bg-page text-ink hover:bg-brand-tint")}>
                    {r}
                  </button>
                ))}
              </div>
              <div className="relative">
                <textarea
                  id="wfh-reason" required minLength={3} maxLength={500} rows={3} value={form.reason} onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))}
                  placeholder="Why do you need to work from home?"
                  className="w-full resize-none rounded-xl border border-line bg-white px-3.5 py-3 pb-7 text-sm text-ink placeholder:text-gray-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
                />
                <span className="pointer-events-none absolute bottom-2.5 right-3 text-[11px] tabular-nums text-muted" aria-hidden>{form.reason.length}/500</span>
              </div>
            </div>
            <button type="submit" disabled={pending} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand text-sm font-semibold text-white shadow-sm shadow-brand/30 transition hover:bg-brand-dark disabled:opacity-60">
              <Send className="h-4 w-4" aria-hidden /> {pending ? "Sending…" : "Send for approval"}
            </button>
          </div>
        </form>

        <section aria-labelledby="my-wfh" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 id="my-wfh" className="text-[15px] font-semibold text-ink">My requests</h2>
            {rows.length > 0 && <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold tabular-nums text-muted ring-1 ring-line">{rows.length}</span>}
          </div>
          {message && <RunMessage message={message} />}
          {rows.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-brand-light/60 bg-white px-6 py-12 text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-tint text-brand" aria-hidden><House className="h-5 w-5" /></span>
              <p className="mt-3 font-semibold text-ink">No requests yet</p>
              <p className="mt-1 text-sm text-muted">Your work from home requests show here with their status.</p>
            </div>
          ) : (
            <ul className="grid grid-cols-1 gap-3 3xl:grid-cols-2">
              {rows.map((r) => <WfhCard key={r.id} r={r} today={today} busy={pending} onCancel={() => run(() => withdrawWfh(orgSlug, r.id))} />)}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}

function WfhCard({ r, today, busy, onCancel }: { r: MyWfhRow; today: string; busy: boolean; onCancel: () => void }) {
  const st = STATUS[r.status] ?? STATUS.PENDING
  const closed = r.status === "REJECTED" || r.status === "CANCELLED" || r.to < today
  const one = r.from === r.to
  return (
    <li className={cn("relative flex flex-col overflow-hidden rounded-2xl border border-brand-light/40 bg-white p-4 transition hover:border-brand-light hover:shadow-md hover:shadow-ink/5", closed && "bg-page/40")}>
      <div className="flex items-start gap-3">
        <span className="flex items-center gap-1" aria-hidden>
          <DateTile day={r.from} dim={closed} />
          {!one && (
            <>
              <ArrowRight className="h-3.5 w-3.5 text-gray-300" />
              <DateTile day={r.to} dim={closed} />
            </>
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold text-ink">{r.when}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
            <span className="inline-flex items-center gap-1 rounded-md bg-page px-1.5 py-0.5 font-semibold text-ink"><House className="h-3 w-3" aria-hidden />{r.days}</span>
            {r.running && <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-800"><Wifi className="h-3 w-3" aria-hidden /> Happening now</span>}
          </p>
        </div>
        <span className={cn("inline-flex flex-shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset", st.cls)}>
          <st.icon className="h-3.5 w-3.5" aria-hidden />
          <span className="hidden sm:inline">{st.label}</span>
          <span className="sm:hidden">{st.label.replace("Awaiting approval", "Waiting")}</span>
        </span>
      </div>

      {r.reason && <p className="mt-3 break-words rounded-xl bg-page/70 px-3 py-2 text-sm text-ink/80">{r.reason}</p>}
      {r.answer && (
        <p className="mt-2 flex items-start gap-2 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-800">
          <Info className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" aria-hidden /> Rejected: {r.answer}
        </p>
      )}

      {r.canCancel && (
        <div className="mt-4 flex items-center justify-between gap-2 border-t border-line pt-3">
          <span className="text-xs text-muted">{r.status === "PENDING" ? "Waiting for your manager" : r.running ? "You can stop the days that are left" : "Plans changed?"}</span>
          <button type="button" disabled={busy} onClick={onCancel} aria-label={`Cancel ${r.running ? "the days left of" : "request for"} ${r.when}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-red-50 px-3 text-[13px] font-semibold text-red-700 ring-1 ring-inset ring-red-100 transition-colors hover:bg-red-100 disabled:opacity-60">
            <X className="h-3.5 w-3.5" aria-hidden /> {r.running ? "Cancel days left" : "Cancel request"}
          </button>
        </div>
      )}
    </li>
  )
}

/** A small calendar leaf: month on top, day below. */
function DateTile({ day, dim }: { day: string; dim?: boolean }) {
  const d = at(day)
  return (
    <span className={cn("flex w-11 flex-col overflow-hidden rounded-xl text-center ring-1 ring-inset", dim ? "bg-page ring-line" : "bg-white ring-line")}>
      <span className={cn("py-0.5 text-[9px] font-bold uppercase tracking-wide", dim ? "bg-gray-200 text-muted" : "bg-ink text-white")}>{MONTH.format(d)}</span>
      <span className={cn("py-1 text-base font-semibold leading-none tabular-nums", dim ? "text-muted" : "text-ink")}>{DAY.format(d)}</span>
    </span>
  )
}
