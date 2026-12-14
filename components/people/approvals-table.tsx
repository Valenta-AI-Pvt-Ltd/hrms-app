"use client"

import { Fragment, useState, useTransition } from "react"
import { approveMany } from "@/server/actions/dashboard"
import { rejectTimesheet } from "@/server/actions/timesheet-review"
import type { ApprovalRow } from "@/server/employees-people"

export function ApprovalsTable({ rows, orgSlug }: { rows: ApprovalRow[]; orgSlug: string }) {
  const keyOf = (r: ApprovalRow) => r.kind + ":" + r.id
  // Safe requests start ticked, flagged ones don't
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(rows.filter((r) => r.safe).map(keyOf))
  )
  const [pending, startTransition] = useTransition()
  const [message, setMessage] = useState("")
  const [rejectingKey, setRejectingKey] = useState<string | null>(null)
  const [reason, setReason] = useState("")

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
      .map((r) => ({ kind: r.kind, id: r.id }))
    if (items.length === 0) return
    setMessage("")
    startTransition(async () => {
      const res = await approveMany(items, orgSlug)
      setSelected(new Set())
      setMessage(
        res.failed > 0
          ? `${res.approved} approved, ${res.failed} failed: ${res.firstError ?? "not allowed or already handled"}`
          : `${res.approved} approved`
      )
    })
  }

  function sendBack(r: ApprovalRow) {
    setMessage("")
    startTransition(async () => {
      const res = await rejectTimesheet(orgSlug, r.id, reason)
      if (!res.ok) {
        setMessage(res.message ?? "Could not send the timesheet back")
        return
      }
      setSelected((prev) => {
        const next = new Set(prev)
        next.delete(keyOf(r))
        return next
      })
      setRejectingKey(null)
      setReason("")
      setMessage("Timesheet sent back to the employee")
    })
  }

  return (
    <div className="rounded-2xl border border-line bg-white">
      <div className="flex items-center justify-between border-b p-4">
        <span className="text-sm text-gray-500">{rows.length} pending</span>
        <div className="flex items-center gap-3">
          {message && <span className="text-sm text-gray-600">{message}</span>}
          <button
            onClick={approveSelected}
            disabled={pending || selected.size === 0}
            className="rounded-lg border border-brand bg-brand-tint px-4 py-1.5 text-sm font-medium text-brand-dark disabled:opacity-50"
          >
            Approve selected ({selected.size})
          </button>
        </div>
      </div>

      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-gray-500">
            <th className="w-10 p-3" />
            <th className="p-3 font-normal">Employee</th>
            <th className="p-3 font-normal">Request</th>
            <th className="p-3 font-normal">Details</th>
            <th className="p-3 font-normal">Check</th>
            <th className="p-3 font-normal" />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const k = keyOf(r)
            return (
              <Fragment key={k}>
                <tr className="border-t">
                  <td className="p-3">
                    <input
                      type="checkbox"
                      checked={selected.has(k)}
                      onChange={() => toggle(k)}
                      className="h-4 w-4 accent-brand"
                    />
                  </td>
                  <td className="p-3 font-medium">{r.employeeName}</td>
                  <td className="p-3">{r.request}</td>
                  <td className="p-3 text-gray-500">
                    {r.details}
                    <span className={`block text-xs ${r.overdue ? "font-medium text-amber-700" : "text-gray-400"}`}>
                      {r.waiting}
                    </span>
                  </td>
                  <td className="p-3">
                    <span
                      className={`rounded-lg border px-3 py-1 text-xs ${
                        r.safe
                          ? "border-green-600 bg-green-50 text-green-800"
                          : "border-amber-500 bg-amber-50 text-amber-800"
                      }`}
                    >
                      {r.checkLabel}
                    </span>
                  </td>
                  <td className="p-3 text-right">
                    {r.kind === "Timesheet" && (
                      <button
                        disabled={pending}
                        onClick={() => {
                          setRejectingKey(rejectingKey === k ? null : k)
                          setReason("")
                        }}
                        className="rounded-lg border border-red-300 bg-white px-3 py-1 text-xs text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        {rejectingKey === k ? "Cancel" : "Reject"}
                      </button>
                    )}
                  </td>
                </tr>
                {rejectingKey === k && (
                  <tr className="bg-red-50/40">
                    <td />
                    <td colSpan={5} className="p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          value={reason}
                          onChange={(e) => setReason(e.target.value)}
                          maxLength={500}
                          placeholder="Why is it being sent back? The employee will see this."
                          className="min-w-[16rem] flex-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-sm focus:border-red-400 focus:outline-none"
                          autoFocus
                        />
                        <button
                          disabled={pending || reason.trim().length < 3}
                          onClick={() => sendBack(r)}
                          className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
                        >
                          Send back
                        </button>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            )
          })}
          {rows.length === 0 && (
            <tr>
              <td colSpan={6} className="p-6 text-center text-gray-500">
                Nothing pending
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}