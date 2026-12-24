"use client"

import { useEffect, useState, useTransition } from "react"
import { createPortal } from "react-dom"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ChevronLeft, ChevronRight, Download, Search, Trash2, Wallet, X } from "lucide-react"
import { useDisplay } from "@/components/display-provider"
import { RequiredMark } from "@/components/ui/required-mark"
import { RunMessage } from "@/components/ui/run-message"
import { dayCount, MAX_ADJUST, MAX_ADJUST_REASON, shiftMonth, type LopLine } from "@/lib/loss-of-pay"
import { cn } from "@/lib/utils"
import { adjustLop, lopDetail, undoLopAdjustment } from "@/server/actions/loss-of-pay"
import type { LopDayRow, LopReport } from "@/server/loss-of-pay"

type Props = { orgSlug: string; report: LopReport; department: string; q: string; canExport: boolean }

const th = "border-b border-line bg-page/60 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted"
const td = "border-b border-line px-4 py-3 align-top"
const num = (n: number) => (n ? String(n) : "–")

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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <Link href={`${base}?month=${shiftMonth(report.month, -1)}`} aria-label="Month before" className="flex h-9 w-9 items-center justify-center rounded-lg border border-gray-300 bg-white text-ink hover:bg-page">
            <ChevronLeft className="h-4 w-4" aria-hidden />
          </Link>
          <h2 className="min-w-[150px] text-center text-[15px] font-semibold text-ink">{report.monthText}</h2>
          <Link href={`${base}?month=${shiftMonth(report.month, 1)}`} aria-label="Month after" className="flex h-9 w-9 items-center justify-center rounded-lg border border-gray-300 bg-white text-ink hover:bg-page">
            <ChevronRight className="h-4 w-4" aria-hidden />
          </Link>
          {!current && (
            <Link href={base} className="ml-2 text-sm font-semibold text-brand hover:underline">This month</Link>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {report.scope !== "own" && (
            <>
              <label className="relative">
                <span className="sr-only">Search</span>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
                <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Name, ID or manager" className="h-9 w-56 rounded-lg border border-gray-300 bg-white pl-9 pr-3 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20" />
              </label>
              {report.departments.length > 1 && (
                <label>
                  <span className="sr-only">Department</span>
                  <select value={dept} onChange={(e) => setDept(e.target.value)} className="h-9 rounded-lg border border-gray-300 bg-white px-3 text-sm text-ink">
                    <option value="">All departments</option>
                    {report.departments.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </label>
              )}
            </>
          )}
          {canExport && (
            <a href={exportHref} className="inline-flex h-9 items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold text-ink hover:bg-page">
              <Download className="h-4 w-4" aria-hidden /> Export
            </a>
          )}
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card label="People" value={String(lines.length)} sub={WHO[report.scope]} />
        <Card label="Loss of pay days" value={String(total)} sub="All people in this view" warn={total > 0} />
        <Card label="People with loss of pay" value={String(withLop)} sub={`of ${lines.length}`} />
        <Card label="HR changes" value={String(report.adjustments.filter((a) => lines.some((l) => l.employeeId === a.employeeId)).length)} sub="Days added or given back" />
      </dl>

      {lines.length === 0 ? (
        <div className="rounded-2xl border border-line bg-white px-6 py-14 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-brand-tint text-brand"><Wallet className="h-6 w-6" aria-hidden /></span>
          <p className="mt-3 text-[15px] font-semibold text-ink">Nobody to show</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">No one in this view worked here in {report.monthText}.</p>
        </div>
      ) : (
        <div className="rounded-2xl border border-line bg-white">
          <div role="region" aria-label="Loss of pay" tabIndex={0} className="overflow-x-auto rounded-t-2xl">
            <table className="w-full min-w-[1100px] border-separate border-spacing-0 text-left text-sm text-ink">
              <thead>
                <tr>
                  <th className={th}>Employee</th>
                  <th className={th}>Department</th>
                  <th className={cn(th, "text-right")}>Days in month</th>
                  <th className={cn(th, "text-right")}>Unpaid leave</th>
                  <th className={cn(th, "text-right")}>Beyond balance</th>
                  <th className={cn(th, "text-right")}>Absent</th>
                  <th className={cn(th, "text-right")}>No check-out</th>
                  <th className={cn(th, "text-right")}>HR change</th>
                  <th className={cn(th, "text-right")}>Loss of pay</th>
                  <th className={cn(th, "text-right")}>Paid days</th>
                  <th className={th}><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.employeeId} className="hover:bg-page/40">
                    <td className={td}>
                      <p className="font-semibold">{l.name}</p>
                      {(l.code || l.manager) && (
                        <p className="text-xs text-muted">{[l.code ? `#${l.code}` : null, l.manager ? `reports to ${l.manager}` : null].filter(Boolean).join(" · ")}</p>
                      )}
                      {!l.tracked && <p className="mt-0.5 text-xs text-muted">Does not check in, so absence is not counted</p>}
                    </td>
                    <td className={td}>{l.department ?? "–"}</td>
                    <td className={cn(td, "text-right tabular-nums")}>{l.days}</td>
                    <td className={cn(td, "text-right tabular-nums")}>{num(l.unpaidLeave)}</td>
                    <td className={cn(td, "text-right tabular-nums")}>{num(l.overBalance)}</td>
                    <td className={cn(td, "text-right tabular-nums")}>{num(l.absent)}</td>
                    <td className={cn(td, "text-right tabular-nums")}>{num(l.noCheckout)}</td>
                    <td className={cn(td, "text-right tabular-nums")}>{l.adjusted ? (l.adjusted > 0 ? `+${l.adjusted}` : l.adjusted) : "–"}</td>
                    <td className={cn(td, "text-right font-semibold tabular-nums", l.lop ? "text-amber-800" : "text-muted")}>{l.lop}</td>
                    <td className={cn(td, "text-right font-semibold tabular-nums")}>{l.paid}</td>
                    <td className={cn(td, "text-right")}>
                      <button type="button" onClick={() => setOpen(l)} className="h-8 whitespace-nowrap rounded-lg border border-gray-300 px-3 text-xs font-semibold text-ink hover:bg-page">
                        {report.hr ? "Days & change" : "See days"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="px-4 py-3 text-xs text-muted">
            Paid days = days in the month while working here, minus loss of pay. Days still to come count only for leave that is approved.
            {current ? " This month is not over, so absence can still go up." : ""}
          </p>
        </div>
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

function Card({ label, value, sub, warn }: { label: string; value: string; sub: string; warn?: boolean }) {
  return (
    <div className="rounded-xl border border-line bg-white p-4">
      <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</dt>
      <dd className={cn("mt-1 text-2xl font-semibold tabular-nums", warn ? "text-amber-800" : "text-ink")}>{value}</dd>
      <dd className="mt-0.5 text-xs text-muted">{sub}</dd>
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
      <div className="absolute inset-0 bg-ink/40" onClick={onClose} aria-hidden />
      <div role="dialog" aria-modal="true" aria-labelledby="lop-title" className="relative flex h-full w-full max-w-xl flex-col overflow-y-auto bg-white shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
          <div>
            <h2 id="lop-title" className="text-base font-semibold text-ink">{line.name}</h2>
            <p className="text-sm text-muted">Loss of pay in {monthText}: <span className="font-semibold text-ink">{dayCount(line.lop)}</span> · paid days {line.paid} of {line.days}</p>
          </div>
          <button type="button" onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-page" aria-label="Close">
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        <section className="px-5 py-4 sm:px-6">
          <h3 className="text-sm font-semibold text-ink">Days not paid</h3>
          {error ? (
            <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>
          ) : !days ? (
            <p className="mt-2 text-sm text-muted">Loading…</p>
          ) : days.length === 0 ? (
            <p className="mt-2 text-sm text-muted">Every day of {monthText} is paid{line.adjusted ? ", before HR's changes" : ""}.</p>
          ) : (
            <ul className="mt-2 divide-y divide-line rounded-lg border border-line">
              {days.map((d) => {
                const n = d.lop.unpaidLeave + d.lop.overBalance + d.lop.absent + d.lop.noCheckout
                return (
                  <li key={d.date} className="flex items-start justify-between gap-3 px-3 py-2.5 text-sm">
                    <span>
                      <span className="block font-medium text-ink">{show.day(d.date, { weekday: "short", day: "numeric", month: "short" })}</span>
                      <span className="block text-xs text-muted">{reasonOf(d)}</span>
                    </span>
                    <span className="whitespace-nowrap font-semibold tabular-nums text-amber-800">{dayCount(n)}</span>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <section className="border-t border-line px-5 py-4 sm:px-6">
          <h3 className="text-sm font-semibold text-ink">HR changes</h3>
          {adjustments.length === 0 ? (
            <p className="mt-2 text-sm text-muted">None for {monthText}.</p>
          ) : (
            <ul className="mt-2 divide-y divide-line rounded-lg border border-line">
              {adjustments.map((a) => (
                <li key={a.id} className="flex items-start justify-between gap-3 px-3 py-2.5 text-sm">
                  <span>
                    <span className="block font-medium text-ink">{a.days > 0 ? `${dayCount(a.days)} added` : `${dayCount(-a.days)} given back`}</span>
                    <span className="block text-xs text-muted">{a.reason}</span>
                    <span className="block text-xs text-muted">By {a.by}, {show.at(a.at)}</span>
                  </span>
                  {hr && (
                    <button type="button" disabled={pending} onClick={() => undo(a.id)} aria-label="Remove this change" className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-red-50 hover:text-red-600 disabled:opacity-50">
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}

          {hr && (
            <form onSubmit={save} className="mt-4 space-y-3 rounded-lg border border-line bg-page/40 p-3.5">
              <fieldset className="flex flex-wrap gap-2">
                <legend className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">Change</legend>
                {([["add", "Add loss of pay"], ["back", "Give days back"]] as const).map(([v, t]) => (
                  <label key={v} className={cn("inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm", way === v ? "border-brand bg-brand-tint font-semibold text-brand" : "border-gray-300 bg-white text-ink")}>
                    <input type="radio" name="way" value={v} checked={way === v} onChange={() => setWay(v)} className="sr-only" /> {t}
                  </label>
                ))}
              </fieldset>
              <label className="block text-xs font-medium text-muted">
                Days<RequiredMark />
                <input type="number" required min={0.5} max={MAX_ADJUST} step={0.5} value={count} onChange={(e) => setCount(e.target.value)} className="mt-1.5 h-10 w-32 rounded-lg border border-gray-300 bg-white px-3 text-sm text-ink" />
              </label>
              <label className="block text-xs font-medium text-muted">
                Reason<RequiredMark />
                <input required minLength={3} maxLength={MAX_ADJUST_REASON} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={way === "add" ? "For example: did not come on 12 Dec, not told" : "For example: was on client visit, forgot to check in"} className="mt-1.5 h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-ink" />
              </label>
              <RunMessage message={message} />
              <button type="submit" disabled={pending} className="h-10 rounded-lg bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50">
                {pending ? "Saving…" : "Save change"}
              </button>
              <p className="text-xs text-muted">{line.name.split(" ")[0]} gets a notice with the reason.</p>
            </form>
          )}
        </section>
      </div>
    </div>,
    document.body,
  )
}
