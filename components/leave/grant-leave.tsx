"use client"

import { useState } from "react"
import { Field, inputClass, primaryButton, secondaryButton } from "@/components/leave/form"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { MAX_GRANT_DAYS } from "@/lib/leave-credits"
import { giveLeave } from "@/server/actions/leave-extra"
import type { CreditRow } from "@/server/leave-credits"

type Option = { id: string; name: string }

export function GrantLeave({ people, types, rows, today, everyone, orgSlug }: { people: Option[]; types: Option[]; rows: CreditRow[]; today: string; everyone: boolean; orgSlug: string }) {
  const blank = { employeeId: "", leaveTypeId: types[0]?.id ?? "", days: "", validUntil: "", reason: "" }
  const [form, setForm] = useState(blank)
  const { pending, message, run } = useRun()
  const set = (k: keyof typeof blank) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }))

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,8fr)_minmax(0,7fr)]">
      <form
        className="space-y-4 rounded-2xl border border-line bg-white p-5 sm:p-6"
        onSubmit={(e) => {
          e.preventDefault()
          run(() => giveLeave(orgSlug, { ...form, days: Number(form.days) }), () => setForm(blank))
        }}
      >
        <div>
          <h2 className="text-lg font-semibold text-ink">Grant leave</h2>
          <p className="mt-0.5 text-sm text-muted">Add extra days to {everyone ? "a person" : "a reportee"}&apos;s balance, for example for overtime or a special occasion.</p>
          <p className="mt-1 text-xs text-muted">Fields marked <span className="text-red-600">*</span> are required.</p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field id="grant-who" label="Employee" required>
            <select id="grant-who" required value={form.employeeId} onChange={set("employeeId")} className={inputClass}>
              <option value="">{everyone ? "Select a person" : "Select a reportee"}</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field id="grant-type" label="Leave type" required>
            <select id="grant-type" required value={form.leaveTypeId} onChange={set("leaveTypeId")} className={inputClass}>
              {types.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </Field>
          <Field id="grant-days" label="Days to grant" required>
            <input id="grant-days" type="number" required min={0.5} max={MAX_GRANT_DAYS} step={0.5} value={form.days} onChange={set("days")} placeholder="e.g. 1 or 0.5" className={inputClass} />
          </Field>
          <Field id="grant-until" label="Valid until" required>
            <input id="grant-until" type="date" required min={today} value={form.validUntil} onChange={set("validUntil")} className={inputClass} />
          </Field>
        </div>
        <Field id="grant-reason" label="Reason" required>
          <textarea id="grant-reason" required minLength={3} maxLength={500} rows={2} value={form.reason} onChange={set("reason")} placeholder="Why is this leave being granted?" className={`${inputClass} h-auto py-2.5`} />
        </Field>
        <p className="text-xs text-muted">Days that are not used by the last day are removed from the balance.</p>
        <RunMessage message={message} />
        <div className="flex gap-2">
          <button type="submit" disabled={pending} className={primaryButton}>
            {pending ? "Saving…" : "Grant leave"}
          </button>
          <button type="button" onClick={() => setForm(blank)} className={secondaryButton}>
            Cancel
          </button>
        </div>
      </form>

      <section aria-labelledby="past-grants" className="rounded-2xl border border-line bg-white p-5 sm:p-6">
        <h2 id="past-grants" className="font-semibold text-ink">Past grants</h2>
        {rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted">No leave has been granted to {everyone ? "anybody" : "your team"} yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line border-t border-line">
            {rows.map((r) => (
              <li key={r.id} className="py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="min-w-0 break-words font-semibold text-ink">{r.person.name}</p>
                  <p className="flex-shrink-0 text-sm font-semibold tabular-nums text-ink">
                    {r.days} {r.days === 1 ? "day" : "days"}
                  </p>
                </div>
                <p className="text-xs text-muted">
                  {r.type} · {r.expired ? "Expired on" : "Valid until"} {r.validUntil} · {r.taken} taken{r.expired ? "" : `, ${r.left} left`}
                </p>
                <p className="mt-0.5 break-words text-sm text-muted">
                  {r.reason}
                  {r.by && ` (by ${r.by})`}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
