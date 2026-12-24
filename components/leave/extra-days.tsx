"use client"

import { useState } from "react"
import { Field, inputClass, primaryButton } from "@/components/leave/form"
import { StatusChip } from "@/components/leave/status-chip"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { COMP_OFF_ASK_DAYS, COMP_OFF_VALID_DAYS } from "@/lib/leave-credits"
import { requestCompOff, withdrawCompOff } from "@/server/actions/leave-extra"
import type { CreditRow } from "@/server/leave-credits"

/** My comp off: ask for it, and see it next to the days that were granted to me. */
export function ExtraDays({ rows, today, orgSlug }: { rows: CreditRow[]; today: string; orgSlug: string }) {
  const blank = { workedOn: "", days: "1", reason: "" }
  const [form, setForm] = useState(blank)
  const { pending, message, run } = useRun()
  const earliest = new Date(Date.parse(today) - COMP_OFF_ASK_DAYS * 86_400_000).toISOString().slice(0, 10)

  return (
    <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-3">
      <form
        className="space-y-4 rounded-xl border border-line bg-white p-5"
        onSubmit={(e) => {
          e.preventDefault()
          run(() => requestCompOff(orgSlug, { ...form, days: form.days === "1" ? 1 : 0.5 }), () => setForm(blank))
        }}
      >
        <div>
          <h2 className="font-semibold text-ink">Ask for comp off</h2>
          <p className="mt-0.5 text-sm text-muted">For a weekend day or a holiday that you worked. You can ask up to {COMP_OFF_ASK_DAYS} days later.</p>
          <p className="mt-1 text-xs text-muted">Fields marked <span className="text-red-600">*</span> are required.</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field id="co-day" label="Worked on" required>
            <input id="co-day" type="date" required min={earliest} max={today} value={form.workedOn} onChange={(e) => setForm((f) => ({ ...f, workedOn: e.target.value }))} className={inputClass} />
          </Field>
          <Field id="co-days" label="How long">
            <select id="co-days" value={form.days} onChange={(e) => setForm((f) => ({ ...f, days: e.target.value }))} className={inputClass}>
              <option value="1">Full day</option>
              <option value="0.5">Half day</option>
            </select>
          </Field>
        </div>
        <Field id="co-reason" label="What did you work on?" required>
          <textarea id="co-reason" required minLength={3} maxLength={500} rows={3} value={form.reason} onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))} className={`${inputClass} h-auto py-2.5`} />
        </Field>
        <p className="text-xs text-muted">Use it within {COMP_OFF_VALID_DAYS} days of the day you worked.</p>
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? "Sending…" : "Send for approval"}
        </button>
      </form>

      <section aria-labelledby="extra-heading" className="rounded-xl border border-line bg-white xl:col-span-2">
        <h2 id="extra-heading" className="px-5 py-4 font-semibold text-ink">Your comp off and extra days</h2>
        {message && (
          <div className="px-5 pb-3">
            <RunMessage message={message} />
          </div>
        )}
        {rows.length === 0 ? (
          <p className="border-t border-line px-5 py-10 text-center text-sm text-muted">Nothing yet. Approved comp off and days your manager grants you show here.</p>
        ) : (
          <ul className="divide-y divide-line border-t border-line">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-3.5">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="font-semibold text-ink">
                    {r.days} {r.days === 1 ? "day" : "days"} of {r.type}
                    {r.kind === "COMP_OFF" && <span className="font-normal text-muted"> for {r.workedOn}</span>}
                  </p>
                  <p className="text-xs text-muted">
                    {r.status === "APPROVED" ? `${r.expired ? "Expired on" : "Use by"} ${r.validUntil} · ${r.taken} taken, ${r.left} left` : r.reason}
                    {r.answer && ` · Reason: ${r.answer}`}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusChip status={r.status} label={r.kind === "GRANT" ? "Granted" : undefined} />
                  {r.status === "PENDING" && (
                    <button type="button" disabled={pending} onClick={() => run(() => withdrawCompOff(orgSlug, r.id))} className="h-8 rounded-lg border border-gray-300 px-3 text-[13px] font-semibold text-ink hover:bg-page disabled:opacity-60">
                      Cancel request
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
