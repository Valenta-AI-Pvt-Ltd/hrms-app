"use client"

import { SHORT_DATE } from "@/lib/display"
import { useDisplay } from "@/components/display-provider"
import { useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { ApplyForm, type ApplyHelp } from "@/components/leave/apply-form"
import { CERTIFICATE_ACCEPT, MAX_CERTIFICATE_BYTES } from "@/lib/leave-fields"
import Link from "next/link"
import {
  AlertTriangle, ArrowRight, BadgeCheck, BadgeMinus, CalendarCheck2, CalendarDays, CalendarPlus, Check, CheckCircle, ChevronRight, Clock, Gift,
  History, Hourglass, Inbox, ListChecks, Palmtree, Paperclip, PartyPopper, Plus, Undo2, Wallet, X, XCircle, type LucideIcon,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { available as daysLeft, entitled } from "@/lib/leave-math"
import type { CalendarData } from "@/lib/calendar"
import { cancelLeave } from "@/server/actions/leave"
import { TONES, TypeIcon } from "@/components/leave/leave-look"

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
  AUTO_APPROVED: {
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

const FILTERS: { id: string; label: string; match: string[] }[] = [
  { id: "ALL", label: "All", match: [] },
  { id: "PENDING", label: "Pending", match: ["PENDING"] },
  { id: "APPROVED", label: "Approved", match: ["APPROVED", "AUTO_APPROVED"] },
  { id: "REJECTED", label: "Rejected", match: ["REJECTED"] },
  { id: "CANCELLED", label: "Cancelled", match: ["CANCELLED"] },
]

export function LeaveDashboard({
  orgId, orgSlug, leaveTypes, leaveBalances, myRequests, calendar, locationId, extra, extraCount, help,
}: Props) {
  const show = useDisplay()
  const [tab, setTab] = useState<Tab>("balances")
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [filter, setFilter] = useState("ALL")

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

  const tabs: { id: Tab; label: string; icon: LucideIcon; count?: number }[] = [
    { id: "balances", label: "My balances", icon: Wallet },
    { id: "apply", label: "Apply for leave", icon: CalendarPlus },
    { id: "history", label: "My requests", icon: ListChecks, count: myRequests.filter((r) => r.status === "PENDING").length || undefined },
    { id: "extra", label: "Comp off and extra days", icon: Gift, count: extraCount || undefined },
  ]

  // Summary figures for the strip
  const activeBalances = leaveBalances.filter((b) => b.leaveType.isActive !== false)
  const totalLeft = activeBalances.reduce((n, b) => n + Math.max(0, daysLeft(b)), 0)
  const totalUsed = leaveBalances.reduce((n, b) => n + b.used, 0)
  const totalPending = leaveBalances.reduce((n, b) => n + b.pending, 0)
  const myOpen = myRequests.filter((r) => r.status === "PENDING").length
  const totalAllowed = activeBalances.reduce((n, b) => n + entitled(b), 0)
  const pct = (n: number) => (totalAllowed > 0 ? Math.min(100, Math.round((n / totalAllowed) * 100)) : 0)
  // The soonest request still waiting, for the "Open requests" card
  const nextOpen = myRequests.filter((r) => r.status === "PENDING").sort((a, b) => +new Date(a.fromDate) - +new Date(b.fromDate))[0]
  const figures: { label: string; value: number; unit: string; icon: LucideIcon; tile: string; go: Tab; bar?: { pct: number; cls: string }; note: string }[] = [
    {
      label: "Used this year", value: totalUsed, unit: totalUsed === 1 ? "day" : "days", icon: CalendarCheck2, tile: "bg-brand-tint text-brand", go: "balances",
      bar: { pct: pct(totalUsed), cls: "bg-brand" }, note: `${pct(totalUsed)}% of ${totalAllowed} days`,
    },
    {
      label: "Pending approval", value: totalPending, unit: totalPending === 1 ? "day" : "days", icon: Clock, tile: "bg-amber-50 text-amber-700", go: "history",
      bar: { pct: pct(totalPending), cls: "bg-amber-400" }, note: totalPending ? "Waiting for your manager" : "Nothing waiting",
    },
    {
      label: "Open requests", value: myOpen, unit: myOpen === 1 ? "request" : "requests", icon: Inbox, tile: "bg-ink text-white", go: "history",
      note: nextOpen ? `Next: ${show.range(nextOpen.fromDate, nextOpen.toDate)}` : "All answered",
    },
  ]
  const recent = myRequests.slice(0, 4)
  const shownRequests = filter === "ALL" ? myRequests : myRequests.filter((r) => FILTERS.find((f) => f.id === filter)?.match.includes(r.status))
  // The next few holidays that apply to this person
  const today = new Date().toISOString().slice(0, 10)
  const holidays = calendar.holidays
    .filter((h) => h.date >= today && (h.locationId === null || h.locationId === locationId))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 3)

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

      {/* Summary: the days you can still take, split by type, and three counts */}
      <section aria-label="Summary" className="grid grid-cols-3 gap-3 lg:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))]">
        <div className="relative col-span-3 overflow-hidden rounded-2xl bg-gradient-to-br from-ink via-[#123446] to-brand p-5 text-white shadow-lg shadow-ink/10 motion-safe:animate-[rise_.4s_ease-out] lg:col-span-1">
          <span className="pointer-events-none absolute -right-10 -top-12 h-40 w-40 rounded-full bg-white/5" aria-hidden />
          <span className="pointer-events-none absolute -bottom-16 right-16 h-36 w-36 rounded-full bg-brand-light/10" aria-hidden />
          <div className="relative flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-brand-light">Days you can take</p>
              <p className="mt-1 flex items-baseline gap-2">
                <span className="text-4xl font-semibold tabular-nums leading-none">{totalLeft}</span>
                <span className="text-sm text-white/70">days left this year</span>
              </p>
            </div>
            <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15" aria-hidden>
              <Palmtree className="h-5 w-5" />
            </span>
          </div>
          {totalLeft > 0 && (
            <>
              <div className="relative mt-4 flex h-2.5 overflow-hidden rounded-full bg-white/10" aria-hidden>
                {activeBalances.map((b, i) => {
                  const left = Math.max(0, daysLeft(b))
                  return left > 0 ? <span key={b.id} className="h-full border-r-2 border-ink/40 last:border-0" style={{ width: `${(left / totalLeft) * 100}%`, background: TONES[i % TONES.length].bar }} /> : null
                })}
              </div>
              <ul className="relative mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-white/80">
                {activeBalances.map((b, i) => (
                  <li key={b.id} className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full" style={{ background: TONES[i % TONES.length].bar }} aria-hidden />
                    {b.leaveType.name} <span className="font-semibold tabular-nums text-white">{Math.max(0, daysLeft(b))}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        {figures.map(({ label, value, unit, icon: Icon, tile, go, bar, note }, i) => (
          <button
            key={label}
            type="button"
            onClick={() => setTab(go)}
            style={{ animationDelay: `${(i + 1) * 60}ms` }}
            className="group flex min-w-0 flex-col rounded-2xl border border-brand-light/40 bg-white p-3.5 text-left transition hover:-translate-y-0.5 hover:border-brand-light hover:shadow-md hover:shadow-ink/5 motion-safe:animate-[rise_.4s_ease-out_both] sm:p-4 lg:p-5"
          >
            <span className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-2.5">
              <span className={cn("flex h-8 w-8 flex-shrink-0 sm:h-9 sm:w-9 items-center justify-center rounded-xl", tile)} aria-hidden>
                <Icon className="h-[18px] w-[18px]" />
              </span>
              <span className="min-w-0 flex-1 text-xs font-semibold leading-tight text-muted sm:text-sm"><span className="sm:hidden">{label.replace(" this year", "").replace(" approval", "").replace("Open requests", "Open")}</span><span className="hidden sm:inline">{label}</span></span>
              <ChevronRight className="hidden h-4 w-4 flex-shrink-0 text-gray-300 transition group-hover:translate-x-0.5 group-hover:text-brand sm:block" aria-hidden />
            </span>
            <span className="mt-3 flex items-baseline gap-1.5 lg:mt-auto lg:pt-4">
              <span className="text-2xl font-semibold leading-none tabular-nums text-ink sm:text-[32px]">{value}</span>
              <span className="text-xs text-muted sm:text-sm">{unit}</span>
            </span>
            <span className="mt-3 hidden border-t border-line pt-3 sm:block">
              {bar && (
                <span className="mb-2 block h-1.5 overflow-hidden rounded-full bg-page" aria-hidden>
                  <span className={cn("block h-full origin-left rounded-full motion-safe:animate-[grow-x_.6s_ease-out]", bar.cls)} style={{ width: `${Math.max(bar.pct, value > 0 ? 3 : 0)}%` }} />
                </span>
              )}
              <span className="block truncate text-xs text-muted">{note}</span>
            </span>
          </button>
        ))}
      </section>

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Leave sections" className="max-w-full overflow-x-auto [scrollbar-width:none]">
          <ul className="inline-flex gap-1 rounded-2xl border border-brand-light/40 bg-white p-1">
            {tabs.map((t) => {
              const on = tab === t.id
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => setTab(t.id)}
                    aria-current={on ? "page" : undefined}
                    className={cn(
                      "flex h-10 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 text-sm font-semibold transition-colors",
                      on ? "bg-ink text-white shadow-sm" : "text-muted hover:bg-brand-tint/50 hover:text-ink"
                    )}
                  >
                    <t.icon className="h-4 w-4" aria-hidden />
                    {t.label}
                    {t.count ? (
                      <span className={cn("flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums", on ? "bg-white text-ink" : "bg-brand text-white")}>
                        {t.count}
                      </span>
                    ) : null}
                  </button>
                </li>
              )
            })}
          </ul>
        </nav>
        {tab !== "apply" && (
          <button type="button" onClick={() => setTab("apply")} className="hidden h-11 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white shadow-sm shadow-brand/30 sm:inline-flex transition hover:bg-brand-dark">
            <Plus className="h-4 w-4" aria-hidden /> Apply for leave
          </button>
        )}
      </div>

      {tab === "balances" && (
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-3">
          {/* Balance cards */}
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:col-span-2 3xl:grid-cols-3">
            {leaveBalances.map((b, i) => {
              const tone = TONES[i % TONES.length]
              const total = entitled(b)
              const remaining = Math.max(0, total - b.used)
              const pct = (n: number) => (total > 0 ? Math.min(100, (n / total) * 100) : 0)
              const pendingShown = Math.min(b.pending, remaining)
              const archived = b.leaveType.isActive === false
              return (
                <li
                  key={b.id}
                  style={{ animationDelay: `${i * 50}ms` }}
                  className={cn("group relative flex flex-col overflow-hidden rounded-2xl border border-brand-light/40 bg-white p-5 transition hover:-translate-y-0.5 hover:border-brand-light hover:shadow-lg hover:shadow-ink/5 motion-safe:animate-[rise_.4s_ease-out_both]", archived && "opacity-70")}
                >
                  <span className="absolute inset-x-0 top-0 h-1" style={{ background: tone.bar }} aria-hidden />
                  <div className="flex items-start gap-3">
                    <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl" style={{ background: tone.soft, color: tone.ink }} aria-hidden>
                      <TypeIcon code={b.leaveType.code} name={b.leaveType.name} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] font-semibold text-ink">{b.leaveType.name}</p>
                      <span className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold", b.leaveType.isPaid ? "bg-emerald-50 text-emerald-800" : "bg-page text-muted")}>
                          {b.leaveType.isPaid ? <BadgeCheck className="h-3 w-3" aria-hidden /> : <BadgeMinus className="h-3 w-3" aria-hidden />}
                          {b.leaveType.isPaid ? "Paid" : "Unpaid"}
                        </span>
                        {archived && <span className="rounded-full bg-page px-2 py-0.5 text-[11px] font-semibold text-muted">Archived</span>}
                      </span>
                    </div>
                  </div>

                  <p className="mt-5 flex items-baseline gap-1.5">
                    <span className="text-[34px] font-semibold leading-none tabular-nums text-ink">{remaining}</span>
                    <span className="text-sm text-muted">of {total} {total === 1 ? "day" : "days"} left</span>
                  </p>

                  {/* Used, then waiting for approval, then what is still free */}
                  <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-page" role="img" aria-label={`${b.used} used, ${b.pending} pending, ${remaining - pendingShown} free of ${total}`}>
                    <span className="h-full bg-ink/80 motion-safe:animate-[grow-x_.6s_ease-out] origin-left" style={{ width: `${pct(b.used)}%` }} />
                    <span className="h-full bg-amber-400 bg-[repeating-linear-gradient(135deg,transparent_0_4px,rgba(255,255,255,.35)_4px_8px)]" style={{ width: `${pct(pendingShown)}%` }} />
                    <span className="h-full origin-left motion-safe:animate-[grow-x_.7s_ease-out]" style={{ width: `${pct(remaining - pendingShown)}%`, background: tone.bar }} />
                  </div>
                  <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
                    <div className="rounded-lg bg-page px-2.5 py-1.5">
                      <dt className="flex items-center gap-1 text-muted"><span className="h-1.5 w-1.5 rounded-full bg-ink/80" aria-hidden />Used</dt>
                      <dd className="mt-0.5 text-sm font-semibold tabular-nums text-ink">{b.used}</dd>
                    </div>
                    <div className={cn("rounded-lg px-2.5 py-1.5", b.pending > 0 ? "bg-amber-50" : "bg-page")}>
                      <dt className={cn("flex items-center gap-1", b.pending > 0 ? "text-amber-800" : "text-muted")}><span className="h-1.5 w-1.5 rounded-full bg-amber-400" aria-hidden />Pending</dt>
                      <dd className={cn("mt-0.5 text-sm font-semibold tabular-nums", b.pending > 0 ? "text-amber-900" : "text-ink")}>{b.pending}</dd>
                    </div>
                    <div className="rounded-lg px-2.5 py-1.5" style={{ background: tone.soft }}>
                      <dt className="flex items-center gap-1" style={{ color: tone.ink }}><span className="h-1.5 w-1.5 rounded-full" style={{ background: tone.bar }} aria-hidden />Free</dt>
                      <dd className="mt-0.5 text-sm font-semibold tabular-nums text-ink">{remaining - pendingShown}</dd>
                    </div>
                  </dl>
                  {((b.creditLeft ?? 0) > 0 || b.carried > 0) && (
                    <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
                      {(b.creditLeft ?? 0) > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-brand-tint px-2 py-1 text-brand-dark"><Hourglass className="h-3 w-3" aria-hidden />Extra, with an end date <span className="font-semibold tabular-nums">{b.creditLeft}</span></span>
                      )}
                      {b.carried > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-page px-2 py-1 text-ink"><Undo2 className="h-3 w-3" aria-hidden />Carried <span className="font-semibold tabular-nums">{b.carried}</span></span>
                      )}
                    </div>
                  )}
                </li>
              )
            })}
            {leaveBalances.length === 0 && (
              <li className="rounded-2xl border border-dashed border-brand-light/60 bg-white px-6 py-12 text-center sm:col-span-2">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-tint text-brand" aria-hidden><Palmtree className="h-5 w-5" /></span>
                <p className="mt-3 font-semibold text-ink">No leave types yet</p>
                <p className="mt-1 text-sm text-muted">Your HR team has not set up any leave types.</p>
              </li>
            )}
          </ul>

          <div className="space-y-5">
            {/* Recent requests */}
            <section aria-labelledby="recent-heading" className="overflow-hidden rounded-2xl border border-brand-light/40 bg-white">
              <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-4">
                <h2 id="recent-heading" className="flex items-center gap-2 text-[15px] font-semibold text-ink">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-tint text-brand" aria-hidden><History className="h-4 w-4" /></span>
                  Recent requests
                </h2>
                {myRequests.length > 0 && (
                  <button type="button" onClick={() => setTab("history")} className="inline-flex items-center gap-0.5 text-sm font-semibold text-brand hover:text-brand-dark">
                    See all <ChevronRight className="h-4 w-4" aria-hidden />
                  </button>
                )}
              </div>
              {recent.length === 0 ? (
                <div className="px-5 py-8 text-center">
                  <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-tint text-brand" aria-hidden><Inbox className="h-5 w-5" /></span>
                  <p className="mt-2 text-sm font-semibold text-ink">No requests yet</p>
                  <p className="mt-0.5 text-xs text-muted">Your leave requests will show here.</p>
                  <button type="button" onClick={() => setTab("apply")} className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand-tint px-3 text-sm font-semibold text-brand ring-1 ring-brand-light/60 hover:bg-brand-light/30">
                    <Plus className="h-4 w-4" aria-hidden /> Apply for leave
                  </button>
                </div>
              ) : (
                <ul className="divide-y divide-line">
                  {recent.map((r) => {
                    const st = STATUS_CONFIG[r.status] ?? STATUS_CONFIG.PENDING
                    const same = show.day(r.fromDate, SHORT_DATE) === show.day(r.toDate, SHORT_DATE)
                    return (
                      <li key={r.id} className="flex items-center gap-3 px-5 py-3.5">
                        <DateBadge date={r.fromDate} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-ink">{r.leaveType.name}</span>
                          <span className="block truncate text-xs text-muted">
                            {show.day(r.fromDate, SHORT_DATE)}{same ? "" : ` – ${show.day(r.toDate, SHORT_DATE)}`}
                          </span>
                          <span className="mt-1 inline-flex items-center gap-1 rounded-md bg-page px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-ink">
                            {r.days} {r.days === 1 ? "day" : "days"}
                          </span>
                        </span>
                        <StatusPill status={r.status} st={st} />
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>

            {/* Next holidays */}
            {holidays.length > 0 && (
              <section aria-labelledby="holidays-heading" className="overflow-hidden rounded-2xl border border-brand-light/40 bg-white">
                <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-4">
                  <h2 id="holidays-heading" className="flex items-center gap-2 text-[15px] font-semibold text-ink">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-tint text-brand" aria-hidden><PartyPopper className="h-4 w-4" /></span>
                    Coming holidays
                  </h2>
                  <Link href={`/${orgSlug}/leave/holidays`} className="inline-flex items-center gap-0.5 text-sm font-semibold text-brand hover:text-brand-dark">
                    All <ChevronRight className="h-4 w-4" aria-hidden />
                  </Link>
                </div>
                <ul className="divide-y divide-line">
                  {holidays.map((h) => (
                    <li key={h.date + h.name} className="flex items-center gap-3 px-5 py-3">
                      <DateBadge date={h.date} soft />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-ink">{h.name}</span>
                        <span className="block text-xs text-muted">{weekday(h.date)}</span>
                      </span>
                      {h.isOptional && <span className="rounded-full bg-page px-2 py-0.5 text-[11px] font-semibold text-muted ring-1 ring-inset ring-line">Optional</span>}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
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
        <div className="space-y-4">
          {myRequests.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-brand-light/60 bg-white py-14 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-tint text-brand" aria-hidden><CalendarDays className="h-5 w-5" /></span>
              <p className="mt-3 font-semibold text-ink">No leave requests yet</p>
              <p className="mt-1 text-sm text-muted">When you ask for leave, it shows here with its status.</p>
              <button type="button" onClick={() => setTab("apply")} className="mt-4 inline-flex h-10 items-center gap-1.5 rounded-xl bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark">
                <Plus className="h-4 w-4" aria-hidden /> Apply for leave
              </button>
            </div>
          ) : (
            <>
              {/* Filter by status */}
              <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]" role="group" aria-label="Show requests">
                {FILTERS.map((f) => {
                  const n = f.id === "ALL" ? myRequests.length : myRequests.filter((r) => f.match.includes(r.status)).length
                  const on = filter === f.id
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFilter(f.id)}
                      aria-pressed={on}
                      className={cn(
                        "inline-flex h-9 flex-shrink-0 items-center gap-2 rounded-full border px-3.5 text-sm font-semibold transition-colors",
                        on ? "border-ink bg-ink text-white" : "border-line bg-white text-ink hover:border-brand-light hover:bg-brand-tint/40"
                      )}
                    >
                      {f.label}
                      <span className={cn("rounded-full px-1.5 text-[11px] tabular-nums", on ? "bg-white/15 text-white" : "bg-page text-muted")}>{n}</span>
                    </button>
                  )
                })}
              </div>

              <ul className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {shownRequests.map((req, i) => {
                  const status = STATUS_CONFIG[req.status] ?? STATUS_CONFIG.PENDING
                  const tone = TONES[Math.max(0, leaveBalances.findIndex((b) => b.leaveType.code === req.leaveType.code)) % TONES.length]
                  const one = show.day(req.fromDate, SHORT_DATE) === show.day(req.toDate, SHORT_DATE)
                  const closed = req.status === "CANCELLED" || req.status === "REJECTED"
                  return (
                    <li
                      key={req.id}
                      style={{ animationDelay: `${i * 40}ms` }}
                      className={cn(
                        "relative flex flex-col overflow-hidden rounded-2xl border border-brand-light/40 bg-white p-4 pl-5 transition hover:border-brand-light hover:shadow-lg hover:shadow-ink/5 motion-safe:animate-[rise_.35s_ease-out_both] sm:p-5 sm:pl-6",
                        closed && "bg-page/40"
                      )}
                    >
                      <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: closed ? "#cbd5e1" : tone.bar }} aria-hidden />

                      {/* Type, reason and status */}
                      <div className="flex items-start gap-3">
                        <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl" style={{ background: tone.soft, color: tone.ink }} aria-hidden>
                          <TypeIcon code={req.leaveType.code} name={req.leaveType.name} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[15px] font-semibold text-ink">{req.leaveType.name}</p>
                          <p className="mt-0.5 line-clamp-1 text-xs text-muted">{req.reason || "No reason given"}</p>
                        </div>
                        <StatusPill status={req.status} st={status} />
                      </div>

                      {/* From → to, and how many days */}
                      <div className="mt-4 flex items-stretch gap-2 rounded-xl bg-page/70 p-2 ring-1 ring-inset ring-line/60">
                        <DateBlock label="From" date={req.fromDate} />
                        {!one && (
                          <>
                            <span className="flex items-center text-gray-300" aria-hidden><ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" /></span>
                            <DateBlock label="To" date={req.toDate} />
                          </>
                        )}
                        <span className="ml-auto flex min-w-[3.25rem] flex-shrink-0 flex-col items-center justify-center rounded-lg px-2 sm:min-w-[4.5rem] sm:px-3 text-center text-white" style={{ background: closed ? "#94a3b8" : tone.bar }}>
                          <span className="text-xl font-semibold leading-none tabular-nums">{req.days}</span>
                          <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-wide text-white/80">{req.days === 1 ? "day" : "days"}</span>
                        </span>
                      </div>
                      {(req.note || !!req.lopDays) && (
                        <p className="mt-2 flex flex-wrap gap-1.5 text-xs">
                          {req.note && <span className="rounded-md bg-page px-2 py-0.5 text-muted">{req.note}</span>}
                          {!!req.lopDays && <span className="rounded-md bg-amber-50 px-2 py-0.5 font-semibold text-amber-800">{req.lopDays} loss of pay</span>}
                        </p>
                      )}

                      <Tracker status={req.status} />

                      {(req.lines.length > 0 || req.fileName || req.certificate.need !== "none") && (
                        <div className="mt-4 space-y-0.5 border-t border-line pt-3">
                          {req.lines.map((x) => <p key={x} className="truncate text-xs text-muted">{x}</p>)}
                          <Certificate orgSlug={orgSlug} req={req} />
                        </div>
                      )}

                      {req.status === "PENDING" && (
                        <div className="mt-4 flex items-center justify-between gap-2 border-t border-line pt-3">
                          <span className="text-xs text-muted">Changed your mind?</span>
                          <button
                            type="button"
                            onClick={() => handleCancel(req.id)}
                            disabled={isPending}
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-red-50 px-3 text-[13px] font-semibold text-red-700 ring-1 ring-inset ring-red-100 transition-colors hover:bg-red-100 disabled:opacity-50"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden /> Cancel request
                          </button>
                        </div>
                      )}
                    </li>
                  )
                })}
                {shownRequests.length === 0 && (
                  <li className="rounded-2xl border border-dashed border-brand-light/60 bg-white px-5 py-12 text-center lg:col-span-2">
                    <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-tint text-brand" aria-hidden><Inbox className="h-5 w-5" /></span>
                    <p className="mt-2 text-sm font-semibold text-ink">No {FILTERS.find((f) => f.id === filter)?.label.toLowerCase()} requests</p>
                  </li>
                )}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  )
}

const MONTH = new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" })
const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", timeZone: "UTC" })
const WEEKDAY = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" })
const asDate = (d: Date | string) => (typeof d === "string" ? new Date(`${d.slice(0, 10)}T00:00:00Z`) : new Date(d))
const weekday = (d: string) => WEEKDAY.format(asDate(d))

/** A small calendar leaf: month on top, day below. */
function DateBadge({ date, soft }: { date: Date | string; soft?: boolean }) {
  const d = asDate(date)
  return (
    <span className={cn("flex w-12 flex-shrink-0 flex-col overflow-hidden rounded-xl text-center ring-1 ring-inset", soft ? "bg-brand-tint/40 ring-brand-light/50" : "bg-white ring-line")} aria-hidden>
      <span className={cn("py-0.5 text-[10px] font-bold uppercase tracking-wide", soft ? "bg-brand-light/40 text-brand" : "bg-ink text-white")}>{MONTH.format(d)}</span>
      <span className="py-1 text-lg font-semibold leading-none tabular-nums text-ink">{DAY.format(d)}</span>
    </span>
  )
}

const FULL_DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
const SHORT_WEEKDAY = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" })

/** One end of a leave: weekday on top, the date below. */
function DateBlock({ label, date }: { label: string; date: Date | string }) {
  const d = asDate(date)
  return (
    <span className="min-w-0 flex-1 rounded-lg bg-white px-2.5 py-1.5 shadow-sm shadow-ink/[0.03] sm:flex-none sm:px-3">
      <span className="block text-[10px] font-semibold uppercase tracking-wide text-muted">{label} · {SHORT_WEEKDAY.format(d)}</span>
      <span className="block whitespace-nowrap text-[13px] font-semibold tabular-nums text-ink sm:text-sm">{FULL_DAY.format(d)}</span>
    </span>
  )
}

/** Where the request is: sent, with the approver, then the decision. */
function Tracker({ status }: { status: string }) {
  const approved = status === "APPROVED" || status === "AUTO_APPROVED"
  const end =
    approved ? { label: "Approved", dot: "bg-emerald-500 text-white", line: "bg-emerald-400" }
    : status === "REJECTED" ? { label: "Rejected", dot: "bg-red-500 text-white", line: "bg-red-300" }
    : status === "CANCELLED" ? { label: "Cancelled", dot: "bg-gray-400 text-white", line: "bg-gray-300" }
    : { label: "Decision", dot: "bg-white text-gray-300 ring-2 ring-inset ring-line", line: "bg-line" }
  const waiting = status === "PENDING"
  const steps = [
    { label: "Sent", dot: "bg-brand text-white", icon: <Check className="h-3 w-3" strokeWidth={3} /> },
    {
      label: waiting ? "With approver" : status === "AUTO_APPROVED" ? "No approval needed" : "Reviewed",
      dot: waiting ? "bg-amber-400 text-white ring-4 ring-amber-100 motion-safe:animate-pulse" : status === "CANCELLED" ? "bg-gray-300 text-white" : "bg-brand text-white",
      icon: waiting ? <Clock className="h-3 w-3" /> : <Check className="h-3 w-3" strokeWidth={3} />,
    },
    { label: end.label, dot: end.dot, icon: approved ? <Check className="h-3 w-3" strokeWidth={3} /> : status === "PENDING" ? null : <X className="h-3 w-3" strokeWidth={3} /> },
  ]
  return (
    <ol className="mt-4 flex items-start" aria-label={`Progress: ${steps.map((s) => s.label).join(", ")}`}>
      {steps.map((s, i) => (
        <li key={i} className="relative flex flex-1 flex-col items-center text-center">
          {i > 0 && <span className={cn("absolute right-1/2 top-2.5 h-0.5 w-full -translate-y-1/2", i === 1 ? (status === "CANCELLED" ? "bg-gray-300" : "bg-brand") : end.line)} aria-hidden />}
          <span className={cn("relative z-[1] flex h-5 w-5 items-center justify-center rounded-full", s.dot)} aria-hidden>{s.icon}</span>
          <span className={cn("mt-1.5 text-[11px] font-semibold leading-tight", i === 2 && status === "PENDING" ? "text-muted" : "text-ink")}>{s.label}</span>
        </li>
      ))}
    </ol>
  )
}

function StatusPill({ status, st }: { status: string; st: { label: string; color: string; icon: React.ReactNode } }) {
  return (
    <span data-status={status} className={cn("inline-flex flex-shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold", st.color)}>
      {st.icon} {st.label}
    </span>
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
