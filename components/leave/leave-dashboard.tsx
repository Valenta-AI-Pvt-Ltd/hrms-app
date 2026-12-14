"use client"

import { Fragment, useMemo, useState, useTransition } from "react"
import { Calendar, CheckCircle, XCircle, Clock, Plus, AlertTriangle, Inbox } from "lucide-react"
import { cn } from "@/lib/utils"
import { available as daysLeft, entitled } from "@/lib/leave-math"
import { contextFor, dayOff, workingDays, type CalendarData } from "@/lib/calendar"
import { format } from "date-fns"
import { applyLeave, approveLeave, rejectLeave, cancelLeave } from "@/server/actions/leave"

type LeaveType = {
  id: string
  name: string
  code: string
  daysAllowed: number
  isPaid: boolean
  isActive?: boolean
}

type LeaveBalance = {
  id: string
  allocated: number
  adjusted?: number
  used: number
  pending: number
  carried: number
  leaveType: LeaveType
}

type LeaveRequest = {
  id: string
  fromDate: Date
  toDate: Date
  days: number
  reason: string | null
  status: string
  leaveType: { name: string; code: string }
}

type PendingRequest = {
  id: string
  fromDate: Date
  toDate: Date
  days: number
  reason: string | null
  status: string
  leaveType: { name: string; code: string }
  employee: {
    firstName: string
    lastName: string
    user: { name: string | null }
    department: { name: string } | null
  }
}

type Props = {
  orgId: string
  orgSlug: string
  employeeId: string
  employeeName: string
  isManager: boolean
  leaveTypes: LeaveType[]
  leaveBalances: LeaveBalance[]
  myRequests: LeaveRequest[]
  pendingRequests: PendingRequest[]
  year: number // the current year in the workspace's time zone
  calendar: CalendarData // weekend days and holidays, so the count matches what the server deducts
  locationId: string | null
}

const STATUS_CONFIG: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
  PENDING: {
    label: "Pending",
    color: "bg-amber-50 text-amber-700 border-amber-100",
    icon: <Clock className="h-3 w-3" />,
  },
  APPROVED: {
    label: "Approved",
    color: "bg-emerald-50 text-emerald-700 border-emerald-100",
    icon: <CheckCircle className="h-3 w-3" />,
  },
  REJECTED: {
    label: "Rejected",
    color: "bg-red-50 text-red-700 border-red-100",
    icon: <XCircle className="h-3 w-3" />,
  },
  CANCELLED: {
    label: "Cancelled",
    color: "bg-gray-100 text-gray-500 border-gray-200",
    icon: <XCircle className="h-3 w-3" />,
  },
}

type Tab = "balances" | "apply" | "history" | "approvals"

export function LeaveDashboard({
  orgId, orgSlug, employeeId, employeeName,
  isManager, leaveTypes, leaveBalances, myRequests, pendingRequests, year, calendar, locationId,
}: Props) {
  const [tab, setTab] = useState<Tab>("balances")
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [rejectingId, setRejectingId] = useState<string | null>(null)
  const [rejectReason, setRejectReason] = useState("")

  const [form, setForm] = useState({
    leaveTypeId: leaveTypes[0]?.id ?? "",
    fromDate: "",
    toDate: "",
    reason: "",
  })

  const selectedBalance = leaveBalances.find((b) => b.leaveType.id === form.leaveTypeId)
  const available = selectedBalance
    ? daysLeft(selectedBalance)
    : 0

  const dayCtx = useMemo(() => contextFor(calendar, locationId), [calendar, locationId])
  const { requestedDays, holidaysInRange } = (() => {
    const none = { requestedDays: 0, holidaysInRange: [] as string[] }
    if (!form.fromDate || !form.toDate) return none
    const start = new Date(form.fromDate + "T00:00:00Z")
    const end = new Date(form.toDate + "T00:00:00Z")
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || end < start) return none
    if (end.getTime() - start.getTime() > 366 * 86400000) return none
    const names: string[] = []
    for (let t = start.getTime(); t <= end.getTime(); t += 86400000) {
      const off = dayOff(dayCtx, new Date(t))
      if (off?.kind === "holiday") names.push(off.name)
    }
    return { requestedDays: workingDays(dayCtx, start, end), holidaysInRange: names }
  })()

  function showMessage(type: "success" | "error", msg: string) {
    if (type === "success") { setSuccess(msg); setError(null) }
    else { setError(msg); setSuccess(null) }
    setTimeout(() => { setSuccess(null); setError(null) }, 6000)
  }

  function handleApply(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    startTransition(async () => {
      const result = await applyLeave({
        employeeId, leaveTypeId: form.leaveTypeId,
        fromDate: form.fromDate, toDate: form.toDate,
        reason: form.reason, orgId, orgSlug,
      })
      if (!result.ok) {
        showMessage("error", result.message ?? "Failed to apply")
        return
      }
      showMessage("success", "Leave applied for " + (result.days ?? 0) + " days. Pending approval.")
      setForm((p) => ({ ...p, fromDate: "", toDate: "", reason: "" }))
      setTab("history")
    })
  }

  function handleApprove(requestId: string) {
    startTransition(async () => {
      const result = await approveLeave({ requestId, orgId, orgSlug })
      if (!result.ok) {
        showMessage("error", result.message ?? "Failed to approve")
        return
      }
      showMessage("success", "Leave approved")
    })
  }

  function handleReject(requestId: string) {
    if (!rejectReason.trim()) { setError("Please enter a reason"); return }
    startTransition(async () => {
      const result = await rejectLeave({ requestId, reason: rejectReason, orgId, orgSlug })
      if (!result.ok) {
        showMessage("error", result.message ?? "Failed to reject")
        return
      }
      showMessage("success", "Leave rejected")
      setRejectingId(null)
      setRejectReason("")
    })
  }

  function handleCancel(requestId: string) {
    startTransition(async () => {
      const result = await cancelLeave({ requestId, orgId, orgSlug })
      if (!result.ok) {
        showMessage("error", result.message ?? "Failed to cancel")
        return
      }
      showMessage("success", "Leave request cancelled")
    })
  }

  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: "balances", label: "My balances" },
    { id: "apply", label: "Apply for leave" },
    { id: "history", label: "My requests", count: myRequests.filter((r) => r.status === "PENDING").length || undefined },
    ...(isManager ? [{ id: "approvals" as Tab, label: "Approvals", count: pendingRequests.length || undefined }] : []),
  ]

  // Summary figures for the strip
  const activeBalances = leaveBalances.filter((b) => b.leaveType.isActive !== false)
  const totalLeft = activeBalances.reduce((n, b) => n + Math.max(0, daysLeft(b)), 0)
  const totalUsed = leaveBalances.reduce((n, b) => n + b.used, 0)
  const totalPending = leaveBalances.reduce((n, b) => n + b.pending, 0)
  const myOpen = myRequests.filter((r) => r.status === "PENDING").length
  const figures = [
    { label: "Days available", value: totalLeft, icon: Calendar, attention: false },
    { label: "Used this year", value: totalUsed, icon: CheckCircle, attention: false },
    { label: "Pending approval", value: totalPending, icon: Clock, attention: false },
    isManager
      ? { label: "Waiting for you", value: pendingRequests.length, icon: Inbox, attention: pendingRequests.length > 0 }
      : { label: "My open requests", value: myOpen, icon: Inbox, attention: false },
  ]
  const recent = myRequests.slice(0, 4)

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-ink leading-tight">Leave</h1>
          <p className="text-sm text-muted mt-1">{employeeName}, {year}</p>
        </div>
        <button
          type="button"
          onClick={() => setTab("apply")}
          className="h-10 px-4 inline-flex items-center gap-2 rounded-lg bg-brand text-sm font-semibold text-white hover:bg-brand-dark self-start sm:self-auto"
        >
          <Plus className="h-4 w-4" aria-hidden /> Apply for leave
        </button>
      </div>

      {(error || success) && (
        <div
          role={error ? "alert" : "status"}
          className={cn(
            "flex items-center gap-2 px-4 py-3 rounded-xl border text-sm",
            success ? "bg-emerald-50 border-emerald-200 text-emerald-700" : "bg-red-50 border-red-200 text-red-700"
          )}
        >
          {success ? <CheckCircle className="h-4 w-4 flex-shrink-0" /> : <AlertTriangle className="h-4 w-4 flex-shrink-0" />}
          {success ?? error}
        </div>
      )}

      {/* Summary strip */}
      <section aria-label="Summary" className="grid grid-cols-2 xl:grid-cols-4 gap-px overflow-hidden rounded-xl border border-line bg-line">
        {figures.map(({ label, value, icon: Icon, attention }) => (
          <button
            key={label}
            type="button"
            onClick={() => setTab(label === "Waiting for you" ? "approvals" : label === "My open requests" || label === "Pending approval" ? "history" : "balances")}
            className="relative bg-white px-5 py-4 text-left hover:bg-page transition-colors"
          >
            <span
              className={cn(
                "absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-lg",
                attention ? "bg-brand text-white" : "bg-brand-tint text-brand"
              )}
              aria-hidden
            >
              <Icon className="h-[18px] w-[18px]" />
            </span>
            <span className={cn("block text-[28px] font-semibold leading-none tabular-nums", attention ? "text-brand" : "text-ink")}>
              {value}
            </span>
            <span className="mt-2 block text-sm text-muted">{label}</span>
          </button>
        ))}
      </section>

      {/* Tabs */}
      <nav aria-label="Leave sections" className="max-w-full overflow-x-auto [scrollbar-width:none]">
        <ul className="inline-flex rounded-lg bg-page p-1">
          {tabs.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                onClick={() => setTab(t.id)}
                aria-current={tab === t.id ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2 whitespace-nowrap rounded-md px-3 py-1.5 text-sm transition-colors",
                  tab === t.id ? "bg-white font-semibold text-ink shadow-sm" : "text-muted hover:text-ink"
                )}
              >
                {t.label}
                {t.count ? (
                  <span className="h-5 min-w-5 px-1.5 rounded-full bg-brand text-white text-[11px] font-semibold flex items-center justify-center tabular-nums">
                    {t.count}
                  </span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      {tab === "balances" && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
          {/* Balance cards */}
          <ul className="xl:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {leaveBalances.map((b) => {
              const total = entitled(b)
              const remaining = Math.max(0, total - b.used)
              const left = total > 0 ? remaining / total : 0
              const R = 26
              const C = 2 * Math.PI * R
              return (
                <li key={b.id} className="flex flex-col rounded-xl border border-line bg-white p-5">
                  <div className="flex items-start gap-4">
                    {/* Ring: days left out of the total */}
                    <div className="relative h-16 w-16 flex-shrink-0">
                      <svg viewBox="0 0 64 64" className="h-16 w-16 -rotate-90" aria-hidden>
                        <circle cx="32" cy="32" r={R} fill="none" stroke="currentColor" strokeWidth="6" className="text-page" />
                        <circle
                          cx="32" cy="32" r={R} fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round"
                          className="text-brand"
                          strokeDasharray={C}
                          strokeDashoffset={C * (1 - left)}
                        />
                      </svg>
                      <span className="absolute inset-0 flex items-center justify-center text-base font-semibold text-ink tabular-nums">
                        {remaining}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-semibold text-ink truncate">{b.leaveType.name}</p>
                      <p className="mt-0.5 text-sm text-muted">
                        <span className="font-semibold text-ink tabular-nums">{remaining}</span> of {total} days left
                      </p>
                      <span className="mt-2 inline-flex items-center gap-1.5">
                        <span className={cn(
                          "rounded-full px-2 py-0.5 text-[11px] font-medium",
                          b.leaveType.isPaid ? "bg-brand-tint text-brand" : "bg-page text-muted"
                        )}>
                          {b.leaveType.isPaid ? "Paid" : "Unpaid"}
                        </span>
                        {b.leaveType.isActive === false && (
                          <span className="rounded-full bg-page px-2 py-0.5 text-[11px] font-medium text-muted">Archived</span>
                        )}
                      </span>
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-1.5 border-t border-line pt-3 text-xs">
                    <span className="rounded-md bg-page px-2 py-1 text-ink">Used <span className="font-semibold tabular-nums">{b.used}</span></span>
                    {b.pending > 0 && (
                      <span className="rounded-md bg-amber-50 px-2 py-1 text-amber-800">Pending <span className="font-semibold tabular-nums">{b.pending}</span></span>
                    )}
                    {b.carried > 0 && (
                      <span className="rounded-md bg-page px-2 py-1 text-ink">Carried <span className="font-semibold tabular-nums">{b.carried}</span></span>
                    )}
                  </div>
                </li>
              )
            })}
            {leaveBalances.length === 0 && (
              <li className="sm:col-span-2 rounded-xl border border-dashed border-gray-300 px-6 py-10 text-center text-sm text-muted">
                No leave types are set up yet.
              </li>
            )}
          </ul>

          {/* Recent requests */}
          <section aria-labelledby="recent-heading" className="rounded-xl border border-line bg-white">
            <div className="flex items-center justify-between px-5 pt-4 pb-3">
              <h2 id="recent-heading" className="text-[15px] font-semibold text-ink">Recent requests</h2>
              {myRequests.length > 0 && (
                <button type="button" onClick={() => setTab("history")} className="text-sm font-semibold text-brand hover:text-brand-dark">
                  See all
                </button>
              )}
            </div>
            {recent.length === 0 ? (
              <div className="px-5 pb-5">
                <p className="text-sm text-muted">You have not asked for any leave yet.</p>
                <button
                  type="button"
                  onClick={() => setTab("apply")}
                  className="mt-3 h-9 px-3 inline-flex items-center gap-1.5 rounded-lg border border-gray-300 text-sm font-semibold text-ink hover:bg-page"
                >
                  <Plus className="h-4 w-4" aria-hidden /> Apply for leave
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-line border-t border-line">
                {recent.map((r) => {
                  const st = STATUS_CONFIG[r.status] ?? STATUS_CONFIG.PENDING
                  return (
                    <li key={r.id} className="flex items-center gap-3 px-5 py-3">
                      <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-brand-tint text-brand">
                        <Calendar className="h-4 w-4" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-ink">{r.leaveType.name}</span>
                        <span className="block truncate text-xs text-muted">
                          {format(new Date(r.fromDate), "d MMM")}
                          {format(new Date(r.fromDate), "d MMM") !== format(new Date(r.toDate), "d MMM") ? ` – ${format(new Date(r.toDate), "d MMM")}` : ""}
                          , {r.days} {r.days === 1 ? "day" : "days"}
                        </span>
                      </span>
                      <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium", st.color)}>
                        {st.icon} {st.label}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </div>
      )}

      {tab === "apply" && (
        <form onSubmit={handleApply} className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
          {/* Form */}
          <div className="xl:col-span-2 space-y-5 rounded-xl border border-line bg-white p-5 sm:p-6">
            <fieldset>
              <legend className="text-sm font-semibold text-ink">Leave type</legend>
              <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {leaveTypes.map((lt) => {
                  const bal = leaveBalances.find((b) => b.leaveType.id === lt.id)
                  const avail = bal ? daysLeft(bal) : 0
                  const on = form.leaveTypeId === lt.id
                  return (
                    <button
                      key={lt.id}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, leaveTypeId: lt.id }))}
                      aria-pressed={on}
                      className={cn(
                        "rounded-xl border p-3 text-left transition-colors",
                        on ? "border-brand bg-brand-tint ring-2 ring-brand/20" : "border-line bg-white hover:border-brand/40"
                      )}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className={cn("truncate text-sm font-semibold", on ? "text-brand" : "text-ink")}>{lt.name}</span>
                        {on && <CheckCircle className="h-4 w-4 flex-shrink-0 text-brand" aria-hidden />}
                      </span>
                      <span className="mt-0.5 block text-xs text-muted">
                        <span className="font-semibold text-ink tabular-nums">{avail}</span> days left
                      </span>
                    </button>
                  )
                })}
              </div>
            </fieldset>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="leave-from" className="block mb-1.5 text-sm font-semibold text-ink">From</label>
                <input
                  id="leave-from"
                  type="date"
                  value={form.fromDate}
                  onChange={(e) => setForm((p) => ({ ...p, fromDate: e.target.value }))}
                  required
                  className="h-11 w-full px-3 rounded-lg border border-gray-300 text-sm text-ink focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                />
              </div>
              <div>
                <label htmlFor="leave-to" className="block mb-1.5 text-sm font-semibold text-ink">To</label>
                <input
                  id="leave-to"
                  type="date"
                  value={form.toDate}
                  min={form.fromDate}
                  onChange={(e) => setForm((p) => ({ ...p, toDate: e.target.value }))}
                  required
                  className="h-11 w-full px-3 rounded-lg border border-gray-300 text-sm text-ink focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                />
              </div>
            </div>

            <div>
              <label htmlFor="leave-reason" className="block mb-1.5 text-sm font-semibold text-ink">
                Reason <span className="font-normal text-muted">(optional)</span>
              </label>
              <textarea
                id="leave-reason"
                value={form.reason}
                onChange={(e) => setForm((p) => ({ ...p, reason: e.target.value }))}
                rows={4}
                placeholder="A short note for your manager"
                className="w-full px-3 py-2.5 rounded-lg border border-gray-300 text-sm text-ink focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/20 resize-none"
              />
            </div>

            <div className="flex flex-wrap gap-2 border-t border-line pt-5">
              <button
                type="submit"
                disabled={isPending || requestedDays === 0 || requestedDays > available}
                className="h-11 px-5 inline-flex items-center gap-2 rounded-lg bg-brand text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
              >
                {isPending ? "Submitting…" : "Submit leave request"}
              </button>
              <button
                type="button"
                onClick={() => setTab("balances")}
                className="h-11 px-4 rounded-lg border border-gray-300 text-sm font-semibold text-ink hover:bg-page"
              >
                Cancel
              </button>
            </div>
          </div>

          {/* Live summary */}
          <aside aria-label="Request summary" className="rounded-xl border border-line bg-white p-5 sm:p-6">
            <h2 className="text-[15px] font-semibold text-ink">Summary</h2>
            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted">Leave type</dt>
                <dd className="font-semibold text-ink truncate">{selectedBalance?.leaveType.name ?? leaveTypes.find((t) => t.id === form.leaveTypeId)?.name ?? "Pick one"}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted">Available now</dt>
                <dd className="font-semibold text-ink tabular-nums">{available} days</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted">Working days asked</dt>
                <dd className="font-semibold text-ink tabular-nums">{requestedDays || "—"}</dd>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
                <dt className="text-muted">Left after this</dt>
                <dd className={cn("font-semibold tabular-nums", requestedDays > available ? "text-red-600" : "text-ink")}>
                  {requestedDays > 0 ? `${available - requestedDays} days` : "—"}
                </dd>
              </div>
            </dl>

            {requestedDays > 0 && (
              <p
                className={cn(
                  "mt-4 flex items-start gap-2 rounded-lg px-3 py-2.5 text-sm",
                  requestedDays > available ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"
                )}
              >
                {requestedDays > available ? (
                  <><AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden /> Not enough days left. Pick fewer days or another leave type.</>
                ) : (
                  <><CheckCircle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden /> You have enough days for this request.</>
                )}
              </p>
            )}
            {holidaysInRange.length > 0 && (
              <p className="mt-3 text-xs text-muted">
                Not counted: {holidaysInRange.join(", ")} (holiday{holidaysInRange.length > 1 ? "s" : ""}).
              </p>
            )}
            <p className="mt-4 text-xs text-muted">Weekends and holidays are not counted. Your manager is told as soon as you submit.</p>
          </aside>
        </form>
      )}

      {tab === "history" && (
        <div>
          {myRequests.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-gray-300 py-14 text-center">
              <Calendar className="h-10 w-10 text-gray-300 mb-3" aria-hidden />
              <p className="font-semibold text-ink">No leave requests yet</p>
              <button onClick={() => setTab("apply")} className="mt-3 text-sm font-semibold text-brand hover:text-brand-dark">
                Apply for leave
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-line bg-white">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-line bg-page/60 text-left text-xs font-medium text-muted">
                    <th className="px-4 py-2.5 font-medium">Leave type</th>
                    <th className="px-4 py-2.5 font-medium">Dates</th>
                    <th className="px-4 py-2.5 font-medium">Days</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="px-4 py-2.5"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {myRequests.map((req) => {
                    const status = STATUS_CONFIG[req.status] ?? STATUS_CONFIG.PENDING
                    return (
                      <tr key={req.id} className="hover:bg-page/50">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-ink">{req.leaveType.name}</p>
                          {req.reason && <p className="mt-0.5 max-w-xs truncate text-xs text-muted">{req.reason}</p>}
                        </td>
                        <td className="px-4 py-3 text-ink whitespace-nowrap">
                          {format(new Date(req.fromDate), "d MMM")} – {format(new Date(req.toDate), "d MMM yyyy")}
                        </td>
                        <td className="px-4 py-3 font-semibold text-ink tabular-nums">{req.days}</td>
                        <td className="px-4 py-3">
                          <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium", status.color)}>
                            {status.icon} {status.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {req.status === "PENDING" && (
                            <button
                              onClick={() => handleCancel(req.id)}
                              disabled={isPending}
                              className="h-8 px-3 rounded-lg border border-gray-300 text-[13px] font-semibold text-ink hover:border-red-200 hover:text-red-700 disabled:opacity-50"
                            >
                              Cancel request
                            </button>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === "approvals" && isManager && (
        <div>
          {pendingRequests.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-gray-300 py-14 text-center">
              <CheckCircle className="h-10 w-10 text-emerald-500 mb-3" aria-hidden />
              <p className="font-semibold text-ink">You&apos;re all caught up</p>
              <p className="text-sm text-muted">New leave requests from your team will show here.</p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-line bg-white">
              <table className="w-full min-w-[820px] text-sm">
                <thead>
                  <tr className="border-b border-line bg-page/60 text-left text-xs font-medium text-muted">
                    <th className="px-4 py-2.5 font-medium">Employee</th>
                    <th className="px-4 py-2.5 font-medium">Leave type</th>
                    <th className="px-4 py-2.5 font-medium">Dates</th>
                    <th className="px-4 py-2.5 font-medium">Days</th>
                    <th className="px-4 py-2.5 font-medium">Reason</th>
                    <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingRequests.map((req) => {
                    const rejecting = rejectingId === req.id
                    return (
                      <Fragment key={req.id}>
                        <tr className={cn("border-t border-line first:border-t-0", rejecting ? "bg-red-50/40" : "hover:bg-page/50")}>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-brand-tint text-xs font-semibold text-brand">
                                {req.employee.firstName[0]}{req.employee.lastName[0]}
                              </span>
                              <span className="min-w-0">
                                <span className="block truncate font-semibold text-ink">{req.employee.firstName} {req.employee.lastName}</span>
                                <span className="block truncate text-xs text-muted">{req.employee.department?.name ?? "No department"}</span>
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-ink">{req.leaveType.name}</td>
                          <td className="px-4 py-3 text-ink whitespace-nowrap">
                            {format(new Date(req.fromDate), "d MMM")} – {format(new Date(req.toDate), "d MMM yyyy")}
                          </td>
                          <td className="px-4 py-3 font-semibold text-ink tabular-nums">{req.days}</td>
                          <td className="px-4 py-3 max-w-[14rem] truncate text-muted">{req.reason || "—"}</td>
                          <td className="px-4 py-3">
                            <div className="flex justify-end gap-2">
                              <button
                                onClick={() => handleApprove(req.id)}
                                disabled={isPending || rejecting}
                                className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 text-[13px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                              >
                                <CheckCircle className="h-3.5 w-3.5" aria-hidden /> Approve
                              </button>
                              <button
                                onClick={() => { setRejectingId(rejecting ? null : req.id); setRejectReason("") }}
                                disabled={isPending}
                                className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white text-[13px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                              >
                                <XCircle className="h-3.5 w-3.5" aria-hidden /> {rejecting ? "Cancel" : "Reject"}
                              </button>
                            </div>
                          </td>
                        </tr>
                        {rejecting && (
                          <tr className="bg-red-50/40">
                            <td colSpan={6} className="px-4 pb-3">
                              <div className="flex flex-col gap-2 sm:flex-row sm:pl-12">
                                <label htmlFor={`reject-${req.id}`} className="sr-only">Reason for rejection</label>
                                <input
                                  id={`reject-${req.id}`}
                                  type="text"
                                  placeholder="Why is it being rejected? The employee will see this."
                                  value={rejectReason}
                                  onChange={(e) => setRejectReason(e.target.value)}
                                  className="h-10 min-w-0 flex-1 rounded-lg border border-red-200 bg-white px-3 text-sm text-ink focus:outline-none focus:border-red-400 focus:ring-2 focus:ring-red-100"
                                  autoFocus
                                />
                                <button
                                  onClick={() => handleReject(req.id)}
                                  disabled={isPending}
                                  className="h-10 px-4 rounded-lg bg-red-600 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                                >
                                  Confirm rejection
                                </button>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  )
}