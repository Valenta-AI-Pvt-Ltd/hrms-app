"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { CalendarOff, Clock, CheckCircle2, AlertTriangle, Check, X } from "lucide-react"
import { approveMany, type ApproveInput } from "@/server/actions/dashboard"
import { reviewTimesheet } from "@/server/actions/timesheets"
import { Avatar } from "@/components/ui/avatar"
import type { ApprovalRow } from "@/server/employees-people"

export function ApprovalsTable({ rows, orgSlug }: { rows: ApprovalRow[]; orgSlug: string }) {
  const keyOf = (r: ApprovalRow) => r.kind + ":" + r.id
  // Safe requests start ticked, flagged ones don't
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(rows.filter((r) => r.safe).map(keyOf))
  )
  const [pending, startTransition] = useTransition()
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null)
  const [rejectingKey, setRejectingKey] = useState<string | null>(null)
  const [reason, setReason] = useState("")

  const allKeys = rows.map(keyOf)
  const allOn = rows.length > 0 && allKeys.every((k) => selected.has(k))

  function toggle(k: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(k)) next.delete(k)
      else next.add(k)
      return next
    })
  }

  function approveSelected() {
    const items = rows
      .filter((r) => selected.has(keyOf(r)))
      .map((r): ApproveInput => (r.kind === "Timesheet" ? { kind: r.kind, id: r.id, seen: r.seen } : { kind: r.kind, id: r.id }))
    if (items.length === 0) return
    setMessage(null)
    startTransition(async () => {
      const res = await approveMany(items, orgSlug)
      setSelected(new Set())
      setMessage(
        res.failed > 0
          ? { ok: false, text: `${res.approved} approved, ${res.failed} failed: ${res.firstError ?? "not allowed or already handled"}` }
          : { ok: true, text: `${res.approved} approved` }
      )
    })
  }

  function sendBack(r: Extract<ApprovalRow, { kind: "Timesheet" }>) {
    setMessage(null)
    startTransition(async () => {
      const res = await reviewTimesheet(orgSlug, r.id, false, reason, r.seen)
      if (!res.ok) {
        setMessage({ ok: false, text: res.message ?? "Could not send the timesheet back" })
        return
      }
      setSelected((prev) => {
        const next = new Set(prev)
        next.delete(keyOf(r))
        return next
      })
      setRejectingKey(null)
      setReason("")
      setMessage({ ok: true, text: "Timesheet sent back to the employee" })
    })
  }

  if (rows.length === 0) {
    return (
      <div className="flex flex-col items-center rounded-xl border border-line bg-white px-6 py-14 text-center">
        <CheckCircle2 className="h-10 w-10 text-emerald-500" aria-hidden />
        <p className="mt-3 text-[15px] font-semibold text-ink">You&apos;re all caught up</p>
        <p className="mt-1 text-sm text-muted">New leave requests and timesheets will show here.</p>
        {message && <p className="mt-3 text-sm text-emerald-700">{message.text}</p>}
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-xl border border-line bg-white">
        {/* Select all */}
        <div className="flex items-center gap-3 border-b border-line bg-page/60 px-4 py-2.5">
          <input
            type="checkbox"
            checked={allOn}
            onChange={() => setSelected(allOn ? new Set() : new Set(allKeys))}
            aria-label="Select all requests"
            className="h-4 w-4"
          />
          <span className="text-xs font-medium text-muted">
            {allOn ? "All selected" : `Select all ${rows.length}`}
          </span>
        </div>

        <ul className="divide-y divide-line">
          {rows.map((r) => {
            const k = keyOf(r)
            const on = selected.has(k)
            const KindIcon = r.kind === "Leave" ? CalendarOff : Clock
            return (
              <li key={k} className={on ? "bg-brand-tint/30" : undefined}>
                <div className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center">
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                    <input type="checkbox" checked={on} onChange={() => toggle(k)} className="h-4 w-4 flex-shrink-0" />
                    <Avatar name={r.employeeName} image={r.employeeImage} className="h-10 w-10 text-[13px]" />
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-semibold text-ink">{r.employeeName}</span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-page px-2 py-0.5 text-[11px] font-medium text-ink">
                          <KindIcon className="h-3 w-3 text-brand" aria-hidden /> {r.kind}
                        </span>
                      </span>
                      <span className="block truncate text-sm text-ink">{r.request}</span>
                      <span className="block truncate text-xs text-muted">{r.details}</span>
                      <span className={`block text-xs ${r.overdue ? "font-semibold text-amber-800" : "text-muted"}`}>{r.waiting}</span>
                    </span>
                  </label>

                  <div className="flex flex-shrink-0 items-center gap-2 pl-7 sm:pl-0">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${
                        r.safe ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-amber-50 text-amber-800 ring-amber-200"
                      }`}
                    >
                      {r.safe ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> : <AlertTriangle className="h-3.5 w-3.5" aria-hidden />}
                      {r.checkLabel}
                    </span>
                    {r.kind === "Timesheet" && (
                      <Link href={`/${orgSlug}/timesheets?tab=approvals&id=${r.id}`} className="inline-flex h-8 items-center rounded-lg border border-line bg-white px-3 text-[13px] font-semibold text-ink hover:bg-page">View</Link>
                    )}
                    {r.kind === "Timesheet" && (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => {
                          setRejectingKey(rejectingKey === k ? null : k)
                          setReason("")
                        }}
                        className="h-8 px-3 inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white text-[13px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
                      >
                        {rejectingKey === k ? <><X className="h-3.5 w-3.5" aria-hidden /> Cancel</> : "Reject"}
                      </button>
                    )}
                  </div>
                </div>

                {r.kind === "Timesheet" && rejectingKey === k && (
                  <div className="flex flex-col gap-2 px-4 pb-3.5 sm:flex-row sm:pl-[4.75rem]">
                    <label htmlFor={`reason-${k}`} className="sr-only">Reason for sending back</label>
                    <input
                      id={`reason-${k}`}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      maxLength={500}
                      placeholder="Why is it being sent back? The employee will see this."
                      className="h-10 min-w-0 flex-1 rounded-lg border border-red-200 bg-white px-3 text-sm text-ink focus:border-red-400 focus:outline-none focus:ring-2 focus:ring-red-100"
                      autoFocus
                    />
                    <button
                      type="button"
                      disabled={pending || reason.trim().length < 3}
                      onClick={() => sendBack(r)}
                      className="h-10 px-4 rounded-lg bg-red-600 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                    >
                      Send back
                    </button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </div>

      {/* Action bar: stays at the bottom of the screen while scrolling */}
      <div className="sticky bottom-4 z-10 flex flex-col gap-3 rounded-xl border border-line bg-white/95 px-4 py-3 shadow-[0_8px_24px_rgba(10,39,53,0.10)] backdrop-blur sm:flex-row sm:items-center">
        <p className="flex-1 text-sm text-ink" aria-live="polite">
          <span className="font-semibold tabular-nums">{selected.size}</span> of {rows.length} selected
          {message && (
            <span className={`ml-3 ${message.ok ? "text-emerald-700" : "text-red-700"}`}>{message.text}</span>
          )}
        </p>
        <button
          type="button"
          onClick={approveSelected}
          disabled={pending || selected.size === 0}
          className="h-10 px-5 inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
        >
          <Check className="h-4 w-4" aria-hidden />
          {pending ? "Working…" : `Approve selected (${selected.size})`}
        </button>
      </div>
    </div>
  )
}
