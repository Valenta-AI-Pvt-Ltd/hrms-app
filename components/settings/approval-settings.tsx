"use client"

import { useState, useTransition } from "react"
import { Bell, CalendarDays, Check, ChevronRight, Clock, Minus, Plus, ShieldCheck, UserCheck, type LucideIcon } from "lucide-react"
import { mainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { cn } from "@/lib/utils"
import { saveApprovalSettings } from "@/server/actions/approval-settings"

type Mode = "manager" | "hr"

const MODES: { value: Mode; label: string; note: string; icon: LucideIcon; route: string[] }[] = [
  {
    value: "manager",
    label: "The person's manager",
    note: "If the manager is on leave, has left or is switched off, it goes up the reporting line, and to HR if nobody there can act. HR can always approve too.",
    icon: UserCheck,
    route: ["Employee", "Manager", "Their manager", "HR"],
  },
  {
    value: "hr",
    label: "HR only",
    note: "Super Admin, HR Admin and HR Manager approve. Managers do not.",
    icon: ShieldCheck,
    route: ["Employee", "HR"],
  },
]

const MIN_DAYS = 1, MAX_DAYS = 30

export function ApprovalSettings({
  orgSlug,
  initial,
}: {
  orgSlug: string
  initial: { leaveApprover: Mode; timesheetApprover: Mode; approvalReminderDays: number }
}) {
  const [saved, setSaved] = useState(initial)
  const [leave, setLeave] = useState<Mode>(initial.leaveApprover)
  const [sheet, setSheet] = useState<Mode>(initial.timesheetApprover)
  const [days, setDays] = useState(String(initial.approvalReminderDays))
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, start] = useTransition()

  const n = Number(days)
  const valid = Number.isInteger(n) && n >= MIN_DAYS && n <= MAX_DAYS
  const changed = leave !== saved.leaveApprover || sheet !== saved.timesheetApprover || n !== saved.approvalReminderDays

  function save(e: React.FormEvent) {
    e.preventDefault()
    setMessage(null)
    if (!valid) {
      setMessage({ ok: false, text: `Reminder days must be a whole number from ${MIN_DAYS} to ${MAX_DAYS}` })
      return
    }
    start(async () => {
      const next = { leaveApprover: leave, timesheetApprover: sheet, approvalReminderDays: n }
      const r = await saveApprovalSettings(orgSlug, next)
      if (r.ok) setSaved(next)
      setMessage({ ok: r.ok, text: r.message })
    })
  }

  const step = (by: number) => {
    const from = Number.isInteger(n) ? n : saved.approvalReminderDays
    setDays(String(Math.min(MAX_DAYS, Math.max(MIN_DAYS, from + by))))
  }

  return (
    <form onSubmit={save} className="max-w-4xl space-y-5">
      <Choice icon={CalendarDays} title="Who approves leave" text="Leave requests sent in by employees." name="leaveApprover" value={leave} onPick={setLeave} />
      <Choice icon={Clock} title="Who approves timesheets" text="Timesheets once they are sent in." name="timesheetApprover" value={sheet} onPick={setSheet} />

      <section className="rounded-2xl border border-line bg-white p-5">
        <Head icon={Bell} title="Reminder" text="A request waiting longer than this is flagged on Home and the Approvals page, and its approver gets one notification." />
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="inline-flex h-10 items-center rounded-full border border-gray-300 bg-white">
            <button type="button" onClick={() => step(-1)} disabled={valid && n <= MIN_DAYS} aria-label="One day fewer" className="grid h-10 w-10 place-items-center rounded-l-full text-muted hover:bg-page hover:text-ink disabled:opacity-40"><Minus className="h-4 w-4" aria-hidden /></button>
            <label htmlFor="reminder-days" className="sr-only">Reminder, in days</label>
            <input id="reminder-days" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, "").slice(0, 2))} aria-invalid={!valid} className={cn("h-10 w-12 border-x border-gray-300 text-center text-sm font-semibold tabular-nums text-ink focus:outline-none", !valid && "text-red-600")} />
            <button type="button" onClick={() => step(1)} disabled={valid && n >= MAX_DAYS} aria-label="One day more" className="grid h-10 w-10 place-items-center rounded-r-full text-muted hover:bg-page hover:text-ink disabled:opacity-40"><Plus className="h-4 w-4" aria-hidden /></button>
          </div>
          <p className="text-sm text-muted">
            {valid ? <>Flag a request after <span className="font-semibold text-ink">{n} {n === 1 ? "day" : "days"}</span> of waiting.</> : <span className="text-red-600">Pick from {MIN_DAYS} to {MAX_DAYS} days.</span>}
          </p>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending || !changed} className={mainBtn}>{pending ? "Saving..." : "Save changes"}</button>
        {changed && !pending && (
          <button type="button" onClick={() => { setLeave(saved.leaveApprover); setSheet(saved.timesheetApprover); setDays(String(saved.approvalReminderDays)); setMessage(null) }} className="text-sm font-medium text-muted hover:text-ink">Undo changes</button>
        )}
        {!changed && !message && <span className="text-sm text-muted">No changes to save.</span>}
        <RunMessage message={message} />
      </div>
    </form>
  )
}

function Head({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand"><Icon className="h-5 w-5" aria-hidden /></span>
      <div className="min-w-0">
        <h2 className="text-base font-semibold text-ink">{title}</h2>
        <p className="mt-0.5 text-sm text-muted">{text}</p>
      </div>
    </div>
  )
}

function Choice({ icon, title, text, name, value, onPick }: { icon: LucideIcon; title: string; text: string; name: string; value: Mode; onPick: (m: Mode) => void }) {
  const picked = MODES.find((m) => m.value === value) ?? MODES[0]
  return (
    <fieldset className="rounded-2xl border border-line bg-white p-5">
      <legend className="sr-only">{title}</legend>
      <Head icon={icon} title={title} text={text} />
      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
        {MODES.map((m) => {
          const on = value === m.value
          return (
            <label key={m.value} className={cn("relative flex cursor-pointer gap-3 rounded-xl border p-4 transition-colors", on ? "border-brand bg-brand/[0.04] ring-1 ring-brand" : "border-line hover:border-gray-300 hover:bg-page")}>
              <input type="radio" name={name} value={m.value} checked={on} onChange={() => onPick(m.value)} className="peer sr-only" />
              <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-lg", on ? "bg-brand text-white" : "bg-page text-muted")}><m.icon className="h-[18px] w-[18px]" aria-hidden /></span>
              <span className="min-w-0 pr-6">
                <span className="block text-sm font-semibold text-ink">{m.label}</span>
                <span className="mt-1 block text-xs leading-relaxed text-muted">{m.note}</span>
              </span>
              <span aria-hidden className={cn("absolute right-3 top-3 grid h-5 w-5 place-items-center rounded-full border", on ? "border-brand bg-brand text-white" : "border-gray-300 bg-white")}>{on && <Check className="h-3 w-3" strokeWidth={3} />}</span>
              <span aria-hidden className="pointer-events-none absolute inset-0 rounded-xl peer-focus-visible:ring-2 peer-focus-visible:ring-brand/40 peer-focus-visible:ring-offset-2" />
            </label>
          )
        })}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-1.5 gap-y-2 rounded-xl bg-page px-4 py-3 text-xs">
        <span className="mr-1 font-semibold text-muted">Route</span>
        {picked.route.map((step, i) => (
          <span key={step} className="inline-flex items-center gap-1.5">
            {i > 0 && <ChevronRight className="h-3.5 w-3.5 text-gray-400" aria-hidden />}
            <span className={cn("rounded-full px-2.5 py-1 font-medium", i === 0 ? "bg-white text-muted ring-1 ring-line" : "bg-white text-ink ring-1 ring-line")}>{step}</span>
          </span>
        ))}
      </div>
    </fieldset>
  )
}
