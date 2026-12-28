"use client"

import { RequiredMark } from "@/components/ui/required-mark"
import { useState, useTransition } from "react"
import { saveApprovalSettings } from "@/server/actions/approval-settings"

type Mode = "manager" | "hr"

const MODES: { value: Mode; label: string; note: string }[] = [
  {
    value: "manager",
    label: "The person's manager",
    note: "If the manager is on leave, has left or is switched off, it goes up the reporting line, and to HR if nobody there can act. HR can always approve too.",
  },
  { value: "hr", label: "HR only", note: "Super Admin, HR Admin and HR Manager approve. Managers do not." },
]

export function ApprovalSettings({
  orgSlug,
  initial,
}: {
  orgSlug: string
  initial: { leaveApprover: Mode; timesheetApprover: Mode; approvalReminderDays: number }
}) {
  const [leave, setLeave] = useState<Mode>(initial.leaveApprover)
  const [sheet, setSheet] = useState<Mode>(initial.timesheetApprover)
  const [days, setDays] = useState(String(initial.approvalReminderDays))
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, start] = useTransition()

  function save(e: React.FormEvent) {
    e.preventDefault()
    setMessage(null)
    const n = Number(days)
    if (!Number.isInteger(n) || n < 1 || n > 30) {
      setMessage({ ok: false, text: "Reminder days must be a whole number from 1 to 30" })
      return
    }
    start(async () => {
      const r = await saveApprovalSettings(orgSlug, { leaveApprover: leave, timesheetApprover: sheet, approvalReminderDays: n })
      setMessage({ ok: r.ok, text: r.message })
    })
  }

  const group = (title: string, name: string, value: Mode, set: (m: Mode) => void) => (
    <fieldset className="space-y-2 rounded-xl border bg-white p-4">
      <legend className="px-1 text-sm font-semibold">{title}</legend>
      {MODES.map((m) => (
        <label key={m.value} className="flex cursor-pointer gap-3 rounded-lg p-2 hover:bg-gray-50">
          <input type="radio" name={name} value={m.value} checked={value === m.value} onChange={() => set(m.value)} className="mt-1 accent-brand" />
          <span>
            <span className="block text-sm font-medium">{m.label}</span>
            <span className="block text-xs text-gray-500">{m.note}</span>
          </span>
        </label>
      ))}
    </fieldset>
  )

  return (
    <form onSubmit={save} className="max-w-2xl space-y-4">
      {group("Who approves leave", "leaveApprover", leave, setLeave)}
      {group("Who approves timesheets", "timesheetApprover", sheet, setSheet)}
      <div className="rounded-xl border bg-white p-4">
        <label className="block text-sm font-semibold" htmlFor="reminder-days">Reminder<RequiredMark /></label>
        <p className="mt-1 text-xs text-gray-500">
          A request waiting longer than this is flagged on Home and the Approvals page, and its approver gets one notification.
        </p>
        <div className="mt-2 flex items-center gap-2 text-sm">
          <input id="reminder-days" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} className="w-20 rounded-lg border px-3 py-2" />
          <span>days</span>
        </div>
      </div>
      {message && (
        <p role="status" className={`text-sm ${message.ok ? "text-green-700" : "text-red-600"}`}>
          {message.text}
        </p>
      )}
      <button type="submit" disabled={pending} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50">
        {pending ? "Saving..." : "Save"}
      </button>
    </form>
  )
}
