"use client"

import { useEffect, useState, useTransition } from "react"
import { createPortal } from "react-dom"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  AlertTriangle, CalendarDays, CalendarX2, CheckCircle2, ChevronLeft, ChevronRight, Download, Info, ListChecks, LogOut, PenLine, Scale, Search, Trash2, UserX, Users,
  Wallet, X, type LucideIcon,
} from "lucide-react"
import { Avatar } from "@/components/ui/avatar"
import { useDisplay } from "@/components/display-provider"
import { RequiredMark } from "@/components/ui/required-mark"
import { RunMessage } from "@/components/ui/run-message"
import { dayCount, MAX_ADJUST, MAX_ADJUST_REASON, shiftMonth, type LopLine } from "@/lib/loss-of-pay"
import { cn } from "@/lib/utils"
import { adjustLop, lopDetail, undoLopAdjustment } from "@/server/actions/loss-of-pay"
import type { LopDayRow, LopReport } from "@/server/loss-of-pay"

type Props = { orgSlug: string; report: LopReport; department: string; q: string; canExport: boolean }

const WHO = {
  all: "Everyone in the company.",
  team: "You and the people under you.",
  own: "Your own loss of pay.",
}

/**
 * Loss of pay for one month, for payroll: unpaid leave, leave beyond the balance, absence and days
 * without a check-out. HR can add days or give days back. Export gives the same figures as a CSV file.
 */
export function LossOfPay({ orgSlug, report, department, q, canExport }: Props) {
  const [dept, setDept] = useState(department)
  const [text, setText] = useState(q)
  const [open, setOpen] = useState<LopLine | null>(null)
  const base = `/${orgSlug}/leave/loss-of-pay`
  const find = text.trim().toLowerCase()
  const lines = report.lines.filter(
    (l) => (!dept || l.department === dept) && (!find || [l.name, l.code ?? "", l.manager ?? ""].some((v) => v.toLowerCase().includes(find))),
  )
  const total = lines.reduce((a, l) => a + l.lop, 0)
  const withLop = lines.filter((l) => l.lop > 0).length
  const exportHref = `/api/export/loss-of-pay?${new URLSearchParams({ orgSlug, month: report.month, ...(dept ? { department: dept } : {}), ...(find ? { q: text.trim() } : {}) })}`
  const current = report.todayIso.slice(0, 7) === report.month

  const changes = report.adjustments.filter((a) => lines.some((l) => l.employeeId === a.employeeId)).length
  const mine = report.scope === "own" ? lines[0] : null

  return (
    <div className="space-y-5">
      {/* Month and filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-light/40 bg-white p-2">
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-xl bg-page p-1" role="group" aria-label="Month">
            <Link href={`${base}?month=${shiftMonth(report.month, -1)}`} aria-label="Month before" className="flex h-8 w-8 items-center justify-center rounded-lg text-ink hover:bg-white">
              <ChevronLeft className="h-4 w-4" aria-hidden />
            </Link>
            <h2 className="flex min-w-[9.5rem] items-center justify-center gap-1.5 px-1 text-sm font-semibold text-ink">
              <CalendarDays className="h-4 w-4 text-brand" aria-hidden /> {report.monthText}
            </h2>
            <Link href={`${base}?month=${shiftMonth(report.month, 1)}`} aria-label="Month after" className="flex h-8 w-8 items-center justify-center rounded-lg text-ink hover:bg-white">
              <ChevronRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
          {!current ? (
            <Link href={base} className="rounded-lg px-2 py-1 text-sm font-semibold text-brand hover:bg-brand-tint/60">This month</Link>
          ) : (
            <span className="hidden items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500 motion-safe:animate-pulse" aria-hidden /> Month still running
            </span>
          )}
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          {report.scope !== "own" && (
            <>
              <label className="relative w-full min-w-0 sm:w-auto">
                <span className="sr-only">Search</span>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
                <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Name, ID or manager" className="h-10 w-full rounded-xl border border-line bg-white pl-9 pr-3 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 sm:w-56" />
              </label>
              {report.departments.length > 1 && (
                <label>
                  <span className="sr-only">Department</span>
                  <select value={dept} onChange={(e) => setDept(e.target.value)} className="h-10 rounded-xl border border-line bg-white px-3 text-sm text-ink">
                    <option value="">All departments</option>
                    {report.departments.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </label>
              )}
            </>
          )}
          {canExport && (
            <a href={exportHref} className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand-tint px-3.5 text-sm font-semibold text-brand ring-1 ring-brand-light/60 hover:bg-brand-light/30">
              <Download className="h-4 w-4" aria-hidden /> Export
            </a>
          )}
        </div>
      </div>

      {lines.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-brand-light/60 bg-white px-6 py-14 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-tint text-brand"><Wallet className="h-5 w-5" aria-hidden /></span>
          <p className="mt-3 text-[15px] font-semibold text-ink">Nobody to show</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">No one in this view worked here in {report.monthText}.</p>
        </div>
      ) : mine ? (
        /* Just me: my month at a glance, then why */
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-ink via-[#123446] to-brand p-5 text-white shadow-lg shadow-ink/10 sm:p-6">
            <span className="pointer-events-none absolute -right-12 -top-14 h-48 w-48 rounded-full bg-white/5" aria-hidden />
            <div className="relative flex flex-wrap items-center gap-6">
              <PaidRing paid={mine.paid} days={mine.days} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-brand-light">Your pay for {report.monthText}</p>
                <p className="mt-1 flex items-baseline gap-2">
                  <span className="text-5xl font-semibold leading-none tabular-nums">{mine.paid}</span>
                  <span className="text-sm text-white/70">of {mine.days} days paid</span>
                </p>
                <p className={cn("mt-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold", mine.lop ? "bg-amber-400/20 text-amber-200 ring-1 ring-inset ring-amber-300/30" : "bg-emerald-400/20 text-emerald-200 ring-1 ring-inset ring-emerald-300/30")}>
                  {mine.lop ? <AlertTriangle className="h-4 w-4" aria-hidden /> : <CheckCircle2 className="h-4 w-4" aria-hidden />}
                  {mine.lop ? `${dayCount(mine.lop)} loss of pay` : "No loss of pay"}
                </p>
              </div>
            </div>
            <button type="button" onClick={() => setOpen(mine)} className="relative mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-ink hover:bg-brand-tint">
              <ListChecks className="h-4 w-4" aria-hidden /> See the days
            </button>
          </section>

          <section aria-labelledby="why-heading" className="rounded-2xl border border-brand-light/40 bg-white p-5">
            <h2 id="why-heading" className="text-[15px] font-semibold text-ink">Why days are not paid</h2>
            <ul className="mt-3 grid grid-cols-2 gap-2.5">
              {partsOf(mine).map((p) => (
                <li key={p.key} className={cn("flex items-center gap-3 rounded-xl border p-3", p.value ? "border-transparent" : "border-line bg-white")} style={p.value ? { background: p.soft } : undefined}>
                  <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-white" style={{ color: p.color }} aria-hidden><p.icon className="h-4 w-4" /></span>
                  <span className="min-w-0">
                    <span className={cn("block text-lg font-semibold leading-none tabular-nums", p.value ? "text-ink" : "text-muted")}>{p.value > 0 && p.key === "adjusted" ? `+${p.value}` : p.value || "0"}</span>
                    <span className="mt-0.5 block truncate text-xs text-muted">{p.label}</span>
                  </span>
                </li>
              ))}
            </ul>
            {!mine.tracked && <p className="mt-3 rounded-xl bg-page px-3 py-2 text-xs text-muted">You do not check in, so absence is not counted.</p>}
            <p className="mt-3 flex items-start gap-2 text-xs text-muted">
              <Info className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" aria-hidden />
              <span>Paid days are the days of the month minus loss of pay. Days still to come count only for approved leave.{current ? " This month is not over, so absence can still go up." : ""}</span>
            </p>
          </section>
        </div>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card label="People" value={lines.length} sub={WHO[report.scope]} icon={Users} tile="bg-brand-tint text-brand" />
            <Card label="Loss of pay days" value={total} sub="Everyone in this view" icon={Wallet} tile={total ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700"} warn={total > 0} />
            <Card label="People with loss of pay" value={withLop} sub={`of ${lines.length} people`} icon={UserX} tile="bg-red-50 text-red-600" />
            <Card label="HR changes" value={changes} sub="Days added or given back" icon={PenLine} tile="bg-[#efeaf8] text-[#5b3f94]" />
          </dl>

          <section aria-label="Loss of pay by person" className="overflow-hidden rounded-2xl border border-brand-light/40 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
              <h2 className="text-[15px] font-semibold text-ink">By person</h2>
              <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-semibold text-muted" aria-label="Colours">
                {PARTS.filter((p) => p.key !== "adjusted").map((p) => (
                  <li key={p.key} className="flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: p.color }} aria-hidden />{p.label}</li>
                ))}
              </ul>
            </div>
            <ul className="divide-y divide-line">
              {[...lines].sort((a, b) => b.lop - a.lop || a.name.localeCompare(b.name)).map((l) => {
                const parts = partsOf(l)
                return (
                  <li key={l.employeeId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 px-4 py-3.5 transition-colors hover:bg-page/40 sm:px-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1.6fr)_7rem_auto]">
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar name={l.name} className="h-10 w-10 text-xs" />
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-ink">{l.name}</p>
                        <p className="truncate text-xs text-muted">{[l.code ? `#${l.code}` : null, l.department, l.manager ? `reports to ${l.manager}` : null].filter(Boolean).join(" · ")}</p>
                        {!l.tracked && <p className="truncate text-[11px] text-muted">Does not check in, so absence is not counted</p>}
                      </div>
                    </div>
                    {/* The month as a bar: paid, then each reason for loss of pay */}
                    <div className="col-span-2 row-start-2 min-w-0 lg:col-span-1 lg:row-start-auto">
                      <div className="flex h-2.5 overflow-hidden rounded-full bg-emerald-100" role="img" aria-label={`${l.paid} paid of ${l.days}${parts.filter((p) => p.value > 0 && p.key !== "adjusted").map((p) => `, ${p.value} ${p.label.toLowerCase()}`).join("")}`}>
                        {parts.filter((p) => p.key !== "adjusted" && p.value > 0).map((p) => (
                          <span key={p.key} className="h-full" style={{ width: `${(p.value / Math.max(l.days, 1)) * 100}%`, background: p.color }} />
                        ))}
                      </div>
                      <p className="mt-1.5 flex flex-wrap gap-1.5">
                        {parts.filter((p) => p.value !== 0).map((p) => (
                          <span key={p.key} className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold" style={{ background: p.soft, color: p.ink }}>
                            <p.icon className="h-3 w-3" aria-hidden />{p.key === "adjusted" && p.value > 0 ? "+" : ""}{p.value} {p.short}
                          </span>
                        ))}
                        {parts.every((p) => p.value === 0) && <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700"><CheckCircle2 className="h-3 w-3" aria-hidden /> All days paid</span>}
                      </p>
                    </div>
                    <div className="hidden text-right lg:block">
                      <p className={cn("text-xl font-semibold leading-none tabular-nums", l.lop ? "text-amber-700" : "text-muted")}>{l.lop}</p>
                      <p className="mt-1 text-[11px] text-muted">days loss of pay</p>
                      <p className="text-[11px] text-muted"><span className="font-semibold text-ink">{l.paid}/{l.days}</span> paid</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className={cn("text-right lg:hidden")}>
                        <span className={cn("block text-lg font-semibold leading-none tabular-nums", l.lop ? "text-amber-700" : "text-muted")}>{l.lop}</span>
                        <span className="text-[10px] text-muted">{l.paid}/{l.days} paid</span>
                      </span>
                      <button type="button" onClick={() => setOpen(l)} className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-white px-3 text-xs font-semibold text-ink ring-1 ring-inset ring-line hover:bg-brand-tint hover:ring-brand-light">
                        {report.hr ? <><PenLine className="h-3.5 w-3.5" aria-hidden /> <span className="hidden sm:inline">Days & change</span></> : <><ListChecks className="h-3.5 w-3.5" aria-hidden /> <span className="hidden sm:inline">See days</span></>}
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
            <p className="flex items-start gap-2 border-t border-line bg-page/40 px-4 py-3 text-xs text-muted sm:px-5">
              <Info className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" aria-hidden />
              <span>Paid days = days in the month while working here, minus loss of pay. Days still to come count only for leave that is approved.{current ? " This month is not over, so absence can still go up." : ""}</span>
            </p>
          </section>
        </>
      )}

      {open && (
        <Panel
          orgSlug={orgSlug}
          month={report.month}
          monthText={report.monthText}
          line={report.lines.find((l) => l.employeeId === open.employeeId) ?? open}
          hr={report.hr}
          adjustments={report.adjustments.filter((a) => a.employeeId === open.employeeId)}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  )
}

// Each reason a day is not paid, with its colour
const PARTS: { key: "unpaidLeave" | "overBalance" | "absent" | "noCheckout" | "adjusted"; label: string; short: string; color: string; soft: string; ink: string; icon: LucideIcon }[] = [
  { key: "unpaidLeave", label: "Unpaid leave", short: "unpaid", color: "#7a5ab8", soft: "#efeaf8", ink: "#5b3f94", icon: CalendarX2 },
  { key: "overBalance", label: "Beyond balance", short: "beyond balance", color: "#c27a2c", soft: "#fbf0e3", ink: "#8f5516", icon: Scale },
  { key: "absent", label: "Absent", short: "absent", color: "#dc4c4c", soft: "#fdecec", ink: "#a32a2a", icon: UserX },
  { key: "noCheckout", label: "No check-out", short: "no check-out", color: "#e0a526", soft: "#fdf5e1", ink: "#8a6410", icon: LogOut },
  { key: "adjusted", label: "HR change", short: "HR change", color: "#3a5a8c", soft: "#e8eef7", ink: "#2c4870", icon: PenLine },
]
const partsOf = (l: LopLine) => PARTS.map((p) => ({ ...p, value: l[p.key] }))

/** Paid days as a ring. */
function PaidRing({ paid, days }: { paid: number; days: number }) {
  const R = 40
  const C = 2 * Math.PI * R
  const part = days > 0 ? paid / days : 0
  return (
    <span className="relative h-28 w-28 flex-shrink-0" aria-hidden>
      <svg viewBox="0 0 100 100" className="h-28 w-28 -rotate-90">
        <circle cx="50" cy="50" r={R} fill="none" stroke="rgba(255,255,255,.12)" strokeWidth="10" />
        <circle cx="50" cy="50" r={R} fill="none" stroke="#fbbf24" strokeWidth="10" />
        <circle cx="50" cy="50" r={R} fill="none" stroke="#6ee7b7" strokeWidth="10" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - part)} />
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xl font-semibold leading-none tabular-nums">{Math.round(part * 100)}%</span>
        <span className="mt-0.5 text-[10px] text-white/70">paid</span>
      </span>
    </span>
  )
}

function Card({ label, value, sub, warn, icon: Icon, tile }: { label: string; value: number; sub: string; warn?: boolean; icon: LucideIcon; tile: string }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-2xl border border-brand-light/40 bg-white p-3.5 sm:flex-row sm:p-4">
      <span className={cn("flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl", tile)} aria-hidden><Icon className="h-[18px] w-[18px]" /></span>
      <div className="min-w-0">
        <dt className="text-xs font-semibold leading-tight text-muted sm:text-sm">{label}</dt>
        <dd className={cn("text-2xl font-semibold leading-tight tabular-nums", warn ? "text-amber-700" : "text-ink")}>{value}</dd>
        <dd className="hidden truncate text-xs text-muted sm:block">{sub}</dd>
      </div>
    </div>
  )
}

const WHY: Record<string, string> = { absent: "Absent", no_checkout: "No check-out", half_leave: "Half day leave, other half not worked" }

function reasonOf(d: LopDayRow): string {
  const parts = [
    d.lop.unpaidLeave && `${d.detail ?? "Unpaid leave"}${d.lop.unpaidLeave === 0.5 ? " (half)" : ""}`,
    d.lop.overBalance && `${d.detail ?? "Leave"}${d.lop.overBalance === 0.5 ? ", half beyond the balance" : ""}`,
    d.lop.absent && (d.lop.absent === 1 ? "Absent" : "Absent for half the day"),
    d.lop.noCheckout && "Checked in, no check-out",
  ].filter(Boolean)
  return parts.length ? [...new Set(parts)].join(" · ") : (WHY[d.state] ?? d.state)
}

function Panel({ orgSlug, month, monthText, line, hr, adjustments, onClose }: {
  orgSlug: string; month: string; monthText: string; line: LopLine; hr: boolean
  adjustments: LopReport["adjustments"]; onClose: () => void
}) {
  const show = useDisplay()
  const router = useRouter()
  const [days, setDays] = useState<LopDayRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [way, setWay] = useState<"add" | "back">("add")
  const [count, setCount] = useState("1")
  const [reason, setReason] = useState("")

  useEffect(() => {
    let live = true
    lopDetail(orgSlug, line.employeeId, month).then((r) => {
      if (!live) return
      if (r.ok) setDays(r.days)
      else setError(r.message)
    })
    return () => { live = false }
  }, [orgSlug, line.employeeId, month, line.lop])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    document.addEventListener("keydown", onKey)
    document.body.style.overflow = "hidden"
    return () => {
      document.removeEventListener("keydown", onKey)
      document.body.style.overflow = ""
    }
  }, [onClose])

  const save = (e: React.FormEvent) => {
    e.preventDefault()
    const n = Number(count)
    start(async () => {
      const r = await adjustLop(orgSlug, { employeeId: line.employeeId, month, days: way === "add" ? n : -n, reason })
      setMessage({ ok: r.ok, text: r.message ?? (r.ok ? "Saved" : "Not saved") })
      if (r.ok) {
        setReason("")
        setCount("1")
        router.refresh()
      }
    })
  }
  const undo = (id: string) =>
    start(async () => {
      const r = await undoLopAdjustment(orgSlug, id)
      setMessage({ ok: r.ok, text: r.message ?? (r.ok ? "Removed" : "Not removed") })
      if (r.ok) router.refresh()
    })

  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-end text-left">
      <div className="absolute inset-0 bg-ink/40 backdrop-blur-[2px] motion-safe:animate-[fade_.2s_ease-out]" onClick={onClose} aria-hidden />
      <div role="dialog" aria-modal="true" aria-labelledby="lop-title" className="relative flex h-full w-full max-w-xl flex-col bg-page shadow-2xl motion-safe:animate-[slide-in_.25s_ease-out]">
        {/* Who, and the month in numbers */}
        <div className="relative overflow-hidden bg-gradient-to-br from-ink via-[#123446] to-brand px-5 pb-5 pt-4 text-white sm:px-6">
          <span className="pointer-events-none absolute -right-10 -top-14 h-44 w-44 rounded-full bg-white/5" aria-hidden />
          <div className="relative flex items-start gap-3">
            <Avatar name={line.name} className="h-12 w-12 text-sm ring-2 ring-white/20" />
            <div className="min-w-0 flex-1">
              <h2 id="lop-title" className="truncate text-lg font-semibold">{line.name}</h2>
              <p className="truncate text-sm text-white/70">{[line.code ? `#${line.code}` : null, line.department].filter(Boolean).join(" · ") || monthText}</p>
            </div>
            <button type="button" onClick={onClose} className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg text-white/80 hover:bg-white/10 hover:text-white" aria-label="Close">
              <X className="h-5 w-5" aria-hidden />
            </button>
          </div>
          <div className="relative mt-4 grid grid-cols-3 gap-2">
            {[
              { label: "Paid days", value: `${line.paid}/${line.days}`, cls: "text-emerald-200" },
              { label: "Loss of pay", value: dayCount(line.lop), cls: line.lop ? "text-amber-200" : "text-white" },
              { label: "HR changes", value: String(adjustments.length), cls: "text-white" },
            ].map((s) => (
              <div key={s.label} className="rounded-xl bg-white/10 px-3 py-2 ring-1 ring-inset ring-white/10">
                <p className="text-[11px] text-white/60">{s.label}</p>
                <p className={cn("truncate text-base font-semibold tabular-nums", s.cls)}>{s.value}</p>
              </div>
            ))}
          </div>
          <div className="relative mt-3 flex h-2 overflow-hidden rounded-full bg-emerald-300/80" aria-hidden>
            {partsOf(line).filter((p) => p.key !== "adjusted" && p.value > 0).map((p) => (
              <span key={p.key} className="h-full" style={{ width: `${(p.value / Math.max(line.days, 1)) * 100}%`, background: p.color }} />
            ))}
          </div>
          <p className="relative mt-1.5 text-[11px] text-white/60">{monthText}</p>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          <section className="rounded-2xl border border-brand-light/40 bg-white">
            <h3 className="flex items-center justify-between gap-2 border-b border-line px-4 py-3 text-sm font-semibold text-ink">
              <span className="flex items-center gap-2"><CalendarX2 className="h-4 w-4 text-brand" aria-hidden /> Days not paid</span>
              {days && days.length > 0 && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-amber-800">{days.length}</span>}
            </h3>
            {error ? (
              <p role="alert" className="px-4 py-4 text-sm text-red-600">{error}</p>
            ) : !days ? (
              <ul className="space-y-2 p-4" aria-label="Loading">
                {[0, 1, 2].map((i) => <li key={i} className="h-12 animate-pulse rounded-xl bg-page" />)}
              </ul>
            ) : days.length === 0 ? (
              <p className="flex items-center gap-2 px-4 py-5 text-sm text-emerald-800"><CheckCircle2 className="h-4 w-4" aria-hidden /> Every day of {monthText} is paid{line.adjusted ? ", before HR's changes" : ""}.</p>
            ) : (
              <ul className="divide-y divide-line">
                {days.map((d) => {
                  const n = d.lop.unpaidLeave + d.lop.overBalance + d.lop.absent + d.lop.noCheckout
                  const p = PARTS.find((x) => x.key !== "adjusted" && d.lop[x.key as keyof LopDayRow["lop"]] > 0) ?? PARTS[2]
                  return (
                    <li key={d.date} className="flex items-center gap-3 px-4 py-3 text-sm">
                      <span className="flex w-11 flex-shrink-0 flex-col overflow-hidden rounded-xl bg-white text-center ring-1 ring-inset ring-line" aria-hidden>
                        <span className="bg-ink py-0.5 text-[9px] font-bold uppercase tracking-wide text-white">{show.day(d.date, { weekday: "short" })}</span>
                        <span className="py-1 text-base font-semibold leading-none tabular-nums text-ink">{show.day(d.date, { day: "numeric" })}</span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium text-ink">{show.day(d.date, { weekday: "long", day: "numeric", month: "short" })}</span>
                        <span className="mt-0.5 inline-flex max-w-full items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold" style={{ background: p.soft, color: p.ink }}>
                          <p.icon className="h-3 w-3 flex-shrink-0" aria-hidden /> <span className="truncate">{reasonOf(d)}</span>
                        </span>
                      </span>
                      <span className="whitespace-nowrap rounded-lg bg-amber-50 px-2 py-1 text-xs font-semibold tabular-nums text-amber-800">{dayCount(n)}</span>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <section className="rounded-2xl border border-brand-light/40 bg-white">
            <h3 className="flex items-center gap-2 border-b border-line px-4 py-3 text-sm font-semibold text-ink"><PenLine className="h-4 w-4 text-brand" aria-hidden /> HR changes</h3>
            {adjustments.length === 0 ? (
              <p className="px-4 py-4 text-sm text-muted">None for {monthText}.</p>
            ) : (
              <ul className="space-y-2 p-3">
                {adjustments.map((a) => (
                  <li key={a.id} className={cn("flex items-start gap-3 rounded-xl px-3 py-2.5 text-sm", a.days > 0 ? "bg-amber-50/70" : "bg-emerald-50/70")}>
                    <span className={cn("flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-white text-sm font-bold", a.days > 0 ? "text-amber-700" : "text-emerald-700")} aria-hidden>{a.days > 0 ? "+" : "−"}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-ink">{a.days > 0 ? `${dayCount(a.days)} added` : `${dayCount(-a.days)} given back`}</span>
                      <span className="block break-words text-xs text-ink/70">{a.reason}</span>
                      <span className="mt-0.5 block text-[11px] text-muted">By {a.by}, {show.at(a.at)}</span>
                    </span>
                    {hr && (
                      <button type="button" disabled={pending} onClick={() => undo(a.id)} aria-label="Remove this change" className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-white hover:text-red-600 disabled:opacity-50">
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {hr && (
              <form onSubmit={save} className="space-y-3 border-t border-line p-4">
                <fieldset>
                  <legend className="mb-1.5 text-sm font-semibold text-ink">Make a change</legend>
                  <div className="grid grid-cols-2 gap-1 rounded-xl bg-page p-1">
                    {([["add", "Add loss of pay"], ["back", "Give days back"]] as const).map(([v, t]) => (
                      <label key={v} className={cn("flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg text-sm font-semibold transition", way === v ? "bg-white text-ink shadow-sm ring-1 ring-line" : "text-muted hover:text-ink")}>
                        <input type="radio" name="way" value={v} checked={way === v} onChange={() => setWay(v)} className="sr-only" />
                        <span className={cn("h-1.5 w-1.5 rounded-full", v === "add" ? "bg-amber-500" : "bg-emerald-500")} aria-hidden /> {t}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-3">
                  <label className="block text-sm font-semibold text-ink">
                    Days<RequiredMark />
                    <input type="number" required min={0.5} max={MAX_ADJUST} step={0.5} value={count} onChange={(e) => setCount(e.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-line bg-white px-3 text-sm font-normal text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15" />
                  </label>
                  <label className="block text-sm font-semibold text-ink">
                    Reason<RequiredMark />
                    <input required minLength={3} maxLength={MAX_ADJUST_REASON} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={way === "add" ? "For example: did not come on 12 Dec, not told" : "For example: was on client visit, forgot to check in"} className="mt-1.5 h-10 w-full rounded-xl border border-line bg-white px-3 text-sm font-normal text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15" />
                  </label>
                </div>
                <RunMessage message={message} />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-muted">{line.name.split(" ")[0]} gets a notice with the reason.</p>
                  <button type="submit" disabled={pending} className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white shadow-sm shadow-brand/30 hover:bg-brand-dark disabled:opacity-50">
                    <CheckCircle2 className="h-4 w-4" aria-hidden /> {pending ? "Saving…" : "Save change"}
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      </div>
    </div>,
    document.body,
  )
}
