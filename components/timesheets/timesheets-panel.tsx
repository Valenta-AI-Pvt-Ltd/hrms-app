"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { CheckCircle2, ChevronLeft, ChevronRight, Eye, EyeOff, Lock, Plus, Send, Trash2 } from "lucide-react"
import { saveTimesheet } from "@/server/actions/timesheets"
import { cn } from "@/lib/utils"

type Row = { project: string; hours: string[] }

type Props = {
  orgSlug: string
  weekStart: string
  weekLabel: string
  dayLabels: string[] // seven labels, Monday to Sunday ("Mon 14" or "Mon 14 · Holiday name")
  weekendIdx: number[] // columns (0 = Monday) that are the workspace's weekend
  scheduled: number // hours expected this week, less holidays
  status: "none" | "draft" | "submitted" | "approved"
  initialRows: { project: string; hours: number[] }[]
  todayIdx: number // column of today in this week, -1 when today is in another week
  thisWeekHref: string | null
  prevHref: string | null
  nextHref: string | null
}

const DAYS = 7
const blank = () => new Array<string>(DAYS).fill("")

const STATUS: Record<string, { label: string; cls: string; dot: string }> = {
  none: { label: "Not started", cls: "bg-page text-muted", dot: "bg-gray-400" },
  draft: { label: "Draft", cls: "bg-amber-50 text-amber-800", dot: "bg-amber-500" },
  submitted: { label: "Waiting for approval", cls: "bg-brand-tint text-brand-dark", dot: "bg-brand" },
  approved: { label: "Approved", cls: "bg-emerald-50 text-emerald-700", dot: "bg-emerald-500" },
}

const STEPS = [
  { id: "draft", label: "Fill in your hours" },
  { id: "submitted", label: "Submitted to your manager" },
  { id: "approved", label: "Approved" },
]

const num = (v: string) => (Number.isFinite(Number(v)) ? Number(v) : 0)
const fmt = (n: number) => (Math.round(n * 100) / 100).toString()

export function TimesheetsPanel(p: Props) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [message, setMessage] = useState("")
  const [done, setDone] = useState("")

  const locked = p.status === "submitted" || p.status === "approved"
  const [rows, setRows] = useState<Row[]>(
    p.initialRows.length > 0
      ? p.initialRows.map((r) => ({
          project: r.project,
          hours: Array.from({ length: DAYS }, (_, i) => (r.hours[i] ? String(r.hours[i]) : "")),
        }))
      : [{ project: "", hours: blank() }]
  )

  // The workspace's weekend columns stay hidden unless the week already has weekend hours
  const isWeekend = (i: number) => p.weekendIdx.includes(i)
  const [showWeekend, setShowWeekend] = useState(
    p.initialRows.some((r) => p.weekendIdx.some((i) => (r.hours[i] ?? 0) > 0))
  )
  const shown = (i: number) => showWeekend || !isWeekend(i)
  const cols = Array.from({ length: DAYS }, (_, i) => i).filter(shown)
  const weekendHours = rows.reduce((a, r) => a + p.weekendIdx.reduce((b, i) => b + num(r.hours[i]), 0), 0)

  const dayTotals = Array.from({ length: DAYS }, (_, i) => rows.reduce((a, r) => a + num(r.hours[i]), 0))
  const grand = dayTotals.reduce((a, b) => a + b, 0)
  const pct = p.scheduled > 0 ? Math.min(100, Math.round((grand / p.scheduled) * 100)) : 0
  const left = Math.max(0, p.scheduled - grand)
  const st = STATUS[p.status]
  const stepAt = p.status === "approved" ? 2 : p.status === "submitted" ? 1 : 0
  const barMax = Math.max(8, ...dayTotals)

  const label = (i: number) => {
    const [day, holiday] = p.dayLabels[i].split(" · ")
    const [name, date] = day.split(" ")
    return { name, date, holiday }
  }

  function setProject(i: number, v: string) {
    setRows((rs) => rs.map((r, k) => (k === i ? { ...r, project: v } : r)))
  }
  function setHour(i: number, d: number, v: string) {
    setRows((rs) => rs.map((r, k) => (k === i ? { ...r, hours: r.hours.map((h, j) => (j === d ? v : h)) } : r)))
  }
  function addRow() {
    setRows((rs) => (rs.length >= 20 ? rs : [...rs, { project: "", hours: blank() }]))
  }
  function removeRow(i: number) {
    setRows((rs) => (rs.length === 1 ? [{ project: "", hours: blank() }] : rs.filter((_, k) => k !== i)))
  }

  function save(submit: boolean) {
    setMessage("")
    setDone("")
    if (submit && !window.confirm("Submit this timesheet for approval? You cannot edit it afterwards.")) return
    start(async () => {
      const res = await saveTimesheet(
        p.orgSlug,
        p.weekStart,
        rows.map((r) => ({ project: r.project, hours: r.hours.map(num) })),
        submit
      )
      if (!res.ok) setMessage(res.message ?? "Something went wrong")
      else setDone(submit ? "Submitted for approval" : "Draft saved")
      router.refresh()
    })
  }

  const navBtn = "flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-white text-ink hover:bg-page"
  const navOff = "flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-page text-gray-300"
  const colTint = (i: number) => (i === p.todayIdx ? "bg-brand-tint/50" : isWeekend(i) ? "bg-page/70" : "")

  return (
    <div className="space-y-5">
      {/* Week and actions, always in view */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          {p.prevHref ? (
            <Link href={p.prevHref} className={navBtn} aria-label="Previous week"><ChevronLeft className="h-4 w-4" aria-hidden /></Link>
          ) : (
            <span className={navOff} aria-hidden><ChevronLeft className="h-4 w-4" /></span>
          )}
          <span className="min-w-[10.5rem] text-center text-sm font-semibold text-ink tabular-nums">{p.weekLabel.replace("Week of ", "")}</span>
          {p.nextHref ? (
            <Link href={p.nextHref} className={navBtn} aria-label="Next week"><ChevronRight className="h-4 w-4" aria-hidden /></Link>
          ) : (
            <span className={navOff} aria-hidden><ChevronRight className="h-4 w-4" /></span>
          )}
          {p.thisWeekHref && (
            <Link href={p.thisWeekHref} className="h-9 rounded-lg px-3 text-sm font-medium leading-9 text-brand hover:bg-brand-tint">This week</Link>
          )}
        </div>
        {locked ? (
          <p className="inline-flex items-center gap-2 rounded-lg bg-page px-3 py-2 text-sm text-muted">
            <Lock className="h-4 w-4 flex-shrink-0" aria-hidden />
            This week is {p.status === "approved" ? "approved" : "waiting for approval"} and can no longer be edited.
          </p>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => save(false)}
              className="inline-flex h-10 flex-1 items-center justify-center rounded-lg border border-gray-300 bg-white px-4 text-sm font-semibold text-ink hover:bg-page disabled:opacity-60 sm:flex-none"
            >
              {pending ? "Saving…" : "Save draft"}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => save(true)}
              className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60 sm:flex-none"
            >
              <Send className="h-4 w-4" aria-hidden /> Submit for approval
            </button>
          </div>
        )}
      </div>
      {message && <p role="alert" className="text-sm text-red-600">{message}</p>}
      {done && <p role="status" className="text-sm font-medium text-emerald-700">{done}</p>}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-stretch">
        {/* Hours grid */}
        <section aria-labelledby="grid-heading" className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-line bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5">
            <h2 id="grid-heading" className="text-[15px] font-semibold text-ink">Hours by project</h2>
            <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold", st.cls)}>
              <span className={cn("h-1.5 w-1.5 rounded-full", st.dot)} aria-hidden /> {st.label}
            </span>
          </div>

          <div className="max-h-[60vh] flex-1 overflow-auto xl:max-h-[calc(100dvh-19rem)]">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="sticky top-0 z-10 bg-white">
                <tr className="border-b border-line">
                  <th scope="col" className="px-4 py-3 text-left text-xs font-medium text-muted sm:px-5">Project or task</th>
                  {cols.map((i) => {
                    const l = label(i)
                    return (
                      <th key={i} scope="col" className={cn("w-[4.75rem] px-1 py-2.5 text-center", colTint(i))}>
                        <span className={cn("block text-xs font-medium", i === p.todayIdx ? "text-brand" : "text-muted")}>{i === p.todayIdx ? "Today" : l.name}</span>
                        <span className={cn("block text-sm font-semibold tabular-nums", i === p.todayIdx ? "text-brand" : "text-ink")}>{l.date}</span>
                        {l.holiday && <span className="block truncate text-[10px] font-medium text-sky-700" title={l.holiday}>{l.holiday}</span>}
                      </th>
                    )
                  })}
                  <th scope="col" className="w-16 px-2 py-3 text-right text-xs font-medium text-muted">Total</th>
                  <th scope="col" className="w-10"><span className="sr-only">Remove</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r, i) => {
                  const rowTotal = r.hours.reduce((a, v) => a + num(v), 0)
                  return (
                    <tr key={i} className="group">
                      <td className="px-4 py-2 sm:px-5">
                        <input
                          value={r.project}
                          onChange={(e) => setProject(i, e.target.value)}
                          disabled={locked}
                          maxLength={80}
                          placeholder="e.g. Client onboarding"
                          aria-label={`Project for row ${i + 1}`}
                          className="h-10 w-full min-w-[10rem] rounded-lg border border-gray-300 bg-white px-3 text-sm text-ink placeholder:text-gray-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 disabled:border-line disabled:bg-page disabled:text-muted"
                        />
                      </td>
                      {cols.map((d) => (
                        <td key={d} className={cn("px-1 py-2", colTint(d))}>
                          <input
                            type="number"
                            inputMode="decimal"
                            min={0}
                            max={24}
                            step={0.25}
                            value={r.hours[d]}
                            onChange={(e) => setHour(i, d, e.target.value)}
                            disabled={locked}
                            placeholder="0"
                            aria-label={`${p.dayLabels[d]} hours for row ${i + 1}`}
                            className={cn(
                              "h-10 w-full rounded-lg border px-1 text-center text-sm font-medium tabular-nums placeholder:text-gray-300 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 disabled:text-muted [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none",
                              num(r.hours[d]) > 0 ? "border-brand/30 bg-brand-tint/60 text-brand-dark" : "border-gray-200 bg-white text-ink",
                              "disabled:border-line"
                            )}
                          />
                        </td>
                      ))}
                      <td className="px-2 py-2 text-right font-semibold text-ink tabular-nums">{fmt(rowTotal)}</td>
                      <td className="py-2 pr-3 text-center">
                        {!locked && (
                          <button
                            type="button"
                            onClick={() => removeRow(i)}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-600"
                            aria-label={`Remove row ${i + 1}`}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden />
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot className="sticky bottom-0 z-10 bg-white">
                <tr className="border-t border-line bg-page/60">
                  <th scope="row" className="px-4 py-3 text-left text-sm font-semibold text-ink sm:px-5">Daily total</th>
                  {cols.map((i) => (
                    <td key={i} className={cn("px-1 py-3 text-center font-semibold tabular-nums", dayTotals[i] > 24 ? "text-red-600" : dayTotals[i] > 0 ? "text-ink" : "text-gray-400")}>
                      {fmt(dayTotals[i])}
                    </td>
                  ))}
                  <td className="px-2 py-3 text-right text-[15px] font-semibold text-ink tabular-nums">{fmt(grand)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3 sm:px-5">
            {!locked && rows.length < 20 && (
              <button
                type="button"
                onClick={addRow}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-dashed border-gray-300 px-3 text-sm font-medium text-brand hover:border-brand hover:bg-brand-tint/50"
              >
                <Plus className="h-4 w-4" aria-hidden /> Add a row
              </button>
            )}
            {/* Hours on the weekend must stay visible, so the switch is hidden while there are some */}
            {!showWeekend ? (
              <button type="button" onClick={() => setShowWeekend(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-muted hover:bg-page hover:text-ink">
                <Eye className="h-4 w-4" aria-hidden /> Show weekend
              </button>
            ) : weekendHours === 0 ? (
              <button type="button" onClick={() => setShowWeekend(false)} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-muted hover:bg-page hover:text-ink">
                <EyeOff className="h-4 w-4" aria-hidden /> Hide weekend
              </button>
            ) : null}
            <span className="ml-auto text-xs text-muted">Hours in quarters, for example 1.5 or 7.25</span>
          </div>
        </section>

        {/* Week summary */}
        <aside className="space-y-5">
          <section aria-labelledby="week-heading" className="rounded-xl border border-line bg-white p-5">
            <h2 id="week-heading" className="text-[15px] font-semibold text-ink">This week</h2>
            <p className="mt-3 flex items-baseline gap-1.5">
              <span className="text-[32px] font-semibold leading-none text-ink tabular-nums">{fmt(grand)}</span>
              <span className="text-sm text-muted">of {fmt(p.scheduled)} hours</span>
            </p>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-page">
              <div className={cn("h-full rounded-full transition-[width]", pct >= 100 ? "bg-emerald-500" : "bg-brand")} style={{ width: pct + "%" }} />
            </div>
            <p className="mt-2 text-xs text-muted">
              {pct >= 100 ? (
                <span className="font-medium text-emerald-700">All scheduled hours logged</span>
              ) : (
                <>
                  <span className="font-semibold text-ink tabular-nums">{fmt(left)} hours</span> left to log · {pct}%
                </>
              )}
            </p>

            {/* Hours per day */}
            <div className="mt-4 flex h-20 items-end gap-2" aria-hidden>
              {cols.map((i) => (
                <div key={i} className="flex flex-1 flex-col items-center gap-1.5">
                  <div className="flex h-12 w-full items-end overflow-hidden rounded-md bg-page">
                    <div
                      className={cn("w-full rounded-md", dayTotals[i] > 24 ? "bg-red-500" : i === p.todayIdx ? "bg-brand" : "bg-brand-light")}
                      style={{ height: `${Math.min(100, (dayTotals[i] / barMax) * 100)}%` }}
                    />
                  </div>
                  <span className={cn("text-[11px] font-medium", i === p.todayIdx ? "text-brand" : "text-muted")}>{label(i).name.slice(0, 2)}</span>
                </div>
              ))}
            </div>
          </section>

          <section aria-labelledby="status-heading" className="rounded-xl border border-line bg-white p-5">
            <h2 id="status-heading" className="text-[15px] font-semibold text-ink">Approval</h2>
            <ol className="mt-4 space-y-3">
              {STEPS.map((s, k) => {
                const reached = k < stepAt || (k === stepAt && p.status === "approved")
                const current = k === stepAt && p.status !== "approved"
                return (
                  <li key={s.id} className="flex items-center gap-3">
                    <span
                      className={cn(
                        "flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                        reached ? "bg-emerald-500 text-white" : current ? "bg-brand text-white" : "border border-line bg-white text-gray-400"
                      )}
                    >
                      {reached ? <CheckCircle2 className="h-4 w-4" aria-hidden /> : k + 1}
                    </span>
                    <span className={cn("text-sm", current ? "font-semibold text-ink" : reached ? "text-ink" : "text-muted")}>{s.label}</span>
                  </li>
                )
              })}
            </ol>

          </section>
        </aside>
      </div>
    </div>
  )
}
