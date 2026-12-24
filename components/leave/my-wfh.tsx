"use client"

import { useState } from "react"
import { Field, inputClass, primaryButton } from "@/components/leave/form"
import { StatusChip } from "@/components/leave/status-chip"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { requestWfh, withdrawWfh } from "@/server/actions/leave-extra"
import type { MyWfhRow } from "@/server/wfh"

export function MyWfh({ rows, today, orgSlug }: { rows: MyWfhRow[]; today: string; orgSlug: string }) {
  const blank = { from: "", to: "", reason: "" }
  const [form, setForm] = useState(blank)
  const { pending, message, run } = useRun()

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <form
        className="space-y-4 rounded-2xl border border-line bg-white p-5 sm:p-6"
        onSubmit={(e) => {
          e.preventDefault()
          run(() => requestWfh(orgSlug, form), () => setForm(blank))
        }}
      >
        <div>
          <h2 className="text-lg font-semibold text-ink">Ask to work from home</h2>
          <p className="mt-0.5 text-sm text-muted">The person who approves your leave decides. Weekends and holidays are not counted.</p>
          <p className="mt-1 text-xs text-muted">Fields marked <span className="text-red-600">*</span> are required.</p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field id="wfh-from" label="From" required>
            <input id="wfh-from" type="date" required min={today} value={form.from} onChange={(e) => setForm((f) => ({ ...f, from: e.target.value, to: f.to && f.to >= e.target.value ? f.to : e.target.value }))} className={inputClass} />
          </Field>
          <Field id="wfh-to" label="To" required>
            <input id="wfh-to" type="date" required min={form.from || today} value={form.to} onChange={(e) => setForm((f) => ({ ...f, to: e.target.value }))} className={inputClass} />
          </Field>
        </div>
        <Field id="wfh-reason" label="Reason" required>
          <textarea id="wfh-reason" required minLength={3} maxLength={500} rows={2} value={form.reason} onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))} placeholder="Why do you need to work from home?" className={`${inputClass} h-auto py-2.5`} />
        </Field>
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? "Sending…" : "Send for approval"}
        </button>
      </form>

      <section aria-labelledby="my-wfh" className="rounded-2xl border border-line bg-white">
        <h2 id="my-wfh" className="px-5 py-4 font-semibold text-ink">My requests</h2>
        {message && (
          <div className="px-5 pb-3">
            <RunMessage message={message} />
          </div>
        )}
        {rows.length === 0 ? (
          <p className="border-t border-line px-5 py-10 text-center text-sm text-muted">You have not asked to work from home yet.</p>
        ) : (
          <ul className="divide-y divide-line border-t border-line">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-3.5">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="font-semibold text-ink">
                    {r.when} <span className="font-normal text-muted">({r.days})</span>
                  </p>
                  <p className="break-words text-xs text-muted">
                    {r.reason}
                    {r.answer && ` · Rejected: ${r.answer}`}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusChip status={r.status} />
                  {r.canCancel && (
                    <button type="button" disabled={pending} onClick={() => run(() => withdrawWfh(orgSlug, r.id))} aria-label={`Cancel ${r.running ? "the days left of" : "request for"} ${r.when}`} className="h-8 rounded-lg border border-gray-300 px-3 text-[13px] font-semibold text-ink hover:bg-page disabled:opacity-60">
                      {r.running ? "Cancel days left" : "Cancel request"}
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
