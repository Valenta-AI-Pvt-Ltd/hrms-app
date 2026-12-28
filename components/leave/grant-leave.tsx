"use client"

import { useState } from "react"
import { Gift, History, Info, RotateCcw, CalendarClock, Sparkles, Quote } from "lucide-react"
import { Avatar } from "@/components/ui/avatar"
import { RequiredMark } from "@/components/ui/required-mark"
import { Field, inputClass } from "@/components/leave/form"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { MAX_GRANT_DAYS } from "@/lib/leave-credits"
import { cn } from "@/lib/utils"
import { giveLeave } from "@/server/actions/leave-extra"
import type { CreditRow } from "@/server/leave-credits"

type Option = { id: string; name: string }

const QUICK_DAYS = [0.5, 1, 2, 3]
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const field = cn(inputClass, "rounded-xl border-line")
const pretty = (iso: string) => (iso ? `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}` : "")

/** The day a number of months after today, as yyyy-mm-dd */
function monthsAfter(today: string, months: number) {
  const d = new Date(`${today}T00:00:00Z`)
  d.setUTCMonth(d.getUTCMonth() + months)
  return d.toISOString().slice(0, 10)
}

export function GrantLeave({ people, types, rows, today, everyone, orgSlug }: { people: Option[]; types: Option[]; rows: CreditRow[]; today: string; everyone: boolean; orgSlug: string }) {
  const blank = { employeeId: "", leaveTypeId: types[0]?.id ?? "", days: "", validUntil: "", reason: "" }
  const [form, setForm] = useState(blank)
  const { pending, message, run } = useRun()
  const set = (k: keyof typeof blank) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const pick = (k: keyof typeof blank, v: string) => setForm((f) => ({ ...f, [k]: v }))

  const who = people.find((p) => p.id === form.employeeId)?.name
  const type = types.find((t) => t.id === form.leaveTypeId)?.name
  const days = Number(form.days)
  const ready = who && type && days > 0 && form.validUntil
  const untilPicks = [
    { label: "1 month", value: monthsAfter(today, 1) },
    { label: "3 months", value: monthsAfter(today, 3) },
    { label: "6 months", value: monthsAfter(today, 6) },
    { label: `End of ${today.slice(0, 4)}`, value: `${today.slice(0, 4)}-12-31` },
  ].filter((p) => p.value >= today)

  return (
    <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,8fr)_minmax(0,7fr)]">
      <form
        className="overflow-hidden rounded-2xl border border-line bg-white"
        onSubmit={(e) => {
          e.preventDefault()
          run(() => giveLeave(orgSlug, { ...form, days: Number(form.days) }), () => setForm(blank))
        }}
      >
        <div className="flex items-start gap-3.5 border-b border-line px-5 py-4 sm:px-6">
          <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700" aria-hidden><Gift className="h-5 w-5" /></span>
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-ink">Grant leave</h2>
            <p className="mt-0.5 text-sm text-muted">Add extra days to {everyone ? "a person" : "a reportee"}&apos;s balance, for example for overtime or a special occasion.</p>
            <p className="mt-1 text-xs text-muted">Fields marked <span className="text-red-600">*</span> are required.</p>
          </div>
        </div>

        <div className="space-y-5 p-5 sm:p-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field id="grant-who" label="Employee" required>
              <select id="grant-who" required value={form.employeeId} onChange={set("employeeId")} className={field}>
                <option value="">{everyone ? "Select a person" : "Select a reportee"}</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="grant-type" label="Leave type" required>
              <select id="grant-type" required value={form.leaveTypeId} onChange={set("leaveTypeId")} className={field}>
                {types.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Field id="grant-days" label="Days to grant" required>
                <input id="grant-days" type="number" required min={0.5} max={MAX_GRANT_DAYS} step={0.5} value={form.days} onChange={set("days")} placeholder="e.g. 1 or 0.5" className={field} />
              </Field>
              <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Quick pick days">
                {QUICK_DAYS.map((d) => (
                  <button key={d} type="button" onClick={() => pick("days", String(d))} aria-pressed={days === d} className={cn("rounded-full px-3 py-1 text-xs font-semibold transition-colors", days === d ? "bg-ink text-white" : "bg-page text-ink hover:bg-brand-tint")}>
                    {d === 0.5 ? "Half day" : `${d} ${d === 1 ? "day" : "days"}`}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <Field id="grant-until" label="Valid until" required>
                <input id="grant-until" type="date" required min={today} value={form.validUntil} onChange={set("validUntil")} className={field} />
              </Field>
              <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Quick pick last day">
                {untilPicks.map((p) => (
                  <button key={p.label} type="button" onClick={() => pick("validUntil", p.value)} aria-pressed={form.validUntil === p.value} className={cn("rounded-full px-3 py-1 text-xs font-semibold transition-colors", form.validUntil === p.value ? "bg-ink text-white" : "bg-page text-ink hover:bg-brand-tint")}>
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="grant-reason" className="text-sm font-semibold text-ink">Reason<RequiredMark /></label>
              <span className="text-xs tabular-nums text-muted">{form.reason.length}/500</span>
            </div>
            <textarea id="grant-reason" required minLength={3} maxLength={500} rows={3} value={form.reason} onChange={set("reason")} placeholder="Why is this leave being granted? The employee will see this." className={cn(field, "h-auto resize-none py-2.5")} />
          </div>

          {/* What will happen */}
          <div className={cn("flex items-start gap-3 rounded-xl p-3.5 text-sm", ready ? "bg-emerald-50 text-emerald-900 ring-1 ring-inset ring-emerald-200" : "bg-page/70 text-muted")}>
            {ready ? <Sparkles className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden /> : <Info className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden />}
            <p>
              {ready ? (
                <>
                  <strong>{who}</strong> gets <strong>{days === 0.5 ? "half a day" : `${days} ${days === 1 ? "day" : "days"}`}</strong> of {type}, to use by <strong>{pretty(form.validUntil)}</strong>.
                </>
              ) : (
                "Pick who, how many days and the last day. Days not used by the last day are removed from the balance."
              )}
            </p>
          </div>

          <RunMessage message={message} />
          <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
            <button type="button" onClick={() => setForm(blank)} className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-line px-5 text-sm font-semibold text-ink hover:bg-page">
              <RotateCcw className="h-4 w-4" aria-hidden />Clear
            </button>
            <button type="submit" disabled={pending} className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60">
              <Gift className="h-4 w-4" aria-hidden />{pending ? "Saving…" : "Grant leave"}
            </button>
          </div>
        </div>
      </form>

      <section aria-labelledby="past-grants" className="overflow-hidden rounded-2xl border border-line bg-white">
        <div className="flex items-center gap-3 border-b border-line px-5 py-3.5">
          <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-brand-tint text-brand" aria-hidden><History className="h-[18px] w-[18px]" /></span>
          <h2 id="past-grants" className="flex-1 text-[15px] font-semibold text-ink">Past grants</h2>
          <span className="rounded-full bg-page px-2.5 py-0.5 text-xs font-semibold tabular-nums text-ink">{rows.length}</span>
        </div>
        {rows.length === 0 ? (
          <div className="m-5 flex flex-col items-center gap-2 rounded-xl border border-dashed border-line px-4 py-10 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-page text-muted"><Gift className="h-5 w-5" aria-hidden /></span>
            <p className="text-sm text-muted">No leave has been granted to {everyone ? "anybody" : "your team"} yet.</p>
          </div>
        ) : (
          <ul className="max-h-[40rem] space-y-2.5 overflow-y-auto p-4 [scrollbar-width:thin] sm:p-5">
            {rows.map((r) => {
              const used = r.days > 0 ? Math.min(100, Math.round((r.taken / r.days) * 100)) : 0
              return (
                <li key={r.id} className="rounded-xl border border-line p-3.5">
                  <div className="flex items-center gap-3">
                    <Avatar name={r.person.name} image={r.person.image} className="h-10 w-10 text-xs" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-ink">{r.person.name}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                        <span className="rounded-md bg-violet-50 px-1.5 py-0.5 font-medium text-violet-700">{r.type}</span>
                        <span className={cn("inline-flex items-center gap-1", r.expired && "font-semibold text-red-700")}>
                          <CalendarClock className="h-3 w-3" aria-hidden />{r.expired ? "Expired" : "Use by"} {r.validUntil}
                        </span>
                      </p>
                    </div>
                    <span className="flex-shrink-0 rounded-xl bg-emerald-50 px-2.5 py-1.5 text-center text-emerald-800">
                      <span className="block text-base font-bold leading-none tabular-nums">+{r.days}</span>
                      <span className="text-[10px] font-semibold uppercase tracking-wide">{r.days === 1 ? "day" : "days"}</span>
                    </span>
                  </div>
                  <div className="mt-3">
                    <div className="h-1.5 overflow-hidden rounded-full bg-page" aria-hidden>
                      <div className="h-full rounded-full bg-brand" style={{ width: `${used}%` }} />
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      {r.taken} taken{r.expired ? "" : <> · <span className="font-semibold text-ink">{r.left} left</span></>}
                    </p>
                  </div>
                  {(r.reason || r.by) && (
                    <p className="mt-2.5 flex gap-2 rounded-lg bg-page/70 px-3 py-2 text-xs text-muted">
                      <Quote className="mt-0.5 h-3 w-3 flex-shrink-0" aria-hidden />
                      <span className="min-w-0 break-words">
                        {r.reason}
                        {r.by && <span className="text-gray-400"> · by {r.by}</span>}
                      </span>
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
