"use client"

import { SHORT_DATE } from "@/lib/display"
import { useDisplay } from "@/components/display-provider"
import { useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { ApplyForm, type ApplyHelp } from "@/components/leave/apply-form"
import { CERTIFICATE_ACCEPT, MAX_CERTIFICATE_BYTES } from "@/lib/leave-fields"
import { Calendar, CheckCircle, XCircle, Clock, Plus, AlertTriangle, Inbox, Paperclip } from "lucide-react"
import { cn } from "@/lib/utils"
import { available as daysLeft, entitled } from "@/lib/leave-math"
import type { CalendarData } from "@/lib/calendar"
import { cancelLeave } from "@/server/actions/leave"

type LeaveType = {
  id: string
  name: string
  code: string
  madeByApp: boolean
  daysAllowed: number
  isPaid: boolean
  lopWhenShort?: boolean
  isActive?: boolean
}

type LeaveBalance = {
  id: string
  allocated: number
  adjusted?: number
  creditUsed?: number
  creditLeft?: number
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
  lopDays?: number
  reason: string | null
  status: string
  leaveType: { name: string; code: string }
  note: string // "from the second half", or ""
  lines: string[] // the extra fields
  fileName: string | null
  certificate: { need: "none" | "optional" | "required"; due: string | null }
}

type Props = {
  orgId: string
  orgSlug: string
  employeeId: string
  leaveTypes: LeaveType[]
  leaveBalances: LeaveBalance[]
  myRequests: LeaveRequest[]
  calendar: CalendarData // weekend days and holidays, so the count matches what the server deducts
  locationId: string | null
  extra: React.ReactNode // comp off and granted days
  extraCount: number // comp off requests that wait
  help: ApplyHelp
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

type Tab = "balances" | "apply" | "history" | "extra"

export function LeaveDashboard({
  orgId, orgSlug, leaveTypes, leaveBalances, myRequests, calendar, locationId, extra, extraCount, help,
}: Props) {
  const show = useDisplay()
  const [tab, setTab] = useState<Tab>("balances")
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  function showMessage(type: "success" | "error", msg: string) {
    if (type === "success") { setSuccess(msg); setError(null) }
    else { setError(msg); setSuccess(null) }
    setTimeout(() => { setSuccess(null); setError(null) }, 6000)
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
    { id: "extra", label: "Comp off and extra days", count: extraCount || undefined },
  ]

  // Summary figures for the strip
  const activeBalances = leaveBalances.filter((b) => b.leaveType.isActive !== false)
  const totalLeft = activeBalances.reduce((n, b) => n + Math.max(0, daysLeft(b)), 0)
  const totalUsed = leaveBalances.reduce((n, b) => n + b.used, 0)
  const totalPending = leaveBalances.reduce((n, b) => n + b.pending, 0)
  const myOpen = myRequests.filter((r) => r.status === "PENDING").length
  const figures = [
    { label: "Days available", value: totalLeft, icon: Calendar },
    { label: "Used this year", value: totalUsed, icon: CheckCircle },
    { label: "Pending approval", value: totalPending, icon: Clock },
    { label: "My open requests", value: myOpen, icon: Inbox },
  ]
  const recent = myRequests.slice(0, 4)

  return (
    <div className="space-y-5">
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
        {figures.map(({ label, value, icon: Icon }) => (
          <button
            key={label}
            type="button"
            onClick={() => setTab(label === "My open requests" || label === "Pending approval" ? "history" : "balances")}
            className="relative bg-white px-5 py-4 text-left hover:bg-page transition-colors"
          >
            <span
              className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-lg bg-brand-tint text-brand"
              aria-hidden
            >
              <Icon className="h-[18px] w-[18px]" />
            </span>
            <span className="block text-[28px] font-semibold leading-none tabular-nums text-ink">
              {value}
            </span>
            <span className="mt-2 block text-sm text-muted">{label}</span>
          </button>
        ))}
      </section>

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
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
        {tab !== "apply" && (
          <button type="button" onClick={() => setTab("apply")} className="h-10 px-4 inline-flex items-center gap-2 rounded-lg bg-brand text-sm font-semibold text-white hover:bg-brand-dark">
            <Plus className="h-4 w-4" aria-hidden /> Apply for leave
          </button>
        )}
      </div>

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
                    {(b.creditLeft ?? 0) > 0 && (
                      <span className="rounded-md bg-brand-tint px-2 py-1 text-brand-dark">Extra, with an end date <span className="font-semibold tabular-nums">{b.creditLeft}</span></span>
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
                          {show.day(r.fromDate, SHORT_DATE)}
                          {show.day(r.fromDate, SHORT_DATE) !== show.day(r.toDate, SHORT_DATE) ? ` – ${show.day(r.toDate, SHORT_DATE)}` : ""}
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
        <ApplyForm
          orgSlug={orgSlug}
          types={leaveTypes}
          balances={leaveBalances}
          calendar={calendar}
          locationId={locationId}
          help={help}
          onCancel={() => setTab("balances")}
          onDone={(text) => {
            showMessage("success", text)
            setTab("history")
          }}
        />
      )}

      {tab === "extra" && extra}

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
                          {req.lines.map((x) => <p key={x} className="max-w-xs truncate text-xs text-muted">{x}</p>)}
                          <Certificate orgSlug={orgSlug} req={req} />
                        </td>
                        <td className="px-4 py-3 text-ink whitespace-nowrap">
                          {show.range(req.fromDate, req.toDate)}
                          {req.note && <span className="block text-xs text-muted">{req.note}</span>}
                        </td>
                        <td className="px-4 py-3 font-semibold text-ink tabular-nums">
                          {req.days}
                          {!!req.lopDays && <span className="block whitespace-nowrap text-xs font-medium text-amber-800">{req.lopDays} loss of pay</span>}
                        </td>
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
    </div>
  )
}
/** The file of a request, or a button to add it. Shown when this kind of leave asks for one. */
function Certificate({ orgSlug, req }: { orgSlug: string; req: LeaveRequest }) {
  const show = useDisplay()
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const open = ["PENDING", "APPROVED", "AUTO_APPROVED"].includes(req.status)
  if (req.fileName)
    return (
      <a href={`/api/leave-requests/${req.id}`} target="_blank" rel="noreferrer" className="mt-1 inline-flex max-w-xs items-center gap-1 truncate text-xs font-semibold text-brand underline underline-offset-2">
        <Paperclip className="h-3.5 w-3.5 flex-shrink-0" aria-hidden /> {req.fileName}
      </a>
    )
  if (req.certificate.need === "none" || !open) return null
  async function send(file: File | undefined) {
    if (!file) return
    setError(null)
    if (file.size > MAX_CERTIFICATE_BYTES) return setError("The file is larger than 5 MB")
    setBusy(true)
    const form = new FormData()
    form.set("orgSlug", orgSlug)
    form.set("file", file)
    const r = await fetch(`/api/leave-requests/${req.id}`, { method: "POST", body: form }).then((x) => x.json()).catch(() => ({ ok: false, message: "Could not reach the server." }))
    setBusy(false)
    if (!r.ok) return setError(r.message ?? "Not saved")
    router.refresh()
  }
  const late = req.certificate.due && req.certificate.due < new Date().toISOString().slice(0, 10)
  return (
    <div className="mt-1">
      <p className={cn("text-xs font-semibold", req.certificate.need === "required" ? (late ? "text-red-700" : "text-amber-800") : "text-muted")}>
        {req.certificate.need === "required" ? "Certificate missing" : "No certificate"}
        {req.certificate.due && req.certificate.need === "required" && `, ${late ? "was due" : "add it by"} ${show.day(req.certificate.due, SHORT_DATE)}`}
      </p>
      <button type="button" disabled={busy} onClick={() => input.current?.click()} className="mt-1 inline-flex h-7 items-center gap-1 rounded-md border border-gray-300 px-2 text-xs font-semibold text-ink hover:bg-page disabled:opacity-50">
        <Paperclip className="h-3.5 w-3.5" aria-hidden /> {busy ? "Adding…" : "Add certificate"}
      </button>
      <input ref={input} type="file" accept={CERTIFICATE_ACCEPT} hidden aria-label={`Certificate for ${req.leaveType.name}`} onChange={(e) => send(e.target.files?.[0])} />
      {error && <p role="alert" className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  )
}
